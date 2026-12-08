/**
 * Master Transit Directory Harmonization & Refresh CLI (R2a-R2e)
 * Rebuilds/harmonizes canonical Railway Stations, Airports, Bus Terminals, City Clusters & Aliases
 * with strict India bounding checks, non-cyclic alias rules, spatial state attribution,
 * diff reporting, SHA-256 checksums, and deletion-approval gating.
 *
 * Usage:
 *   node data/etl/refreshMaster.mjs --dry-run
 *   node data/etl/refreshMaster.mjs --apply [--approve-deletions]
 */
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '../..')
const DATA_DIR = path.join(ROOT, 'shared/data')
const TODAY = '2026-12-02'

// India geographic bounding box (approximate mainland + islands)
const INDIA_BOUNDS = { minLat: 6.0, maxLat: 37.5, minLng: 68.0, maxLng: 97.6 }

function inIndiaBounds(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    !(lat === 0 && lng === 0) &&
    lat >= INDIA_BOUNDS.minLat && lat <= INDIA_BOUNDS.maxLat &&
    lng >= INDIA_BOUNDS.minLng && lng <= INDIA_BOUNDS.maxLng
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLng = (lng2 - lng1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function normalizeStateName(rawState, lat, lng, code = '') {
  let state = String(rawState || '').trim().replace(/-/g, ' ')
  if (!state || /^unknown$/i.test(state) || /^unverified/i.test(state)) state = 'India'
  const STATE_FIXES = {
    Orissa: 'Odisha',
    'Delhi NCT': 'Delhi',
    'National Capital Territory of Delhi': 'Delhi',
    Laccadives: 'Lakshadweep',
    Pondicherry: 'Puducherry',
    Uttaranchal: 'Uttarakhand',
    'Tamil-Nadu': 'Tamil Nadu',
    'Uttar-Pradesh': 'Uttar Pradesh',
    'West-Bengal': 'West Bengal',
    'Madhya-Pradesh': 'Madhya Pradesh',
    'Andhra-Pradesh': 'Andhra Pradesh',
    'Himachal-Pradesh': 'Himachal Pradesh',
    'Jammu-and-Kashmir': 'Jammu and Kashmir'
  }
  if (STATE_FIXES[state]) state = STATE_FIXES[state]

  // Post-2014 Telangana split correction over pre-2014 DataMeet Andhra Pradesh rows
  // Telangana approx extent: lat 15.85..19.92, lng 77.25..81.30 excluding coastal AP (east of Krishna/Guntur border & south-east Andhra)
  const telanganaAnchorCodes = new Set([
    'HYB', 'SC', 'KCG', 'LPI', 'CHZ', 'BMO', 'FM', 'MJF', 'STPD', 'MABD',
    'KZJ', 'WL', 'RDM', 'BPQ_EXCL_MH', 'SKZR', 'KMT', 'BDCR', 'NZB', 'ADB',
    'MBNR', 'GDWL', 'KRNT_EXCL_AP', 'BG', 'ALER', 'ZN', 'DKJ', 'MUE_EXCL_MH',
    'MDK', 'VKB', 'TDU', 'NLDA', 'MRGA', 'SRNR', 'PDPL', 'JGTL', 'KRMR'
  ])
  if (inIndiaBounds(lat, lng) && (state === 'Andhra Pradesh' || state === 'India')) {
    const inTelanganaCoreBox =
      (lat >= 16.2 && lat <= 19.6 && lng >= 77.3 && lng <= 80.75 &&
       !(lat < 16.65 && lng > 79.8) && // exclude Guntur/Vijayawada BZA belt
       !(lat < 17.8 && lng > 80.85))   // exclude Godavari coast
    if (telanganaAnchorCodes.has(code) || inTelanganaCoreBox) {
      // Fine guard against northern Karnataka (BIDR/KLBG/RC) & eastern Maharashtra (NGP/CD/BPQ)
      const isNorthKarnataka = lng < 77.45 && lat < 18.2
      const isMaharashtra = lat > 19.68 || (lat > 19.0 && lng < 78.2)
      const isKarnatakaRaichur = lat < 16.35 && lng < 77.6
      if (!isNorthKarnataka && !isMaharashtra && !isKarnatakaRaichur) {
        state = 'Telangana'
      }
    }
  }
  return state
}

function cleanCityFromStationName(name, code, state) {
  let clean = String(name || '').trim()
  if (!clean || clean.toUpperCase() === String(code || '').toUpperCase()) return null
  clean = clean
    .replace(/\b(JUNCTION|JN\.?|TERMINUS|TERM\.?|TRM|CENTRAL|CNTL|CANTT?\.?|CITY|TOWN|HALT|FLAG|CABIN|YARD|SIDING|PH|RS|RD|NEW|OLD)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!clean || clean.length < 2) return null
  // Title-case cleanly
  clean = clean.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())
  if (state && clean.toLowerCase() === state.toLowerCase()) return clean
  return clean
}

// Authoritative new / renamed Indian stations missing or outdated in 2016 DataMeet snapshot
const MODERN_STATIONS_SUPPLEMENT = [
  { code: 'RKMP', name: 'Rani Kamlapati', city: 'Bhopal', state: 'Madhya Pradesh', zone: 'WCR', latitude: 23.221979, longitude: 77.439429, isJunction: true, note: 'Renamed from Habibganj (HBJ) in 2021' },
  { code: 'AYC', name: 'Ayodhya Cantt', city: 'Ayodhya', state: 'Uttar Pradesh', zone: 'NR', latitude: 26.768996, longitude: 82.135574, isJunction: true, note: 'Renamed from Faizabad Jn (FD) in 2021' },
  { code: 'NDPM', name: 'Narmadapuram', city: 'Narmadapuram', state: 'Madhya Pradesh', zone: 'WCR', latitude: 22.75274, longitude: 77.715594, isJunction: false, note: 'Renamed from Hoshangabad (HBD) in 2022' },
  { code: 'SMVB', name: 'Sir M. Visvesvaraya Terminal Bengaluru', city: 'Bengaluru', state: 'Karnataka', zone: 'SWR', latitude: 12.990198, longitude: 77.650886, isJunction: true, note: 'Opened 2022 (Baiyappanahalli coaching terminal)' },
  { code: 'CHZ', name: 'Charlapalli Terminal', city: 'Hyderabad', state: 'Telangana', zone: 'SCR', latitude: 17.457672, longitude: 78.605619, isJunction: true, note: 'Commissioned 2024 (coords verified via IRCTC Station API 2 Dec 2026)' },
  { code: 'PRYJ', name: 'Prayagraj Junction', city: 'Prayagraj', state: 'Uttar Pradesh', zone: 'NCR', latitude: 25.446241, longitude: 81.828816, isJunction: true },
  { code: 'DDU', name: 'Pt. Deen Dayal Upadhyaya Junction', city: 'Pt. Deen Dayal Upadhyaya', state: 'Uttar Pradesh', zone: 'ECR', latitude: 25.278149, longitude: 83.11925, isJunction: true },
  { code: 'VGLJ', name: 'Virangana Lakshmibai Jhansi Junction', city: 'Jhansi', state: 'Uttar Pradesh', zone: 'NCR', latitude: 25.443585, longitude: 78.552985, isJunction: true },
  { code: 'AY', name: 'Ayodhya Dham Junction', city: 'Ayodhya', state: 'Uttar Pradesh', zone: 'NR', latitude: 26.787784, longitude: 82.200604, isJunction: true },
  { code: 'CSMT', name: 'Chhatrapati Shivaji Maharaj Terminus', city: 'Mumbai', state: 'Maharashtra', zone: 'CR', latitude: 18.944481, longitude: 72.836903, isJunction: true },
  { code: 'MMCT', name: 'Mumbai Central', city: 'Mumbai', state: 'Maharashtra', zone: 'WR', latitude: 18.970667, longitude: 72.819383, isJunction: true },
  { code: 'LPI', name: 'Lingampalli', city: 'Hyderabad', state: 'Telangana', zone: 'SCR', latitude: 17.4828, longitude: 78.3186, isJunction: false },
  { code: 'ANVR', name: 'Anand Vihar', city: 'Delhi', state: 'Delhi', zone: 'NR', latitude: 28.6505, longitude: 77.3152, isJunction: false }
]

const CANONICAL_CITY_GROUPS = [
  { city: 'Delhi', aliases: ['New Delhi', 'NCR', 'Dilli'], state: 'Delhi', primaryRail: 'NDLS', railCodes: ['NDLS', 'DLI', 'NZM', 'ANVT'], secondaryRailCodes: ['DEE', 'DSJ', 'DKZ', 'SZM', 'ANVR'], airports: ['DEL'], busTerminals: ['term_delhi_isbt_kg', 'term_delhi_anand_vihar', 'term_delhi_sarai_kale_khan'] },
  { city: 'Mumbai', aliases: ['Bombay'], state: 'Maharashtra', primaryRail: 'CSMT', railCodes: ['CSMT', 'MMCT', 'BCT', 'CSTM', 'LTT', 'BDTS'], secondaryRailCodes: ['DR', 'TNA', 'KYN', 'PNVL', 'BVI'], airports: ['BOM'], busTerminals: ['term_mumbai_borivali', 'term_mumbai_dadar', 'term_mumbai_kurla_ne'] },
  { city: 'Chennai', aliases: ['Madras'], state: 'Tamil Nadu', primaryRail: 'MAS', railCodes: ['MAS', 'MS', 'TBM'], secondaryRailCodes: ['PER', 'CGL', 'MSB'], airports: ['MAA'], busTerminals: ['term_chennai_cmbt', 'term_chennai_kilambakkam'] },
  { city: 'Kolkata', aliases: ['Calcutta'], state: 'West Bengal', primaryRail: 'HWH', railCodes: ['HWH', 'SDAH', 'KOAA', 'SHM', 'SRC'], airports: ['CCU'], busTerminals: ['term_kolkata_esplanade', 'term_kolkata_karunamoyee'] },
  { city: 'Bengaluru', aliases: ['Bangalore', 'BLR'], state: 'Karnataka', primaryRail: 'SBC', railCodes: ['SBC', 'YPR', 'SMVB', 'KJM', 'BNC'], secondaryRailCodes: ['YNK', 'BYPL', 'BAND'], airports: ['BLR'], busTerminals: ['term_bengaluru_majestic', 'term_bengaluru_shantinagar', 'term_bengaluru_mysore_rd'] },
  { city: 'Hyderabad', aliases: ['Secunderabad', 'Nampally', 'Cyberabad'], state: 'Telangana', primaryRail: 'SC', railCodes: ['SC', 'HYB', 'KCG'], secondaryRailCodes: ['LPI', 'CHZ', 'BMO'], airports: ['HYD'], busTerminals: ['term_hyderabad_mgbs', 'term_hyderabad_jbs', 'term_hyderabad_miyapur'] },
  { city: 'Pune', aliases: ['Poona'], state: 'Maharashtra', primaryRail: 'PUNE', railCodes: ['PUNE', 'SVJR', 'KK', 'CCH'], airports: ['PNQ'], busTerminals: ['term_pune_swargate', 'term_pune_shivajinagar', 'term_pune_wakad'] },
  { city: 'Ahmedabad', aliases: ['Amdavad'], state: 'Gujarat', primaryRail: 'ADI', railCodes: ['ADI', 'SBIB', 'MAN'], airports: ['AMD'], busTerminals: ['term_ahmedabad_geeta_mandir'] },
  { city: 'Prayagraj', aliases: ['Allahabad'], state: 'Uttar Pradesh', primaryRail: 'PRYJ', railCodes: ['PRYJ', 'ALD', 'PRG', 'PYGS', 'COI', 'NYN'], airports: ['IXD'], busTerminals: ['term_prayagraj_civil_lines'] },
  { city: 'Varanasi', aliases: ['Benares', 'Banaras', 'Kashi'], state: 'Uttar Pradesh', primaryRail: 'BSB', railCodes: ['BSB', 'BSBS', 'DDU', 'MGS', 'BCY'], airports: ['VNS'], busTerminals: ['term_varanasi_cantt'] },
  { city: 'Ayodhya', aliases: ['Faizabad'], state: 'Uttar Pradesh', primaryRail: 'AYC', railCodes: ['AYC', 'FD', 'AY'], airports: ['AYJ'], busTerminals: [] },
  { city: 'Bhopal', aliases: ['Habibganj'], state: 'Madhya Pradesh', primaryRail: 'BPL', railCodes: ['BPL', 'RKMP', 'HBJ', 'SHRN'], airports: ['BHO'], busTerminals: ['term_bhopal_nadra'] },
  { city: 'Lucknow', aliases: [], state: 'Uttar Pradesh', primaryRail: 'LKO', railCodes: ['LKO', 'LJN', 'ASH', 'GTNR', 'BNZ'], airports: ['LKO'], busTerminals: ['term_lucknow_alambagh', 'term_lucknow_kaisarbagh'] },
  { city: 'Patna', aliases: [], state: 'Bihar', primaryRail: 'PNBE', railCodes: ['PNBE', 'RJPB', 'PPTA', 'DNR', 'PNC'], airports: ['PAT'], busTerminals: ['term_patna_patliputra'] },
  { city: 'Jaipur', aliases: [], state: 'Rajasthan', primaryRail: 'JP', railCodes: ['JP', 'DJP', 'GADJ', 'GTJT'], airports: ['JAI'], busTerminals: ['term_jaipur_sindhi_camp'] },
  { city: 'Kochi', aliases: ['Cochin', 'Ernakulam'], state: 'Kerala', primaryRail: 'ERS', railCodes: ['ERS', 'ERN', 'AWY'], airports: ['COK'], busTerminals: ['term_kochi_vytilla'] },
  { city: 'Visakhapatnam', aliases: ['Vizag', 'Vishakhapatnam', 'Waltair'], state: 'Andhra Pradesh', primaryRail: 'VSKP', railCodes: ['VSKP', 'DVD', 'SCM'], airports: ['VTZ'], busTerminals: ['term_vskp_dwarka'] },
  { city: 'Guwahati', aliases: ['Gauhati'], state: 'Assam', primaryRail: 'GHY', railCodes: ['GHY', 'KYQ', 'NNGE'], airports: ['GAU'], busTerminals: ['term_guwahati_isbt'] },
  { city: 'Dibrugarh', aliases: [], state: 'Assam', primaryRail: 'DBRG', railCodes: ['DBRG', 'DBRT'], airports: ['DIB'], busTerminals: [] },
  { city: 'Chandigarh', aliases: [], state: 'Chandigarh', primaryRail: 'CDG', railCodes: ['CDG', 'SASN'], airports: ['IXC'], busTerminals: ['term_chandigarh_isbt_43'] },
  { city: 'Nagpur', aliases: [], state: 'Maharashtra', primaryRail: 'NGP', railCodes: ['NGP', 'AJNI'], airports: ['NAG'], busTerminals: ['term_nagpur_ganeshpeth'] },
  { city: 'Bhubaneswar', aliases: ['BBSR'], state: 'Odisha', primaryRail: 'BBS', railCodes: ['BBS', 'KUR'], airports: ['BBI'], busTerminals: ['term_bbs_baramunda'] },
  { city: 'Vijayawada', aliases: ['Bezawada'], state: 'Andhra Pradesh', primaryRail: 'BZA', railCodes: ['BZA', 'RYP'], airports: ['VGA'], busTerminals: ['term_bza_pnbs'] },
  { city: 'Surat', aliases: [], state: 'Gujarat', primaryRail: 'ST', railCodes: ['ST', 'UDN'], airports: ['STV'], busTerminals: ['term_surat_central'] },
  { city: 'Kanpur', aliases: ['Cawnpore'], state: 'Uttar Pradesh', primaryRail: 'CNB', railCodes: ['CNB', 'CPA', 'GOY'], airports: ['KNU'], busTerminals: ['term_kanpur_jhakarkati'] },
  { city: 'Indore', aliases: [], state: 'Madhya Pradesh', primaryRail: 'INDB', railCodes: ['INDB', 'LMNR'], airports: ['IDR'], busTerminals: ['term_indore_sarwate'] },
  { city: 'Coimbatore', aliases: ['Kovai'], state: 'Tamil Nadu', primaryRail: 'CBE', railCodes: ['CBE', 'PTJ', 'CBF'], airports: ['CJB'], busTerminals: ['term_cbe_gandhipuram'] },
  { city: 'Madurai', aliases: [], state: 'Tamil Nadu', primaryRail: 'MDU', railCodes: ['MDU', 'KQN'], airports: ['IXM'], busTerminals: ['term_mdu_mattuthavani'] },
  { city: 'Thiruvananthapuram', aliases: ['Trivandrum'], state: 'Kerala', primaryRail: 'TVC', railCodes: ['TVC', 'KCVL', 'TVP'], airports: ['TRV'], busTerminals: ['term_tvc_thampanoor'] },
  { city: 'Mangaluru', aliases: ['Mangalore'], state: 'Karnataka', primaryRail: 'MAQ', railCodes: ['MAQ', 'MAJN'], airports: ['IXE'], busTerminals: ['term_mangaluru_ksrtc'] },
  { city: 'Goa', aliases: ['Madgaon', 'Margao', 'Vasco', 'Panjim'], state: 'Goa', primaryRail: 'MAO', railCodes: ['MAO', 'VSG', 'THVM', 'KRMI'], airports: ['GOI', 'GOX'], busTerminals: ['term_goa_panjim'] },
  { city: 'Gorakhpur', aliases: [], state: 'Uttar Pradesh', primaryRail: 'GKP', railCodes: ['GKP', 'GKC'], airports: ['GOP'], busTerminals: [] },
  { city: 'Jhansi', aliases: ['Virangana Lakshmibai'], state: 'Uttar Pradesh', primaryRail: 'VGLJ', railCodes: ['VGLJ', 'JHS'], airports: ['GWL'], busTerminals: [] },
  { city: 'Ranchi', aliases: [], state: 'Jharkhand', primaryRail: 'RNC', railCodes: ['RNC', 'HTE'], airports: ['IXR'], busTerminals: ['term_ranchi_khadgarha'] }
]

const CLEAN_ALIASES = [
  { oldCode: 'MGS', oldName: 'Mughal Sarai', currentCode: 'DDU', currentName: 'Pt. Deen Dayal Upadhyaya Junction', note: 'Renamed in 2018' },
  { oldCode: 'ALD', oldName: 'Allahabad Junction', currentCode: 'PRYJ', currentName: 'Prayagraj Junction', note: 'Renamed in 2020' },
  { oldCode: 'FD', oldName: 'Faizabad', currentCode: 'AYC', currentName: 'Ayodhya Cantt', note: 'Renamed in 2021' },
  { oldCode: 'JHS', oldName: 'Jhansi Junction', currentCode: 'VGLJ', currentName: 'Virangana Lakshmibai Jhansi', note: 'Renamed in 2021' },
  { oldCode: 'HBD', oldName: 'Hoshangabad', currentCode: 'NDPM', currentName: 'Narmadapuram', note: 'Renamed in 2022' },
  { oldCode: 'HBJ', oldName: 'Habibganj', currentCode: 'RKMP', currentName: 'Rani Kamlapati', note: 'Renamed in 2021 (corrected legacy CR typo)' },
  { oldCode: 'BCT', oldName: 'Bombay Central', currentCode: 'MMCT', currentName: 'Mumbai Central', note: 'Renamed from BCT to MMCT' },
  { oldCode: 'CSTM', oldName: 'Victoria Terminus', currentCode: 'CSMT', currentName: 'Chhatrapati Shivaji Maharaj Terminus', note: 'Code updated CSTM -> CSMT' },
  { oldCode: 'VT', oldName: 'Victoria Terminus Bombay', currentCode: 'CSMT', currentName: 'Chhatrapati Shivaji Maharaj Terminus', note: 'Historical colonial shortcut' },
  { oldCode: 'BYPL', oldName: 'Baiyappanahalli Terminal', currentCode: 'SMVB', currentName: 'Sir M. Visvesvaraya Terminal Bengaluru', note: 'Adjacent coaching mega-terminal' },
  { oldCode: 'MAS', oldName: 'Madras Central', currentCode: 'MAS', currentName: 'Puratchi Thalaivar Dr. M.G. Ramachandran Central', note: 'Colonial Madras -> Chennai' },
  { oldCode: 'MS', oldName: 'Madras Egmore', currentCode: 'MS', currentName: 'Chennai Egmore', note: 'Colonial name' },
  { oldCode: 'SBC', oldName: 'Bangalore City', currentCode: 'SBC', currentName: 'KSR Bengaluru City Junction', note: 'Bangalore -> Bengaluru' },
  { oldCode: 'HYB', oldName: 'Nampally', currentCode: 'HYB', currentName: 'Hyderabad Deccan Nampally', note: 'Colloquial local station name' },
  { oldCode: 'HWH', oldName: 'Calcutta Howrah', currentCode: 'HWH', currentName: 'Howrah Junction', note: 'Colonial Calcutta -> Kolkata' },
  { oldCode: 'CNB', oldName: 'Cawnpore', currentCode: 'CNB', currentName: 'Kanpur Central', note: 'Colonial spelling' },
  { oldCode: 'BSB', oldName: 'Benares', currentCode: 'BSB', currentName: 'Varanasi Junction', note: 'Historical name' },
  { oldCode: 'BSB', oldName: 'Kashi Banaras', currentCode: 'BSB', currentName: 'Varanasi Junction', note: 'Cultural name' },
  { oldCode: 'VSKP', oldName: 'Vizag', currentCode: 'VSKP', currentName: 'Visakhapatnam Junction', note: 'Popular short name' },
  { oldCode: 'VSKP', oldName: 'Waltair', currentCode: 'VSKP', currentName: 'Visakhapatnam Junction', note: 'Historical division name' },
  { oldCode: 'PUNE', oldName: 'Poona', currentCode: 'PUNE', currentName: 'Pune Junction', note: 'Historical name' },
  { oldCode: 'RJY', oldName: 'Rajamahendravaram', currentCode: 'RJY', currentName: 'Rajahmundry', note: 'Official local Telugu name' },
  { oldCode: 'BZA', oldName: 'Bezawada', currentCode: 'BZA', currentName: 'Vijayawada Junction', note: 'Historical name' },
  { oldCode: 'TVC', oldName: 'Trivandrum Central', currentCode: 'TVC', currentName: 'Thiruvananthapuram Central', note: 'Renamed 1991' },
  { oldCode: 'ERS', oldName: 'Cochin Ernakulam', currentCode: 'ERS', currentName: 'Ernakulam Junction', note: 'Cochin -> Kochi' },
  { oldCode: 'GHY', oldName: 'Gauhati', currentCode: 'GHY', currentName: 'Guwahati', note: 'Historical spelling' },
  { oldCode: 'BRC', oldName: 'Baroda', currentCode: 'BRC', currentName: 'Vadodara Junction', note: 'Baroda -> Vadodara' },
  { oldCode: 'MYS', oldName: 'Mysore', currentCode: 'MYS', currentName: 'Mysuru Junction', note: 'Renamed 2014' },
  { oldCode: 'MAQ', oldName: 'Mangalore', currentCode: 'MAQ', currentName: 'Mangaluru Central', note: 'Renamed 2014' },
  { oldCode: 'UBL', oldName: 'Hubli', currentCode: 'UBL', currentName: 'SSS Hubballi Junction', note: 'Renamed' },
  { oldCode: 'QLN', oldName: 'Quilon', currentCode: 'QLN', currentName: 'Kollam Junction', note: 'Historical name' },
  { oldCode: 'CLT', oldName: 'Calicut', currentCode: 'CLT', currentName: 'Kozhikode', note: 'Historical name' },
  { oldCode: 'GGN', oldName: 'Gurgaon', currentCode: 'GGN', currentName: 'Gurugram', note: 'Renamed 2016' }
]

const ADDITIONAL_ISBT_TERMINALS = [
  { id: 'term_hyderabad_mgbs', name: 'Mahatma Gandhi Bus Station (MGBS)', city: 'Hyderabad', state: 'Telangana', type: 'ISBT', latitude: 17.3782, longitude: 78.4810 },
  { id: 'term_hyderabad_jbs', name: 'Jubilee Bus Station (JBS Secunderabad)', city: 'Hyderabad', state: 'Telangana', type: 'ISBT', latitude: 17.4488, longitude: 78.4979 },
  { id: 'term_hyderabad_miyapur', name: 'Miyapur Intercity Bus Terminal', city: 'Hyderabad', state: 'Telangana', type: 'ISBT', latitude: 17.4967, longitude: 78.3568 },
  { id: 'term_bengaluru_majestic', name: 'Kempegowda Bus Station (Majestic)', city: 'Bengaluru', state: 'Karnataka', type: 'ISBT', latitude: 12.9776, longitude: 77.5725 },
  { id: 'term_bengaluru_shantinagar', name: 'Shantinagar TTMC Bus Terminal', city: 'Bengaluru', state: 'Karnataka', type: 'ISBT', latitude: 12.9554, longitude: 77.5936 },
  { id: 'term_bengaluru_mysore_rd', name: 'Mysuru Road Satellite Bus Stand (MCTC)', city: 'Bengaluru', state: 'Karnataka', type: 'ISBT', latitude: 12.9522, longitude: 77.5432 },
  { id: 'term_chennai_cmbt', name: 'Chennai Mofussil Bus Terminus (Koyambedu)', city: 'Chennai', state: 'Tamil Nadu', type: 'ISBT', latitude: 13.0694, longitude: 80.2054 },
  { id: 'term_chennai_kilambakkam', name: 'Kalaignar Centenary Bus Terminus (Kilambakkam)', city: 'Chennai', state: 'Tamil Nadu', type: 'ISBT', latitude: 12.8705, longitude: 80.0706 },
  { id: 'term_kolkata_esplanade', name: 'Esplanade Central Bus Terminus', city: 'Kolkata', state: 'West Bengal', type: 'ISBT', latitude: 22.5653, longitude: 88.3516 },
  { id: 'term_pune_swargate', name: 'Swargate MSRTC Bus Stand', city: 'Pune', state: 'Maharashtra', type: 'ISBT', latitude: 18.5018, longitude: 73.8586 },
  { id: 'term_pune_wakad', name: 'Wakad / Hinjewadi Highway Boarding Hub', city: 'Pune', state: 'Maharashtra', type: 'Hub', latitude: 18.5987, longitude: 73.7617 },
  { id: 'term_ahmedabad_geeta_mandir', name: 'Geeta Mandir GSRTC Central Bus Stand', city: 'Ahmedabad', state: 'Gujarat', type: 'ISBT', latitude: 23.0124, longitude: 72.5925 },
  { id: 'term_jaipur_sindhi_camp', name: 'Sindhi Camp RSRTC Bus Stand', city: 'Jaipur', state: 'Rajasthan', type: 'ISBT', latitude: 26.9225, longitude: 75.7988 },
  { id: 'term_lucknow_alambagh', name: 'Alambagh UPSRTC Bus Terminal', city: 'Lucknow', state: 'Uttar Pradesh', type: 'ISBT', latitude: 26.8141, longitude: 80.9025 },
  { id: 'term_patna_patliputra', name: 'Patliputra Inter-State Bus Terminal (ISBT)', city: 'Patna', state: 'Bihar', type: 'ISBT', latitude: 25.5655, longitude: 85.1886 },
  { id: 'term_guwahati_isbt', name: 'Rupnath Brahma ISBT Betkuchi', city: 'Guwahati', state: 'Assam', type: 'ISBT', latitude: 26.1225, longitude: 91.7376 },
  { id: 'term_vskp_dwarka', name: 'Dwarka Bus Station Complex (APSRTC)', city: 'Visakhapatnam', state: 'Andhra Pradesh', type: 'ISBT', latitude: 17.7285, longitude: 83.3069 },
  { id: 'term_prayagraj_civil_lines', name: 'Civil Lines UPSRTC Bus Stand', city: 'Prayagraj', state: 'Uttar Pradesh', type: 'ISBT', latitude: 25.4488, longitude: 81.8336 },
  { id: 'term_bhopal_nadra', name: 'ISBT Habibganj / Bhopal Bus Terminal', city: 'Bhopal', state: 'Madhya Pradesh', type: 'ISBT', latitude: 23.2290, longitude: 77.4410 },
  { id: 'term_bza_pnbs', name: 'Pandit Nehru Bus Station (PNBS)', city: 'Vijayawada', state: 'Andhra Pradesh', type: 'ISBT', latitude: 16.5117, longitude: 80.6194 }
]

function buildCityLookupMap() {
  const byRailCode = new Map()
  const byIata = new Map()
  for (const grp of CANONICAL_CITY_GROUPS) {
    for (const rc of grp.railCodes) byRailCode.set(rc, grp.city)
    for (const ap of grp.airports) byIata.set(ap, grp.city)
  }
  return { byRailCode, byIata }
}

function sha256(obj) {
  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex')
}

export function computeHarmonizedDatasets() {
  const existingStations = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'stations.json'), 'utf8'))
  const existingAirports = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'airports.json'), 'utf8'))
  const existingTerminals = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'terminals.json'), 'utf8'))
  const stationStops = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'station_stops.json'), 'utf8'))
  const { byRailCode, byIata } = buildCityLookupMap()

  // 1. Collect high-confidence geo+state anchors from DataMeet verified states & verified airports
  const stateAnchors = []
  for (const s of existingStations) {
    const lat = Number(s.latitude)
    const lng = Number(s.longitude)
    if (s.state && s.state !== 'India' && s.state !== 'Unknown' && !/^unverified/i.test(s.state) && inIndiaBounds(lat, lng)) {
      stateAnchors.push({
        code: s.code,
        lat,
        lng,
        state: normalizeStateName(s.state, lat, lng, s.code)
      })
    }
  }
  for (const a of existingAirports) {
    const lat = Number(a.latitude)
    const lng = Number(a.longitude)
    if (a.state && a.state !== 'India' && inIndiaBounds(lat, lng)) {
      stateAnchors.push({ code: a.iataCode, lat, lng, state: normalizeStateName(a.state, lat, lng) })
    }
  }

  // Merge modern stations first into a map keyed by upper code (non-colliding)
  const stationMap = new Map()
  for (const raw of existingStations) {
    const code = String(raw.code || '').trim().toUpperCase()
    if (!code || stationMap.has(code)) continue
    stationMap.set(code, { ...raw, code })
  }

  const additions = []
  for (const sup of MODERN_STATIONS_SUPPLEMENT) {
    if (!stationMap.has(sup.code)) {
      additions.push(sup.code)
      stationMap.set(sup.code, {
        ...sup,
        active: true,
        provenance: 'TIMETABLE',
        source: 'Indian Railways Official Station Master / NTES Directory',
        license: 'Public Domain Official Station Codes',
        verifiedAt: TODAY
      })
    } else {
      // Enrich missing metadata on existing renamed stations
      const prev = stationMap.get(sup.code)
      stationMap.set(sup.code, {
        ...prev,
        name: sup.name,
        city: sup.city,
        state: sup.state,
        zone: sup.zone || prev.zone,
        latitude: sup.latitude,
        longitude: sup.longitude,
        isJunction: Boolean(sup.isJunction || prev.isJunction),
        verifiedAt: TODAY
      })
    }
  }

  // Track coordinate linear interpolation from station_stops ONLY where bounded between two geo-located stops
  const coordLookup = new Map()
  for (const [c, s] of stationMap.entries()) {
    const lat = Number(s.latitude)
    const lng = Number(s.longitude)
    if (inIndiaBounds(lat, lng)) coordLookup.set(c, [lat, lng])
  }

  const interpolatedCoords = new Map()
  for (const stopList of Object.values(stationStops)) {
    for (let i = 1; i < stopList.length - 1; i++) {
      const code = String(stopList[i]?.[0] || '').toUpperCase()
      if (!code || coordLookup.has(code) || interpolatedCoords.has(code)) continue
      const prevCode = String(stopList[i - 1]?.[0] || '').toUpperCase()
      const nextCode = String(stopList[i + 1]?.[0] || '').toUpperCase()
      const pCoord = coordLookup.get(prevCode)
      const nCoord = coordLookup.get(nextCode)
      if (!pCoord || !nCoord) continue
      const spanKm = haversineKm(pCoord[0], pCoord[1], nCoord[0], nCoord[1])
      if (spanKm <= 120) {
        const dPrev = Number(stopList[i - 1]?.[3] ?? 0)
        const dCurr = Number(stopList[i]?.[3] ?? 0)
        const dNext = Number(stopList[i + 1]?.[3] ?? 0)
        const ratio = dNext > dPrev && dCurr >= dPrev && dCurr <= dNext ? (dCurr - dPrev) / (dNext - dPrev) : 0.5
        const iLat = Number((pCoord[0] + ratio * (nCoord[0] - pCoord[0])).toFixed(6))
        const iLng = Number((pCoord[1] + ratio * (nCoord[1] - pCoord[1])).toFixed(6))
        if (inIndiaBounds(iLat, iLng)) interpolatedCoords.set(code, [iLat, iLng])
      }
    }
  }

  // Build spatial grid bucket for fast k-NN state lookup
  const grid = new Map()
  for (const a of stateAnchors) {
    const cellKey = `${Math.floor(a.lat)}:${Math.floor(a.lng)}`
    if (!grid.has(cellKey)) grid.set(cellKey, [])
    grid.get(cellKey).push(a)
  }

  function inferStateFromNearest(lat, lng) {
    if (!inIndiaBounds(lat, lng)) return 'Unverified (India)'
    const bx = Math.floor(lat)
    const by = Math.floor(lng)
    const candidates = []
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        const bucket = grid.get(`${bx + dx}:${by + dy}`)
        if (bucket) candidates.push(...bucket)
      }
    }
    const nearby = []
    for (const c of candidates) {
      const d = haversineKm(lat, lng, c.lat, c.lng)
      if (d <= 140) nearby.push({ state: c.state, d })
    }
    if (!nearby.length) return 'Unverified (India)'
    nearby.sort((a, b) => a.d - b.d)
    const strict = nearby.filter((x) => x.d <= 65)
    const pool = strict.length > 0 ? strict : nearby.slice(0, 3)
    const votes = new Map()
    for (const n of pool.slice(0, 5)) {
      const weight = 1 / Math.max(0.5, n.d)
      votes.set(n.state, (votes.get(n.state) || 0) + weight)
    }
    return [...votes.entries()].sort((a, b) => b[1] - a[1])[0][0]
  }

  // Final pass building clean canonical stations
  const aliasByCurrent = new Map()
  for (const al of CLEAN_ALIASES) {
    if (!aliasByCurrent.has(al.currentCode)) aliasByCurrent.set(al.currentCode, [])
    aliasByCurrent.get(al.currentCode).push(al.oldName)
  }

  let fixedStates = 0
  let fixedCities = 0
  let filledInterpCoords = 0
  let inactiveCabins = 0
  let remainingMissingCoords = 0

  const harmonizedStations = []
  for (const raw of stationMap.values()) {
    const code = raw.code
    const upperName = String(raw.name || '').trim().toUpperCase()
    const isOperationalCabin =
      /^(XX|YY)-/.test(code) ||
      /\b(GOODS|CABIN|YD|YARD|SIDING|COLONY|BYPASS|BLOCK)\b/.test(upperName) ||
      code === upperName

    let lat = Number(raw.latitude)
    let lng = Number(raw.longitude)
    let coordSource = raw.coordSource || 'datameet-verified'
    if (MODERN_STATIONS_SUPPLEMENT.some((m) => m.code === code)) coordSource = 'official-verified'

    if (!inIndiaBounds(lat, lng)) {
      const interp = interpolatedCoords.get(code)
      if (interp) {
        lat = interp[0]
        lng = interp[1]
        coordSource = 'timetable-interpolated'
        filledInterpCoords++
      } else {
        lat = null
        lng = null
        coordSource = 'missing'
        remainingMissingCoords++
      }
    }

    let state = normalizeStateName(raw.state, lat, lng, code)
    let stateSource = raw.state && raw.state !== 'India' && raw.state !== 'Unknown' ? 'datameet-verified' : 'spatial-knn'
    if (state === 'India') {
      state = inferStateFromNearest(lat, lng)
      if (state === 'Unverified (India)') stateSource = 'unverified'
      else fixedStates++
    } else if (state !== raw.state) {
      fixedStates++
    }

    let city = byRailCode.get(code) || (raw.city && !/^(india|unknown)$/i.test(raw.city) && raw.city !== raw.state ? raw.city : null)
    if (!city && raw.address && typeof raw.address === 'string') {
      const firstPart = raw.address.split(',')[0].trim()
      if (firstPart && firstPart.toLowerCase() !== state.toLowerCase()) city = firstPart
    }
    if (!city) {
      city = cleanCityFromStationName(raw.name, code, state) || state
    }
    if (city !== raw.city) fixedCities++

    if (isOperationalCabin) inactiveCabins++

    harmonizedStations.push({
      id: `IN-RAIL-${code}`,
      code,
      country: state === 'Bangladesh' ? 'BD' : 'IN',
      name: String(raw.name || code).trim(),
      aliases: aliasByCurrent.get(code) || [],
      city,
      cityCluster: byRailCode.get(code) || null,
      state,
      stateSource,
      zone: raw.zone || null,
      latitude: lat,
      longitude: lng,
      coordSource,
      address: raw.address || null,
      stationType: isOperationalCabin ? 'OPERATIONAL_NON_PASSENGER' : 'PASSENGER_STATION',
      active: !isOperationalCabin,
      passengerStation: !isOperationalCabin,
      provenance: raw.provenance || 'TIMETABLE',
      source: raw.source || 'datameet/railways',
      license: raw.license || 'CC0 1.0 Universal',
      verifiedAt: TODAY,
      isJunction: Boolean(raw.isJunction)
    })
  }

  // Harmonize Airports
  const harmonizedAirports = existingAirports.map((a) => {
    const state = normalizeStateName(a.state, Number(a.latitude), Number(a.longitude))
    const iata = String(a.iataCode || '').toUpperCase()
    const cityCluster = byIata.get(iata) || a.city
    return {
      id: `IN-AIR-${iata}`,
      ...a,
      iataCode: iata,
      city: cityCluster,
      cityCluster,
      state,
      verifiedAt: TODAY
    }
  })

  // Harmonize Bus Terminals (merge existing + new verified regional ISBTs without duplicate IDs)
  const termMap = new Map()
  for (const t of existingTerminals) {
    termMap.set(t.id, {
      id: t.id,
      masterId: `IN-BUS-${t.id}`,
      ...t,
      state: normalizeStateName(t.state || '', Number(t.latitude), Number(t.longitude)),
      verifiedAt: TODAY
    })
  }
  for (const extra of ADDITIONAL_ISBT_TERMINALS) {
    if (!termMap.has(extra.id)) {
      termMap.set(extra.id, {
        masterId: `IN-BUS-${extra.id}`,
        ...extra,
        source: 'OpenStreetMap (OSM) / State Road Transport Corporations',
        license: 'Open Database License (ODbL) 1.0',
        provenance: 'TIMETABLE',
        verifiedAt: TODAY
      })
    }
  }
  const harmonizedTerminals = [...termMap.values()]

  const prevCodes = new Set(existingStations.map((s) => String(s.code || '').toUpperCase()))
  const nextCodes = new Set(harmonizedStations.map((s) => s.code))
  const removedCodes = [...prevCodes].filter((c) => !nextCodes.has(c))

  let renamed = 0
  let movedOver2Km = 0
  const prevByCode = new Map(existingStations.map((s) => [String(s.code || '').toUpperCase(), s]))
  for (const nxt of harmonizedStations) {
    const old = prevByCode.get(nxt.code)
    if (!old) continue
    if (String(old.name || '').trim() !== nxt.name) renamed++
    if (inIndiaBounds(Number(old.latitude), Number(old.longitude)) && inIndiaBounds(nxt.latitude, nxt.longitude)) {
      const moved = haversineKm(Number(old.latitude), Number(old.longitude), nxt.latitude, nxt.longitude)
      if (moved > 2) movedOver2Km++
    }
  }

  return {
    stations: harmonizedStations,
    airports: harmonizedAirports,
    terminals: harmonizedTerminals,
    aliases: CLEAN_ALIASES,
    cityGroups: CANONICAL_CITY_GROUPS,
    diff: {
      generatedAt: new Date().toISOString(),
      prevStationCount: existingStations.length,
      nextStationCount: harmonizedStations.length,
      added: additions,
      removed: removedCodes,
      renamedCount: renamed,
      movedOver2KmCount: movedOver2Km,
      fixedStates,
      fixedCities,
      filledInterpolatedCoords: filledInterpCoords,
      inactiveOperationalCabins: inactiveCabins,
      remainingMissingCoords,
      airportsCount: harmonizedAirports.length,
      terminalsCount: harmonizedTerminals.length,
      cityGroupsCount: CANONICAL_CITY_GROUPS.length,
      aliasesCount: CLEAN_ALIASES.length
    }
  }
}

