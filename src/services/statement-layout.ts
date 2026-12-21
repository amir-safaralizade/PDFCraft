import { z } from 'zod';

// The verified fixture has only these two complete English month names in F3.
export const headingSchema = z
  .string()
  .regex(
    /^(September|November) [026]{4}$/,
    'The embedded font supports September or November and year digits 0, 2 and 6.',
  );

export function changeHeading(
  page: string,
  title: string,
  cmap: string,
  widths: (number | number[])[],
) {
  const glyphs = new Map<string, string>();
  for (const [, cid, unicode] of cmap.matchAll(
    /<([0-9A-F]{4})> <([0-9A-F]{4})>/gi,
  )) {
    glyphs.set(String.fromCharCode(parseInt(unicode, 16)), cid);
  }
  const codes = Array.from(title, (c) => glyphs.get(c));
  let width = 0;
  for (const code of codes) {
    if (!code) throw Error('Missing heading glyph');
    const w = widths[widths.indexOf(parseInt(code, 16)) + 1];
    if (!Array.isArray(w)) throw Error('Missing heading width');
    width += (w[0] * 13) / 1000;
  }
  return page.replace(
    /(\/F3 13 Tf 1 0 0 1 )447\.57 729\.89 Tm <[0-9A-F]+>/,
    (_, prefix) =>
      prefix +
      (547.28 - width).toFixed(2) +
      ' 729.89 Tm <' +
      codes.join('') +
      '>',
  );
}
export function pageCount(count: number) {
  return 1 + Math.ceil(Math.max(0, count - 15) / 19);
}
export function footer(page: string, index: number, total: number) {
  const label = 'Pagina ' + (index + 1) + ' van ' + total;
  const x = 500.58 - (label.length - 14) * 7 * 0.556;
  return page.replace(
    /500\.58 30\.00 Tm \(Pagina \d van 3\)/,
    x.toFixed(2) + ' 30.00 Tm (' + label + ')',
  );
}
