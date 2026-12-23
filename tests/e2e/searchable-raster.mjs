// Pages made into pictures (塗黑, 轉成灰階, 平面化; Chromium): their words can still be found and copied, written where they stand but not seen —
// except what a 塗黑 box covers, even in part, and what could not be seen before: none of that is left anywhere in the file.
import { start, check, done, lib, fontkit, TTF } from './_files.mjs';
import zlib from 'zlib';
const { PDFDocument, PDFName, PDFRawStream, StandardFonts, degrees, rgb } = lib, N = PDFName.of, x = await start(), {pg, Ev, W} = x;
const H = 842, d = await PDFDocument.create(); d.registerFontkit(fontkit);
const C = await d.embedFont(TTF(), {subset:true}), T = await d.embedFont(StandardFonts.TimesRoman), wd = (f, t, s) => f.widthOfTextAtSize(t, s);
const CN = '客戶姓名王小明住址臺北市中正區電話保密', EN = 'The WWWWiiii account 98765432 belongs to somebody else entirely', ROT = '旋轉頁面的機密代號ABC請保留';
{ const p = d.addPage([595, H]); p.drawText(CN, {x:60, y:H - 100, size:14, font:C}); p.drawText(EN, {x:60, y:H - 140, size:14, font:T}); p.drawText('下一行沒有塗黑', {x:60, y:H - 160, size:14, font:C});
  p.drawText('COVERED before', {x:60, y:H - 220, size:14, font:T}); p.drawRectangle({x:55, y:H - 226, width:130, height:20, color:rgb(0, 0, 0)}); p.drawText('invisible white', {x:60, y:H - 260, size:14, font:T, color:rgb(1, 1, 1)});
  p.drawText('Line half covered', {x:60, y:H - 300, size:14, font:T}); p.drawRectangle({x:60 + wd(T, 'Line half', 14) - 1, y:H - 306, width:70, height:20, color:rgb(0, 0, 0)}); }
{ const p = d.addPage([595, H]); p.drawText(ROT, {x:200, y:300, size:16, font:C, rotate:degrees(90)}); p.setRotation(degrees(90)); }
{ // a scan with words under it that are not shown (another program's reading)
  const p = d.addPage([595, H]); p.drawText('掃描的字 SCANNED', {x:60, y:H - 100, size:20, font:C}); p.drawText('HIDDEN READING', {x:60, y:H - 100, size:20, font:T, opacity:0}); }
{ const p = d.addPage([595, H]); p.drawText('裁切後看得到', {x:60, y:H - 100, size:20, font:C}); p.drawText('OUTSIDE the crop', {x:60, y:H - 700, size:20, font:T}); p.setCropBox(40, H - 300, 500, 280); }
const base = Buffer.from(await d.save());
await x.open('資料.pdf', base);
// every stream of the file unpacked, for looking for what must not be there: as it is, and as the hex codes of a hidden font
async function everything(b){
  const p = await PDFDocument.load(b, {updateMetadata:false}); let s = b.toString('latin1');
  for (const [, o] of p.context.enumerateIndirectObjects()) if (o instanceof PDFRawStream) { const raw = Buffer.from(o.contents); let u = raw; try { u = zlib.inflateSync(raw); } catch (_) {} s += '\n' + u.toString('latin1'); } else s += '\n' + String(o);
  return s;
}
const hex = t => Buffer.from(t, 'utf16le').swap16().toString('hex').toUpperCase(), holds = (all, t) => all.includes(t) || all.toUpperCase().includes(hex(t));
const text = async i => (await x.text(i)).replace(/\s+/g, ' ');
const find = async q => { await pg.keyboard.press('Control+f'); await W(150); await pg.fill('#findQ', q); await W(700); const r = await Ev(() => ({n:window.__pdfapp.find().n, b:[...document.querySelectorAll('.fhit')].map(f => { const p = f.closest('.ovl').getBoundingClientRect(), r = f.getBoundingClientRect(), k = window.__pdfapp.S.scale; return [r.x - p.x, r.y - p.y, r.width, r.height].map(v => Math.round(v / k)); })})); await pg.keyboard.press('Escape'); await W(150); return r; };
const redact = async (i, a, b) => { await x.tool('redact'); const p = await x.at(i, ...a), q = await x.at(i, ...b); await x.change(async () => { await pg.mouse.move(...p); await pg.mouse.down(); await pg.mouse.move(...q, {steps:5}); await pg.mouse.up(); }); };
// the same place: along the line, and its middle (how high a box is depends on the font)
const near = (a, b, e = 3) => Math.abs(a - b) <= e, same = (a, b) => near(a.b[0][0], b.b[0][0]) && near(a.b[0][2], b.b[0][2]) && near(a.b[0][1] + a.b[0][3] / 2, b.b[0][1] + b.b[0][3] / 2, 4);
const e0 = await find('entirely'), z0 = await find('下一行沒有塗黑'); await Ev(() => window.__pdfapp.scrollToPage(1)); await W(500); const r0 = await find('請保留');
await Ev(() => window.__pdfapp.scrollToPage(0)); await W(400);

