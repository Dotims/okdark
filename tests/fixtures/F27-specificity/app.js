// a constructed sheet comes after every style element, whenever it is adopted
const sheet = new CSSStyleSheet();
sheet.replaceSync('.strip { color: #1b3a5c; } .late-text { color: #5b3a1b; }');
document.adoptedStyleSheets.push(sheet);
