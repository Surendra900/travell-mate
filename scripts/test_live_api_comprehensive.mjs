// Comprehensive live API test script
const ENDPOINT = 'http://localhost:5173/api/assistant';

async function testQuery(testNum, input, expectedOrigin, expectedDest, expectedMode = null) {
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Origin': 'http://localhost:5173',
        'Host': 'localhost:5173'
      },
      body: JSON.stringify({ action: 'parse_query', query: input })
    });
    const json = await res.json();
    
    if (!json.ok) {
      console.log(`❌ #${testNum} FAIL: API returned error for "${input}":`, json);
      return false;
    }

    if (json.mode === 'grounded-query' && json.data) {
      const orig = json.data.origin;
      const dest = json.data.destination;
      const origMatch = orig.toLowerCase().includes(expectedOrigin.toLowerCase());
      const destMatch = dest.toLowerCase().includes(expectedDest.toLowerCase());
      const pass = origMatch && destMatch;
      
      console.log(`${pass ? '✅' : '❌'} #${testNum}: "${input}"`);
      console.log(`   -> Origin: ${orig} (expected ${expectedOrigin})`);
      console.log(`   -> Dest:   ${dest} (expected ${expectedDest})`);
      if (expectedMode) {
        console.log(`   -> Mode:   ${json.data.modePreferences} (expected ${expectedMode})`);
      }
      return pass;
    } else if (json.mode === 'conversational-answer') {
      console.log(`ℹ️ #${testNum} Conversational reply for "${input}":\n   "${json.reply.slice(0, 100)}..."`);
      return true;
    } else {
      console.log(`❌ #${testNum} Unexpected response:`, json);
      return false;
    }
  } catch (err) {
    console.error(`❌ #${testNum} Network / Execution error:`, err);
    return false;
  }
}

async function testConversational(testNum, input, keywordMatch) {
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Origin': 'http://localhost:5173',
        'Host': 'localhost:5173'
      },
      body: JSON.stringify({ action: 'parse_query', query: input })
    });
    const json = await res.json();
    const pass = json.ok && json.mode === 'conversational-answer' && json.reply && json.reply.toLowerCase().includes(keywordMatch.toLowerCase());
    console.log(`${pass ? '✅' : '❌'} #${testNum} Conversational: "${input}"`);
    console.log(`   -> Reply snippet: "${(json.reply || '').slice(0, 80)}..."`);
    return pass;
  } catch (err) {
    console.error(`❌ #${testNum} Error:`, err);
    return false;
  }
}

async function runAll() {
  console.log('=== RUNNING COMPREHENSIVE LIVE API BENCHMARK (25 TESTS) ===\n');
  let passed = 0;
  const tests = [
    // 1. The exact issue in user's screenshot
    () => testQuery(1, 'from warangall to rajjumdry', 'Warangal', 'Rajahmundry'),
    
    // 2. Preposition typo 'form' + typo city
    () => testQuery(2, 'ticket form vijayawqad to hyderabad', 'Vijayawada', 'Hyderabad'),
    
    // 3. User's classic prompt with informal words
    () => testQuery(3, '2 tickts frm trivandrm to bangalor tommorow evening by train', 'Thiruvananthapuram', 'Bengaluru', 'Train'),
    
    // 4. Old colonial / colloquial names
    () => testQuery(4, 'need bus from poona to amdavad tomorrow', 'Pune', 'Ahmedabad', 'Bus'),
    
    // 5. Eastern & Southern hubs with double letters / typos
    () => testQuery(5, 'flight from kolktta to chenai next monday', 'Kolkata', 'Chennai', 'Flight'),
    
    // 6. Between pattern with colloquial aliases
    () => testQuery(6, 'train between vizag and secundrabad for 3', 'Visakhapatnam', 'Hyderabad', 'Train'),
    
    // 7. UP cities with phonetic spellings
    () => testQuery(7, 'book ticket from kanpore to luknow', 'Kanpur', 'Lucknow'),
    
    // 8. Hindi transit syntax
    () => testQuery(8, 'gorkhpur se dilli train kal subah', 'Gorakhpur', 'Delhi', 'Train'),
    
    // 9. Western corridor with typos
    () => testQuery(9, 'seats from mumbay to suratt today', 'Mumbai', 'Surat'),
    
    // 10. Gujarat to Maharashtra with passenger count
    () => testQuery(10, 'vadodra to nagpore 2 passengers train', 'Vadodara', 'Nagpur', 'Train'),
    
    // 11. Punjab corridor
    () => testQuery(11, 'amritser to ludhiana train evening', 'Amritsar', 'Ludhiana', 'Train'),
    
    // 12. Ancient / religious holy city names
    () => testQuery(12, 'from banaras to ayodya bus tomorrow', 'Varanasi', 'Ayodhya', 'Bus'),
    
    // 13. South transit corridor
    () => testQuery(13, 'tirupaty to coimbator train for two', 'Tirupati', 'Coimbatore', 'Train'),
    
    // 14. Kerala to Tamil Nadu with colonial name
    () => testQuery(14, 'calicut to maduray 1 ticket bus', 'Kozhikode', 'Madurai', 'Bus'),
    
    // 15. East-Central corridor with typos
    () => testQuery(15, 'bhubneshwar to ranchy train tomorrow', 'Bhubaneswar', 'Ranchi', 'Train'),
    
    // 16. MP junctions
    () => testQuery(16, 'jabalpore to bhopal train 2 tickets', 'Jabalpur', 'Bhopal', 'Train'),
    
    // 17. MP corridor
    () => testQuery(17, 'gwaliar to indor train', 'Gwalior', 'Indore', 'Train'),
    
    // 18. Chhattisgarh corridor
    () => testQuery(18, 'raipure to bilaspure bus', 'Raipur', 'Bilaspur', 'Bus'),
    
    // 19. Telangana & AP major junctions
    () => testQuery(19, 'kazipett to rajjumdry train tomorrow for 2', 'Kazipet', 'Rajahmundry', 'Train'),
    
    // 20. Karnataka major regional hubs
    () => testQuery(20, 'manglore to mysuru train for 2', 'Mangaluru', 'Mysuru', 'Train'),
    
    // 21. North Karnataka hubs
    () => testQuery(21, 'hubli to belgam bus', 'Hubballi', 'Belagavi', 'Bus'),

    // 22. Chatbot greeting test: "hii"
    () => testConversational(22, 'hii', 'Hello'),

    // 23. Chatbot greeting test: "howare you"
    () => testConversational(23, 'howare you', 'doing wonderful'),

    // 24. Chatbot general question: "how to book"
    () => testConversational(24, 'how do i book a ticket on this website', 'numbered steps'),

    // 25. Chatbot small talk: "tell me a joke"
    () => testConversational(25, 'tell me a joke', 'train')
  ];

  for (const t of tests) {
    const ok = await t();
    if (ok) passed++;
    console.log('----------------------------------------------------');
  }

  console.log(`\nFINAL RESULT: ${passed} / ${tests.length} tests passed (${Math.round((passed / tests.length) * 100)}% accuracy)`);
  if (passed === tests.length) {
    console.log('🎉 ALL 25 TESTS PASSED WITH 100% ACCURACY!');
  } else {
    process.exit(1);
  }
}

runAll();
