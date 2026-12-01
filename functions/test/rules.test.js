// Güvenlik kuralları testi — Firestore emülatörüne karşı, ek paket olmadan (Node fetch).
// npx firebase-tools@15 emulators:exec --only firestore --project demo-bebek "node functions/test/rules.test.js"
// Amaç: kurallardaki normEmail ile logic.js'teki normEmail aynı kalsın (biri değişirse aile dışarıda kalır).
import assert from 'node:assert/strict';
import { normEmail } from '../logic.js';

const HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!HOST) throw new Error('FIRESTORE_EMULATOR_HOST yok: emulators:exec ile çalıştırın.');
const PROJECT = 'demo-bebek';
const BASE = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
// Emülatör imzasız kimlik belgesini kabul eder
function token(email, verified = true) {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', kid: 'fakekid', typ: 'JWT' }) + '.' + b64({
    iss: 'https://securetoken.google.com/' + PROJECT, aud: PROJECT, iat: now, exp: now + 3600, auth_time: now,
    sub: email, user_id: email, email, email_verified: verified,
    firebase: { sign_in_provider: 'google.com', identities: {} }
  }) + '.';
}

async function put(path, fields) {   // "owner" kuralları atlar (sunucu gibi yazar)
  const res = await fetch(`${BASE}/${path}`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields }) });
  assert.equal(res.status, 200, await res.text());
}
async function canRead(email, verified) {
  const res = await fetch(`${BASE}/records/r1`, { headers: { Authorization: 'Bearer ' + token(email, verified) } });
  if (res.status !== 200 && res.status !== 403) throw new Error('Beklenmeyen cevap ' + res.status + ': ' + await res.text());
  return res.status === 200;
}

await put('allowed/' + encodeURIComponent(normEmail('Ayse.Yilmaz@gmail.com')), { name: { stringValue: 'Ayşe' } });
await put('allowed/' + encodeURIComponent(normEmail('Ali.Veli@yahoo.com')), { name: { stringValue: 'Ali' } });
await put('records/r1', { id: { stringValue: 'r1' } });

const cases = [
  ['ayseyilmaz@gmail.com', true, true],
  ['Ayse.Yilmaz+bebek@googlemail.com', true, true],   // Gmail: nokta, +etiket, googlemail aynı hesap
  ['ayseyilmaz@gmail.com', false, false],             // doğrulanmamış e-posta
  ['baskasi@gmail.com', true, false],
  ['Ali.Veli@yahoo.com', true, true],                 // Gmail dışında sadece küçük harf
  ['aliveli@yahoo.com', true, false]
];
for (const [email, verified, want] of cases) {
  assert.equal(await canRead(email, verified), want, `${email} (doğrulanmış: ${verified}) okuyabilmeli mi: ${want}`);
  console.log('✓', email, verified ? '' : '(doğrulanmamış)', want ? 'okur' : 'okuyamaz');
}
console.log(cases.length + ' kural testi geçti');