// 塗黑: 王小明, and part of a number (from the middle of its second figure)
await redact(0, [60 + 14 * 4 + 2, 88], [60 + 14 * 7 - 2, 103]);
{ const a = 60 + wd(T, 'The WWWWiiii account 9', 14), b = 60 + wd(T, 'The WWWWiiii account 98765432', 14); await redact(0, [a + 4, 129], [b - 1, 143]); }
await x.act('applyRedact', 500); { const m = await x.modal(); check('套用塗黑的視窗說明：其他文字仍可以搜尋和複製', /仍(然)?可以搜尋/.test(m), m.slice(0, 260)); } await x.change(() => x.ok(100));
{ const t = await text(0), all = await everything(await x.bytes());
  check('同一頁其他的字還在：同一行前後、別行', /客戶姓名/.test(t) && /住址臺北市中正區電話保密/.test(t) && /WWWWiiii account 9/.test(t) && /belongs to somebody else entirely/.test(t) && /下一行沒有塗黑/.test(t), t);
  check('塗黑的字完全沒有留下：王小明', !/[王小明]/.test(t) && !['王小明', '小明', '王小'].some(q => holds(all, q)), t);
  check('…只塗到一半的字也拿掉：98765432 只剩下沒塗到的 9', !/8|7|6|5|4|3|2/.test(t) && !['98765432', '8765432', '765', '5432'].some(q => holds(all, q)), t);
  check('原本就被黑框蓋住的字，不會因此變成搜尋得到', !/COVERED/.test(t) && !holds(all, 'COVERED'), t);
  check('…一行只蓋住後半：前半留著，蓋住的沒有', /Line half/.test(t) && !/covered/.test(t) && !holds(all, 'covered'), t);
  check('看不見的白字也不會留下', !/invisible/.test(t) && !holds(all, 'invisible'), t);
  const e1 = await find('entirely'), z1 = await find('下一行沒有塗黑'); check('搜尋得到，標示的位置和原本一樣', e1.n === 1 && z1.n === 1 && same(e0, e1) && same(z0, z1), [e0, e1, z0, z1]);
  check('搜尋塗掉的字：沒有', (await find('王小明')).n === 0 && (await find('8765')).n === 0);
  const px = await Ev(async () => { const p = await window.__pdfapp.S.pdf.getPage(1), v = p.getViewport({scale:1}), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; await p.render({canvasContext:c.getContext('2d'), viewport:v}).promise; const g = c.getContext('2d'), at = (X, Y) => [...g.getImageData(X, Y, 1, 1).data].slice(0, 3); return [at(140, 95), at(300, 400)]; });
  check('畫面上還是塗黑的，文字層看不見', px[0].every(v => v < 40) && px[1].every(v => v > 240), px); }

// the turned page
await Ev(() => window.__pdfapp.scrollToPage(1)); await W(500); { const a = 300 + wd(C, '旋轉頁面的機密代號', 16), b = a + wd(C, 'ABC', 16); await redact(1, [a + .6, 187], [b - .6, 202]); }   // (/Rotate 90: the text runs to the right from x = 300, its baseline at y = 200)
await x.act('applyRedact', 500); await x.change(() => x.ok(100)); await Ev(() => window.__pdfapp.scrollToPage(1)); await W(500);
{ const t = await text(1), all = await everything(await x.bytes()), r1 = await find('請保留'); check('旋轉的頁面也一樣', /旋轉頁面的機密代號/.test(t) && /請保留/.test(t) && !/ABC/.test(t) && !holds(all, 'ABC') && r1.n === 1 && same(r0, r1), [t, r0, r1]); }

// 灰階、平面化
for (const [a, name] of [['grayPages', '轉成灰階'], ['flattenPages', '平面化']]) {
  await x.open(`${name}.pdf`, base); await x.act(a, 500); const m = await x.modal(); await x.change(() => x.ok(100)); const t = [await text(0), await text(1), await text(2), await text(3)];
  check(`${name}：每一頁的字都還能搜尋，視窗也這樣說明`, t[0].includes(CN) && t[0].replace(/ /g, '').includes(EN.replace(/ /g, '')) && t[1].includes(ROT) && /掃描的字/.test(t[2]) && /仍(然)?可以搜尋/.test(m), [t, m.slice(0, 160)]);
  check(`…${name}：裁切掉、看不到的字不會變成搜尋得到`, /裁切後看得到/.test(t[3]) && !/OUTSIDE/.test(t[3]) && !holds(await everything(await x.bytes()), 'OUTSIDE'), t[3]);
  await x.undo(); check(`…${name}可以復原`, (await text(0)).includes('COVERED')); }

// copied with the select tool from a page that was made into a picture
await x.open('再一份.pdf', base); await x.act('grayPages', 500); await x.change(() => x.ok(100)); await x.tool('select');
await Ev(() => { window.__clip = []; navigator.clipboard.writeText = async t => { window.__clip.push(t); }; });
{ const p = await x.at(0, 100, 96); await pg.mouse.move(...p); await W(400); await pg.mouse.click(...p, {clickCount:3, delay:15}); await W(300); await pg.keyboard.press('Control+c'); await W(200); const c = await Ev(() => window.__clip.join()); check('轉成圖片的頁面，照樣可以選字複製', c === CN, c); }
await done(x);
