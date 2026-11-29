import { heuristicParseQuery, resolveCityAlias } from '../server/adapters/aiProvider.js';
import { extractRouteIntent, normalizeTravelMessage } from '../api/assistant.js';

const messySentences = [
  // 1. The exact user prompt example
  "2 tickts frm trivandrm to bangalor tommorow evening by train",
  // 2. Hindi colloquialism + typo
  "dilli se patna tatkal train kal subah 2 log",
  // 3. Reverse syntax (destination first)
  "book bus to manali from delhi this friday for 3 people",
  // 4. Missing spaces and shorthand
  "flight blr to bom tomorrow morning",
  // 5. Heavy typos in city names
  "traintickets from kolktta to chenai next monday",
  // 6. Conversational filler + budget
  "i want to go from hydrabad to goa under 2000 rupees by bus",
  // 7. Day after tomorrow relative date
  "two tickets from varanasi to ayodhya day after tomorrow",
  // 8. Single word typo in mode
  "flite frm kochi to mumbai next wednesday",
  // 9. Station codes mixed with city names
  "train from ndls to cnb tomorrow",
  // 10. Wordy informal inquiry
  "can u please find me 4 tickets from poona to amdavad by train tomorrow",
  // 11. Word numbers for passengers
  "flight for four passengers from calcutta to guwahati on 15 oct",
  // 12. Punctuation and arrows
  "chennai -> bangalore by train today evening urgent",
  // 13. Double destination ambiguity
  "need train ticket from lucknow to delhi and then to jaipur",
  // 14. Extreme typo in 'tickets' and 'from'
  "3 tikt froom jaipur too udaipur by volvo bus tomorrow",
  // 15. Informal city alias + missing 'from'
  "vizag to hyd train tatkal 2 passengers",
  // 16. Just cities and date, no prepositions
  "bhubaneswar cennai tomorrow flight",
  // 17. Multi-word city names with typos
  "train from thiruvananthapuram to ksr bengaluru next sunday",
  // 18. Budget with symbol
  "bus from secunderabad to tirupati under ₹1500 tomorrow night",
  // 19. Misspelled 'tomorrow' + class request
  "3 tickets 2ac train from patna to ranchi tommorow",
  // 20. Question format with polite wrapper
  "kindly check if there is any flight from ernakulam to delhi on 2026-12-05 for 1 person"
];

console.log(`Testing ${messySentences.length} messy travel queries against current parsers...\n`);

const results = [];

for (let i = 0; i < messySentences.length; i++) {
  const sentence = messySentences[i];
  
  // Test heuristicParseQuery (used by parse_query fallback)
  const hResult = heuristicParseQuery(sentence);
  
  // Test extractRouteIntent (used by assistant.js)
  const aResult = extractRouteIntent(sentence);
  
  results.push({
    index: i + 1,
    sentence,
    heuristic: hResult,
    assistantIntent: aResult
  });
}

console.log(JSON.stringify(results, null, 2));
