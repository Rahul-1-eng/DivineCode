import '../config/env';
import { checkGeminiAccess } from '../modules/ai/geminiKeys';

checkGeminiAccess().then(results => {
  results.forEach((result, i) => console.log('Gemini credential %d: %s', i + 1, result));
  if (results.some(result => result !== 'OK')) process.exitCode = 1;
}).catch(() => {
  console.error('Check GEMINI_API_KEY and AI_MODEL on the server that calls Google.');
  process.exitCode = 1;
});
