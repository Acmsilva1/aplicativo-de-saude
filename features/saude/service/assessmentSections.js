import { animate as motionAnimate } from 'motion/mini';

const bindings = new WeakMap();

/** Release dialog/media listeners before their form is removed by a render. */
export function destroyAssessmentSections(root) {
  const forms = [...(root?.querySelectorAll?.('[data-assessment-form]') || [])];
  if (root?.matches?.('[data-assessment-form]')) forms.unshift(root);
  for (const form of forms) bindings.get(form)?.destroy();
}

/** Keeps section fields in their original form while native dialogs manage focus. */
export function bindAssessmentSections(form, {
  animate = motionAnimate,
  matchMedia = globalThis.matchMedia?.bind(globalThis),
} = {}) {
  if (!form) return { validate: () => true, destroy() {} };
  bindings.get(form)?.destroy();
  const dialogs = [...form.querySelectorAll('[data-assessment-section]')];
  const openers = [...form.querySelectorAll('[data-assessment-section-open]')];
  const byKey = new Map(dialogs.map((dialog) => [dialog.dataset.assessmentSection, dialog]));
  let current = null;
  let returnFocus = null;
  let motion = null;
  let media = null;
  let destroyed = false;
  try { media = matchMedia?.('(prefers-reduced-motion: reduce)') || null; } catch { /* Optional platform API. */ }

  function restoreStyles(snapshot) {
    if (!snapshot) return;
    for (const { name, value, priority } of snapshot.values) {
      try {
        if (value) snapshot.style.setProperty(name, value, priority);
        else snapshot.style.removeProperty(name);
      } catch { /* Detached elements must not block cleanup. */ }
    }
  }

  function cancelMotion() {
    const previous = motion;
    motion = null;
    try { previous?.controls?.cancel(); } catch { /* Motion is optional feedback. */ }
    restoreStyles(previous?.snapshot);
  }

  function animatePanel(dialog) {
    cancelMotion();
    const panel = dialog.querySelector('[data-assessment-section-panel]');
    if (media?.matches || typeof panel?.animate !== 'function') return;
    const style = panel.style;
    const snapshot = style?.getPropertyValue && style?.setProperty && style?.removeProperty ? {
      style,
      values: ['opacity', 'transform'].map((name) => ({ name, value: style.getPropertyValue(name), priority: style.getPropertyPriority?.(name) || '' })),
    } : null;
    const entry = { controls: null, snapshot };
    motion = entry;
    try {
      entry.controls = animate(panel, {
        opacity: [0.75, 1],
        transform: ['translateY(8px)', 'translateY(0px)'],
      }, { duration: 0.17, ease: [0.22, 1, 0.36, 1] });
      const release = () => {
        if (motion !== entry) return;
        restoreStyles(snapshot);
        motion = null;
      };
      // Motion mini commits final inline styles; remove those after completion.
      const finished = entry.controls?.finished;
      if (finished) Promise.resolve(finished).then(release, release);
      else if (typeof entry.controls?.then === 'function') Promise.resolve(entry.controls).then(release, release);
    } catch { cancelMotion(); }
  }

  function focus(element) {
    if (!element || element.isConnected === false) return;
    try { element.focus(); } catch { /* A navigation may have detached the form. */ }
  }

  function finishClose(dialog, restoreFocus = true) {
    if (current !== dialog) return;
    cancelMotion();
    current = null;
    const opener = returnFocus;
    returnFocus = null;
    if (restoreFocus) focus(opener);
  }

  function close(dialog, restoreFocus = true) {
    if (!dialog) return;
    try {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    } catch { dialog.removeAttribute?.('open'); }
    finishClose(dialog, restoreFocus);
  }

  function open(dialog, opener) {
    if (!dialog || destroyed) return false;
    if (current && current !== dialog) close(current);
    current = dialog;
    returnFocus = opener || openers.find((button) => button.dataset.assessmentSectionOpen === dialog.dataset.assessmentSection) || form.ownerDocument?.activeElement;
    if (dialog.open) return true;
    try {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } catch {
      // Progressive fallback: expose the actual fields without recreating them.
      try { dialog.setAttribute('open', ''); } catch { finishClose(dialog); return false; }
    }
    animatePanel(dialog);
    return true;
  }

  function firstInvalid(scope) {
    const fields = scope === form ? form.elements : scope.querySelectorAll('input, select, textarea');
    return [...(fields || [])].find((field) => field.willValidate && field.validity?.valid === false) || null;
  }

  function report(field) {
    focus(field);
    try { field.reportValidity?.(); } catch { /* Native constraint feedback may be unavailable. */ }
  }

  function done(dialog) {
    const invalid = firstInvalid(dialog);
    if (invalid) report(invalid);
    else close(dialog);
  }

  function onClick(event) {
    const opener = event.target.closest?.('[data-assessment-section-open]');
    if (opener && form.contains(opener)) {
      event.preventDefault();
      open(byKey.get(opener.dataset.assessmentSectionOpen), opener);
      return;
    }
    const dialog = event.target.closest?.('[data-assessment-section]');
    if (!dialog || !dialogs.includes(dialog)) return;
    if (event.target.closest?.('[data-assessment-section-close]')) {
      event.preventDefault();
      close(dialog);
    } else if (event.target.closest?.('[data-assessment-section-done]')) {
      event.preventDefault();
      done(dialog);
    } else if (event.target === dialog) {
      // The panel covers the dialog's interior; the dialog itself is its backdrop.
      close(dialog);
    }
  }

  function onKeydown(event) {
    if (event.key !== 'Enter' || event.isComposing || event.defaultPrevented) return;
    const field = event.target;
    if (!['INPUT', 'SELECT'].includes(field.tagName)) return;
    const dialog = field.closest?.('[data-assessment-section]');
    if (!dialog || current !== dialog) return;
    event.preventDefault();
    done(dialog);
  }

  function onClose(event) {
    // A queued close event from a previous binding must not affect a reopened dialog.
    if (!event.currentTarget.open) finishClose(event.currentTarget);
  }
  function onCancel() { cancelMotion(); } // Native Escape closes the dialog normally.
  function onPreferenceChange() { if (media?.matches) cancelMotion(); }
  form.addEventListener('click', onClick);
  form.addEventListener('keydown', onKeydown);
  for (const dialog of dialogs) {
    dialog.addEventListener('close', onClose);
    dialog.addEventListener('cancel', onCancel);
  }
  if (media?.addEventListener) media.addEventListener('change', onPreferenceChange);
  else media?.addListener?.(onPreferenceChange);

  const binding = {
    validate() {
      if (destroyed) return false;
      const invalid = firstInvalid(form);
      if (!invalid) return true;
      const dialog = invalid.closest?.('[data-assessment-section]');
      if (!dialog || open(dialog)) report(invalid);
      return false;
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      form.removeEventListener('click', onClick);
      form.removeEventListener('keydown', onKeydown);
      if (current) close(current, false);
      cancelMotion();
      for (const dialog of dialogs) {
        dialog.removeEventListener('close', onClose);
        dialog.removeEventListener('cancel', onCancel);
      }
      if (media?.removeEventListener) media.removeEventListener('change', onPreferenceChange);
      else media?.removeListener?.(onPreferenceChange);
      if (bindings.get(form) === binding) bindings.delete(form);
    },
  };
  bindings.set(form, binding);
  return binding;
}
