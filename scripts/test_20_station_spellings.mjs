import fs from 'node:fs';

const stations = JSON.parse(fs.readFileSync('shared/data/stations.json', 'utf8'));

// Canonical and common aliases for major Indian stations & cities
const CITY_ALIASES = {
  // Warangal / Kazipet
  warangal: 'Warangal',
  warangall: 'Warangal',
  warngal: 'Warangal',
  kazipet: 'Kazipet',
  wl: 'Warangal',
  kzj: 'Kazipet',

  // Rajahmundry / Rajamahendravaram
  rajahmundry: 'Rajahmundry',
  rajamundry: 'Rajahmundry',
  rajjumdry: 'Rajahmundry',
  rajamahendravaram: 'Rajahmundry',
  rjy: 'Rajahmundry',

  // Vijayawada
  vijayawada: 'Vijayawada',
  vijaywada: 'Vijayawada',
  vijayawqad: 'Vijayawada',
  bezawada: 'Vijayawada',
  bza: 'Vijayawada',

  // Hyderabad / Secunderabad
  hyderabad: 'Hyderabad',
  hydrabad: 'Hyderabad',
  hyderabd: 'Hyderabad',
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

  // Thiruvananthapuram / Trivandrum
  thiruvananthapuram: 'Thiruvananthapuram',
  trivandrum: 'Thiruvananthapuram',
  trivandrm: 'Thiruvananthapuram',
  tvm: 'Thiruvananthapuram',
  tvc: 'Thiruvananthapuram',

  // Chennai / Madras
  chennai: 'Chennai',
  chenai: 'Chennai',
  cennai: 'Chennai',
  madras: 'Chennai',
  mas: 'Chennai',
  ms: 'Chennai',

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
  bombay: 'Mumbai',
  cstm: 'Mumbai',
  csmt: 'Mumbai',
  mmct: 'Mumbai',
  bom: 'Mumbai',

  // Delhi
  delhi: 'Delhi',
  dilli: 'Delhi',
  ndls: 'Delhi',
  dli: 'Delhi',
  nzm: 'Delhi',
  del: 'Delhi',

  // Pune
  pune: 'Pune',
  poona: 'Pune',
  pnq: 'Pune',

  // Ahmedabad
  ahmedabad: 'Ahmedabad',
  amdavad: 'Ahmedabad',
  adi: 'Ahmedabad',

  // Jaipur
  jaipur: 'Jaipur',
  jp: 'Jaipur',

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

  // Ayodhya
  ayodhya: 'Ayodhya',
  ayodya: 'Ayodhya',
  ayc: 'Ayodhya',

  // Gorakhpur
  gorakhpur: 'Gorakhpur',
  gorkhpur: 'Gorakhpur',
  gkp: 'Gorakhpur',

  // Patna
  patna: 'Patna',
  pnbe: 'Patna',

  // Ranchi
  ranchi: 'Ranchi',
  ranchy: 'Ranchi',
  rnc: 'Ranchi',

  // Bhubaneswar
  bhubaneswar: 'Bhubaneswar',
  bhubneshwar: 'Bhubaneswar',
  bbsr: 'Bhubaneswar',
  bbs: 'Bhubaneswar',

  // Guwahati
  guwahati: 'Guwahati',
  guwahaty: 'Guwahati',
  ghy: 'Guwahati',

  // Visakhapatnam
  visakhapatnam: 'Visakhapatnam',
  visakapatnam: 'Visakhapatnam',
  vizag: 'Visakhapatnam',
  vskp: 'Visakhapatnam',

  // Tirupati
  tirupati: 'Tirupati',
  tirupaty: 'Tirupati',
  tpty: 'Tirupati',

  // Coimbatore
  coimbatore: 'Coimbatore',
  coimbator: 'Coimbatore',
  cbe: 'Coimbatore',

  // Madurai
  madurai: 'Madurai',
  maduray: 'Madurai',
  mdu: 'Madurai',

  // Kochi
  kochi: 'Kochi',
  cochin: 'Kochi',
  ernakulam: 'Kochi',
  ers: 'Kochi',

  // Kozhikode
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
  r: 'Raipur',

  // Bilaspur
  bilaspur: 'Bilaspur',
  bsp: 'Bilaspur'
};

function levenshtein(a, b) {
  const al = a.length, bl = b.length;
  if (!al) return bl;
  if (!bl) return al;
  const matrix = [];
  for (let i = 0; i <= al; i++) matrix[i] = [i];
  for (let j = 0; j <= bl; j++) matrix[0][j] = j;
  for (let i = 1; i <= al; i++) {
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(matrix[i - 1][j] + 1, matrix[i][j - 1] + 1, matrix[i - 1][j - 1] + cost);
    }
  }
  return matrix[al][bl];
}

// Prepare junction priority list from stations dataset
const junctionCandidates = stations.filter(s => s.isJunction).map(s => ({
  name: s.name.toUpperCase().replace(/[^A-Z]/g, ''),
  rawName: s.name,
  code: s.code.toUpperCase()
}));

