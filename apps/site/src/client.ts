export const SITE_JS = `(() => {
  // Accessible error announcement synced with CSS :user-invalid.
  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '').split(/\\s+/).filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const announcer = document.createElement('div');
  announcer.setAttribute('aria-live', 'polite');
  announcer.className = 'visually-hidden';
  document.body.append(announcer);

  let announceTimer;
  let announcedField;
  const flagged = new WeakSet();
  const announced = new WeakSet();
  const supportsUserInvalid = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('selector(:user-invalid)');
  const dirtyState = new WeakMap();

  const spokenText = (node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
    return (copy.textContent || '').replace(/\\s+/g, ' ').trim();
  };

  const announceError = (el) => {
    const error = document.getElementById(el.dataset.error || '');
    if (!error) return;
    const label = el.labels?.[0] ? spokenText(el.labels[0]) + ': ' : '';
    clearTimeout(announceTimer);
    announcer.textContent = '';
    announcedField = el;
    announceTimer = setTimeout(() => {
      announcer.textContent = label + spokenText(error);
    }, 500);
  };

  const isFieldInvalid = (el) => {
    if (supportsUserInvalid) return el.matches(':user-invalid');
    const state = dirtyState.get(el);
    return Boolean(state && state.hasBlurred && state.hasInteracted && !el.validity.valid);
  };

  const syncAria = (el, announce = false) => {
    if (!el || !el.matches?.('input, select, textarea')) return;
    if (el.getAttribute('aria-hidden') === 'true') return;
    const invalid = isFieldInvalid(el);
    if (!supportsUserInvalid) {
      el.classList.toggle('user-invalid-fallback', invalid);
    }
    if (invalid) {
      if (announce && !announced.has(el)) {
        announceError(el);
        announced.add(el);
      }
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
      if (announcedField === el) {
        clearTimeout(announceTimer);
        announcer.textContent = '';
      }
    }
  };

  document.querySelectorAll('input, select, textarea').forEach((el) => syncAria(el));

  document.addEventListener('blur', (e) => {
    const target = e.target;
    if (!supportsUserInvalid && target?.matches?.('input, select, textarea')) {
      const state = dirtyState.get(target) || { hasInteracted: false, hasBlurred: false };
      state.hasBlurred = true;
      dirtyState.set(target, state);
    }
    syncAria(target, true);
  }, true);

  document.addEventListener('input', (e) => {
    const target = e.target;
    if (!supportsUserInvalid && target?.matches?.('input, select, textarea')) {
      const state = dirtyState.get(target) || { hasInteracted: false, hasBlurred: false };
      state.hasInteracted = true;
      dirtyState.set(target, state);
    }
    if (target?.hasAttribute?.('aria-invalid')) syncAria(target);
  });

  document.addEventListener('change', (e) => syncAria(e.target, true), true);

  document.addEventListener('invalid', (e) => {
    const target = e.target;
    if (!supportsUserInvalid && target?.matches?.('input, select, textarea')) {
      dirtyState.set(target, { hasInteracted: true, hasBlurred: true });
    }
    announced.add(target);
    syncAria(target);
  }, true);

  document.addEventListener('reset', (e) => {
    setTimeout(() => {
      for (const el of e.target.elements || []) {
        dirtyState.delete(el);
        syncAria(el);
      }
    });
  }, true);

  // Plate 1 interactive callout highlighting.
  const plateSvg = document.querySelector('.plate-svg');
  const legendButtons = [...document.querySelectorAll('[data-legend]')];
  const platePins = [...document.querySelectorAll('[data-pin]')];

  if (plateSvg && legendButtons.length) {
    let activeKey = null;
    const setActive = (key) => {
      activeKey = activeKey === key ? null : key;
      if (activeKey) plateSvg.setAttribute('data-active', activeKey);
      else plateSvg.removeAttribute('data-active');
      for (const btn of legendButtons) {
        btn.setAttribute('aria-pressed', btn.dataset.legend === activeKey ? 'true' : 'false');
      }
    };

    for (const btn of legendButtons) {
      btn.addEventListener('click', () => setActive(btn.dataset.legend));
    }
    for (const pin of platePins) {
      pin.addEventListener('click', () => setActive(pin.dataset.pin));
    }
  }

  // Progressive-enhanced waitlist form submission.
  const form = document.getElementById('waitlist-form');
  const statusEl = document.getElementById('waitlist-status');
  const emailInput = document.getElementById('waitlist-email');
  const submitBtn = document.getElementById('waitlist-submit');

  if (form && statusEl && emailInput && submitBtn) {
    form.noValidate = true;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!emailInput.checkValidity()) {
        dirtyState.set(emailInput, { hasInteracted: true, hasBlurred: true });
        syncAria(emailInput, false);
        emailInput.focus();
        return;
      }

      const honey = form.querySelector('input[name="website"]');
      submitBtn.disabled = true;
      statusEl.dataset.state = '';
      statusEl.textContent = 'Saving your email…';

      try {
        const res = await fetch('/api/waitlist', {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({
            email: emailInput.value.trim(),
            website: honey ? honey.value : '',
          }),
        });
        const payload = await res.json().catch(() => null);
        if (!res.ok || !payload?.success) {
          const message = payload?.error?.message || 'Could not save your email right now. Please try again.';
          statusEl.dataset.state = 'error';
          statusEl.textContent = message;
          if (res.status === 400) {
            emailInput.setAttribute('aria-invalid', 'true');
            flagged.add(emailInput);
            linkError(emailInput, true);
            emailInput.focus();
          }
          return;
        }
        statusEl.dataset.state = 'ok';
        statusEl.textContent = payload.data.message;
        form.reset();
        emailInput.setAttribute('aria-invalid', 'false');
        linkError(emailInput, false);
      } catch {
        statusEl.dataset.state = 'error';
        statusEl.textContent = 'Network problem while saving your email. Please try again.';
      } finally {
        submitBtn.disabled = false;
      }
    });
  }
})();
`;
