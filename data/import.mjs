// Googleマップの共有リストを読み、暗号化して data/list.enc.json に書く。
// 公開リポジトリなので、リストの中身やURLはログに出さない。
import fs from 'node:fs';
const fail = m => { console.error(m); process.exit(1); };
const raw = Buffer.from((process.env.TRIP_KEY || '').trim(), 'base64url');
if (raw.length !== 32) fail('TRIP_KEY is missing or wrong');
const req = process.env.REQ || '';
if (!/^[a-f0-9]{20}$/.test(req)) fail('bad request id');
const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
const un = s => Buffer.from(s, 'base64');
let list;
try {
  const o = JSON.parse(fs.readFileSync('data/trip.enc.json', 'utf8'));
  list = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un(o.iv) }, key, un(o.ct)))).list;
} catch { fail('could not decrypt trip data (check TRIP_KEY)'); }
let rows;
try {
  const pb = `!1m4!1s${list}!2e1!3m1!1e1!2e2!3e2!4i500!16b1`;
  const r = await fetch('https://www.google.com/maps/preview/entitylist/getlist?authuser=0&hl=ja&gl=jp&pb=' + encodeURIComponent(pb), { headers: { 'Accept-Language': 'ja' } });
  if (!r.ok) fail('list request failed: HTTP ' + r.status);
  rows = JSON.parse((await r.text()).replace(/^\)\]\}'\s*/, ''))[0][8];
} catch { fail('could not read the list'); }
if (!Array.isArray(rows) || !rows.length) fail('the list is empty');
const items = rows.map(i => {
  const p = i?.[1] || [], c = p[6]?.[1], n = String(i?.[2] || '').slice(0, 60);
  const cid = c ? BigInt.asUintN(64, BigInt(c)).toString() : '';
  const lat = p[5]?.[2], lng = p[5]?.[3];
  const re = [...new Set((i?.[7] || []).flat(2).filter(x => Array.isArray(x)).map(x => x[3]).filter(x => typeof x === 'string'))].slice(0, 6).join('');
  return { id: 'g' + (cid || `${Math.round(lat * 1e5)}x${Math.round(lng * 1e5)}`), n, nt: String(i?.[3] || '').slice(0, 200), ad: String(p[4] || '').slice(0, 120), lat, lng, cid, re };
}).filter(x => x.n && Number.isFinite(x.lat) && Number.isFinite(x.lng));
if (!items.length) fail('no places found');
const iv = crypto.getRandomValues(new Uint8Array(12));
const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify({ req, at: Date.now(), items })));
fs.writeFileSync('data/list.enc.json', JSON.stringify({ iv: Buffer.from(iv).toString('base64'), ct: Buffer.from(ct).toString('base64') }));
console.log('ok');
