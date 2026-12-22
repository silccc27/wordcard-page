/* Turns a TXT into the form the tag can show; the format is described in the
 * tag's wordcard.c. Works in the browser and in node. */
const BOOK_ROOM = 48 * 4096;
const NOT_FIRST = '，。、；：？！”’）》」』】〉…—～·,.;:?!)]}%', NOT_LAST = '“‘（《「『【〈([{￥$';

function readFont(buffer) {
  const d = new DataView(buffer), n = d.getUint32(0, true), size = d.getUint32(4, true), step = 1 + 2 * size, at = 8 + 2 * n;
  const where = new Map(); for (let i = 0; i < n; i++) where.set(d.getUint16(8 + 2 * i, true), at + i * step);
  const bytes = new Uint8Array(buffer);
  const has = ch => where.has(ch.codePointAt(0));
  const glyph = ch => bytes.subarray(where.get(ch.codePointAt(0)), where.get(ch.codePointAt(0)) + step);
  return { size, step, has, glyph, width: ch => bytes[where.get(ch.codePointAt(0))] };
}
function decodeText(buffer) {
  const b = new Uint8Array(buffer);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  for (const name of ['utf-8', 'gb18030', 'big5']) { try { return new TextDecoder(name, { fatal: true }).decode(b); } catch (e) {} }
  /* a few broken bytes: take the reading with fewer replacement signs */
  const tries = ['utf-8', 'gb18030'].map(n => new TextDecoder(n).decode(b)), bad = t => t.split('\ufffd').length;
  return bad(tries[0]) <= bad(tries[1]) ? tries[0] : tries[1];
}
/* English files often break lines in the middle of a sentence: join them again. */
function joinWrapped(lines) {
  const latin = l => (l.match(/[A-Za-z]/g) || []).length > l.length / 2, full = lines.filter(l => l.trim());
  const wrapped = full.length > 20 && full.length < lines.length && full.filter(latin).length > full.length * .8 && full.filter(l => l.length > 90).length < full.length / 50 && full.filter(l => l.length > 50).length > full.length / 2;
  const out = [];
  for (const l of lines) {
    const p = out[out.length - 1], s = l.trim();
    if (p && s && latin(p) && latin(s) && (wrapped ? !/^\s{2,}/.test(l) : p.length >= 40 && (/^[a-z]/.test(s) || /[A-Za-z,]$/.test(p)))) out[out.length - 1] = p.trimEnd() + ' ' + s;
    else out.push(l);
  }
  return out;
}
function cleanText(text, font) {
  return joinWrapped(text.replace(/^\ufeff/, '').split(/\r\n|\r|\n|\u2028|\u2029/)).map(l => {
    l = l.replace(/[\u3000\s]+/g, ' ').trim(); if (!l) return '';
    const latin = (l.match(/[A-Za-z]/g) || []).length > l.length / 2;
    if (latin) l = l.replace(/[“”„]/g, '"').replace(/[‘’]/g, "'").replace(/…/g, '...').replace(/(\d)[—–](?=\d)/g, '$1-').replace(/\s*[—–]+\s*/g, ' - ').trim();
    else l = l.replace(/([A-Za-z])’([A-Za-z])/g, "$1'$2");
    l = [...l].map(ch => font.has(ch) ? ch : '□').join('');
    return (latin ? '  ' : '\u3000\u3000') + l;
  }).filter(Boolean);
}
const SHAPE = { 16: { rows: 6, pitch: 18, top: 2 }, 14: { rows: 7, pitch: 15, top: 3 } }, LEFT = 5, WIDE = 240;
function breakLines(paragraph, font) {
  const lines = [], c = [...paragraph], w = c.map(font.width); let i = 0;
  while (i < c.length) {
    let x = 0, e = i;
    while (e < c.length && x + w[e] <= WIDE) x += w[e++];
    if (e < c.length) {
      let k = e; const ok = j => { const a = c[j - 1], b = c[j];
        if (a > ' ' && a < '\u2000' && b > ' ' && b < '\u2000') return a === '-';       /* inside a western word */
        return !NOT_FIRST.includes(b) && !NOT_LAST.includes(a); };
      while (k > i + 1 && c[k] !== ' ' && !ok(k)) k--;
      if (k > i + 1 && c.slice(i, k).some(ch => ch !== ' ' && ch !== '\u3000')) e = k;      /* else: a word longer than the line */
    }
    let line = c.slice(i, e).join(''); while (e < c.length && c[e] === ' ') e++;
    lines.push(line.replace(/ +$/, '')); i = e;
  }
  return lines;
}
function layPages(text, font) {
  const lines = [], { rows } = SHAPE[font.size], pages = [];
  for (const p of cleanText(text, font)) for (const l of breakLines(p, font)) lines.push(l);
  for (let i = 0; i < lines.length; i += rows) pages.push(lines.slice(i, i + rows));
  return pages;
}
/* The small digits of the page number, 9 dots high. */
const DIGITS = ['0111110,1000001,1000001,0111110', '0100001,1111111,1111111,0000001', '0100011,1000111,1001101,0110001', '0100010,1001001,1001001,0110110', '0001100,0010100,1111111,0000100', '1110010,1010001,1010001,1001110', '0111110,1001001,1001001,0100110', '1000000,1000111,1011000,1100000', '0110110,1001001,1001001,0110110', '0110010,1001001,1001001,0111110', '0000011,0001100,0110000,1000000'];
function digitGlyph(s, step) {
  const g = new Uint8Array(step), cols = s.split(',').map(t => parseInt(t, 2));
  /* two dots wide, like the text */
  const wide = []; for (let i = 0; i <= cols.length; i++) wide.push((cols[i] || 0) | (cols[i - 1] || 0));
  g[0] = wide.length + 1; wide.forEach((v, i) => { v <<= 7; g[1 + 2 * i] = v >> 8; g[2 + 2 * i] = v & 255; }); return g;
}
function encodePages(pages, font, id) {
  const count = new Map(); for (const p of pages) for (const l of p) for (const ch of l) count.set(ch, (count.get(ch) || 0) + 1);
  const order = [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || (a < b ? -1 : 1)), code = new Map(order.map((ch, i) => [ch, i + 1]));
  const text = [], at = [];
  for (const p of pages) {
    at.push(text.length);
    p.forEach((l, i) => { if (i) text.push(0); for (const ch of l) { const v = code.get(ch); if (v < 200) text.push(v); else text.push(200 + ((v - 200) >> 8), (v - 200) & 255); } });
  }
  at.push(text.length);
  const glyphs = 32, table = glyphs + (order.length + 11) * font.step, body = table + 4 * at.length, out = new Uint8Array(body + text.length), d = new DataView(out.buffer), s = SHAPE[font.size];
  out.set([0x42, 0x54, 0x58, 0x31]); d.setUint32(4, id, true); d.setUint16(8, pages.length, true); d.setUint16(10, order.length + 11, true);
  out.set([font.size, s.pitch, s.top, LEFT], 12); d.setUint32(16, glyphs, true); d.setUint32(20, table, true); d.setUint32(24, body, true);
  order.forEach((ch, i) => out.set(font.glyph(ch), glyphs + i * font.step));
  DIGITS.forEach((t, i) => out.set(digitGlyph(t, font.step), glyphs + (order.length + i) * font.step));
  at.forEach((v, i) => d.setUint32(table + 4 * i, v, true)); out.set(text, body);
  return out;
}
/* Splits the pages into parts that fit the tag; returns [first, end) pairs. */
function splitParts(pages, font, room = BOOK_ROOM) {
  const parts = []; let from = 0;
  while (from < pages.length) {
    let lo = from + 1, hi = Math.min(pages.length, from + 3000);
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (encodePages(pages.slice(from, mid), font, 0).length <= room) lo = mid; else hi = mid - 1; }
    parts.push([from, lo]); from = lo;
  }
  return parts;
}
function textId(pages, font) { let h = 2166136261 ^ font.size; for (const p of pages) for (const l of p) for (let i = 0; i < l.length; i++) h = Math.imul(h ^ l.charCodeAt(i), 16777619); return h >>> 0; }
/* 250 x 122 dots, 1 = black: what the tag will show, read back from its own data. */
function drawBookPage(book, page) {
  const d = new DataView(book.buffer, book.byteOffset), size = book[12], step = 1 + 2 * size, dots = new Uint8Array(250 * 122), G = d.getUint32(16, true), T = d.getUint32(20, true), B = d.getUint32(24, true), n = d.getUint16(10, true), pages = d.getUint16(8, true);
  const put = (g, x, y, show) => { const a = G + g * step, w = book[a]; if (show) for (let c = 0; c < w && c < 16 && x + c < 250; c++) { const v = book[a + 1 + 2 * c] << 8 | book[a + 2 + 2 * c]; for (let r = 0; r < 16; r++) if (v >> (15 - r) & 1 && y + r < 122) dots[(y + r) * 250 + x + c] = 1; } return x + w; };
  let x = LEFT, y = book[14];
  for (let i = B + d.getUint32(T + 4 * page, true), e = B + d.getUint32(T + 4 * page + 4, true); i < e; i++) {
    let c = book[i]; if (!c) { x = book[15]; y += book[13]; continue; }
    if (c >= 200) c = ((c - 200) << 8 | book[++i]) + 200;
    x = put(c - 1, x, y, true);
  }
  const s = [...(page + 1) + '/' + pages].map(ch => n - 11 + '0123456789/'.indexOf(ch)); let w = 0; for (const g of s) w = put(g, w, 110, false);
  x = 246 - w; for (const g of s) x = put(g, x, 110, true);
  return dots;
}
/* Page i as running text, with the pages around it for whole sentences:
 * { text, from, to }, the page itself being text.slice(from, to). */
