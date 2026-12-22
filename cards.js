/* Draws the two 250x122 pictures of a word and packs them for the tag.
 * Same layout as tools/make_cards.py. */
const LAT = '"DV",sans-serif', CJK = '"Noto Sans CJK SC","Noto Sans SC",system-ui,sans-serif';
function sheet() {
  const c = document.createElement('canvas'); c.width = 250; c.height = 122;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, 250, 122); g.fillStyle = '#000'; return g;
}
/* Largest size at which the text fits; its ink is centred on y by the given sample. */
function line(g, text, weight, family, size, width, y, sample) {
  do g.font = weight + ' ' + size + 'px ' + family; while (g.measureText(text).width > width && size-- > 9);
  const m = g.measureText(sample || text); g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.fillText(text, 125, Math.round(y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2));
}
function finish(g, limit) {             /* pure black and white */
  const im = g.getImageData(0, 0, 250, 122), dark = new Uint8Array(250 * 122);
  for (let i = 0; i < dark.length; i++) {
    dark[i] = im.data[i * 4] < limit ? 1 : 0;
    im.data.fill(dark[i] ? 0 : 255, i * 4, i * 4 + 3); im.data[i * 4 + 3] = 255;
  }
  return { dark, view: im };
}
function wordPicture(w) {
  const g = sheet();
  line(g, w.w, 'bold', LAT, 44, 238, 29, 'xp');
  line(g, (w.ipa + '  ' + w.pos).trim() || ' ', 'normal', LAT + ',' + CJK, 17, 238, 66, '/');
  g.fillRect(7, 81, 237, 2);
  line(g, w.zh || ' ', 'bold', CJK, 24, 240, 102, '国');
  return finish(g, 150);
}
function sentencePicture(w) {
  const g = sheet(), text = w.ex || w.w, at0 = text.toLowerCase().indexOf(w.w.toLowerCase());
  let at = 0; const words = text.split(/\s+/).map(t => { const b = at0 >= 0 && at < at0 + w.w.length && at + t.length > at0; at += t.length + 1; return [t, b]; });
  const font = (b, s) => { g.font = (b ? 'bold ' : 'normal ') + s + 'px ' + LAT + ',' + CJK; };
  let size = 22, rows, h;
  for (; ; size--) {
    font(0, size); const space = g.measureText(' ').width; rows = [[]]; let x = 0, wide = 0; h = Math.floor(size * 5 / 4);
    for (const [t, b] of words) {
      font(b, size); const n = g.measureText(t).width;
      if (rows[rows.length - 1].length && x + n > 238) { rows.push([]); x = 0; }
      rows[rows.length - 1].push([t, b, x]); x += n; wide = Math.max(wide, x); x += space;
    }
    if ((rows.length * h <= 118 && wide <= 238) || size <= 9) break;
  }
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  let y = Math.max(0, Math.floor((122 - rows.length * h) / 2));
  for (const r of rows) { for (const [t, b, x] of r) { font(b, size); g.fillText(t, 6 + Math.round(x), y + Math.round(h * .78)); } y += h; }
  return finish(g, 150);
}
const pictures = w => [wordPicture(w), sentencePicture(w)];
/* The tag's own order: 250 rows of 16 bytes, top of the picture first in a
 * row, right edge first; each row xor the one before; byte columns in turn. */
function pack(dark) {
  const p = new Uint8Array(4000).fill(255), b = new Uint8Array(4000), o = [];
  for (let y = 0; y < 122; y++) for (let x = 0; x < 250; x++) if (dark[y * 250 + x]) p[(249 - x) * 16 + (y >> 3)] &= ~(128 >> (y & 7));
  let k = 0; for (let c = 0; c < 16; c++) for (let r = 0; r < 250; r++) b[k++] = p[r * 16 + c] ^ (r ? p[(r - 1) * 16 + c] : 255);
  for (let i = 0; i < 4000;) {          /* PackBits */
    let n = 1; while (i + n < 4000 && n < 128 && b[i + n] === b[i]) n++;
    if (n > 2) { o.push(127 + n, b[i]); i += n; continue; }
    let j = i; while (j < 4000 && j - i < 128 && !(j + 2 < 4000 && b[j] === b[j + 1] && b[j] === b[j + 2])) j++;
    o.push(j - i - 1, ...b.subarray(i, j)); i = j;
  }
  return Uint8Array.from(o);
}
function message(w) {
  const [a, b] = pictures(w).map(p => pack(p.dark)), data = new Uint8Array(a.length + b.length);
  data.set(a); data.set(b, a.length);
  if (data.length > 4080) throw new Error(w.w + ' 的例句太长，存不下，换个短点的');
  let sum = 0, id = 2166136261;
  for (const v of data) sum = ((sum << 5) | (sum >>> 27)) ^ v;
  for (const v of new TextEncoder().encode(w.w.toLowerCase())) id = Math.imul(id ^ v, 16777619);
  const start = new Uint8Array(13), d = new DataView(start.buffer);
  start[0] = 0x20; d.setUint32(1, id >>> 0, true); d.setUint16(5, a.length, true); d.setUint16(7, b.length, true); d.setUint32(9, sum >>> 0, true);
  const parts = [];
  for (let i = 0; i < data.length; i += 30) { const p = new Uint8Array(3 + Math.min(30, data.length - i)); p[0] = 0x21; p[1] = i; p[2] = i >> 8; p.set(data.subarray(i, i + 30), 3); parts.push(p); }
  return { start, parts };
}
