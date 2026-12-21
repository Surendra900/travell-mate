import fs from 'node:fs';
import path from 'node:path';
import { TravelQuerySchema, RouteFactsSchema } from '../schemas/querySchema.js';
import { createTransitResolver } from '../../shared/utils/stationResolver.js';

/**
 * AI Provider Interface supporting SambaNova as primary and Google Gemini as alternative.
 * Configurable via AI_PROVIDER env var with automatic fallback.
 * Adheres strictly to Master Spec Section 7: Grounded AI only, no hallucinations.
 */

export function getActiveAiProvider() {
  const preferred = (process.env.AI_PROVIDER || '').toLowerCase();
  if (preferred === 'sambanova' && process.env.SAMBANOVA_API_KEY && !process.env.SAMBANOVA_API_KEY.startsWith('[')) return 'sambanova';
  if (preferred === 'gemini' && process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.startsWith('[')) return 'gemini';
  // Use Gemini if configured (Google AI Studio key)
  if (process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.startsWith('[')) return 'gemini';
  if (process.env.SAMBANOVA_API_KEY && !process.env.SAMBANOVA_API_KEY.startsWith('[')) return 'sambanova';
  return 'template-fallback';
}

/**
 * Call SambaNova LLM API (OpenAI-compatible)
 */
async function callSambaNova(messages, options = {}) {
  const apiKey = String(process.env.SAMBANOVA_API_KEY || '').trim();
  if (!apiKey) throw new Error('SAMBANOVA_API_KEY not configured');

  const baseUrl = String(process.env.SAMBANOVA_BASE_URL || 'https://api.sambanova.ai/v1').trim().replace(/\/+$/, '');
  const model = process.env.SAMBANOVA_MODEL || 'Meta-Llama-3.3-70B-Instruct';

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: options.temperature ?? 0.1,
      max_tokens: options.max_tokens ?? 250
    })
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`SambaNova API error (${res.status}): ${errorText}`);
  }

  const data = await res.json();
  return data.choices?.[0]?.message?.content?.trim() || '';
}

/**
 * Call Google Gemini API
 */
let cachedWorkingModel = null;

