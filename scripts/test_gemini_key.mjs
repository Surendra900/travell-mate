import fs from 'node:fs';
import path from 'node:path';
import { testGeminiConnectivity } from '../server/adapters/aiProvider.js';

const envPath = path.resolve('.env.local');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx !== -1) {
      const key = trimmed.slice(0, eqIdx).trim();
      let val = trimmed.slice(eqIdx + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      process.env[key] = val;
      if (key.includes('KEY') || key.includes('SECRET')) {
        console.log(`${key}: length=${val.length}, masked=${val.startsWith('[SENSITIVE')}`);
      }
    }
  }
}

async function run() {
  console.log('\n--- Testing Gemini Key ---');
  const result = await testGeminiConnectivity();
  console.log('Gemini connectivity result:', JSON.stringify(result, null, 2));
}

run();
