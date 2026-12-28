const handler: ProxyHandler<HTMLFormElement> = {
  get(form, key) {
    const value: unknown = Reflect.get(HTMLFormElement.prototype, key, form);
    return typeof value === 'function' ? (value.bind(form) as unknown) : value;
  },
};

/** A form hides its own members behind its inputs: <input name="style">. This gives the real ones. */
export const real = <N extends Node>(node: N): N =>
  node instanceof HTMLFormElement ? (new Proxy(node, handler) as unknown as N) : node;
