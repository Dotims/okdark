export function installHook(): void {
  Object.defineProperty(CSSStyleSheet.prototype, Symbol.for('okdark.hook'), { value: true });
}
