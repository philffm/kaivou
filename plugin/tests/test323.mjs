// Library and Feeds for a screen reader: lists hold list items only, a card is no button around other buttons, its title opens it.
import { setup, imp, tick } from './harness.mjs';
import assert from 'assert'; import fs from 'fs';
const { w } = setup({}); const d = w.document;
const { cardTitle, ownControl, focusCard } = await imp('modules/cardTitle.js');

// the title is one named button; its press reaches the card, a press on another button does not count as the card's
const li = d.createElement('li'); li.append(cardTitle('Why <b>we</b> sleep', { link: true })); const star = d.createElement('button'); li.append(star); d.body.append(li);
const open = li.querySelector('h4 > button.card-open');
assert.equal(open.textContent, 'Why <b>we</b> sleep', 'text, never markup'); assert.equal(open.type, 'button'); assert.equal(open.getAttribute('role'), 'link');
let opened = 0; li.addEventListener('click', (e) => { if (!ownControl(e.target)) opened++; });
open.click(); open.firstChild.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); li.click(); assert.equal(opened, 3); star.click(); assert.equal(opened, 3);
focusCard(li); assert.equal(d.activeElement, open); li.remove();

// a real Library list
const { renderArticles } = await imp('modules/articleManager.js');
const now = Date.now();
renderArticles([1, 2, 3].map((n) => ({ id: 'a' + n, title: 'Article ' + n, url: 'https://example.com/' + n, timestamp: now - n * 1000, tags: ['x'], summary: 's' }))); await tick(60);
const check = (list, sel) => {
  assert.equal(list.getAttribute('role'), 'list'); assert.deepEqual([...list.children].filter((c) => c.tagName !== 'LI'), [], 'list items only');
  const cards = [...list.querySelectorAll(sel)]; assert.ok(cards.length);
  for (const c of cards) {
    assert.ok(!c.hasAttribute('role') && !c.hasAttribute('tabindex'), 'a plain list item');
    assert.equal(c.querySelectorAll('.card-open').length, 1); assert.equal(c.querySelector('button button, a button, button a, [role=button] button'), null, 'nothing nested');
  }
  return cards;
};
const cards = check(d.getElementById('articleList'), '.article-card'); assert.equal(cards.length, 3);
// selecting: the title says whether the card is ticked, and only then
const S = await imp('modules/sendSheet.js'); const art = { id: 'z', title: 'Z', summary: 's' }, z = d.createElement('li'); z.append(cardTitle('Z'));
S.initSelection({ toast() {}, getArticles: () => [art] }); S.registerCard(art, z); const zt = z.querySelector('.card-open');
assert.equal(zt.getAttribute('aria-pressed'), null); S.startSelectionWith(art); assert.equal(zt.getAttribute('aria-pressed'), 'true'); S.toggleCard(art); assert.equal(zt.getAttribute('aria-pressed'), 'false');
// an empty list keeps its shape
renderArticles([]); await tick(20); assert.ok([...d.getElementById('articleList').children].every((c) => c.tagName === 'LI'));
// j / k look for the Feeds cards in the list that really holds them
assert.match(fs.readFileSync(new URL('../src/modules/shortcuts.js', import.meta.url), 'utf8'), /feeds: '#feedItemList li\.feed-item'/); assert.ok(new w.DOMParser().parseFromString(fs.readFileSync(new URL('../src/popup.html', import.meta.url), 'utf8'), 'text/html').querySelector('#feedsScreen #feedItemList'));
// Feeds and the phone inbox use the same title
for (const f of ['feedManager.js', 'inboxView.js']) { const s = fs.readFileSync(new URL('../src/modules/' + f, import.meta.url), 'utf8'); assert.match(s, /cardTitle\(/, f); assert.doesNotMatch(s, /\bli\.(tabIndex|setAttribute\('role')/, f); }
console.log('TEST 323 OK'); process.exit(0);