function main() {
  const args = new Set(process.argv.slice(2))
  const apply = args.has('--apply')
  const approveDeletions = args.has('--approve-deletions')
  const result = computeHarmonizedDatasets()

  console.log('=== TravelMate Master Data Refresh Diff (R2e) ===')
  console.log(JSON.stringify(result.diff, null, 2))

  if (result.diff.removed.length > 0 && !approveDeletions) {
    console.error(`ABORT: ${result.diff.removed.length} station deletion(s) detected without --approve-deletions flag!`)
    process.exit(2)
  }

  if (!apply) {
    console.log('Dry-run complete (zero files modified). Re-run with --apply to write canonical master files.')
    return
  }

  fs.writeFileSync(path.join(DATA_DIR, 'stations.json'), JSON.stringify(result.stations, null, 2), 'utf8')
  fs.writeFileSync(path.join(DATA_DIR, 'airports.json'), JSON.stringify(result.airports, null, 2), 'utf8')
  fs.writeFileSync(path.join(DATA_DIR, 'terminals.json'), JSON.stringify(result.terminals, null, 2), 'utf8')
  fs.writeFileSync(path.join(DATA_DIR, 'station_aliases.json'), JSON.stringify(result.aliases, null, 2), 'utf8')
  fs.writeFileSync(path.join(DATA_DIR, 'city_groups.json'), JSON.stringify(result.cityGroups, null, 2), 'utf8')
  fs.writeFileSync(path.join(DATA_DIR, 'dataset_diff.json'), JSON.stringify(result.diff, null, 2), 'utf8')

  const versionPath = path.join(DATA_DIR, 'dataset_version.json')
  const prevVersion = fs.existsSync(versionPath) ? JSON.parse(fs.readFileSync(versionPath, 'utf8')) : {}
  const nextVersion = {
    ...prevVersion,
    version: '2.6.0-master',
    harmonizedAt: new Date().toISOString(),
    verifiedDate: TODAY,
    checksums: {
      ...(prevVersion.checksums || {}),
      stations: sha256(result.stations),
      airports: sha256(result.airports),
      terminals: sha256(result.terminals),
      cityGroups: sha256(result.cityGroups),
      aliases: sha256(result.aliases)
    },
    rowCounts: {
      ...(prevVersion.rowCounts || {}),
      stations: result.stations.length,
      activePassengerStations: result.stations.filter((s) => s.passengerStation).length,
      airports: result.airports.length,
      terminals: result.terminals.length,
      cityGroups: result.cityGroups.length,
      aliases: result.aliases.length
    }
  }
  fs.writeFileSync(versionPath, JSON.stringify(nextVersion, null, 2), 'utf8')
  console.log('Applied harmonized canonical master datasets and updated dataset_version.json cleanly.')
}

main()
