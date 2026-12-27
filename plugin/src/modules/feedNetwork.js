// feedNetwork.js — fetching feeds through the background page and finding the feed behind an address (moved out of
// feedManager.js, whose header says why the network goes through the background).
import { parseFeed } from './feedParse.js';
import { safeHttpUrl } from './feedUtil.js';
import { T } from './feedI18n.js';

const COMMON_FEED_PATHS = ['/feed', '/rss', '/atom.xml', '/feed.xml', '/rss.xml', '/index.xml'];

// ── Network (via background) ───────────────────────────────────────────────
function sendFetch(url, options = {}) {
    return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({ action: 'fetchFeedText', url, ...options }, (res) => {
            if (chrome.runtime.lastError) {
                const m = chrome.runtime.lastError.message || '';
                // Nobody answered: the background worker is an older build that
                // doesn't know about feeds yet — the extension needs a reload.
                return reject(new Error(/port closed|Receiving end/i.test(m)
                    ? T('Background script is outdated — reload the extension at chrome://extensions')
                    : m));
            }
            if (!res || !res.ok) {
                const error = new Error((res && res.error) || T('Request failed'));
                if (res) Object.assign(error, res);
                return reject(error);
            }
            resolve(res);
        });
    });
}

const ALL_SITES = { origins: ['<all_urls>'] };
const permCall = (fn, arg) => new Promise((resolve) => {
    try { fn.call(chrome.permissions, arg, (r) => resolve(chrome.runtime.lastError ? null : !!r)); }
    catch (_) { resolve(null); }
});

// Firefox MV3 doesn't grant <all_urls> at install; without it the background
// fetch is subject to CORS and fails with "NetworkError". Detect that, ask for
// access (works when called from a click), and retry once.
export async function fetchText(url, options = {}) {
    try {
        return await sendFetch(url, options);
    } catch (e) {
        if (!/NetworkError|Failed to fetch|Load failed|CORS/i.test(e.message || '') || typeof chrome.permissions?.contains !== 'function') throw e;
        if (await permCall(chrome.permissions.contains, ALL_SITES) !== false) throw e;
        if (await permCall(chrome.permissions.request, ALL_SITES)) return sendFetch(url, options);
        throw new Error(T('Website access is off. Allow it in about:addons → this extension → Permissions ("Access your data for all websites"), then refresh.'));
    }
}

/** Given a site or feed URL, find an actual feed. */
export async function resolveFeed(inputUrl) {
    const first = await fetchText(inputUrl);
    let parsed = parseFeed(first.text, first.url);
    if (parsed) return { feedUrl: first.url, parsed };

    // Not a feed — treat as HTML and look for <link rel="alternate">.
    const html = new DOMParser().parseFromString(first.text, 'text/html');
    const candidates = [];
    html.querySelectorAll('link[rel~="alternate"]').forEach(l => {
        const type = (l.getAttribute('type') || '').toLowerCase();
        if (/rss|atom|xml/.test(type)) {
            const href = safeHttpUrl(l.getAttribute('href'), first.url);
            if (href) candidates.push(href);
        }
    });
    const origin = new URL(first.url).origin;
    COMMON_FEED_PATHS.forEach(p => candidates.push(origin + p));

    for (const c of [...new Set(candidates)]) {
        try {
            const res = await fetchText(c);
            parsed = parseFeed(res.text, res.url);
            if (parsed) return { feedUrl: res.url, parsed };
        } catch (e) { /* try next */ }
    }
    throw new Error(T('No feed found at that address'));
}
