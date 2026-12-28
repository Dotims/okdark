// Style sheets of ours. The unknown media type never applies. It is a mark that also the engine of
// another version of the extension can read.
const MEDIA = 'screen, okdark';
const ours = new WeakSet<CSSStyleSheet>();

export function ownSheet(css: string): CSSStyleSheet {
  const sheet = new CSSStyleSheet({ media: MEDIA });
  sheet.replaceSync(css);
  ours.add(sheet);
  return sheet;
}

export const isOurs = (sheet: CSSStyleSheet) => ours.has(sheet) || sheet.media.mediaText === MEDIA;