function pageText(pages, i) {
  let text = '', from = 0, to = 0;
  for (let k = Math.max(0, i - 1); k <= i + 1 && k < pages.length; k++) for (let n = 0; n < pages[k].length; n++) {
    const l = pages[k][n], latin = /[\x21-\u024f]$/.test(text) && /^[\x21-\u024f]/.test(l);
    if (text) text += /^(  |\u3000)/.test(l) ? '\n' : latin && !/[^ ]-$/.test(text) ? ' ' : '';
    if (k === i && !n) from = text.length;
    text += l.trim(); if (k === i) to = text.length;
  }
  return { text, from, to };
}
const WORD = /[A-Za-z\u00c0-\u024f]+(?:['-][A-Za-z\u00c0-\u024f]+)*/g;
function sentenceAt(text, at, length) {
  const a = text.lastIndexOf('\n', at) + 1, b = (text + '\n').indexOf('\n', at), para = text.slice(a, b), p = at - a;
  let from = 0, to = para.length;
  for (const m of para.matchAll(/[.!?]["')\]]*\s+(?=["'(\[]*[A-Z])/g)) {
    if (/\b(Mr|Mrs|Ms|Dr|St|Prof)$/.test(para.slice(0, m.index))) continue;
    const e = m.index + m[0].length; if (e <= p) from = e; else { to = e; break; }
  }
  if (to - from > 220) {        /* very long: the part around the word */
    const f = Math.max(from, p - 110), e = Math.min(to, p + length + 100);
    return (f > from ? '...' + para.slice(para.indexOf(' ', f) + 1, p) : para.slice(f, p)) + (e < to ? para.slice(p, Math.max(p + length, para.lastIndexOf(' ', e))) + '...' : para.slice(p, e)).trim();
  }
  const s = para.slice(from, to).trim();
  return s.split('"').length % 2 ? s : s.replace(/^"|"$/, '');           /* half a pair of quotes */
}
/* The packets for the tag: the piece with the header goes last. */
function bookPieces(book) {
  const order = []; for (let i = 1; i * 4096 < book.length; i++) order.push(i); order.push(0);
  return order.map(n => {
    const b = book.subarray(n * 4096, (n + 1) * 4096), parts = []; let sum = 0; for (const v of b) sum = ((sum << 5) | (sum >>> 27)) ^ v;
    for (let i = 0; i < b.length; i += 30) { const p = new Uint8Array(3 + Math.min(30, b.length - i)); p[0] = 0x21; p[1] = i; p[2] = i >> 8; p.set(b.subarray(i, i + 30), 3); parts.push(p); }
    const end = new Uint8Array(8), d = new DataView(end.buffer); end[0] = 0x31; end[1] = n; d.setUint16(2, b.length, true); d.setUint32(4, sum >>> 0, true);
    return { n, parts, end };
  });
}
if (typeof module !== 'undefined') module.exports = { readFont, decodeText, layPages, encodePages, splitParts, textId, drawBookPage, bookPieces, pageText, sentenceAt, WORD, cleanText, breakLines, NOT_FIRST, NOT_LAST, BOOK_ROOM };
