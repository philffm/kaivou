// "Open Kaivou" on our website (loader.js): a click and both hash addresses open the extension; a loader that was cut off
// by an extension update does not swallow the click silently.
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { JSDOM, VirtualConsole } from 'jsdom';
const SRC = process.env.AISH_SRC;
const code = fs.readFileSync(path.join(SRC, 'loader.js'), 'utf8');
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function page(url) {
  const errors = [], vc = new VirtualConsole(); vc.on('jsdomError', (e) => errors.push(e.message));
  const w = new JSDOM('<!doctype html><body><a id="b" href="#open-kaivou" data-aish-open>Open</a></body>', { url, runScripts: 'outside-only', virtualConsole: vc }).window;
  const sent = [], state = { gone: false }, get = (k, cb) => cb({});
  w.chrome = { runtime: { lastError: null, sendMessage(m, cb) { if (state.gone) throw new Error('Extension context invalidated.'); sent.push(m.action); if (cb) cb({}); return Promise.resolve({}); } },
    storage: { local: { get }, sync: { get }, onChanged: { addListener() {}, removeListener() {} } } };
  w.eval(code); await tick();
  return { w, sent, state, errors, opens: () => sent.filter((a) => a === 'aish:openFromSite').length };
}
const site = 'https://kaivou.byphil.eu/';
let p = await page(site);
assert.equal(p.w.document.documentElement.getAttribute('data-aish'), 'installed'); assert.equal(p.opens(), 0);
p.w.document.getElementById('b').click(); await tick();
assert.equal(p.opens(), 1, 'click opens'); assert.equal(p.w.location.hash, '', 'the address stays as it is');
for (const h of ['#open-kaivou', '#open-aish']) {
  p = await page(site + h);
  assert.equal(p.opens(), 1, h + ' opens once'); assert.equal(p.w.location.hash, '', h + ' is removed');
}
assert.equal((await page(site + '#pricing')).opens(), 0, 'other anchors do nothing');
p = await page(site); p.state.gone = true;
p.w.document.getElementById('b').click();
assert.equal(p.w.location.hash, '#open-kaivou', 'cut off: the reload carries the hash');
assert(p.errors.some((m) => /navigation/i.test(m)), 'cut off: the page is loaded again');
p = await page('https://example.com/#open-kaivou');
assert.equal(p.opens(), 0); assert.equal(p.w.document.documentElement.hasAttribute('data-aish'), false, 'other sites are untouched');
console.log('TEST 324 OK');
