import { heuristicParseQuery } from '../server/adapters/aiProvider.js';

const sentences = [
  { q: "from warangall to rajjumdry", orig: "Warangal", dest: "Rajahmundry" },
  { q: "ticket form vijayawqad to hyderabad", orig: "Vijayawada", dest: "Hyderabad" },
  { q: "2 tickts frm trivandrm to bangalor tommorow evening by train", orig: "Thiruvananthapuram", dest: "Bengaluru" },
  { q: "need bus from poona to amdavad tomorrow", orig: "Pune", dest: "Ahmedabad" },
  { q: "flight from kolktta to chenai next monday", orig: "Kolkata", dest: "Chennai" },
  { q: "train between vizag and secundrabad for 3", orig: "Visakhapatnam", dest: "Hyderabad" },
  { q: "book ticket from kanpore to luknow", orig: "Kanpur", dest: "Lucknow" },
  { q: "gorkhpur se dilli train kal subah", orig: "Gorakhpur", dest: "Delhi" },
  { q: "seats from mumbay to suratt today", orig: "Mumbai", dest: "Surat" },
  { q: "vadodra to nagpore 2 passengers train", orig: "Vadodara", dest: "Nagpur" },
  { q: "amritser to ludhiana train evening", orig: "Amritsar", dest: "Ludhiana" },
  { q: "from banaras to ayodya bus tomorrow", orig: "Varanasi", dest: "Ayodhya" },
  { q: "tirupaty to coimbator train for two", orig: "Tirupati", dest: "Coimbatore" },
  { q: "calicut to maduray 1 ticket bus", orig: "Kozhikode", dest: "Madurai" },
  { q: "bhubneshwar to ranchy train tomorrow", orig: "Bhubaneswar", dest: "Ranchi" },
  { q: "jabalpore to bhopal train 2 tickets", orig: "Jabalpur", dest: "Bhopal" },
  { q: "gwaliar to indor train", orig: "Gwalior", dest: "Indore" },
  { q: "raipure to bilaspure bus", orig: "Raipur", dest: "Bilaspur" },
  { q: "kazipett to rajjumdry train tomorrow for 2", orig: "Kazipet", dest: "Rajahmundry" },
  { q: "guwahaty to calcutta flight for 1", orig: "Guwahati", dest: "Kolkata" }
];

console.log('Testing 20 natural sentence inputs across India:');
let passed = 0;
sentences.forEach((s, idx) => {
  const res = heuristicParseQuery(s.q);
  const ok = res.origin === s.orig && res.destination === s.dest;
  if (ok) passed++;
  console.log(`${idx + 1}. "${s.q}"\n   -> Origin: ${res.origin} | Dest: ${res.destination} [${ok ? 'OK' : 'FAIL, expected ' + s.orig + ' to ' + s.dest}]`);
});

console.log(`\nSentence Parsing Accuracy: ${passed} / ${sentences.length}`);
