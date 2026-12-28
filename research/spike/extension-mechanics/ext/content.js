(() => {
  const R = { t0: performance.now(), frame: window === top ? 'top' : 'sub' };
  const log = () => { try { sessionStorage.setItem('__dm_' + R.frame, JSON.stringify(R)); } catch {} };
  // 1. sync: adopt a constructed sheet at document_start
  try { const s = new CSSStyleSheet(); s.replaceSync(':root{color-scheme:dark} body{background-color:rgb(17,17,17)!important;color:rgb(238,238,238)!important}'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; R.adoptedAtStart = document.adoptedStyleSheets.length; R.hasHtml = !!document.documentElement; R.hasHead = !!document.head; } catch (e) { R.adoptErr = String(e); }
  // 2. storage latency
  const ts = performance.now();
  chrome.storage.local.get('small').then(() => { R.storageSmallMs = +(performance.now() - ts).toFixed(2); log(); });
  const tb = performance.now();
  chrome.storage.local.get('big').then((v) => { R.storageBigMs = +(performance.now() - tb).toFixed(2); R.bigLen = v.big && v.big.length; log(); });
  const tp = performance.now();
  chrome.runtime.sendMessage({ t: 'ping' }).then(() => { R.swPingMs = +(performance.now() - tp).toFixed(2); log(); });
  // 3. sync events from MAIN world
  R.ruleEvents = 0; let insideInsert = null;
  document.addEventListener('__dm_rule', () => { R.ruleEvents++; });
  document.addEventListener('__dm_shadow', (e) => {
    R.shadowEvents = (R.shadowEvents || 0) + 1;
    try { const host = e.target; const root = chrome.dom.openOrClosedShadowRoot(host); R.closedRootAccess = !!root; R.closedMode = root && root.mode;
      const s = new CSSStyleSheet(); s.replaceSync('.inner{background-color:rgb(1,2,3)!important}'); root.adoptedStyleSheets = [...root.adoptedStyleSheets, s]; } catch (err) { R.shadowErr = String(err); }
    log();
  }, true);
  // 4. link load timing vs first paint; cssRules access; cross-origin sheet
  document.addEventListener('load', (e) => { const el = e.target; if (el && el.tagName === 'LINK') { const rec = { href: el.href.split('/').pop(), at: +(performance.now()).toFixed(1) }; try { rec.rules = el.sheet.cssRules.length; } catch (err) { rec.blocked = err.name; chrome.runtime.sendMessage({ t: 'fetch', url: el.href }).then((r) => { rec.swFetch = r; log(); }); } (R.links = R.links || []).push(rec); log(); } }, true);
  new PerformanceObserver((l) => { for (const en of l.getEntries()) R[en.name] = +en.startTime.toFixed(1); log(); }).observe({ type: 'paint', buffered: true });
  addEventListener('load', () => { R.winLoad = +performance.now().toFixed(1); R.pageWorldSeesOurs = document.adoptedStyleSheets.length; log(); });
  log();
})();
