// pageAccess.js — reaching the page in the active tab: which tab, may we, is our script there, send it a message
// (moved out of mainScreen.js).
import { debug } from './log.js';

// Helper to check if tab URL supports content scripts
export function isInjectableUrl(url) {
  if (!url) return false;
  return !url.startsWith('chrome://') &&
         !url.startsWith('chrome-extension://') &&
         !url.startsWith('edge://') &&
         !url.startsWith('about:') &&
         !url.includes('chrome.google.com/webstore');
}

// ── Tab helpers (Firefox hybrid-sidebar iframe fallback) ─────────────
// When popup.html is loaded inside an <iframe> embedded in a regular web
// page (the hybrid sidebar), Firefox downgrades that iframe to
// content-script-level privileges: `chrome.tabs` (and its `chrome.tabs`
// compatibility alias) is undefined there. These helpers try the direct
// call first — which works in the native popup and in Chrome's iframe —
// and transparently fall back to asking background.js, which always has
// full privileges on every platform.

/**
 * Resolve the active tab, or null if none. Falls back to background.js
 * when `chrome.tabs` is unavailable (Firefox hybrid-sidebar iframe).
 */
export function getActiveTab() {
    if (typeof chrome.tabs?.query === 'function') {
        return chrome.tabs.query({ active: true, currentWindow: true }).then(tabs => tabs && tabs[0]);
    }
    return new Promise((resolve) => {
        chrome.runtime.sendMessage({ action: 'getActiveTab' }, (res) => {
            if (chrome.runtime.lastError || !res?.success) {
                resolve(null);
                return;
            }
            resolve(res.tab);
        });
    });
}

/**
 * Send a message to a tab, resolving with the response. Falls back to
 * background.js when `chrome.tabs` is unavailable. Rejects on error.
 */
// Pages run only a tiny loader (loader.js); the full content script is injected the first time we talk to the page.
// ping / stopSummary / getSummaryState are probes and must not inject.
const NO_INJECT = new Set(['ping', 'stopSummary', 'getSummaryState']);
const NOT_THERE = /Receiving end does not exist|Could not establish connection|No matching message handler/i;
export function sendMessageToTab(tabId, message, _retried = false) {
    return new Promise((resolve, reject) => {
        if (typeof chrome.tabs?.sendMessage === 'function') {
            chrome.tabs.sendMessage(tabId, message, async (response) => {
                if (chrome.runtime.lastError) {
                    const err = chrome.runtime.lastError;
                    if (!_retried && message && !NO_INJECT.has(message.action) && NOT_THERE.test(err.message || '') && chrome.scripting?.executeScript) {
                        try {
                            await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
                            resolve(await sendMessageToTab(tabId, message, true));
                            return;
                        } catch (_) { /* restricted page: report the original error */ }
                    }
                    reject(err);
                    return;
                }
                resolve(response);
            });
        } else {
            chrome.runtime.sendMessage({ action: 'relayToActiveTab', message }, (res) => {
                if (chrome.runtime.lastError || !res?.success) {
                    reject(new Error((res && res.error) || (chrome.runtime.lastError && chrome.runtime.lastError.message) || 'Could not reach page'));
                    return;
                }
                resolve(res.response);
            });
        }
    });
}

// ── Site-access permission helpers (Safari opt-in model) ─────────────
// Safari (macOS + iOS) treats website access as opt-in per site, unlike
// Chrome/Firefox which grant <all_urls> at install time. These helpers use
// the official `chrome.permissions` API to check and request access, which
// shows Safari's native "Allow on this website?" prompt.

/**
 * Check whether the extension currently has access to a given origin.
 * Returns true if the API is unavailable (falls through to injection).
 */
export function hasSiteAccess(url) {
    return new Promise((resolve) => {
        if (typeof chrome.permissions?.contains !== 'function') {
            resolve(true);
            return;
        }
        try {
            chrome.permissions.contains({ origins: [url] }, (result) => {
                if (chrome.runtime.lastError) {
                    resolve(true);
                    return;
                }
                resolve(!!result);
            });
        } catch (e) {
            resolve(true);
        }
    });
}

/**
 * Request access to a given origin via Safari's native permission prompt.
 * MUST be called from within a user gesture (e.g. a click handler) for
 * Safari/Chrome to honor it. Returns true if granted.
 */
export function requestSiteAccess(url) {
    return new Promise((resolve) => {
        if (typeof chrome.permissions?.request !== 'function') {
            resolve(false);
            return;
        }
        try {
            chrome.permissions.request({ origins: [url] }, (granted) => {
                if (chrome.runtime.lastError) {
                    resolve(false);
                    return;
                }
                resolve(!!granted);
            });
        } catch (e) {
            resolve(false);
        }
    });
}

// Helper to check if content script is loaded, or inject it if not
export async function ensureContentScript(tabId, url) {
    // Restricted Chrome URLs
    if (!isInjectableUrl(url)) {
        throw new Error('AI Summary cannot run on system pages or the Web Store.');
    }

    // Try a ping first — if it succeeds we're already good
    const ping = async (id) => {
        try {
            const res = await sendMessageToTab(id, { action: 'ping' });
            const status = (res && res.status || '').toLowerCase();
            return status === 'pong';
        } catch (e) {
            return false;
        }
    };

    if (await ping(tabId)) return; // already loaded

    // Proactively check whether we're allowed to run scripts on this page.
    // Safari (macOS + iOS) treats website access as opt-in per site, so even
    // though the manifest requests <all_urls>, the user must grant access.
    // If not granted, both static injection AND executeScript fail closed
    // with no error surfaced — so detect it here and prompt accordingly.
    const hasAccess = await hasSiteAccess(url);

    if (!hasAccess) {
        throw new Error(
            'AI Summary Helper does not have permission to run on this site. ' +
            'Please enable it in Safari Settings → Extensions → AI Summary Helper ' +
            '→ "Allow on this website" (or "Always Allow on every website").'
        );
    }

    // Content script not present — inject it
    debug('Injecting content script due to ping failure...');
    try {
        await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    } catch (e) {
        console.error('ExecuteScript error:', e);
        const msg = (e && e.message) || '';
        // Safari surfaces permission failures here (e.g. "This extension does
        // not have permission to run scripts on this page").
        if (/permission|not allowed|Cannot access|not permitted|denied/i.test(msg)) {
            throw new Error(
                'AI Summary Helper does not have permission to run on this site. ' +
                'Please enable it in Safari Settings → Extensions → AI Summary Helper ' +
                '→ "Allow on this website" (or "Always Allow on every website").'
            );
        }
        throw new Error('Failed to inject script: ' + msg);
    }

    // Poll with PINGs for up to ~3 seconds (30 × 100ms) to wait for content.js
    // to finish parsing and register its onMessage listener. iOS/Safari can be
    // slow to initialize a large content script, so give it more time.
    for (let attempt = 0; attempt < 30; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 100));
        if (await ping(tabId)) return;
    }

    throw new Error('Content script loaded but failed to respond to PING.');
}
