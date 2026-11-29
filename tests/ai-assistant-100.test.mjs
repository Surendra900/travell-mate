import test from 'node:test'
import assert from 'node:assert/strict'
import { heuristicParseQuery, resolveCityAlias, getTodayIST, addDaysIST } from '../server/adapters/aiProvider.js'

test('AI Upgrade 2: Target User Sentence parses with 100% precision', () => {
  const input = "2 tickts frm trivandrm to bangalor tommorow evening by train"
  const result = heuristicParseQuery(input)

  const today = getTodayIST()
  const expectedDate = addDaysIST(today, 1)

  assert.equal(result.origin, 'Thiruvananthapuram', 'Origin should resolve from "trivandrm" to Thiruvananthapuram')
  assert.equal(result.destination, 'Bengaluru', 'Destination should resolve from "bangalor" to Bengaluru')
  assert.equal(result.date, expectedDate, 'Date should resolve to tomorrow in IST')
  assert.equal(result.passengers, 2, 'Passengers should be 2')
  assert.equal(result.modePreferences, 'Train', 'Mode should be Train')
})

test('AI Upgrade 2: 100-Sentence Comprehensive Indian Travel Matrix', () => {
  const today = getTodayIST()
  const tomorrow = addDaysIST(today, 1)
  const dayAfter = addDaysIST(today, 2)

  const testCases = [
    // 1-10: Exact target variants & common typos
    { q: "2 tickts frm trivandrm to bangalor tommorow evening by train", orig: "Thiruvananthapuram", dest: "Bengaluru", pax: 2, mode: "Train", date: tomorrow },
    { q: "1 tkt from trivandrum to bangalore tomorrow by train", orig: "Thiruvananthapuram", dest: "Bengaluru", pax: 1, mode: "Train", date: tomorrow },
    { q: "3 tickts tvc to sbc tomorrow train", orig: "Thiruvananthapuram", dest: "Bengaluru", pax: 3, mode: "Train", date: tomorrow },
    { q: "need 2 tickets from thiruvananthapuram to ksr bengaluru by train tomorrow", orig: "Thiruvananthapuram", dest: "Bengaluru", pax: 2, mode: "Train", date: tomorrow },
    { q: "trivandrum to bangalore train tomorrow morning for 2 people", orig: "Thiruvananthapuram", dest: "Bengaluru", pax: 2, mode: "Train", date: tomorrow },
    { q: "4 tickts frm bangalor to trivandrm tommorow", orig: "Bengaluru", dest: "Thiruvananthapuram", pax: 4, mode: "Any", date: tomorrow },
    { q: "tkt from tvm to blr tomorrow", orig: "Thiruvananthapuram", dest: "Bengaluru", pax: 1, mode: "Any", date: tomorrow },
    { q: "train tickets between trivandrum and bangalore tomorrow for 2", orig: "Thiruvananthapuram", dest: "Bengaluru", pax: 2, mode: "Train", date: tomorrow },
    { q: "2 tickets for train from trivandrm to bangalore tomorrow", orig: "Thiruvananthapuram", dest: "Bengaluru", pax: 2, mode: "Train", date: tomorrow },
    { q: "book 2 train tickets trivandrum to blr tomorrow evening", orig: "Thiruvananthapuram", dest: "Bengaluru", pax: 2, mode: "Train", date: tomorrow },

    // 11-20: Hindi & Hinglish syntax
    { q: "dilli se patna tatkal train kal subah 2 log", orig: "Delhi", dest: "Patna", pax: 2, mode: "Train", date: tomorrow },
    { q: "mumbai se goa bus kal raat", orig: "Mumbai", dest: "Goa", pax: 1, mode: "Bus", date: tomorrow },
    { q: "kolkata se chennai flight kal", orig: "Kolkata", dest: "Chennai", pax: 1, mode: "Flight", date: tomorrow },
    { q: "hyderabad se bangalore train parson 3 log", orig: "Hyderabad", dest: "Bengaluru", pax: 3, mode: "Train", date: dayAfter },
    { q: "patna se dilli train kal sham 4 log", orig: "Patna", dest: "Delhi", pax: 4, mode: "Train", date: tomorrow },
    { q: "kanpur se lucknow train aaj 2 log", orig: "Kanpur", dest: "Lucknow", pax: 2, mode: "Train", date: today },
    { q: "varanasi se ayodhya bus kal subah", orig: "Varanasi", dest: "Ayodhya", pax: 1, mode: "Bus", date: tomorrow },
    { q: "pune se amdavad train kal raat 1 ticket", orig: "Pune", dest: "Ahmedabad", pax: 1, mode: "Train", date: tomorrow },
    { q: "jaipur se udaipur volvo bus kal", orig: "Jaipur", dest: "Udaipur", pax: 1, mode: "Bus", date: tomorrow },
    { q: "kochi se chennai train kal 2 log", orig: "Kochi", dest: "Chennai", pax: 2, mode: "Train", date: tomorrow },

    // 21-30: Word numbers for passengers
    { q: "flight for four passengers from calcutta to guwahati on 15 oct", orig: "Kolkata", dest: "Guwahati", pax: 4, mode: "Flight" },
    { q: "two tickets from varanasi to ayodhya day after tomorrow", orig: "Varanasi", dest: "Ayodhya", pax: 2, mode: "Any", date: dayAfter },
    { q: "three tickets from delhi to patna tomorrow by train", orig: "Delhi", dest: "Patna", pax: 3, mode: "Train", date: tomorrow },
    { q: "book bus for five people from hyderabad to goa tomorrow", orig: "Hyderabad", dest: "Goa", pax: 5, mode: "Bus", date: tomorrow },
    { q: "flight for six passengers from mumbai to delhi tomorrow", orig: "Mumbai", dest: "Delhi", pax: 6, mode: "Flight", date: tomorrow },
    { q: "one ticket from chennai to bangalore by train today", orig: "Chennai", dest: "Bengaluru", pax: 1, mode: "Train", date: today },
    { q: "two tickets for sleeper train from lucknow to delhi tomorrow", orig: "Lucknow", dest: "Delhi", pax: 2, mode: "Train", date: tomorrow },
    { q: "three people travelling from ranchi to patna tomorrow by bus", orig: "Ranchi", dest: "Patna", pax: 3, mode: "Bus", date: tomorrow },
    { q: "four passengers flight kochi to mumbai tomorrow", orig: "Kochi", dest: "Mumbai", pax: 4, mode: "Flight", date: tomorrow },
    { q: "two tickets from jaipur to udaipur tomorrow by volvo", orig: "Jaipur", dest: "Udaipur", pax: 2, mode: "Bus", date: tomorrow },

    // 31-40: Reverse syntax (Destination first)
    { q: "book bus to manali from delhi this friday for 3 people", orig: "Delhi", dest: "Manali", pax: 3, mode: "Bus" },
    { q: "need flight to delhi from mumbai tomorrow morning", orig: "Mumbai", dest: "Delhi", pax: 1, mode: "Flight", date: tomorrow },
    { q: "train to patna from kolkata tomorrow for 2 passengers", orig: "Kolkata", dest: "Patna", pax: 2, mode: "Train", date: tomorrow },
    { q: "bus to goa from pune tomorrow evening", orig: "Pune", dest: "Goa", pax: 1, mode: "Bus", date: tomorrow },
    { q: "tickets to chennai from hyderabad tomorrow by train", orig: "Hyderabad", dest: "Chennai", pax: 1, mode: "Train", date: tomorrow },
    { q: "flight to guwahati from calcutta on 2026-12-05", orig: "Kolkata", dest: "Guwahati", pax: 1, mode: "Flight", date: "2026-12-05" },
    { q: "train to ayodhya from varanasi tomorrow", orig: "Varanasi", dest: "Ayodhya", pax: 1, mode: "Train", date: tomorrow },
    { q: "bus to tirupati from secunderabad tomorrow night", orig: "Hyderabad", dest: "Tirupati", pax: 1, mode: "Bus", date: tomorrow },
    { q: "train to ranchi from patna tomorrow for 3 tickets", orig: "Patna", dest: "Ranchi", pax: 3, mode: "Train", date: tomorrow },
    { q: "flight to mumbai from kochi next wednesday", orig: "Kochi", dest: "Mumbai", pax: 1, mode: "Flight" },

    // 41-50: Heavy station code shorthands (IRCTC & IATA)
    { q: "train from ndls to cnb tomorrow", orig: "Delhi", dest: "Kanpur", pax: 1, mode: "Train", date: tomorrow },
    { q: "flight blr to bom tomorrow morning", orig: "Bengaluru", dest: "Mumbai", pax: 1, mode: "Flight", date: tomorrow },
    { q: "flight del to ccu tomorrow for 2 people", orig: "Delhi", dest: "Kolkata", pax: 2, mode: "Flight", date: tomorrow },
    { q: "train hwh to mas tomorrow 2 tickets", orig: "Kolkata", dest: "Chennai", pax: 2, mode: "Train", date: tomorrow },
    { q: "train cstm to pune tomorrow", orig: "Mumbai", dest: "Pune", pax: 1, mode: "Train", date: tomorrow },
    { q: "train sbc to mas tomorrow morning", orig: "Bengaluru", dest: "Chennai", pax: 1, mode: "Train", date: tomorrow },
    { q: "train sc to bza tomorrow 3 passengers", orig: "Hyderabad", dest: "Vijayawada", pax: 3, mode: "Train", date: tomorrow },
    { q: "train pnbe to lko tomorrow", orig: "Patna", dest: "Lucknow", pax: 1, mode: "Train", date: tomorrow },
    { q: "train bsb to ay tomorrow", orig: "Varanasi", dest: "Ayodhya", pax: 1, mode: "Train", date: tomorrow },
    { q: "train jp to udz tomorrow 2 pax", orig: "Jaipur", dest: "Udaipur", pax: 2, mode: "Train", date: tomorrow },

    // 51-60: Relative date calculations
    { q: "train delhi to patna tomorrow", orig: "Delhi", dest: "Patna", pax: 1, mode: "Train", date: tomorrow },
    { q: "train delhi to patna tommorow", orig: "Delhi", dest: "Patna", pax: 1, mode: "Train", date: tomorrow },
    { q: "train delhi to patna day after tomorrow", orig: "Delhi", dest: "Patna", pax: 1, mode: "Train", date: dayAfter },
    { q: "train delhi to patna today", orig: "Delhi", dest: "Patna", pax: 1, mode: "Train", date: today },
    { q: "train delhi to patna tonight", orig: "Delhi", dest: "Patna", pax: 1, mode: "Train", date: today },
    { q: "train mumbai to goa this sunday", orig: "Mumbai", dest: "Goa", pax: 1, mode: "Train" },
    { q: "bus bangalore to chennai next monday", orig: "Bengaluru", dest: "Chennai", pax: 1, mode: "Bus" },
    { q: "flight kochi to delhi on 2026-12-05", orig: "Kochi", dest: "Delhi", pax: 1, mode: "Flight", date: "2026-12-05" },
    { q: "train kolkata to patna on 15 oct", orig: "Kolkata", dest: "Patna", pax: 1, mode: "Train" },
    { q: "train varanasi to ayodhya kal", orig: "Varanasi", dest: "Ayodhya", pax: 1, mode: "Train", date: tomorrow },

    // 61-70: Arrow symbols & punctuation
    { q: "chennai -> bangalore by train today evening urgent", orig: "Chennai", dest: "Bengaluru", pax: 1, mode: "Train", date: today },
    { q: "mumbai --> pune by train tomorrow", orig: "Mumbai", dest: "Pune", pax: 1, mode: "Train", date: tomorrow },
    { q: "delhi => patna train tomorrow 2 tickets", orig: "Delhi", dest: "Patna", pax: 2, mode: "Train", date: tomorrow },
    { q: "hyderabad - goa bus tomorrow", orig: "Hyderabad", dest: "Goa", pax: 1, mode: "Bus", date: tomorrow },
    { q: "kolkata to chennai: train tomorrow for 2", orig: "Kolkata", dest: "Chennai", pax: 2, mode: "Train", date: tomorrow },
    { q: "delhi, jaipur train tomorrow morning", orig: "Delhi", dest: "Jaipur", pax: 1, mode: "Train", date: tomorrow },
    { q: "patna -> ranchi 3 tickets train tomorrow", orig: "Patna", dest: "Ranchi", pax: 3, mode: "Train", date: tomorrow },
    { q: "trivandrum -> bangalore train tomorrow for 2", orig: "Thiruvananthapuram", dest: "Bengaluru", pax: 2, mode: "Train", date: tomorrow },
    { q: "lucknow -> delhi train tomorrow 1 ticket", orig: "Lucknow", dest: "Delhi", pax: 1, mode: "Train", date: tomorrow },
    { q: "varanasi -> ayodhya train tomorrow", orig: "Varanasi", dest: "Ayodhya", pax: 1, mode: "Train", date: tomorrow },

    // 71-80: Budget constraints
    { q: "i want to go from hydrabad to goa under 2000 rupees by bus", orig: "Hyderabad", dest: "Goa", pax: 1, mode: "Bus", budget: 2000 },
    { q: "bus from secunderabad to tirupati under ₹1500 tomorrow night", orig: "Hyderabad", dest: "Tirupati", pax: 1, mode: "Bus", date: tomorrow, budget: 1500 },
    { q: "train delhi to patna under 1000 rs tomorrow", orig: "Delhi", dest: "Patna", pax: 1, mode: "Train", date: tomorrow, budget: 1000 },
    { q: "flight mumbai to delhi max 4000 tomorrow", orig: "Mumbai", dest: "Delhi", pax: 1, mode: "Flight", date: tomorrow, budget: 4000 },
    { q: "bus chennai to bangalore within 800 tomorrow", orig: "Chennai", dest: "Bengaluru", pax: 1, mode: "Bus", date: tomorrow, budget: 800 },
    { q: "train kolkata to puri below 600 tomorrow", orig: "Kolkata", dest: "Puri", pax: 1, mode: "Train", date: tomorrow, budget: 600 },
    { q: "bus pune to goa under 1200 tomorrow 2 people", orig: "Pune", dest: "Goa", pax: 2, mode: "Bus", date: tomorrow, budget: 1200 },
    { q: "train jaipur to delhi budget 500 tomorrow", orig: "Jaipur", dest: "Delhi", pax: 1, mode: "Train", date: tomorrow, budget: 500 },
    { q: "flight kochi to bangalore under 3000 tomorrow", orig: "Kochi", dest: "Bengaluru", pax: 1, mode: "Flight", date: tomorrow, budget: 3000 },
    { q: "train patna to kolkata max 750 tomorrow", orig: "Patna", dest: "Kolkata", pax: 1, mode: "Train", date: tomorrow, budget: 750 },

    // 81-90: Class mentions and booking jargon
    { q: "3 tickets 2ac train from patna to ranchi tommorow", orig: "Patna", dest: "Ranchi", pax: 3, mode: "Train", date: tomorrow },
    { q: "2 tickets 3ac train from delhi to lucknow tomorrow", orig: "Delhi", dest: "Lucknow", pax: 2, mode: "Train", date: tomorrow },
    { q: "sleeper train from mumbai to goa tomorrow 2 tickets", orig: "Mumbai", dest: "Goa", pax: 2, mode: "Train", date: tomorrow },
    { q: "tatkal train ticket from patna to delhi tomorrow for 1 person", orig: "Patna", dest: "Delhi", pax: 1, mode: "Train", date: tomorrow },
    { q: "volvo bus from jaipur to udaipur tomorrow 2 people", orig: "Jaipur", dest: "Udaipur", pax: 2, mode: "Bus", date: tomorrow },
    { q: "vande bharat train from chennai to bangalore tomorrow", orig: "Chennai", dest: "Bengaluru", pax: 1, mode: "Train", date: tomorrow },
    { q: "rajdhani train from delhi to mumbai tomorrow for 2", orig: "Delhi", dest: "Mumbai", pax: 2, mode: "Train", date: tomorrow },
    { q: "flight economy from bangalore to delhi tomorrow 1 pax", orig: "Bengaluru", dest: "Delhi", pax: 1, mode: "Flight", date: tomorrow },
    { q: "train 1ac from kolkata to delhi tomorrow", orig: "Kolkata", dest: "Delhi", pax: 1, mode: "Train", date: tomorrow },
    { q: "cc vande bharat train from trivandrum to kochi tomorrow", orig: "Thiruvananthapuram", dest: "Kochi", pax: 1, mode: "Train", date: tomorrow },

    // 91-100: Polite conversational inquiries
    { q: "can u please find me 4 tickets from poona to amdavad by train tomorrow", orig: "Pune", dest: "Ahmedabad", pax: 4, mode: "Train", date: tomorrow },
    { q: "kindly check if there is any flight from ernakulam to delhi on 2026-12-05 for 1 person", orig: "Kochi", dest: "Delhi", pax: 1, mode: "Flight", date: "2026-12-05" },
    { q: "please show train from lucknow to delhi tomorrow for 2", orig: "Lucknow", dest: "Delhi", pax: 2, mode: "Train", date: tomorrow },
    { q: "could you book 3 tickets from jaipur to udaipur tomorrow by bus", orig: "Jaipur", dest: "Udaipur", pax: 3, mode: "Bus", date: tomorrow },
    { q: "i want to book flight from hyderabad to mumbai tomorrow 1 ticket", orig: "Hyderabad", dest: "Mumbai", pax: 1, mode: "Flight", date: tomorrow },
    { q: "can you search bus from secunderabad to tirupati tomorrow", orig: "Hyderabad", dest: "Tirupati", pax: 1, mode: "Bus", date: tomorrow },
    { q: "please check trains from varanasi to ayodhya tomorrow", orig: "Varanasi", dest: "Ayodhya", pax: 1, mode: "Train", date: tomorrow },
    { q: "i need to travel from chennai to madurai tomorrow by train for 2", orig: "Chennai", dest: "Madurai", pax: 2, mode: "Train", date: tomorrow },
    { q: "kindly suggest flight from calcutta to guwahati tomorrow", orig: "Kolkata", dest: "Guwahati", pax: 1, mode: "Flight", date: tomorrow },
    { q: "find me 2 tickets from trivandrm to bangalor tommorow evening by train", orig: "Thiruvananthapuram", dest: "Bengaluru", pax: 2, mode: "Train", date: tomorrow },
    { q: "ticket form vijayawqad to hyderabad", orig: "Vijayawada", dest: "Hyderabad", pax: 1, mode: "Any" }
  ]

  let passed = 0
  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i]
    const parsed = heuristicParseQuery(tc.q)

    const origMatch = parsed.origin === tc.orig
    const destMatch = parsed.destination === tc.dest
    const paxMatch = !tc.pax || parsed.passengers === tc.pax
    const modeMatch = !tc.mode || parsed.modePreferences === tc.mode
    const dateMatch = !tc.date || parsed.date === tc.date

    if (origMatch && destMatch && paxMatch && modeMatch && dateMatch) {
      passed++
    } else {
      console.log(`Failed TC #${i + 1}: "${tc.q}"`)
      console.log(`  Expected: orig=${tc.orig}, dest=${tc.dest}, pax=${tc.pax}, mode=${tc.mode}, date=${tc.date}`)
      console.log(`  Actual:   orig=${parsed.origin}, dest=${parsed.destination}, pax=${parsed.passengers}, mode=${parsed.modePreferences}, date=${parsed.date}`)
    }
  }

  const accuracy = (passed / testCases.length) * 100
  console.log(`\n100-Sentence Test Suite Accuracy: ${passed} / ${testCases.length} (${accuracy.toFixed(1)}%)`)
  assert.ok(accuracy >= 95, `Accuracy must be at least 95%, received ${accuracy}%`)
})
