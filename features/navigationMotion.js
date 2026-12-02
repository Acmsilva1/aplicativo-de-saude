import { animate } from 'motion/mini';

/** Entrance only: call after rendering, with a stable user/module/item route key. */
export function createNavigationMotion(root, {
  matchMedia = globalThis.matchMedia?.bind(globalThis),
  animateOnInitial = false,
  animate: animateElement = animate,
} = {}) {
  let media = null;
  try { media = matchMedia?.('(prefers-reduced-motion: reduce)') || null; } catch { /* Optional platform API. */ }
  let initialized = false;
  let previousKey;
  let active = null;
  let activeTarget = null;
  let activeStyles = null;
  let destroyed = false;

  function snapshotStyles(target) {
    const style = target?.style;
    if (!style?.getPropertyValue || !style?.setProperty || !style?.removeProperty) return null;
    return { style, values: ['opacity', 'transform'].map((name) => ({
      name,
      value: style.getPropertyValue(name),
      priority: style.getPropertyPriority?.(name) || '',
    })) };
  }

  function restoreStyles(snapshot) {
    if (!snapshot) return;
    for (const { name, value, priority } of snapshot.values) {
      try {
        if (value) snapshot.style.setProperty(name, value, priority);
        else snapshot.style.removeProperty(name);
      } catch { /* A detached element must not block cleanup. */ }
    }
  }

  function cancel() {
    const animation = active;
    const styles = activeStyles;
    active = null;
    activeTarget = null;
    activeStyles = null;
    try { animation?.cancel(); } catch { /* A detached animation must not block navigation. */ }
    restoreStyles(styles);
  }

  function onPreferenceChange() {
    if (media?.matches) cancel();
  }
  if (media?.addEventListener) media.addEventListener('change', onPreferenceChange);
  else media?.addListener?.(onPreferenceChange);

  function update(key, { loading = false } = {}) {
    if (destroyed) return;
    const target = root?.querySelector?.('.content-wrap > .module-page');
    if (active && (target !== activeTarget || loading)) cancel();
    // Loading renders do not consume the destination's entrance.
    if (loading) return;
    const changed = initialized ? key !== previousKey : animateOnInitial;
    previousKey = key;
    initialized = true;
    if (!changed || media?.matches || typeof target?.animate !== 'function') return;

    cancel();
    try {
      activeTarget = target;
      activeStyles = snapshotStyles(target);
      const animation = animateElement(target, {
        opacity: [0.65, 1],
        transform: ['translateY(6px)', 'translateY(0px)'],
      }, {
        duration: 0.18,
        ease: [0.22, 1, 0.36, 1],
      });
      active = animation;
      activeTarget = target;
      const release = () => {
        if (active === animation) {
          // Motion mini commits final inline styles. Restore the original values
          // so an identity transform cannot trap descendant fixed-position UI.
          restoreStyles(activeStyles);
          active = null;
          activeTarget = null;
          activeStyles = null;
        }
      };
      // Consume completion and cancellation without leaking rejected promises.
      const finished = animation?.finished;
      if (finished) Promise.resolve(finished).then(release, release);
      else if (typeof animation?.then === 'function') Promise.resolve(animation).then(release, release);
    } catch {
      cancel();
    }
  }

  update.destroy = () => {
    destroyed = true;
    cancel();
    if (media?.removeEventListener) media.removeEventListener('change', onPreferenceChange);
    else media?.removeListener?.(onPreferenceChange);
  };
  return update;
}
