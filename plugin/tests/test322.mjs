// Small things a screen reader or a narrow panel trips over: every text field of the popup has a name in the person's language,
// no icon is an emoji alone, the preset name in Settings carries no emoji, the time on the home page is not faded.
import { setup, imp } from './harness.mjs';
import assert from 'assert'; import fs from 'fs';
const src = new URL('../src/', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, src), 'utf8');
const { w } = setup({});
const d = new w.DOMParser().parseFromString(read('popup.html'), 'text/html');

const fields = [...d.querySelectorAll('input, textarea, select')].filter((e) => !/^(hidden|checkbox|radio|file|range)$/.test(e.type) && e.style.display !== 'none');
const nameless = fields.filter((e) => !e.getAttribute('aria-label') && !e.getAttribute('aria-labelledby') && !(e.id && d.querySelector(`label[for="${e.id}"]`)) && !e.closest('label'));
assert.deepEqual(nameless.map((e) => e.id), [], 'a placeholder is not a name');
const en = JSON.parse(read('_locales/en/messages.json'));
const plain = (s) => String(s).replace(/…$/, '');
for (const e of fields.filter((x) => x.dataset.i18nAria)) assert.equal(plain(en[e.dataset.i18nAria]?.message), plain(e.getAttribute('aria-label')), `${e.id}: the name and its translation key belong together`);

const alone = [...d.querySelectorAll('.ic-e')].filter((e) => /\p{Extended_Pictographic}/u.test(e.textContent) && !e.parentElement.querySelector(':scope > svg'));
assert.deepEqual(alone.map((e) => e.textContent), [], 'every emoji has its icon beside it');
assert.match(read('modules/promptSettings.js'), /stripEmoji\(T\('✨ Build my own'\)\)/, 'an option cannot hold an icon, so it holds words only');

assert.doesNotMatch(/\.hm-link-when \{[^}]*\}/.exec(read('home.css'))[0], /opacity/, 'muted text has no room for an opacity (4.5:1)');
assert.match(/\n\.nav-item \{[^}]*\}/.exec(read('styles.css'))[0], /flex: 1 1 auto/, 'a tab is as wide as its label');
// the cloud's name is written one way, also where an older version saved it
const { migrateLegacy } = await imp('modules/syncService.js');
const old = migrateLegacy([{ id: 'p1', name: 'byPhil Cloud', connectionId: 'cn_kaivocloud' }, { id: 'p2', name: 'Work', connectionId: 'cn_kaivocloud' }, { id: 'p3', name: 'byPhil Cloud', connectionId: 'cn_x' }], [{ id: 'cn_kaivocloud', name: 'byPhil Cloud', service: 'cloud' }], {});
assert.deepEqual([old.changed, old.connections[0].name, ...old.places.map((p) => p.name)], [true, 'byphil Cloud', 'byphil Cloud', 'Work', 'byPhil Cloud'], 'only the cloud place that kept the default name');
assert.equal(migrateLegacy(old.places, old.connections, {}).changed, false, 'done once');
console.log('TEST 322 OK'); process.exit(0);
