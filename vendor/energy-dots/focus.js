/* Generated from design-language/tokens.json; DO NOT EDIT. Version 2.16.2. Source SHA256 d7c49d5de45ab7fc7cd302bef4a40a6d2cb374252e9281404dd3139627f3517d. */
// Input modality for focus rings (RULES 8.1, 8.2): only Tab enables the ring, and a pointer press clears it.
// The HTML runtime and the kit can both load this script.
if (globalThis.document && document.documentElement.dataset.focusReady !== 'tab') {
  const root = document.documentElement;
  root.dataset.focusReady = 'tab';
  let focusInput = 'pointer';
  root.dataset.focusInput = focusInput;
  const hiddenScrollRing = 'data-scroll-focus-hidden';
  const tabFocus = 'data-focus-tab';
  let tabNavigation = false;

  function hideScrollRing(element) {
    if (element?.getAttribute('tabindex') !== '0') return;
    const { overflowX, overflowY } = getComputedStyle(element);
    if (/^(auto|scroll)$/.test(overflowX) || /^(auto|scroll)$/.test(overflowY)) {
      element.setAttribute(hiddenScrollRing, '');
    }
  }

  document.addEventListener('keydown', (event) => {
    tabNavigation = event.key === 'Tab' && !event.metaKey && !event.altKey && !event.ctrlKey;
    if (tabNavigation) focusInput = 'keyboard';
    // A previous language pin may have registered its keyboard heuristic earlier in this document.
    if (root.dataset.focusInput !== focusInput) root.dataset.focusInput = focusInput;
    if (!tabNavigation) return;
    document.activeElement?.removeAttribute(hiddenScrollRing);
  }, true);

  document.addEventListener('keyup', (event) => {
    if (event.key === 'Tab') tabNavigation = false;
  }, true);

  document.addEventListener('pointerdown', () => {
    focusInput = root.dataset.focusInput = 'pointer';
    tabNavigation = false;
    document.activeElement?.removeAttribute(tabFocus);
    hideScrollRing(document.activeElement);
  }, true);

  // A hint and a scroll region need the focus move from this Tab, not just keyboard mode.
  document.addEventListener('focusin', (event) => {
    if (tabNavigation) event.target.setAttribute(tabFocus, '');
    else hideScrollRing(event.target);
    tabNavigation = false;
  }, true);

  document.addEventListener('focusout', (event) => {
    event.target.removeAttribute(tabFocus);
    event.target.removeAttribute(hiddenScrollRing);
  }, true);

  hideScrollRing(document.activeElement);

  if (CSS.supports('appearance: base-select') && CSS.supports('selector(::picker(select))')) {
    function prepareSelect(select) {
      // Preserve the native select button if the document already supplied it.
      if (!select.querySelector(':scope > button:first-child')) {
        const button = document.createElement('button');
        button.append(document.createElement('selectedcontent'));
        select.prepend(button);
      }
      for (const option of select.options) {
        if (!option.hasAttribute('title')) option.title = option.label;
      }
    }

    for (const select of document.querySelectorAll('select.ed-select')) prepareSelect(select);
    document.addEventListener('focusin', ({ target }) => {
      if (target.matches('select.ed-select')) prepareSelect(target);
      if (target.matches('select.ed-select option')) {
        if (!target.hasAttribute('title')) target.title = target.label;
        target.toggleAttribute('data-ed-overflow', target.scrollWidth > target.clientWidth);
      }
    });
  }
}
