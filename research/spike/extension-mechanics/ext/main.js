// MAIN world: notify isolated world synchronously about CSSOM changes and shadow roots
(() => {
  const ev = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
  const ins = CSSStyleSheet.prototype.insertRule;
  CSSStyleSheet.prototype.insertRule = function (...a) { const r = ins.apply(this, a); ev('__dm_rule', null); return r; };
  const att = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (...a) { const r = att.apply(this, a); this.dispatchEvent(new CustomEvent('__dm_shadow', { bubbles: true, composed: true })); return r; };
})();
