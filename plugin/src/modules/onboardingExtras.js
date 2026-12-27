// onboardingExtras.js — the onboarding card of the main screen: its wording, the no-account choices and which of them are
// set up already (moved out of mainScreen.js; the sign-in itself is authManager.js).
import { setLabel } from './icons.js';
import { SK } from './storageKeys.js';
import StorageManager from './storageManager.js';
import { T } from './feedI18n.js';
import { isPhone } from './shortcuts.js';

// ── Onboarding extras ────────────────────────────────────────────────
// The email/OTP login flow itself is wired once, globally, by the shared
// authManager module (see initAuthManager in popup.js / settingsManager.js)
// — it drives both the onboarding mask's inputs and the Settings screen's
// "Account Sync" panel from one implementation. All that's left for
// mainScreen.js to wire up here is the onboarding wording and the two
// no-account choices (own API key, Ollama), which open the model settings
// with the matching tab selected.
export function setupOnboardingExtras(ui) {
    const set = (id, text) => { const n = document.getElementById(id); if (n) setLabel(n, text); };
    set('onboardingIntro', T('Pick a way to run your summaries. Change it any time in settings.'));
    set('onboardingOwnKeyTitle', '🔑 ' + T('My own API key'));
    set('onboardingOwnKeyHint', T('No account. Your key stays on this device.'));
    set('onboardingOllamaTitle', '🖥️ ' + T('A local model on this computer'));
    set('onboardingOllamaHint', T('Ollama, Chrome’s built-in model, LM Studio and more. No account, no key.'));
    const mac = /Mac|iPhone|iPad/i.test((navigator.platform || '') + ' ' + (navigator.userAgent || ''));
    set('onboardingTip', T('Tip: press {key} on any page to summarize it.', { key: mac ? '⌘ + Shift + E' : 'Ctrl + Shift + E' }));
    if (isPhone()) ['onboardingTip', 'onboardingOllamaBtn'].forEach((id) => { const el = document.getElementById(id); if (el) el.hidden = true; });

    // Own key / Ollama: open the model settings with the matching tab already selected.
    const openModels = (radioId) => {
        if (!(ui && typeof ui.showScreen === 'function')) return;
        ui.showScreen('settings');
        import('./settingsNav.js').then((m) => {
            m.openSettingsPanel('models');
            setTimeout(() => {
                const r = document.getElementById(radioId);
                if (r && !r.checked) { r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); }
            }, 60);
        }).catch(() => {});
    };
    const bind = (id, radioId) => {
        const btn = document.getElementById(id);
        if (btn && !btn.dataset.bound) { btn.dataset.bound = 'true'; btn.addEventListener('click', () => openModels(radioId)); }
    };
    set('onboardingSkipBtn', T('Continue'));
    const skip = document.getElementById('onboardingSkipBtn');
    if (skip && !skip.dataset.bound) {
        skip.dataset.bound = 'true';
        // Step 1 (provider) → step 2 (summary style with a live example) → done.
        skip.addEventListener('click', async () => {
            if (skip.disabled) return;
            await activateConfigured();
            const s1 = document.getElementById('onboardingStep1'), s2 = document.getElementById('onboardingStep2');
            if (!s1 || !s2) { chrome.storage.sync.set({ onboardingDismissed: true }); return; }
            const { mountStyleStep } = await import('./onboardingStyle.js');
            const back = () => { s2.hidden = true; s1.hidden = false; };
            mountStyleStep(s2, { onBack: back, onDone: () => { chrome.storage.sync.set({ onboardingDismissed: true }); back(); } });
            s1.hidden = true; s2.hidden = false;
            if (s2.scrollIntoView) s2.scrollIntoView({ block: 'start' });
        });
    }
    bind('onboardingCustomApiBtn', 'modeLocal');
    bind('onboardingOllamaBtn', 'modeOllama');
}

/** Which onboarding choices already work: { cloud, own, ollama, ownService }. Several can be true at once. */
export async function configuredKinds() {
    const data = await StorageManager.get([SK.token, SK.servicesConfig, 'activeService', 'connectionMode']);
    const cfgs = data[SK.servicesConfig] || {};
    const oll = cfgs.ollama || {};
    // Own OpenAI-compatible server: set up once address and model are there; the key is optional.
    const hasModel = (c) => !!(c && (c.activeModelId || (Array.isArray(c.customModel) ? c.customModel.length : c.customModel)));
    const isSetUp = (id) => (id === 'custom' ? !!(cfgs.custom && cfgs.custom.endpoint && hasModel(cfgs.custom)) : !!(cfgs[id] && cfgs[id].apiKey));
    const ownService = Object.keys(cfgs).find((id) => id !== 'ollama' && isSetUp(id)) || '';
    const chosenOllama = !!(oll.activeModelId || (Array.isArray(oll.customModel) ? oll.customModel.length : oll.customModel));
    return {
        cloud: !!data[SK.token],
        own: !!ownService,
        ollama: chosenOllama || (data.connectionMode === 'local' && data.activeService === 'ollama'),
        ownService,
        activeMode: data.connectionMode || 'cloud',
        activeService: data.activeService || ''
    };
}

/** Continue: make sure the provider in use is one that is set up (a stored key must not sit behind an unusable cloud default). */
async function activateConfigured() {
    const k = await configuredKinds();
    const usable = k.activeMode === 'cloud' ? k.cloud
        : (k.activeService === 'ollama' ? k.ollama : k.own && k.activeService === k.ownService);
    if (usable) return;
    if (k.cloud) await chrome.storage.sync.set({ connectionMode: 'cloud' });
    else if (k.ollama) await chrome.storage.sync.set({ connectionMode: 'local', activeService: 'ollama' });
    else if (k.own) await chrome.storage.sync.set({ connectionMode: 'local', activeService: k.ownService });
}

// Highlights every onboarding card that is already set up (green, "✓ Set up") and enables "Continue".
export function markConfiguredOption(kinds) {
    const cards = { cloud: 'onboardingOptCloud', own: 'onboardingCustomApiBtn', ollama: 'onboardingOllamaBtn' };
    for (const [k, id] of Object.entries(cards)) {
        const card = document.getElementById(id);
        if (!card) continue;
        const on = !!kinds[k];
        card.classList.toggle('is-configured', on);
        let tag = card.querySelector(':scope > .onboarding-done');
        if (on && !tag) {
            tag = document.createElement('span');
            tag.className = 'onboarding-done';
            card.prepend(tag);
        }
        if (tag) { tag.textContent = '✓ ' + T('Set up'); tag.hidden = !on; }
    }
    const btn = document.getElementById('onboardingSkipBtn');
    if (btn) {
        // Nothing set up yet: Continue stays inactive, so the mask can only be left once a provider works.
        btn.disabled = !(kinds.cloud || kinds.own || kinds.ollama);
    }
}
