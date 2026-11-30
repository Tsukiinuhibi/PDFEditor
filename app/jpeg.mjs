// JPEG helpers shared by the window (index.html) and pdf.js's worker (pdf-worker.mjs).
// a JPEG without its Exif segments (APP1 starting "Exif\0"); the same bytes when it has none
export function stripExif(d){
  if (!(d instanceof Uint8Array) || d.length < 4 || d[0] !== 0xff || d[1] !== 0xd8) return d;
  const keep = [[0, 2]]; let i = 2, cut = false;
  while (i + 4 <= d.length) {
    if (d[i] !== 0xff) break;
    let m = d[i + 1];
    if (m === 0xff) { i++; continue; }   // (fill bytes)
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { keep.push([i, i + 2]); i += 2; continue; }
    if (m === 0xda || m === 0xd9) break;   // (the picture's data from here on: kept as it is)
    const len = (d[i + 2] << 8) | d[i + 3];
    if (len < 2 || i + 2 + len > d.length) break;
    const isExif = m === 0xe1 && len >= 7 && d[i + 4] === 0x45 && d[i + 5] === 0x78 && d[i + 6] === 0x69 && d[i + 7] === 0x66 && d[i + 8] === 0;   // ("Exif\0", whatever follows)
    if (isExif) cut = true; else keep.push([i, i + 2 + len]);
    i += 2 + len;
  }
  if (!cut) return d;
  keep.push([i, d.length]);
  const out = new Uint8Array(keep.reduce((t, [a, b]) => t + b - a, 0)); let o = 0;
  for (const [a, b] of keep) { out.set(d.subarray(a, b), o); o += b - a; }
  return out;
}
