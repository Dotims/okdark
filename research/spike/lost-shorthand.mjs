import { chromium, CHROME, SPIKE } from './_env.mjs';
const b = await chromium.launch({ executablePath: CHROME, headless: true });
const p = await b.newPage(); await p.goto('file://' + SPIKE + '/lost-shorthand.html');
const out = await p.evaluate(() => {
  const res = {};
  const ser = (v) => { if (v == null) return String(v); if (v instanceof CSSUnparsedValue) return 'Unparsed[' + [...v].map(x => typeof x === 'string' ? JSON.stringify(x) : 'VAR(' + x.variable + (x.fallback ? ',' + [...x.fallback].map(y => typeof y === 'string' ? y : 'VAR').join('') : '') + ')').join(' + ') + ']'; return v.constructor.name + ':' + v.toString(); };
  for (const r of document.styleSheets[0].cssRules) {
    const o = {}; const sm = r.styleMap;
    o.cssText = r.style.cssText;
    o.getPV_background = r.style.getPropertyValue('background'); o.getPV_border = r.style.getPropertyValue('border');
    for (const k of ['background', 'background-image', 'background-color', 'background-repeat', 'border', 'border-top-color', 'border-top-width', 'border-left-color']) { try { o['styleMap.' + k] = ser(sm.get(k)); } catch (e) { o['styleMap.' + k] = 'ERR ' + e.message; } }
    try { o.entries = [...sm.entries()].map(([k, v]) => k + '=' + v.map(ser).join('/')).join(' ; ').slice(0, 600); } catch (e) { o.entries = 'ERR ' + e.message; }
    res[r.selectorText] = o;
  }
  return res;
});
console.log(JSON.stringify(out, null, 1));
await b.close();