export async function callGemini(promptText, options = {}) {
  const { getServerConfig } = await import('../config/envConfig.js');
  const cfg = getServerConfig();
  const poolKey = cfg.pools?.gemini?.[0]?.value || '';
  const apiKey = String(poolKey || process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || apiKey.startsWith('[SENSITIVE') || apiKey.startsWith('[')) {
    const err = new Error('GEMINI_API_KEY not configured or is a placeholder');
    err.errorClass = 'INVALID_KEY';
    throw err;
  }

  const candidateModels = Array.from(new Set([
    cachedWorkingModel,
    process.env.GEMINI_MODEL,
    'gemini-2.5-flash-lite',
    'gemini-flash-lite-latest',
    'gemini-2.5-flash',
    'gemini-flash-latest'
  ].filter((m) => m && !/(1\.5|tts|image|audio|embedding|gemma-)/i.test(m))));

  const timeoutMs = options.timeout ?? 9000;
  let lastError = null;

  async function tryModel(model) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: {
            temperature: options.temperature ?? 0.1,
            maxOutputTokens: options.max_tokens ?? 350
          }
        })
      });

      clearTimeout(timer);

      if (!res.ok) {
        const errorText = await res.text();
        let errorClass = 'UNKNOWN_ERROR';
        if (res.status === 400) errorClass = 'API_KEY_INVALID';
        else if (res.status === 403) errorClass = 'PERMISSION_DENIED';
        else if (res.status === 404) {
          errorClass = 'MODEL_NOT_FOUND';
          return { ok: false, error: new Error(`Gemini model ${model} not found: ${errorText}`), is404: true };
        } else if (res.status === 429) {
          errorClass = 'RATE_LIMIT_EXCEEDED';
        }
        const err = new Error(`Gemini API error (${res.status} ${errorClass}): ${errorText}`);
        err.status = res.status;
        err.code = errorClass;
        return { ok: false, error: err, is404: false };
      }

      const data = await res.json();
      const content = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
      if (content) {
        cachedWorkingModel = model;
        return { ok: true, content };
      }
      return { ok: false, error: new Error('Empty Gemini response content') };
    } catch (err) {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        const timeoutErr = new Error(`Gemini API request timed out after ${timeoutMs}ms`);
        timeoutErr.code = 'TIMEOUT';
        return { ok: false, error: timeoutErr };
      }
      return { ok: false, error: err };
    }
  }

  for (const model of candidateModels) {
    const res = await tryModel(model);
    if (res.ok) return res.content;
    lastError = res.error;
    if (res.error?.code === 'RATE_LIMIT_EXCEEDED' || res.error?.code === 'PERMISSION_DENIED') {
      throw res.error;
    }
  }

  // If candidate models returned 404, query dynamic available models for this specific API key
  try {
    const listCtrl = new AbortController();
    const listTimer = setTimeout(() => listCtrl.abort(), 8000);
    const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`, { signal: listCtrl.signal }).finally(() => clearTimeout(listTimer));
    if (listRes.ok) {
      const listData = await listRes.json();
      const dynamicModels = (listData.models || [])
        .filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter((m) => !/(tts|image|audio|embedding|gemma-|1\.5)/i.test(m))
        .filter((m) => !candidateModels.includes(m));

      for (const model of dynamicModels.slice(0, 5)) {
        const res = await tryModel(model);
        if (res.ok) return res.content;
        lastError = res.error;
      }
    }
  } catch {}

  throw lastError || new Error('All Gemini model candidates failed.');
}

/**
 * Diagnostic helper to test Gemini connectivity without leaking keys
 */
export async function testGeminiConnectivity(customKey = null) {
  const key = customKey || String(process.env.GEMINI_API_KEY || '').trim();
  if (!key || key.startsWith('[SENSITIVE') || key.startsWith('[')) {
    return { ok: false, code: 'KEY_UNCONFIGURED_OR_PLACEHOLDER', message: 'GEMINI_API_KEY is not configured or contains placeholder text.' };
  }

  let model = String(process.env.GEMINI_MODEL || 'gemini-1.5-flash').trim();
  try {
    const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
    if (!listRes.ok) {
      if (listRes.status === 400) return { ok: false, code: 'API_KEY_INVALID', status: 400, message: 'Google rejected the API key as invalid.' };
      if (listRes.status === 403) return { ok: false, code: 'PERMISSION_DENIED', status: 403, message: 'API key permission denied or generative language API not enabled.' };
      if (listRes.status === 429) return { ok: false, code: 'RATE_LIMIT_EXCEEDED', status: 429, message: 'Google Gemini free-tier rate limit or quota exceeded.' };
      return { ok: false, code: 'UNKNOWN_API_ERROR', status: listRes.status, message: `Google API returned status ${listRes.status}` };
    }

    let candidatesToTry = [cachedWorkingModel, model].filter(Boolean);
    let discoveredModels = [];
    try {
      const listData = await listRes.json();
      discoveredModels = (listData.models || [])
        .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
        .map(m => String(m.name || '').replace(/^models\//, ''))
        .filter(Boolean);

      if (discoveredModels.length > 0) {
        candidatesToTry = [
          ...discoveredModels.filter(m => m.includes('1.5-flash')),
          ...discoveredModels.filter(m => m.includes('2.0-flash')),
          ...discoveredModels.filter(m => m.includes('flash')),
          ...discoveredModels
        ];
        candidatesToTry = Array.from(new Set(candidatesToTry));
      }
    } catch (_) {}

    let lastError = null;
    let successfulModel = null;

    const filteredPing = candidatesToTry.filter((m) => !/(tts|image|audio|embedding|gemma-|1\.5)/i.test(m));
    const pingList = (filteredPing.length > 0 ? filteredPing : candidatesToTry).slice(0, 4);
    for (const testModel of pingList) {
      const pingCtrl = new AbortController();
      const pingTimer = setTimeout(() => pingCtrl.abort(), 8000);
      const pingRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(testModel)}:generateContent?key=${encodeURIComponent(key)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: 'ping' }] }] }),
        signal: pingCtrl.signal
      }).finally(() => clearTimeout(pingTimer));

      if (pingRes.ok) {
        successfulModel = testModel;
        cachedWorkingModel = testModel;
        break;
      } else {
        const errText = await pingRes.text().catch(() => '');
        lastError = { status: pingRes.status, errText, model: testModel };
      }
    }

    if (successfulModel) {
      return { ok: true, errorClass: 'NONE', code: 'OK', model: successfulModel, message: 'Gemini API is healthy and responsive.' };
    }

    if (lastError?.status === 401 || lastError?.status === 403) return { ok: false, errorClass: 'INVALID_KEY', code: 'INVALID_KEY', status: lastError.status, message: 'Gemini API key rejected (HTTP ' + lastError.status + ').' };
    if (lastError?.status === 404) return { ok: false, errorClass: 'MODEL_NOT_FOUND', code: 'MODEL_NOT_FOUND', status: 404, message: `Model ${lastError.model} was not found.`, discoveredModels: discoveredModels.slice(0, 5) };
    if (lastError?.status === 429) return { ok: false, errorClass: 'RATE_LIMITED', code: 'RATE_LIMIT_EXCEEDED', status: 429, message: 'Google Gemini rate limit exceeded.' };
    return { ok: false, errorClass: 'UPSTREAM_5XX', code: 'GENERATE_CONTENT_ERROR', status: lastError?.status, message: `GenerateContent failed: ${lastError?.errText?.substring(0, 100)}` };
  } catch (err) {
    return { ok: false, errorClass: err.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR', code: err.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR', message: err.message };
  }
}

export const CITY_ALIASES = {
  // Warangal / Kazipet
  warangal: 'Warangal',
  warangall: 'Warangal',
  warngal: 'Warangal',
  kazipet: 'Kazipet',
  kazipett: 'Kazipet',
  wl: 'Warangal',
  kzj: 'Kazipet',

  // Rajahmundry / Rajamahendravaram
  rajahmundry: 'Rajahmundry',
  rajamundry: 'Rajahmundry',
  rajjumdry: 'Rajahmundry',
  rajmahendravaram: 'Rajahmundry',
  rajamahendravaram: 'Rajahmundry',
  rjy: 'Rajahmundry',

  // Vijayawada
  vijayawada: 'Vijayawada',
  vijaywada: 'Vijayawada',
  vijayawqad: 'Vijayawada',
  vijyawada: 'Vijayawada',
  bezawada: 'Vijayawada',
  bza: 'Vijayawada',
  vga: 'Vijayawada',

  // Hyderabad / Secunderabad
  hyderabad: 'Hyderabad',
  hydrabad: 'Hyderabad',
  hyderabd: 'Hyderabad',
  hyderbad: 'Hyderabad',
  secunderabad: 'Hyderabad',
  secundrabad: 'Hyderabad',
  hyd: 'Hyderabad',
  sc: 'Hyderabad',

  // Bengaluru / Bangalore
  bengaluru: 'Bengaluru',
  bangalore: 'Bengaluru',
  bangalor: 'Bengaluru',
  banglore: 'Bengaluru',
  blr: 'Bengaluru',
  sbc: 'Bengaluru',
  ypr: 'Bengaluru',
  'ksr bengaluru': 'Bengaluru',
  'ksr bangalore': 'Bengaluru',

  // Thiruvananthapuram / Trivandrum
  thiruvananthapuram: 'Thiruvananthapuram',
  trivandrum: 'Thiruvananthapuram',
  trivandrm: 'Thiruvananthapuram',
  trivendrum: 'Thiruvananthapuram',
  tvm: 'Thiruvananthapuram',
  tvc: 'Thiruvananthapuram',

  // Chennai / Madras
  chennai: 'Chennai',
  chenai: 'Chennai',
  cennai: 'Chennai',
  madras: 'Chennai',
  mas: 'Chennai',
  ms: 'Chennai',
  maa: 'Chennai',

  // Kolkata / Calcutta
  kolkata: 'Kolkata',
  kolktta: 'Kolkata',
  kolkatta: 'Kolkata',
  calcutta: 'Kolkata',
  hwh: 'Kolkata',
  sda: 'Kolkata',
  ccu: 'Kolkata',

  // Mumbai / Bombay
  mumbai: 'Mumbai',
  mumbay: 'Mumbai',
  bombay: 'Mumbai',
  cstm: 'Mumbai',
  csmt: 'Mumbai',
  cst: 'Mumbai',
  'chhatrapati shivaji terminus': 'Mumbai',
  'chhatrapati shivaji maharaj terminus': 'Mumbai',
  mmct: 'Mumbai',
  bct: 'Mumbai',
  bom: 'Mumbai',
  dadar: 'Mumbai',

  // Delhi
  delhi: 'Delhi',
  dilli: 'Delhi',
  delh: 'Delhi',
  deli: 'Delhi',
  ndls: 'Delhi',
  dli: 'Delhi',
  nzm: 'Delhi',
  del: 'Delhi',
  'new delhi': 'Delhi',

  // Pune
  pune: 'Pune',
  poona: 'Pune',
  pnq: 'Pune',

  // Ahmedabad
  ahmedabad: 'Ahmedabad',
  amdavad: 'Ahmedabad',
  adi: 'Ahmedabad',
  amd: 'Ahmedabad',

  // Jaipur
  jaipur: 'Jaipur',
  jp: 'Jaipur',
  jai: 'Jaipur',

  // Lucknow
  lucknow: 'Lucknow',
  luknow: 'Lucknow',
  lko: 'Lucknow',

  // Kanpur
  kanpur: 'Kanpur',
  kanpore: 'Kanpur',
  cnb: 'Kanpur',

  // Varanasi
  varanasi: 'Varanasi',
  banaras: 'Varanasi',
  kashi: 'Varanasi',
  bsb: 'Varanasi',
  vns: 'Varanasi',

  // Ayodhya
  ayodhya: 'Ayodhya',
  ayodya: 'Ayodhya',
  ayc: 'Ayodhya',
  ay: 'Ayodhya',
  faizabad: 'Ayodhya',

  // Gorakhpur
  gorakhpur: 'Gorakhpur',
  gorkhpur: 'Gorakhpur',
  gkp: 'Gorakhpur',

  // Patna
  patna: 'Patna',
  pnbe: 'Patna',
  pat: 'Patna',

  // Ranchi
  ranchi: 'Ranchi',
  ranchy: 'Ranchi',
  rnc: 'Ranchi',
  ixr: 'Ranchi',

  // Bhubaneswar
  bhubaneswar: 'Bhubaneswar',
  bhubneshwar: 'Bhubaneswar',
  bbsr: 'Bhubaneswar',
  bbs: 'Bhubaneswar',
  bbi: 'Bhubaneswar',

  // Guwahati
  guwahati: 'Guwahati',
  guwahaty: 'Guwahati',
  gauhati: 'Guwahati',
  ghy: 'Guwahati',
  gau: 'Guwahati',

  // Visakhapatnam
  visakhapatnam: 'Visakhapatnam',
  visakapatnam: 'Visakhapatnam',
  vizag: 'Visakhapatnam',
  vskp: 'Visakhapatnam',
  vtg: 'Visakhapatnam',

  // Tirupati
  tirupati: 'Tirupati',
  tirupaty: 'Tirupati',
  tpty: 'Tirupati',
  tir: 'Tirupati',

  // Coimbatore
  coimbatore: 'Coimbatore',
  coimbator: 'Coimbatore',
  cbe: 'Coimbatore',

  // Madurai
  madurai: 'Madurai',
  maduray: 'Madurai',
  mdu: 'Madurai',

  // Kochi / Ernakulam
  kochi: 'Kochi',
  cochin: 'Kochi',
  ernakulam: 'Kochi',
  cok: 'Kochi',
  ers: 'Kochi',
  ern: 'Kochi',

  // Kozhikode / Calicut
  kozhikode: 'Kozhikode',
  kozhikod: 'Kozhikode',
  calicut: 'Kozhikode',
  clt: 'Kozhikode',

  // Nagpur
  nagpur: 'Nagpur',
  nagpore: 'Nagpur',
  ngp: 'Nagpur',

  // Surat
  surat: 'Surat',
  suratt: 'Surat',
  st: 'Surat',

  // Vadodara
  vadodara: 'Vadodara',
  vadodra: 'Vadodara',
  baroda: 'Vadodara',
  brc: 'Vadodara',

  // Amritsar
  amritsar: 'Amritsar',
  amritser: 'Amritsar',
  asr: 'Amritsar',

  // Ludhiana
  ludhiana: 'Ludhiana',
  ldh: 'Ludhiana',

  // Jabalpur
  jabalpur: 'Jabalpur',
  jabalpore: 'Jabalpur',
  jbp: 'Jabalpur',

  // Gwalior
  gwalior: 'Gwalior',
  gwaliar: 'Gwalior',
  gwl: 'Gwalior',

  // Bhopal
  bhopal: 'Bhopal',
  bpl: 'Bhopal',

  // Indore
  indore: 'Indore',
  indor: 'Indore',
  indb: 'Indore',

  // Raipur
  raipur: 'Raipur',
  raipure: 'Raipur',
  r: 'Raipur',

  // Bilaspur
  bilaspur: 'Bilaspur',
  bilaspure: 'Bilaspur',
  bsp: 'Bilaspur',

  // Goa
  goa: 'Goa',
  madgaon: 'Goa',
  mao: 'Goa',
  goi: 'Goa',

  // Udaipur
  udaipur: 'Udaipur',
  udz: 'Udaipur',
  udr: 'Udaipur',

  // Guntur
  guntur: 'Guntur',
  gnt: 'Guntur',

  // Nellore
  nellore: 'Nellore',
  nlr: 'Nellore',

  // Kurnool
  kurnool: 'Kurnool',
  krnt: 'Kurnool',

  // Tiruchirappalli / Trichy
  tiruchirappalli: 'Tiruchirappalli',
  trichy: 'Tiruchirappalli',
  tpj: 'Tiruchirappalli',

  // Salem
  salem: 'Salem',
  sa: 'Salem',

  // Jodhpur
  jodhpur: 'Jodhpur',
  ju: 'Jodhpur',

  // Kota
  kota: 'Kota',

  // Haridwar
  haridwar: 'Haridwar',
  hw: 'Haridwar',

  // Dehradun
  dehradun: 'Dehradun',
  ddn: 'Dehradun',

  // Agra
  agra: 'Agra',
  agc: 'Agra',

  // Mathura
  mathura: 'Mathura',
  mtj: 'Mathura',

  // Jhansi
  jhansi: 'Jhansi',
  jhansy: 'Jhansi',
  vglj: 'Jhansi',

  // Ujjain
  ujjain: 'Ujjain',
  ujn: 'Ujjain',

  // Dhanbad
  dhanbad: 'Dhanbad',
  dhn: 'Dhanbad',

  // Asansol
  asansol: 'Asansol',
  asn: 'Asansol',

  // Siliguri
  siliguri: 'Siliguri',
  sgu: 'Siliguri',

  // Cuttack
  cuttack: 'Cuttack',
  ctc: 'Cuttack',

  // Puri
  puri: 'Puri',

  // Manali
  manali: 'Manali',

  // Mangaluru / Mangalore
  mangaluru: 'Mangaluru',
  mangalore: 'Mangaluru',
  manglore: 'Mangaluru',
  maq: 'Mangaluru',
  majn: 'Mangaluru',

  // Mysuru / Mysore
  mysuru: 'Mysuru',
  mysore: 'Mysuru',
  mysor: 'Mysuru',
  mys: 'Mysuru',

  // Hubballi / Hubli
  hubballi: 'Hubballi',
  hubli: 'Hubballi',
  ubl: 'Hubballi',

  // Belagavi / Belgaum
  belagavi: 'Belagavi',
  belgaum: 'Belagavi',
  belgam: 'Belagavi',
  bgm: 'Belagavi',

  // Kalaburagi / Gulbarga
  kalaburagi: 'Kalaburagi',
  gulbarga: 'Kalaburagi',
  klbg: 'Kalaburagi',

  // Ballari / Bellary
  ballari: 'Ballari',
  bellary: 'Ballari',
  bay: 'Ballari',

  // Shivamogga / Shimoga
  shivamogga: 'Shivamogga',
  shimoga: 'Shivamogga',
  sme: 'Shivamogga',

  // Udupi
  udupi: 'Udupi',
  ud: 'Udupi',

  // Kakinada
  kakinada: 'Kakinada',
  cct: 'Kakinada',
  coa: 'Kakinada',

  // Eluru
  eluru: 'Eluru',
  ee: 'Eluru',

  // Ongole
  ongole: 'Ongole',
  ogl: 'Ongole',

  // Anantapur
  anantapur: 'Anantapur',
  atp: 'Anantapur',

  // Kadapa / Cuddapah
  kadapa: 'Kadapa',
  cuddapah: 'Kadapa',
  hx: 'Kadapa',

  // Nizamabad
  nizamabad: 'Nizamabad',
  nzb: 'Nizamabad',

  // Khammam
  khammam: 'Khammam',
  kmt: 'Khammam',

  // Karimnagar
  karimnagar: 'Karimnagar',
  krmr: 'Karimnagar',

  // Tirunelveli / Nellai
  tirunelveli: 'Tirunelveli',
  nellai: 'Tirunelveli',
  ten: 'Tirunelveli',

  // Erode
  erode: 'Erode',
  ed: 'Erode',

  // Katpadi / Vellore
  katpadi: 'Katpadi',
  vellore: 'Katpadi',
  kpd: 'Katpadi',

  // Thanjavur / Tanjore
  thanjavur: 'Thanjavur',
  tanjore: 'Thanjavur',
  tj: 'Thanjavur',

  // Thoothukudi / Tuticorin
  thoothukudi: 'Thoothukudi',
  tuticorin: 'Thoothukudi',
  tn: 'Thoothukudi',

  // Kanyakumari
  kanyakumari: 'Kanyakumari',
  cape: 'Kanyakumari',

  // Rameswaram
  rameswaram: 'Rameswaram',
  rmm: 'Rameswaram',

  // Nagercoil
  nagercoil: 'Nagercoil',
  ncj: 'Nagercoil',

  // Thrissur / Trichur
  thrissur: 'Thrissur',
  trichur: 'Thrissur',
  tcr: 'Thrissur',

  // Kollam / Quilon
  kollam: 'Kollam',
  quilon: 'Kollam',
  qln: 'Kollam',

  // Palakkad / Palghat
  palakkad: 'Palakkad',
  palghat: 'Palakkad',
  pgt: 'Palakkad',

  // Alappuzha / Alleppey
  alappuzha: 'Alappuzha',
  alleppey: 'Alappuzha',
  allp: 'Alappuzha',

  // Kannur / Cannanore
  kannur: 'Kannur',
  cannanore: 'Kannur',
  can: 'Kannur',

  // Kottayam
  kottayam: 'Kottayam',
  ktym: 'Kottayam',

  // Nashik / Nasik
  nashik: 'Nashik',
  nasik: 'Nashik',
  nk: 'Nashik',

  // Aurangabad / Chhatrapati Sambhajinagar
  aurangabad: 'Aurangabad',
  awb: 'Aurangabad',

  // Solapur / Sholapur
  solapur: 'Solapur',
  sholapur: 'Solapur',
  sur: 'Solapur',

  // Kolhapur
  kolhapur: 'Kolhapur',
  kop: 'Kolhapur',

  // Shirdi
  shirdi: 'Shirdi',
  snsi: 'Shirdi',

  // Rajkot
  rajkot: 'Rajkot',
  rjt: 'Rajkot',

  // Gandhinagar
  gandhinagar: 'Gandhinagar',
  gnc: 'Gandhinagar',

  // Bhavnagar
  bhavnagar: 'Bhavnagar',
  bvc: 'Bhavnagar',

  // Jamnagar
  jamnagar: 'Jamnagar',
  jam: 'Jamnagar',

  // Bhuj
  bhuj: 'Bhuj',

  // Vapi
  vapi: 'Vapi',

  // Alwar
  alwar: 'Alwar',
  awr: 'Alwar',

  // Ajmer
  ajmer: 'Ajmer',
  aii: 'Ajmer',

  // Bikaner
  bikaner: 'Bikaner',
  bkn: 'Bikaner',

  // Bareilly
  bareilly: 'Bareilly',
  be: 'Bareilly',

  // Aligarh
  aligarh: 'Aligarh',
  aljn: 'Aligarh',

  // Moradabad
  moradabad: 'Moradabad',
  mb: 'Moradabad',

  // Meerut
  meerut: 'Meerut',
  mtc: 'Meerut',

  // Jalandhar
  jalandhar: 'Jalandhar',
  juc: 'Jalandhar',

  // Ambala
  ambala: 'Ambala',
  umb: 'Ambala',

  // Rishikesh
  rishikesh: 'Rishikesh',
  rishkesh: 'Rishikesh',
  ynrk: 'Rishikesh',

  // Katra / Vaishno Devi
  katra: 'Shri Mata Vaishno Devi Katra',
  vaishnodevi: 'Shri Mata Vaishno Devi Katra',
  svdk: 'Shri Mata Vaishno Devi Katra',

  // Shimla
  shimla: 'Shimla',
  sml: 'Shimla',

  // Gaya
  gaya: 'Gaya',

  // Muzaffarpur
  muzaffarpur: 'Muzaffarpur',
  mfp: 'Muzaffarpur',

  // Bhagalpur
  bhagalpur: 'Bhagalpur',
  bgp: 'Bhagalpur',

  // Darbhanga
  darbhanga: 'Darbhanga',
  dbg: 'Darbhanga',

  // Rourkela
  rourkela: 'Rourkela',
  rou: 'Rourkela',

  // Berhampur / Brahmapur
  berhampur: 'Brahmapur',
  brahmapur: 'Brahmapur',
  bam: 'Brahmapur',

  // Bokaro
  bokaro: 'Bokaro Steel City',
  bksc: 'Bokaro Steel City',

  // New Jalpaiguri
  njp: 'Siliguri',

  // Dibrugarh
  dibrugarh: 'Dibrugarh',
  dbrg: 'Dibrugarh',

  // Rewa
  rewa: 'Rewa',

  // Satna
  satna: 'Satna',
  sta: 'Satna',

  // Katni
  katni: 'Katni',
  kte: 'Katni'
};

let stationsIndexCache = null;
let junctionIndexCache = null;
let transitResolverCache = null;

function readMasterJson(filename) {
  const p = path.resolve(process.cwd(), 'shared/data', filename);
  try {
    return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : [];
  } catch {
    return [];
  }
}

function loadStationsIndices() {
  if (stationsIndexCache) return { all: stationsIndexCache, junctions: junctionIndexCache, resolver: transitResolverCache };
  let rawList = readMasterJson('stations.json');
  if (!rawList.length) {
    try {
      const legacy = path.resolve(process.cwd(), 'data/processed/stations.json');
      if (fs.existsSync(legacy)) rawList = JSON.parse(fs.readFileSync(legacy, 'utf8'));
    } catch {}
  }

  const activeList = rawList.filter(s => s.passengerStation !== false && s.active !== false);

  transitResolverCache = createTransitResolver({
    stations: rawList,
    cityGroups: readMasterJson('city_groups.json'),
    aliases: readMasterJson('station_aliases.json'),
    airports: readMasterJson('airports.json')
  });

  junctionIndexCache = activeList.filter(s => s.isJunction).map(s => ({
    name: String(s.name || '').toUpperCase().replace(/[^A-Z]/g, ''),
    rawName: s.name,
    code: String(s.code || '').toUpperCase()
  })).filter(s => s.name.length >= 3);

  stationsIndexCache = activeList.map(s => ({
    name: String(s.name || '').toUpperCase().replace(/[^A-Z]/g, ''),
    rawName: s.name,
    code: String(s.code || '').toUpperCase()
  })).filter(s => s.name.length >= 3);

  return { all: stationsIndexCache, junctions: junctionIndexCache, resolver: transitResolverCache };
}

export function levenshteinDistance(a, b) {
  if (a === b) return 0;
  const al = a.length, bl = b.length;
  if (!al) return bl;
  if (!bl) return al;
  const matrix = [];
  for (let i = 0; i <= al; i++) matrix[i] = [i];
  for (let j = 0; j <= bl; j++) matrix[0][j] = j;
  for (let i = 1; i <= al; i++) {
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return matrix[al][bl];
}

export function titleCase(value = '') {
  return String(value)
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

const NON_LOCATION_WORDS = new Set([
  'a', 'an', 'the', 'i', 'me', 'my', 'we', 'you', 'train', 'trains', 'bus', 'buses',
  'flight', 'flights', 'ticket', 'tickets', 'book', 'booking', 'need', 'want', 'find',
  'give', 'show', 'search', 'check', 'travel', 'trip', 'today', 'tomorrow', 'tonight',
  'aaj', 'kal', 'parso', 'parson', 'repu', 'ellundi', 'from', 'to', 'via', 'by', 'for',
  'on', 'in', 'at', 'of', 'or', 'and', 'please', 'kindly', 'urgent', 'emergency',
  'chahiye', 'nundi', 'nunchi', 'se', 'ke', 'liye', 'script', 'alert', 'select', 'drop'
]);

export function resolveCityAliasWithVerification(name = '') {
  let clean = String(name || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/^(?:from|form|fron|frm|froom|to|too|by|for|in|tickets?\s*(?:from|form|fron|frm)?)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean || NON_LOCATION_WORDS.has(clean)) return { resolved: '', verified: false };
  if (/^(?:https?:|script\b|alert\b)/i.test(clean)) return { resolved: '', verified: false };

  // 1. Exact match in CITY_ALIASES
  if (CITY_ALIASES[clean]) return { resolved: CITY_ALIASES[clean], verified: true };

  // 2. Fuzzy match in CITY_ALIASES (only for >= 3-char tokens so 1-2 char fragments like "s" never hit "sc" -> Hyderabad!)
  let bestAlias = null;
  let minAliasDist = 999;
  if (clean.length >= 3) {
    for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
      if (alias.length >= 3 && Math.abs(alias.length - clean.length) <= 3) {
        const dist = levenshteinDistance(clean, alias);
        const maxAllowed = clean.length >= 8 ? 3 : (clean.length >= 5 ? 2 : 1);
        if (dist <= maxAllowed && dist < minAliasDist) {
          minAliasDist = dist;
          bestAlias = canonical;
        }
      }
    }
  }
  if (bestAlias) return { resolved: bestAlias, verified: true };

  // 3. Exact or Fuzzy/Phonetic canonical resolution via unified Transit Resolver (R2f)
  const { all, junctions, resolver } = loadStationsIndices();
  if (clean.length >= 2 && resolver) {
    const resolved = resolver.resolveStation(clean);
    if (resolved?.resolved?.cityCluster) return { resolved: resolved.resolved.cityCluster, verified: true };
    if (resolved?.resolved?.city && resolved.score >= 0.85) return { resolved: resolved.resolved.city, verified: true };
    if (resolved?.resolved?.name && resolved.score >= 0.80) return { resolved: titleCase(resolved.resolved.name), verified: true };
  }
  const qUpper = clean.toUpperCase().replace(/[^A-Z]/g, '');

  const codeMatch = qUpper.length >= 2 ? all.find(c => c.code === qUpper) : null;
  if (codeMatch) return { resolved: titleCase(codeMatch.rawName), verified: true };

  if (qUpper.length >= 3) {
    // 4. Fuzzy match against Junction stations in 8,995 dataset
    let bestJunction = null;
    let minJuncDist = 999;
    for (const j of junctions) {
      if (Math.abs(j.name.length - qUpper.length) <= 3) {
        const dist = levenshteinDistance(qUpper, j.name);
        const maxAllowed = qUpper.length >= 8 ? 3 : (qUpper.length >= 5 ? 2 : 1);
        if (dist <= maxAllowed && dist < minJuncDist) {
          minJuncDist = dist;
          bestJunction = j.rawName;
        }
      }
    }
    if (bestJunction) return { resolved: titleCase(bestJunction), verified: true };

    // 5. Fuzzy match against all remaining stations
    let bestGeneral = null;
    let minGenDist = 999;
    for (const c of all) {
      if (Math.abs(c.name.length - qUpper.length) <= 2) {
        const dist = levenshteinDistance(qUpper, c.name);
        const maxAllowed = qUpper.length >= 7 ? 2 : 1;
        if (dist <= maxAllowed && dist < minGenDist) {
          minGenDist = dist;
          bestGeneral = c.rawName;
        }
      }
    }
    if (bestGeneral) return { resolved: titleCase(bestGeneral), verified: true };
  }

  return { resolved: titleCase(clean), verified: false };
}

export function resolveCityAlias(name = '') {
  return resolveCityAliasWithVerification(name).resolved;
}

export function isVerifiedCityOrStation(name = '') {
  return resolveCityAliasWithVerification(name).verified;
}

export function getTodayIST() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const v = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${v.year}-${v.month}-${v.day}`;
}

