// What the harness reads inside a page. measureFrame is sent to every frame, so all it needs is inside it.
// It adds nothing to the DOM: domDiff is taken from the same page.

/**
 * Text samples, probe readings, boxes to mask and the markup of one frame, its shadow roots included.
 * Roots are found through element.shadowRoot and through window.__roots, where a fixture keeps closed ones.
 */
export function measureFrame({ probes }) {
  const cx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext(
    '2d',
    { willReadFrequently: true },
  );
  const draw = (colour) => {
    cx.clearRect(0, 0, 1, 1);
    cx.fillStyle = colour;
    cx.fillRect(0, 0, 1, 1);
    return cx.getImageData(0, 0, 1, 1).data;
  };
  const known = new Map();
  // one canvas pixel understands every syntax. The channels are drawn opaque: a low alpha would round them.
  const rgba = (text) => {
    if (!known.has(text)) {
      let out = null;
      if (text && CSS.supports('color', text)) {
        const alpha = +(draw(text)[3] / 255).toFixed(4);
        out = [...draw(`rgb(from ${text} r g b / 1)`)].slice(0, 3).concat(alpha);
      }
      known.set(text, out);
    }
    return known.get(text);
  };
  const COLOUR = /(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color)\([^()]*\)/g;
  const coloursIn = (text) => {
    const whole = rgba(text);
    if (whole) return [whole];
    return (text.replace(/url\("(?:[^"\\]|\\.)*"\)/g, '').match(COLOUR) ?? []).map(rgba);
  };

  const closed = new Map((window.__roots ?? []).map((root) => [root.host, root]));
  const rootOf = (el) => el.shadowRoot ?? closed.get(el) ?? null;
  const slots = new Map();
  const elements = [];
  const roots = [];
  const walk = (parent, path) => {
    const seen = {};
    for (const el of parent.children) {
      const n = (seen[el.localName] = (seen[el.localName] ?? -1) + 1);
      const key = `${path}/${el.localName}${n ? `[${n}]` : ''}`;
      elements.push([el, key]);
      const root = rootOf(el);
      if (root) {
        roots.push([root, `${key}#root`]);
        for (const slot of root.querySelectorAll('slot')) {
          for (const node of slot.assignedNodes()) slots.set(node, slot);
        }
        walk(root, `${key}#root`);
      }
      walk(el, key);
    }
  };
  if (document.body) elements.push([document.body, 'body']);
  if (document.body) walk(document.body, 'body');

  const styles = new Map();
  const styleOf = (el) => {
    if (!styles.has(el)) styles.set(el, getComputedStyle(el));
    return styles.get(el);
  };
  const up = (el) =>
    slots.get(el) ??
    el.parentElement ??
    (el.parentNode instanceof ShadowRoot ? el.parentNode.host : null);
  const shown = new Map([[null, true]]);
  const isShown = (el) => {
    if (!shown.has(el)) {
      const host = el.parentElement;
      const unslotted = host && rootOf(host) && !slots.has(el);
      shown.set(el, !unslotted && styleOf(el).display !== 'none' && isShown(up(el)));
    }
    return shown.get(el);
  };

  const scheme = getComputedStyle(document.documentElement).colorScheme;
  const named =
    scheme === 'normal'
      ? (document.querySelector('meta[name="color-scheme"]')?.content ?? '')
      : scheme;
  const darkCanvas =
    /\bdark\b/.test(named) &&
    (!/\blight\b/.test(named) || matchMedia('(prefers-color-scheme: dark)').matches);
  const canvas = darkCanvas ? [18, 18, 18, 1] : [255, 255, 255, 1];

  // colours behind an element, top first, down to the first opaque one or the canvas
  const behind = (el) => {
    const layers = [];
    let image = false;
    for (let n = el; n; n = up(n)) {
      const style = styleOf(n);
      if (style.backgroundImage !== 'none') image = true;
      const colour = rgba(style.backgroundColor);
      if (colour?.[3] > 0) layers.push(colour);
      if (colour?.[3] === 1) return { layers, image };
    }
    return { layers: [...layers, canvas], image };
  };

  const samples = [];
  for (const [el, key] of elements) {
    const own = [...el.childNodes].filter((node) => node.nodeType === 3 && node.data.trim());
    if (!own.length || !isShown(el) || styleOf(el).visibility === 'hidden') continue;
    const style = styleOf(el);
    const ink = el instanceof SVGElement ? style.fill : style.webkitTextFillColor;
    const { layers, image } = behind(el);
    const range = document.createRange();
    range.selectNodeContents(own[0]);
    const place = range.getBoundingClientRect();
    // the text node of a textarea is not what is painted
    const { x, y, width, height } = place.width ? place : el.getBoundingClientRect();
    samples.push({
      key,
      name: el.id ? `#${el.id}` : key.split('/').slice(-2).join('/'),
      text: own[0].data.trim().replace(/\s+/g, ' ').slice(0, 40),
      ink: rgba(ink) ?? rgba(style.color),
      layers,
      image,
      box: { x, y, width, height },
    });
  }

  // the first paint of a kind inside the SVG of a data: URL that is not on the root tag, else the root's
  const svgPaint = (style, kind) => {
    const url = /url\("((?:[^"\\]|\\.)*)"\)/.exec(style.backgroundImage)?.[1] ?? '';
    const [, head, body] = /^data:image\/svg\+xml([^,]*),([\s\S]*)$/i.exec(
      url.replace(/\\(.)/g, '$1'),
    ) ?? [null, '', ''];
    const svg = /;base64/i.test(head)
      ? atob(body)
      : decodeURIComponent(body.replace(/%(?![0-9a-f]{2})/gi, '%25'));
    const paints = (text) =>
      [...text.matchAll(new RegExp(`\\b${kind}\\s*(?:=\\s*["']|:\\s*)([^"';]+)`, 'g'))]
        .map((m) => m[1].trim())
        .filter((paint) => paint !== 'none');
    const root = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';
    const paint = paints(svg.replace(root, ''))[0] ?? paints(root)[0];
    if (!svg || (!paint && kind !== 'fill')) return '';
    return !paint || /^currentcolor$/i.test(paint) ? 'rgb(0, 0, 0)' : paint;
  };
  const read = (el, pseudo, prop) => {
    if (prop === 'pixel' || prop === 'pixels') {
      const { x, y, width, height } = el.getBoundingClientRect();
      return { text: '', colours: [], box: { x, y, width, height } };
    }
    const style = pseudo ? getComputedStyle(el, pseudo) : styleOf(el);
    const text = prop.startsWith('svg:')
      ? svgPaint(style, prop.slice(4))
      : style.getPropertyValue(prop);
    return { text, colours: coloursIn(text) };
  };
  const scopes = [document, ...roots.map(([root]) => root)];
  const find = (selector) => scopes.map((s) => s.querySelector(selector)).find(Boolean);
  const findAll = (selector) => scopes.flatMap((s) => [...s.querySelectorAll(selector)]);
  const page = document.body ? behind(document.body).layers : [canvas];

  const readings = probes.map((probe) => {
    if (probe.pair) {
      const sides = probe.pair.map(find);
      if (!sides.every(Boolean)) return null;
      const pseudo = probe.pseudo ?? [];
      return { page, sides: sides.map((el, i) => read(el, pseudo[i], probe.props[i])) };
    }
    const targets = probe.all ? findAll(probe.sel) : [find(probe.sel)].filter(Boolean);
    if (!targets.length) return null;
    return {
      want: rgba(probe.is),
      sides: targets.map((el) => ({
        ...read(el, probe.pseudo, probe.prop),
        name: el.id ? `#${el.id}` : el.localName,
      })),
    };
  });

  return {
    samples,
    readings,
    masks: elements
      .filter(([el]) => el.matches('img, video, canvas, iframe, [data-keep]'))
      .map(([el]) => {
        const { x, y, width, height } = el.getBoundingClientRect();
        return { x, y, width, height };
      }),
    html: [document.documentElement.outerHTML, ...roots.map(([root]) => root.innerHTML)],
    height: document.documentElement.scrollHeight,
  };
}

/** Resolves when the page says it is done, its fonts are there and no finite animation is running. */
export async function settled(limit) {
  const end = performance.now() + limit;
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  const running = () =>
    document
      .getAnimations()
      .filter(
        (a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime !== Infinity,
      );
  while (window.__ready === false || running().length) {
    if (performance.now() > end) {
      return window.__ready === false ? 'window.__ready stayed false' : 'an animation did not end';
    }
    await frame();
  }
  await document.fonts.ready;
  await frame();
  await frame();
  return null;
}

/** What a test build of the engine wrote for this very document (docs/TESTING.md section 5, "Engine probe"). */
export function readEngineProbe() {
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (!key.startsWith('okdark:probe')) continue;
      const probe = JSON.parse(sessionStorage.getItem(key));
      if (probe?.t0 === performance.timeOrigin) return probe;
    }
  } catch {
    // a sandboxed frame has no sessionStorage
  }
  return null;
}
