/* Generated from design-language/tokens.json; DO NOT EDIT. Version 2.14.11. Source SHA256 1b15fbb51c7310d5373329facb378b340d7be711207b9888887b4dc66fb35f2b. */
// <ed-button> - behaviour of the language button (1.26.0, 27.11.2026). The look is button.css and works without
// this script; the element adds only what CSS cannot: a <button> without a type does not submit its form, `busy`
// and `disabled` stop activation (pointer, Enter and Space all arrive as click) and are announced, a link can be
// disabled. Light DOM: the control is the element's own child, written by the page (Python HTML) or a React adapter.
// Usage: <ed-button variant="primary|secondary|ghost|destructive|live" size="toolbar|action|main|icon" busy disabled>
//          <button>Save</button>  or  <a href="/x">Open</a>
//        </ed-button>
const control = (host) => host.querySelector(':scope > :is(button, a)');

// Defined only where there is a DOM: the module is also evaluated by server rendering and Node tests.
const define = () => customElements.define('ed-button', class EdButton extends HTMLElement {
  static observedAttributes = ['busy', 'disabled'];
  // What this element set on the control, so it never clears a state the page wrote itself.
  #nativeDisabled;
  #ariaDisabled;
  #ariaBusy;

  connectedCallback() {
    this.addEventListener('click', this.#block, { capture: true });
    this.addEventListener('auxclick', this.#block, { capture: true });
    this.addEventListener('contextmenu', this.#block, { capture: true });
    this.#sync();
  }

  disconnectedCallback() {
    this.removeEventListener('click', this.#block, { capture: true });
    this.removeEventListener('auxclick', this.#block, { capture: true });
    this.removeEventListener('contextmenu', this.#block, { capture: true });
  }

  attributeChangedCallback() {
    this.#sync();
  }

  #sync() {
    const target = control(this);
    if (!target) return;
    const button = target.localName === 'button';
    const busy = this.hasAttribute('busy');
    const disabled = this.hasAttribute('disabled');
    if (button && !target.hasAttribute('type')) target.type = 'button';
    this.#ariaBusy = this.#announce(target, 'aria-busy', busy, this.#ariaBusy);
    if (button && disabled && this.#nativeDisabled === undefined) {
      this.#nativeDisabled = target.disabled;
      target.disabled = true;
    } else if (button && !disabled && this.#nativeDisabled !== undefined) {
      target.disabled = this.#nativeDisabled;
      this.#nativeDisabled = undefined;
    }
    const ariaDisabled = busy || (disabled && !button);
    this.#ariaDisabled = this.#announce(target, 'aria-disabled', ariaDisabled, this.#ariaDisabled);
  }

  #announce(target, attribute, enabled, previous) {
    if (enabled) {
      if (previous === undefined) previous = target.getAttribute(attribute);
      target.setAttribute(attribute, 'true');
      return previous;
    }
    if (previous === null) target.removeAttribute(attribute);
    else if (previous !== undefined) target.setAttribute(attribute, previous);
  }

  #block = (event) => {
    const target = control(this);
    if (!this.hasAttribute('busy') && !this.hasAttribute('disabled') && target?.getAttribute('aria-disabled') !== 'true') return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
});

if (globalThis.customElements && !customElements.get('ed-button')) define();
