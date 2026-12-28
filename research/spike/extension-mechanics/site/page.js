addEventListener('DOMContentLoaded', () => {
  const host = document.getElementById('host'); const r = host.attachShadow({ mode: 'closed' }); r.innerHTML = '<div class=inner style="width:50px;height:20px">in</div>'; window.__closedRoot = r;
  const s = new CSSStyleSheet(); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; s.insertRule('.x{color:red}'); s.insertRule('.y{color:blue}');
  window.__pageSees = document.adoptedStyleSheets.length;
});
