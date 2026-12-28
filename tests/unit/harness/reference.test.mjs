import { describe, expect, it } from 'vitest';
import { ownSheets } from '../../../harness/reference.mjs';

const A = 'https://a.example';
const sheet = (href, ...origins) => ({ href, css: `/* ${href} */`, origins });

describe('sheet texts for a page that is not ours', () => {
  it('are those of its own origin, also behind a redirect', () => {
    const sheets = [
      sheet('own', A),
      sheet('moved', A, A),
      sheet('other', 'https://b.example'),
      sheet('port', 'https://a.example:8443'),
      sheet('scheme', 'http://a.example'),
      sheet('own, sent there by another origin', A, 'https://b.example'),
      sheet('another origin, sent there by the own one', 'https://b.example', A),
      sheet('answered by a worker', A, 'service worker'),
      sheet('throws', A),
    ];
    const readable = sheets.map(({ href }) => href).filter((href) => href !== 'throws');
    expect(ownSheets(sheets, A, readable)).toEqual([
      { href: 'own', css: '/* own */' },
      { href: 'moved', css: '/* moved */' },
    ]);
  });

  it('are none for a page without an origin', () => {
    const data = 'data:text/css,';
    expect(ownSheets([sheet(data, 'null')], 'null', [data])).toEqual([]);
  });
});
