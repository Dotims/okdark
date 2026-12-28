type Kind = 'sheet' | 'group' | 'root';
type Part = 'value' | 'get' | 'set';
type After = (self: never, result: never) => void;

const MARK = Symbol.for('okdark.hook');
const WAIT = 10_000;

const METHOD: Part[] = ['value'];
const SETTER: Part[] = ['set'];
const ACCESSOR: Part[] = ['get', 'set'];

/** Tells the engine about CSSOM calls that no observer sees (docs/RUNTIME.md section 9). */
export function installHook(): void {
  // Taken now: the page may replace any of them later.
  const { apply, defineProperty, getOwnPropertyDescriptor } = Reflect;
  const { dispatchEvent } = EventTarget.prototype;
  const { now } = Date;
  const later = queueMicrotask;
  const nextFrame = requestAnimationFrame;
  const NativeEvent = Event;
  // A custom element may well have a field of this name.
  const connected = getOwnPropertyDescriptor(Node.prototype, 'isConnected')!.get!;
  const isConnected = (node: Node): boolean => apply(connected, node, []);

  const send = (kind: Kind, target: Node) =>
    apply(dispatchEvent, target, [
      new NativeEvent(`okdark:${kind}`, { bubbles: true, composed: true }),
    ]);

  /** One event per target, after the last call of a burst: the engine may look in between. */
  const inBursts = (kind: Kind) => {
    let targets: Set<Node> | undefined;
    return (target: Node) => {
      if (!targets) {
        const burst = (targets = new Set());
        later(() => {
          targets = undefined;
          for (const node of burst) send(kind, node);
        });
      }
      targets.add(target);
    };
  };
  const tellSheet = inBursts('sheet');
  const tellGroup = inBursts('group');

  const wrap = (type: { prototype: object }, names: string[], parts: Part[], after: After) => {
    const { prototype } = type;
    const isWrapped = getOwnPropertyDescriptor(prototype, MARK);
    if (isWrapped || !defineProperty(prototype, MARK, { value: true })) return;
    const handler = {
      apply(original: () => void, self: never, args: []) {
        const result = apply(original, self, args) as never;
        try {
          after(self, result);
        } catch {
          // What the page called has worked. It must not see a failure of ours.
        }
        return result;
      },
    };
    for (const name of names) {
      try {
        const property = getOwnPropertyDescriptor(prototype, name)!;
        for (const part of parts) property[part] = new Proxy(property[part] as () => void, handler);
        defineProperty(prototype, name, property);
      } catch {
        // Not there in this version, or the page has put something else there.
      }
    }
  };

  const onSheet = (sheet: StyleSheet, result: unknown) => {
    const owner = sheet.ownerNode;
    if (typeof result !== 'object') tellSheet(owner ?? document);
    // replace() has a promise. Unless the sheet is a constructed one it is always rejected.
    else if (owner === null) {
      void (async () => {
        try {
          await result;
          tellSheet(document);
        } catch {
          // The page has the same promise.
        }
      })();
    }
  };
  const onRule = (rule: CSSRule) => tellGroup(rule.parentStyleSheet?.ownerNode ?? document);

  wrap(StyleSheet, ['disabled'], SETTER, onSheet);
  wrap(
    CSSStyleSheet,
    ['insertRule', 'deleteRule', 'replaceSync', 'replace', 'addRule', 'removeRule'],
    METHOD,
    onSheet,
  );
  wrap(CSSGroupingRule, ['insertRule', 'deleteRule'], METHOD, onRule);
  // Chrome gives style rules their own two methods, and <style> its own "disabled".
  wrap(CSSStyleRule, ['insertRule', 'deleteRule'], METHOD, onRule);
  wrap(HTMLStyleElement, ['disabled'], SETTER, tellSheet);

  // The getter too: nothing sees adoptedStyleSheets.push(), but the page has to read the list first.
  wrap(Document, ['adoptedStyleSheets'], ACCESSOR, tellSheet);
  // At once: a host can be taken out of the page before the burst ends, and come back later.
  wrap(ShadowRoot, ['adoptedStyleSheets'], ACCESSOR, ({ host }: ShadowRoot) => {
    if (isConnected(host)) send('sheet', host);
  });

  let detached: WeakRef<Element>[] = [];

  /** Reports the hosts that are in the page by now, and looks for the others in every frame. */
  const look = (hosts: WeakRef<Element>[], until: number) => {
    const rest = hosts.filter((ref) => {
      const host = ref.deref();
      const isFound = host && isConnected(host);
      if (isFound) send('root', host);
      return host && !isFound;
    });
    if (rest.length && now() < until) nextFrame(() => look(rest, until));
  };

  wrap(Element, ['attachShadow'], METHOD, (host: Element, { mode }: ShadowRoot) => {
    if (isConnected(host)) send('root', host);
    // The engine finds the open root of a custom element by itself when the element is added.
    else if (mode === 'closed' || !host.localName.includes('-')) {
      if (!detached.length) {
        later(() => {
          const hosts = detached;
          detached = [];
          look(hosts, now() + WAIT);
        });
      }
      detached.push(new WeakRef(host));
    }
  });
}
