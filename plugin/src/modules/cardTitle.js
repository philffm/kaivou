// cardTitle.js — the heading of a card in a list (Library, Feeds, phone inbox). The card is a plain list item: its star,
// menu and links are controls of their own, and a button must not contain others. So the title is the control that opens
// the card with Tab, Enter and a screen reader; a click anywhere else on the card still works, through the card's own handler.

/** <h4><button class="card-open">…</button></h4>. The press bubbles up to the card. `link`: it leads to a page, not to a view. */
export function cardTitle(text, { link = false } = {}) {
    const h = document.createElement('h4');
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'card-open';
    if (link) b.setAttribute('role', 'link');
    const s = document.createElement('span'); s.textContent = text;
    b.appendChild(s); h.appendChild(b);
    return h;
}

/** Was the press on something in the card with a job of its own? The title is not: it stands for the card. */
export function ownControl(target) {
    const c = target.closest('button, a');
    return !!c && !c.classList.contains('card-open');
}

/** Keyboard focus on a card = on its title. */
export function focusCard(card) { (card.querySelector('.card-open') || card).focus({ preventScroll: true }); }