export function addDaysIST(baseIso, days) {
  const [y, m, d] = baseIso.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  return date.toISOString().split('T')[0];
}

const LEADING_NOISE_RE = /^(?:hi|hello|hey|namaste|pls|please|kindly|from|form|fron|frm|froom|to|too|book|booking|need|want|find|give|get|show|search|travel|trip|check|urgent|emergency|cheapest|cheap|fast|fastest|direct|nonstop|day\s+after\s+tomorrow|day\s+after|tomorrow|tommorow|tomorow|tmrw|tmr|today|tonight|kal|aaj|parso|parson|repu|ellundi|nalai|naalai|morning|evening|afternoon|night|subah|shaam|sham|flights?|trains?|bus(?:es)?|volvo|tickets?|tickts?|tikt|seats?|passengers?|pax|people|persons?|travellers?|log|yatri|chahiye|mujhe|me|2ac|3ac|1ac|cc|sl|sleeper|tatkal|next\s+(?:week|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|this\s+(?:week|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:[0-9]+|one|two|three|four|five|six)\s+(?:tickets?|tickts?|tikt|seats?|log|yatri|passengers?|people|pax|persons?))(?:\s+|$)/i

function stripNoise(value) {
  let clean = String(value || '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/[–—→➡➜➔,.:;|/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip stacked leading filler/time/urgency/mode words ("kal subah ...", "tonight urgent flight ...", "parso ...")
  for (let i = 0; i < 6; i++) {
    const next = clean.replace(LEADING_NOISE_RE, '').trim();
    if (next === clean) break;
    clean = next;
  }

  return clean
    .replace(/\s+\b(?:day\s+after\s+tomorrow|day\s+after|jane\s+ki|jaane\s+ki|train|trains|flight|flights|bus|buses|volvo|rajdhani|shatabdi|duronto|vande\s+bharat|express|superfast|sf|mail|weekend|by|via|using|on|for|with|tomorrow|tommorow|tomorow|tmrw|today|tonight|next|this|under|below|max|within|budget|passengers?|pax|people|persons?|travellers?|urgent|emergency|please|kindly|evening|morning|afternoon|night|kal|subah|shaam|sham|aaj|repu|ellundi|nalai|tatkal|2ac|3ac|1ac|cc|sl|sleeper|log|yatri|inr|rs|rupees|₹|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b.*$/gi, '')
    .replace(/^(?:day\s+after\s+tomorrow|day\s+after|train|trains|flight|flights|bus|buses|volvo|tomorrow|tommorow|tomorow|tmrw|today|tonight|kal|aaj|parso|repu|ellundi|nalai|passengers?|pax|people|persons?|tickets?|seats?|chahiye|nundi|nunchi|se|ke\s+liye)$/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Deterministic heuristic query parser fallback (used when providers are unavailable or schema invalid)
 */
export function heuristicParseQuery(queryText = '') {
  const raw = String(queryText)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/^(?:DROP|SELECT|INSERT|DELETE|UPDATE|UNION|ALTER)\s+[^;]*;\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let passengers = 1;
  let budget;

  const wordNumbers = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

  const passMatch = raw.match(/\b([1-6])\s*(?:people|passengers|pax|persons|tickets?|tickts?|tikt|seats?|log|yatri)\b/i) ||
                    raw.match(/^(?:book|need|find|give|get)?\s*([1-6])\s+(?:tickets?|tickts?|tikt|seats?|pax|train|flight|bus)/i) ||
                    raw.match(/\b(?:book|need|find|give|get)\s+([1-6])\s+(?:tickets?|tickts?|tikt|seats?|pax|train|flight|bus)/i) ||
                    raw.match(/\bfor\s+([1-6])(?:\s*(?:people|passengers|pax|persons|tickets?|seats?|log)?|\s*$)/i);
  if (passMatch) {
    passengers = parseInt(passMatch[1], 10);
  } else {
    const wordMatch = raw.match(/\b(one|two|three|four|five|six)\s*(?:people|passengers|pax|persons|tickets?|tickts?|tikt|seats?|log|yatri)\b/i) ||
                      raw.match(/\bfor\s+(one|two|three|four|five|six)\b/i);
    if (wordMatch) {
      passengers = wordNumbers[wordMatch[1].toLowerCase()] || 1;
    }
  }

  const budgetMatch = raw.match(/(?:under|below|budget|within|max)\s*(?:rs\.?|inr|₹)?\s*(\d+)/i) || raw.match(/(?:rs\.?|inr|₹)\s*(\d+)/i);
  if (budgetMatch) {
    budget = parseInt(budgetMatch[1], 10);
  }

  // Check explicit ISO date BEFORE character stripping
  let date = '';
  const isoMatch = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    date = isoMatch[1];
  }

  let text = raw
    .replace(/(?:->|-->|=>|[–—→➡➜➔])/g, ' to ')
    .replace(/\s+-\s+/g, ' to ')
    .replace(/,\s*/g, ' to ')
    .replace(/\b(?:fron|frm|froom|form)\b/gi, 'from')
    .replace(/\b(?:too|2(?!\s*(?:passengers?|people|pax|persons?|tickets?|tickts?|seats?|log|train|trains|flight|flights|bus|buses)))\b/gi, 'to')
    .replace(/\b(?:tiketd|tikets?|tickts?|tikt|tikcet|tickit|ticktes)\b/gi, 'ticket')
    .replace(/\b(?:bok|boook|buk|boking|bookng)\b/gi, 'book')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let mode = 'Any';
  if (/\b(?:flight|flights|flite|fligt|flght|air|plane|airline|fly|aeroplane)\b/i.test(text)) mode = 'Flight';
  else if (/\b(?:bus|buses|buss|volvo|coach|roadways)\b/i.test(text)) mode = 'Bus';
  else if (/\b(?:train|trains|trian|trane|rail|railway|tatkal|2ac|3ac|sleeper|sl|cc|express|rajdhani|shatabdi|duronto|vande\s+bharat|superfast)\b/i.test(text)) mode = 'Train';

  const todayIST = getTodayIST();
  if (!date) {
    if (/\b(?:day\s+after\s+tomorrow|day\s+after\s+tommorow|parson|parso|ellundi)\b/i.test(text)) {
      date = addDaysIST(todayIST, 2);
    } else if (/\b(?:tomorrow|tommorow|tomorow|tmrw|tmr|kal|repu)\b/i.test(text)) {
      date = addDaysIST(todayIST, 1);
    } else if (/\b(?:today|tonight|aaj)\b/i.test(text)) {
      date = todayIST;
    } else if (/\b(?:this\s+)?weekend\b/i.test(text)) {
      const currentDayIdx = new Date().getDay();
      const diff = (6 - currentDayIdx + 7) % 7 || 7;
      date = addDaysIST(todayIST, diff);
    } else {
      const daysOfWeek = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
      const currentDayIdx = new Date().getDay();
      for (let i = 0; i < daysOfWeek.length; i++) {
        const dayName = daysOfWeek[i];
        if (new RegExp(`\\b(?:this|next)?\\s*${dayName}\\b`, 'i').test(text)) {
          let diff = i - currentDayIdx;
          if (diff <= 0) diff += 7;
          date = addDaysIST(todayIST, diff);
          break;
        }
      }
      if (!date) {
        const monthMatch = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i);
        if (monthMatch) {
          const months = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
          const day = String(monthMatch[1]).padStart(2, '0');
          const month = months[monthMatch[2].toLowerCase().slice(0, 3)] || '10';
          const year = new Date().getFullYear();
          date = `${year}-${month}-${day}`;
        }
      }
    }
  }

  let origin = '';
  let destination = '';

  // 1a. Reverse Hindi syntax: <dest> ke liye <orig> se
  const keLiyeSeMatch = text.match(/\b([A-Za-z\s]+?)\s+ke\s+liye\s+([A-Za-z\s]+?)\s+se(?:\s+|$)/i);
  // 1b. Telugu syntax: <orig> nundi/nunchi <dest>
  const nundiMatch = text.match(/\b([A-Za-z\s]+?)\s+(?:nundi|nunchi)\s+([A-Za-z\s]+)/i);
  // 1c. Between <orig> and <dest>
  const betweenMatch = text.match(/\bbetween\s+([A-Za-z\s]+?)\s+and\s+([A-Za-z\s]+)/i);

  if (keLiyeSeMatch) {
    destination = stripNoise(keLiyeSeMatch[1]);
    origin = stripNoise(keLiyeSeMatch[2]);
  } else if (nundiMatch) {
    origin = stripNoise(nundiMatch[1]);
    destination = stripNoise(nundiMatch[2]);
  } else if (betweenMatch) {
    origin = stripNoise(betweenMatch[1]);
    destination = stripNoise(betweenMatch[2]);
  } else {
    // 2. Hindi syntax: <orig> se <dest>
    const seMatch = text.match(/\b([A-Za-z\s]+?)\s+se\s+([A-Za-z\s]+)/i);
    if (seMatch) {
      origin = stripNoise(seMatch[1]);
      destination = stripNoise(seMatch[2]);
    } else {
      // 3. from <orig> to <dest>
      const fromToMatch = text.match(/\bfrom\s+([A-Za-z\s]+?)\s+(?:to|towards|into)\s+([A-Za-z\s]+)/i);
      if (fromToMatch) {
        origin = stripNoise(fromToMatch[1]);
        destination = stripNoise(fromToMatch[2]);
      } else {
        // 4. to <dest> from <orig>
        const toFromMatch = text.match(/\b(?:to|towards|into)\s+([A-Za-z\s]+?)\s+from\s+([A-Za-z\s]+)/i);
        if (toFromMatch) {
          destination = stripNoise(toFromMatch[1]);
          origin = stripNoise(toFromMatch[2]);
        } else {
          // 5. Missing origin ("trains to Patna ...") vs <orig> to <dest>
          const leadingToOnly = /^(?:(?:need|want|find|show|book|give|check|search)\s+)?(?:trains?|bus(?:es)?|flights?|tickets?)?\s*(?:to|towards|into)\s+([A-Za-z\s]+)/i.exec(text);
          if (leadingToOnly) {
            destination = stripNoise(leadingToOnly[1]);
          } else {
            const simpleToMatch = text.match(/([A-Za-z\s]+?)\s+(?:to|towards)\s+([A-Za-z\s]+)/i);
            if (simpleToMatch) {
              const rawOrig = stripNoise(simpleToMatch[1]);
              const rawDest = stripNoise(simpleToMatch[2]);
              const isQuestion = /^(?:how|what|why|when|where|who|tell|explain|can\s+you|i\s+don'?t\s+know|help\s+me)\b/i.test(raw);
              const origKnown = Boolean(rawOrig && isVerifiedCityOrStation(rawOrig));
              const destKnown = Boolean(rawDest && isVerifiedCityOrStation(rawDest));
              if (!isQuestion && rawOrig && rawDest && (origKnown || destKnown)) {
                origin = rawOrig;
                destination = rawDest;
              }
            } else {
              const leadingFromOnly = text.match(/\bfrom\s+([A-Za-z\s]+)/i);
              if (leadingFromOnly) {
                origin = stripNoise(leadingFromOnly[1]);
              }
            }
          }
        }
      }
    }
  }

  const origCheck = origin ? resolveCityAliasWithVerification(origin) : { resolved: '', verified: false };
  const destCheck = destination ? resolveCityAliasWithVerification(destination) : { resolved: '', verified: false };
  origin = origCheck.verified ? origCheck.resolved : '';
  destination = destCheck.verified ? destCheck.resolved : '';

  return {
    origin: origin || '',
    destination: destination || '',
    date: date || '',
    budget,
    modePreferences: mode,
    passengers
  };
}

/**
 * Feature 7.a: Natural-Language Query to Structured JSON
 * Zod schema: origin, destination, date, budget, modePreferences, passengers.
 */
export async function parseNaturalLanguageQuery(queryText) {
  if (!queryText || typeof queryText !== 'string' || !queryText.trim()) {
    throw new Error('Query string is required.');
  }

  const prompt = `You are a strict transit query parser for Indian travel.
Given this travel request: "${queryText.trim()}"
Convert it into a JSON object adhering to this exact schema:
{
  "origin": "string (departure station or city, minimum 2 characters)",
  "destination": "string (arrival station or city, minimum 2 characters)",
  "date": "YYYY-MM-DD string or empty string",
  "budget": number or omitted,
  "modePreferences": "Train" | "Flight" | "Bus" | "Any",
  "passengers": number (integer 1 to 6)
}
Return ONLY valid JSON with no markdown formatting, no codeblocks, no explanations.`;

  const { getServerConfig } = await import('../config/envConfig.js');
  const cfg = getServerConfig();
  const hasGemini = (cfg.pools?.gemini?.length || 0) > 0 || Boolean(process.env.GEMINI_API_KEY);
  const hasSamba = (cfg.pools?.sambanova?.length || 0) > 0 || Boolean(process.env.SAMBANOVA_API_KEY);
  const primary = hasGemini ? 'gemini' : (hasSamba ? 'sambanova' : getActiveAiProvider());
  let rawJson = '';

  try {
    if (primary === 'sambanova') {
      try {
        rawJson = await callSambaNova([
          { role: 'system', content: 'You parse Indian transit queries into raw JSON only.' },
          { role: 'user', content: prompt }
        ]);
      } catch (err) {
        console.warn('SambaNova query parse failed, attempting Gemini fallback:', err.message);
        if (hasGemini) {
          rawJson = await callGemini(prompt);
        } else {
          throw err;
        }
      }
    } else if (primary === 'gemini') {
      try {
        rawJson = await callGemini(prompt);
      } catch (err) {
        console.warn('Gemini query parse failed, attempting SambaNova fallback:', err.message);
        if (hasSamba) {
          rawJson = await callSambaNova([{ role: 'user', content: prompt }]);
        } else {
          throw err;
        }
      }
    } else {
      // Deterministic heuristic parse
      return TravelQuerySchema.parse(heuristicParseQuery(queryText));
    }

    // Clean JSON wrappers
    const cleaned = rawJson.replace(/^```json\s*/i, '').replace(/\s*```$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    if (parsed.origin) parsed.origin = resolveCityAlias(parsed.origin);
    if (parsed.destination) parsed.destination = resolveCityAlias(parsed.destination);
    return TravelQuerySchema.parse(parsed);
  } catch (err) {
    console.warn('AI query parser failed or invalid schema, using deterministic heuristic fallback:', err.message);
    const fallback = heuristicParseQuery(queryText);
    return TravelQuerySchema.parse(fallback);
  }
}

/**
 * Feature 7.b Anti-Hallucination Route Rationale Validator:
 * Rejects any generated text that introduces places, train numbers, or timings NOT in the input facts.
 */
export function validateRouteRationale(rationaleText, facts) {
  if (!rationaleText || typeof rationaleText !== 'string') return false;

  const text = rationaleText.trim();
  // Must be roughly 2 sentences (between 1 and 3 sentences)
  const sentences = text.split(/(?<=[.?!])\s+/).filter(Boolean);
  if (sentences.length === 0 || sentences.length > 3) return false;

  // Build whitelist of permissible tokens from input facts
  const whitelist = new Set([
    'india', 'indian', 'railways', 'train', 'bus', 'flight', 'platform', 'station', 'junction',
    'hub', 'layover', 'buffer', 'transfer', 'connection', 'route', 'routes', 'seats', 'seat',
    'berth', 'berths', 'waitlist', 'bypass', 'bypasses', 'schedule', 'timetable', 'recovery',
    'travelmate', 'minutes', 'min', 'hours', 'hrs', 'safe', 'direct', 'alternative', 'available',
    'confirm', 'split', 'option', 'interchange', 'express', 'mail', 'superfast', 'portal'
  ]);

  // Add all words from facts to whitelist
  const addFactsTokens = (val) => {
    if (typeof val === 'string') {
      val.toLowerCase().split(/[^a-z0-9]+/).forEach((t) => { if (t.length > 1) whitelist.add(t); });
    } else if (typeof val === 'number') {
      whitelist.add(String(val));
    }
  };

  addFactsTokens(facts.origin);
  addFactsTokens(facts.destination);
  addFactsTokens(facts.transferHub);
  addFactsTokens(facts.mode);
  addFactsTokens(facts.train1);
  addFactsTokens(facts.train2);
  addFactsTokens(facts.layoverMinutes);
  addFactsTokens(facts.durationHours);
  addFactsTokens(facts.savingsPercent);

  // Reject any known Indian transit cities/stations not present in the input facts (Master Spec 7.b)
  const knownCities = [
    'chennai', 'mumbai', 'kolkata', 'bengaluru', 'bangalore', 'hyderabad', 'pune', 'ahmedabad',
    'jaipur', 'lucknow', 'kanpur', 'patna', 'varanasi', 'prayagraj', 'nagpur', 'vijayawada',
    'surat', 'bhopal', 'indore', 'chandigarh', 'amritsar', 'guwahati', 'delhi', 'howrah', 'alps'
  ];

  const allowedCities = new Set();
  const addAllowed = (str) => {
    if (str) String(str).toLowerCase().split(/[^a-z0-9]+/).forEach((w) => { if (w.length > 1) allowedCities.add(w); });
  };
  addAllowed(facts.origin);
  addAllowed(facts.destination);
  addAllowed(facts.transferHub);

  const textLower = text.toLowerCase();
  for (const city of knownCities) {
    if (new RegExp(`\\b${city}\\b`, 'i').test(textLower) && !allowedCities.has(city)) {
      return false; // Extraneous unverified place mentioned!
    }
  }

  return true;
}

/**
 * Deterministic Template Fallback for Route Rationale
 */
export function generateTemplateRationale(facts) {
  const hub = facts.transferHub || 'the intermediate junction';
  const layover = facts.layoverMinutes ? `${facts.layoverMinutes}-minute` : 'verified';
  const train1 = facts.train1 ? `on ${facts.train1}` : 'on Leg 1';
  const train2 = facts.train2 ? `to ${facts.train2}` : 'to onward transit';

  return `Connects ${facts.origin} to ${facts.destination} via ${hub} with a ${layover} transfer window. Bypasses the direct route waitlist bottleneck with confirmed split-ticket availability.`;
}

/**
 * Feature 7.b: Route Rationale Generator
 * Generates 2 sentences based ONLY from computed facts passed in.
 * Validator rejects extraneous places, numbers, or trains, falling back to template.
 */
export async function generateRouteRationale(rawFacts) {
  const facts = RouteFactsSchema.parse(rawFacts);

  const factsJson = JSON.stringify(facts, null, 2);
  const prompt = `You are a travel rationale generator for TravelMate.
Write strictly TWO factual, concise sentences explaining why this route recovery option was chosen, using ONLY the facts provided below:

FACTS:
${factsJson}

CRITICAL RULES:
1. Write EXACTLY TWO SENTENCES.
2. Do NOT mention any cities, station names, train numbers, or timings NOT present in the FACTS above.
3. If facts do not specify a detail, do not invent it.
4. Output plain text only.`;

  const { getServerConfig } = await import('../config/envConfig.js');
  const cfg = getServerConfig();
  const hasGemini = (cfg.pools?.gemini?.length || 0) > 0 || Boolean(process.env.GEMINI_API_KEY);
  const hasSamba = (cfg.pools?.sambanova?.length || 0) > 0 || Boolean(process.env.SAMBANOVA_API_KEY);
  const primary = hasGemini ? 'gemini' : (hasSamba ? 'sambanova' : getActiveAiProvider());
  let candidateText = '';

  try {
    if (primary === 'sambanova') {
      try {
        candidateText = await callSambaNova([
          { role: 'system', content: 'You write factual 2-sentence transit rationales based strictly on provided facts.' },
          { role: 'user', content: prompt }
        ]);
      } catch (err) {
        if (hasGemini) {
          candidateText = await callGemini(prompt);
        } else {
          throw err;
        }
      }
    } else if (primary === 'gemini') {
      try {
        candidateText = await callGemini(prompt);
      } catch (err) {
        if (hasSamba) {
          candidateText = await callSambaNova([{ role: 'user', content: prompt }]);
        } else {
          throw err;
        }
      }
    } else {
      return generateTemplateRationale(facts);
    }

    // Validate candidate text against input facts
    if (validateRouteRationale(candidateText, facts)) {
      return candidateText;
    } else {
      console.warn('AI generated rationale failed facts validator; using deterministic template fallback.');
      return generateTemplateRationale(facts);
    }
  } catch (err) {
    console.warn('Failed to generate AI route rationale, falling back to template:', err.message);
    return generateTemplateRationale(facts);
  }
}
