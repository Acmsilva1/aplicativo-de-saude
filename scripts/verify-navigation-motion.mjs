import assert from 'node:assert/strict';
import { createNavigationMotion } from '../features/navigationMotion.js';

const selector = '.content-wrap > .module-page';
function fakeStyle() {
  const values = new Map();
  return {
    getPropertyValue(name) { return values.get(name)?.value || ''; },
    getPropertyPriority(name) { return values.get(name)?.priority || ''; },
    setProperty(name, value, priority = '') { values.set(name, { value: String(value), priority }); },
    removeProperty(name) { values.delete(name); },
  };
}
function fixture({ reduced = false, supported = true, legacyMedia = false } = {}) {
  const listeners = new Set();
  const calls = [];
  const media = { matches: reduced };
  if (legacyMedia) {
    media.addListener = (listener) => listeners.add(listener);
    media.removeListener = (listener) => listeners.delete(listener);
  } else {
    media.addEventListener = (type, listener) => { assert.equal(type, 'change'); listeners.add(listener); };
    media.removeEventListener = (type, listener) => { assert.equal(type, 'change'); listeners.delete(listener); };
  }
  function page() {
    if (!supported) return {};
    return { style: fakeStyle(), animate() { throw new Error('Use injected Motion animate, never native animate directly'); } };
  }
  function animate(target, keyframes, options) {
      let resolve;
      let reject;
      const finished = new Promise((yes, no) => { resolve = yes; reject = no; });
      target.style.setProperty('opacity', '0.65');
      target.style.setProperty('transform', 'translateY(6px)');
      const animation = { finished, canceled: 0, cancel() { this.canceled += 1; reject(new Error('Canceled')); }, finish() {
        target.style.setProperty('opacity', '1');
        target.style.setProperty('transform', 'translateY(0px)');
        resolve();
      } };
      calls.push({ target, keyframes, options, animation });
      return animation;
  }
  let target = page();
  const root = { querySelector(value) { assert.equal(value, selector); return target; } };
  const update = createNavigationMotion(root, { animate, matchMedia(query) { assert.equal(query, '(prefers-reduced-motion: reduce)'); return media; } });
  return { update, calls, listeners, get target() { return target; }, replace() { target = page(); }, preference(value) { media.matches = value; for (const listener of listeners) listener({ matches: value }); } };
}

const f = fixture();
f.update('user/home');
assert.equal(f.calls.length, 0, 'Initial mount does not animate');
f.replace();
f.update('user/home');
assert.equal(f.calls.length, 0, 'Same-route rerenders do not animate');
f.update('user/water', { loading: true });
assert.equal(f.calls.length, 0, 'Loading does not animate');
f.replace();
f.update('user/water');
assert.equal(f.calls.length, 1, 'Ready destination animates once after loading');
assert.deepEqual(f.calls[0].keyframes, { opacity: [0.65, 1], transform: ['translateY(6px)', 'translateY(0px)'] });
assert.deepEqual(f.calls[0].options, { duration: 0.18, ease: [0.22, 1, 0.36, 1] });
f.replace();
f.update('user/water');
assert.equal(f.calls[0].animation.canceled, 1, 'Replacing the animated node cancels the old animation');
assert.equal(f.calls[0].target.style.getPropertyValue('transform'), '', 'Canceled routes restore original transform');
assert.equal(f.calls[0].target.style.getPropertyValue('opacity'), '', 'Canceled routes cannot retain reduced opacity');
assert.equal(f.calls.length, 1);
await Promise.resolve();
f.update('user/diets');
assert.equal(f.calls.length, 2);
f.preference(true);
assert.equal(f.calls[1].animation.canceled, 1, 'Turning reduced motion on cancels current animation');
assert.equal(f.calls[1].target.style.getPropertyValue('transform'), '', 'Reduced motion removes the temporary transform');
assert.equal(f.calls[1].target.style.getPropertyValue('opacity'), '', 'Reduced motion restores visibility');
f.replace();
f.update('user/assessments');
assert.equal(f.calls.length, 2, 'Reduced motion disables route entrance');
f.preference(false);
f.update('user/assessments');
assert.equal(f.calls.length, 2, 'Preference change does not replay settled route');
f.update('user/home');
assert.equal(f.calls.length, 3);
f.calls[2].animation.finish();
await Promise.resolve();
assert.equal(f.calls[2].target.style.getPropertyValue('transform'), '', 'Motion completion must not leave a containing block');
assert.equal(f.calls[2].target.style.getPropertyValue('opacity'), '', 'Motion completion restores preexisting opacity');
f.update('user/profiles');
assert.equal(f.calls[2].animation.canceled, 0, 'Finished animations are released');
f.update.destroy();
assert.equal(f.calls[3].animation.canceled, 1);
assert.equal(f.listeners.size, 0, 'Destroy removes media listener');
f.update('user/home');
assert.equal(f.calls.length, 4, 'Destroyed helper is inert');

const preserved = fixture();
preserved.target.style.setProperty('transform', 'none', 'important');
preserved.target.style.setProperty('opacity', '0.9');
preserved.update('home');
preserved.update('water');
preserved.calls[0].animation.finish();
await Promise.resolve();
assert.equal(preserved.target.style.getPropertyValue('transform'), 'none');
assert.equal(preserved.target.style.getPropertyPriority('transform'), 'important', 'Inline CSS priority is preserved');
assert.equal(preserved.target.style.getPropertyValue('opacity'), '0.9');
preserved.update('diets');
preserved.update('profiles');
await Promise.resolve();
assert.equal(preserved.target.style.getPropertyValue('opacity'), '0.65', 'Old canceled completion must not restore over a new animation');
preserved.update.destroy();
assert.equal(preserved.target.style.getPropertyValue('opacity'), '0.9', 'Destroy restores original opacity');
assert.equal(preserved.target.style.getPropertyValue('transform'), 'none');

const unavailable = fixture({ supported: false });
unavailable.update('home');
assert.doesNotThrow(() => unavailable.update('water'));
assert.equal(unavailable.calls.length, 0);
unavailable.update.destroy();

const legacy = fixture({ legacyMedia: true });
legacy.update('home');
legacy.update('water');
legacy.preference(true);
assert.equal(legacy.calls[0].animation.canceled, 1);
legacy.update.destroy();
assert.equal(legacy.listeners.size, 0);

const missingRoot = createNavigationMotion(null, { matchMedia: undefined });
assert.doesNotThrow(() => { missingRoot('home'); missingRoot('water'); missingRoot.destroy(); });
let initialCalls = 0;
const initial = createNavigationMotion({ querySelector() { return { animate() {} }; } }, {
  animateOnInitial: true,
  animate() { initialCalls += 1; return { cancel() {} }; },
});
initial('home');
assert.equal(initialCalls, 1, 'Initial entrance is opt-in');
initial.destroy();
const throws = createNavigationMotion({ querySelector() { return { animate() {} }; } }, { animate() { throw new Error('Unavailable'); } });
assert.doesNotThrow(() => { throws('home'); throws('water'); throws.destroy(); });
const mediaThrows = createNavigationMotion(null, { matchMedia() { throw new Error('Unavailable'); } });
assert.doesNotThrow(() => { mediaThrows('home'); mediaThrows('water'); mediaThrows.destroy(); });
await Promise.resolve();
console.log('Motion mini navigation: route, loading, cancellation, reduced motion, cleanup and fallback checks passed.');
