// 文字辨識, vertical text (a scan of sans-serif columns): a paragraph of three columns, an address with upright digits and a
// three-character name. The name's box is not tall enough to be taken for vertical: read across it came back one
// character a line, now joined and marked 直書; asked for 直書 it used to read one character of three (now also read as
// one block of vertical lines, psm 5). One column is also read across a line per character (better on Ming print and
// digits) but only kept when it reads more: here the vertical reading stays.
import { openBrowser, ROOT } from './_browser.mjs';
import path from 'path';
let failed = 0; const check = (n, ok, d = '') => { console.log(`${ok ? '✔' : '✘'} ${n}${d !== '' ? '  ' + JSON.stringify(d) : ''}`); if (!ok) failed++; };
const o = await openBrowser(['C:\\v.pdf'], {pdf:path.join(ROOT, 'tests/e2e/fixtures/ocr-vertical.pdf')}); if (!o) process.exit(0);
const {browser, page:pg} = o, Ev = pg.evaluate.bind(pg);
await Ev(() => { window.__pick = ['C:\\v.pdf']; window.__pdfapp.actions.open(); }); await pg.waitForTimeout(2500);
const read = (b, dir = null) => Ev(async ([b, dir]) => {
  await window.__pdfapp.readRegion(0, {x:b[0], y:b[1], w:b[2], h:b[3]}, {image:true, dir});
  const src = [...document.querySelectorAll('body *')].map(x => x.childNodes.length === 1 && x.textContent).find(t => t && /^影像辨識・/.test(t)) || '';
  return {t:window.__pdfapp.ocrText().replace(/\n/g, ''), src};
}, [b.map(v => v * 72 / 300), dir]);
const para = [0, 0, 336, 958], addr = [336, 0, 176, 958], name = [512, 0, 176, 268];
{ const r = await read(para); check('three columns: read right to left, every character', r.t === '春天的早晨，陽光照在湖面上。遠處傳來鳥叫聲，令人心情愉快。我們沿著小路慢慢走回家。' && /直書/.test(r.src), r); }
{ const r = await read(addr); check('an address with upright digits', r.t === '台北市信義區松仁路100號3樓' && /直書/.test(r.src), r); }
{ const r = await read(name); check('a short column (a name), direction left to the program: joined, 直書', r.t === '王大明' && /直書/.test(r.src), r); }
{ const r = await read(name, 'v'); check('… asked for 直書: all three characters', r.t === '王大明', r); }
{ const r = await read(name, 'h'); check('… asked for 橫書: left as read (a line each)', r.t === '王大明' && /橫書/.test(r.src), r); }
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
if (failed) process.exitCode = 1;
await browser.close();