const allCandidates = stations.map(s => ({
  name: s.name.toUpperCase().replace(/[^A-Z]/g, ''),
  rawName: s.name,
  code: s.code.toUpperCase()
})).filter(s => s.name.length >= 3);

export function titleCase(value = '') {
  return String(value)
    .trim()
    .split(/\s+/)
    .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ');
}

export function resolveStation(query) {
  let clean = String(query || '').trim().toLowerCase();
  clean = clean.replace(/^(?:from|form|fron|frm|froom|to|too|by|for|in|tickets?\s*(?:from|form|fron|frm)?)\s+/i, '').trim();
  if (!clean) return '';

  // 1. Exact match in CITY_ALIASES
  if (CITY_ALIASES[clean]) return CITY_ALIASES[clean];

  // 2. Fuzzy match in CITY_ALIASES (priority over rural stations)
  let bestAlias = null;
  let minAliasDist = 999;
  for (const [alias, canonical] of Object.entries(CITY_ALIASES)) {
    if (Math.abs(alias.length - clean.length) <= 3) {
      const dist = levenshtein(clean, alias);
      const maxAllowed = clean.length >= 8 ? 3 : (clean.length >= 5 ? 2 : 1);
      if (dist <= maxAllowed && dist < minAliasDist) {
        minAliasDist = dist;
        bestAlias = canonical;
      }
    }
  }
  if (bestAlias) return bestAlias;

  // 3. Exact Code or Junction match in 8,995 dataset
  const qUpper = clean.toUpperCase().replace(/[^A-Z]/g, '');
  const codeMatch = allCandidates.find(c => c.code === qUpper);
  if (codeMatch) return titleCase(codeMatch.rawName);

  // 4. Fuzzy match against Junction stations
  let bestJunction = null;
  let minJuncDist = 999;
  for (const j of junctionCandidates) {
    if (Math.abs(j.name.length - qUpper.length) <= 3) {
      const dist = levenshtein(qUpper, j.name);
      const maxAllowed = qUpper.length >= 8 ? 3 : (qUpper.length >= 5 ? 2 : 1);
      if (dist <= maxAllowed && dist < minJuncDist) {
        minJuncDist = dist;
        bestJunction = j.rawName;
      }
    }
  }
  if (bestJunction) return titleCase(bestJunction);

  // 5. Fuzzy match against all remaining stations
  let bestGeneral = null;
  let minGenDist = 999;
  for (const c of allCandidates) {
    if (Math.abs(c.name.length - qUpper.length) <= 2) {
      const dist = levenshtein(qUpper, c.name);
      const maxAllowed = qUpper.length >= 7 ? 2 : 1;
      if (dist <= maxAllowed && dist < minGenDist) {
        minGenDist = dist;
        bestGeneral = c.rawName;
      }
    }
  }
  if (bestGeneral) return titleCase(bestGeneral);

  return titleCase(clean);
}

const tests = [
  ['warangall', 'Warangal'],
  ['rajjumdry', 'Rajahmundry'],
  ['vijayawqad', 'Vijayawada'],
  ['hydrabad', 'Hyderabad'],
  ['trivandrm', 'Thiruvananthapuram'],
  ['bangalor', 'Bengaluru'],
  ['kolktta', 'Kolkata'],
  ['chenai', 'Chennai'],
  ['amritser', 'Amritsar'],
  ['coimbator', 'Coimbatore'],
  ['maduray', 'Madurai'],
  ['tirupaty', 'Tirupati'],
  ['luknow', 'Lucknow'],
  ['kanpore', 'Kanpur'],
  ['gorkhpur', 'Gorakhpur'],
  ['nagpore', 'Nagpur'],
  ['suratt', 'Surat'],
  ['vadodra', 'Vadodara'],
  ['bhubneshwar', 'Bhubaneswar'],
  ['ranchy', 'Ranchi'],
  // 15 additional regional variants & colloquial names
  ['kazipett', 'Kazipet'],
  ['secundrabad', 'Hyderabad'],
  ['dilli', 'Delhi'],
  ['mumbay', 'Mumbai'],
  ['poona', 'Pune'],
  ['amdavad', 'Ahmedabad'],
  ['vizag', 'Visakhapatnam'],
  ['banaras', 'Varanasi'],
  ['calicut', 'Kozhikode'],
  ['guwahaty', 'Guwahati'],
  ['jabalpore', 'Jabalpur'],
  ['gwaliar', 'Gwalior'],
  ['indor', 'Indore'],
  ['raipure', 'Raipur'],
  ['bilaspure', 'Bilaspur']
];

let passCount = 0;
tests.forEach(([input, expected]) => {
  const actual = resolveStation(input);
  const ok = actual === expected;
  if (ok) passCount++;
  console.log(`${input.padEnd(14)} -> ${actual.padEnd(20)} [${ok ? 'OK' : 'FAIL, expected ' + expected}]`);
});
console.log(`\nScore: ${passCount} / ${tests.length}`);
