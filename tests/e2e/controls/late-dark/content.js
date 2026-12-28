// With ?early in the address it darkens in time and leaves no trace. Without it: 300 ms after load, dark
// text stays dark, a style element stays in the page, an error is logged and the report has bad counters.
const DARK = 'html, html * { background: #121212 !important; border-color: #333 !important }';
const LIGHT_TEXT = 'html * { color: #e8e8e8 !important }';

const report = (t0, counts) => ({
  t0,
  status: {
    mode: 'smart',
    native: false,
    counts: {
      failed: 0,
      lost: 0,
      unscoped: 0,
      unclosed: 0,
      asked: 0,
      pending: 0,
      rules: 1,
      ...counts,
    },
  },
  marks: {},
  work: {},
});
const write = (probe) => sessionStorage.setItem('okdark:probe', JSON.stringify(probe));

if (new URLSearchParams(location.search).has('early')) {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(DARK + LIGHT_TEXT);
  document.adoptedStyleSheets = [sheet];
  write(report(performance.timeOrigin, {}));
} else {
  write(report(performance.timeOrigin - 1000, { failed: 99 })); // of an earlier document: must be ignored
  addEventListener('load', () =>
    setTimeout(() => {
      document.head.append(Object.assign(document.createElement('style'), { textContent: DARK }));
      console.error('control: late');
      write(report(performance.timeOrigin, { failed: 1, lost: 2, unscoped: 3, unclosed: 4 }));
    }, 300),
  );
}
