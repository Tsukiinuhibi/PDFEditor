// 用圖片建立 PDF (開啟 ▾ → 用圖片建立 PDF): pictures (JPEG, PNG…) chosen become a new document, one picture a page, in
// the order set (↑ ↓, ×, 加入圖片…). Page size: A4 or Letter turned to suit each picture, or each picture's own size;
// margin none or 10 mm. A phone photo turned by its EXIF orientation comes out upright. The new tab is not saved yet.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, PDFName, PDFDict, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const doc = await PDFDocument.create(); doc.addPage([595, 842]).drawText('start', {x:60, y:760, size:20, font:await doc.embedFont(StandardFonts.Helvetica)});
const file = path.join(TMP, 'start.pdf'); fs.writeFileSync(file, await doc.save());
const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 1), null, {timeout:30000});
await win.waitForTimeout(1200);
const Ev = win.evaluate.bind(win);

// the pictures, drawn in the window: a landscape PNG, a portrait JPEG, a JPEG stored 200 × 100 with EXIF orientation 6
// (shown turned: 100 × 200, its red end at the top)
const pics = await Ev(async () => {
  const make = async (w, h, type, paint) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); paint(g, w, h);
    const b = await new Promise(r => c.toBlob(r, type, .9)); return [...new Uint8Array(await b.arrayBuffer())]; };
  return {
    land:await make(400, 300, 'image/png', (g, w, h) => { g.fillStyle = '#3a7'; g.fillRect(0, 0, w, h); }),
    port:await make(300, 500, 'image/jpeg', (g, w, h) => { g.fillStyle = '#37a'; g.fillRect(0, 0, w, h); }),
    exif:await make(200, 100, 'image/jpeg', (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#f00'; g.fillRect(0, 0, 40, h); }),
  }; });
const exifSeg = (() => { const tiff = Buffer.from([0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0]);
  const body = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]), len = body.length + 2; return Buffer.concat([Buffer.from([0xff, 0xe1, len >> 8, len & 255]), body]); })();
const exifJpg = (b => Buffer.concat([b.subarray(0, 2), exifSeg, b.subarray(2)]))(Buffer.from(pics.exif));
const P = n => path.join(TMP, n);
fs.writeFileSync(P('1_風景.png'), Buffer.from(pics.land)); fs.writeFileSync(P('2_直.jpg'), Buffer.from(pics.port)); fs.writeFileSync(P('3_手機.jpg'), exifJpg);

check('開啟 ▾ has 用圖片建立 PDF', await Ev(() => window.__pdfapp.menuItems('openm').some(x => /圖片/.test(x))), await Ev(() => window.__pdfapp.menuItems('openm')));
await win.setInputFiles('#fImgPdf', [P('1_風景.png'), P('2_直.jpg'), P('3_手機.jpg')]); await win.waitForTimeout(1500);
{ const m = await Ev(() => ({t:document.querySelector('#modal .mh').textContent, rows:[...document.querySelectorAll('#modal [data-ip]')].map(r => r.textContent.trim())}));
  check('the window lists the three pictures in order', m.t === '用圖片建立 PDF' && m.rows.length === 3 && /風景/.test(m.rows[0]) && /手機/.test(m.rows[2]), m); }
// the landscape one down (to second)
await Ev(() => document.querySelector('#modal [data-ip="0"] [data-down]').click()); await win.waitForTimeout(300);
const press = label => Ev(l => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === l).click(), label);
await press('建立'); await win.waitForTimeout(4000);
const st = await Ev(() => ({name:window.__pdfapp.S.name, n:window.__pdfapp.S.pages.length, dirty:window.__pdfapp.S.dirty, sizes:window.__pdfapp.S.pages.map(p => [Math.round(p.w), Math.round(p.h)])}));
check('a new tab, not saved yet, three pages', st.name === '圖片.pdf' && st.n === 3 && st.dirty, st);
check('A4, turned to suit each: portrait, landscape (the moved one), portrait (the phone photo, upright)', JSON.stringify(st.sizes) === JSON.stringify([[595, 842], [842, 595], [595, 842]]), st.sizes);
{ const b64 = await Ev(() => { let s = ''; const b = window.__pdfapp.S.bytes; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); });
  const d = await PDFDocument.load(Buffer.from(b64, 'base64'));
  const im = k => { const xo = d.getPage(k).node.Resources().lookup(PDFName.of('XObject'), PDFDict), x = xo.lookup(xo.keys()[0]); return [x.dict.get(PDFName.of('Width')).asNumber(), x.dict.get(PDFName.of('Height')).asNumber()]; };
  check('…the phone photo stored upright (100 × 200)', JSON.stringify(im(2)) === '[100,200]', im(2)); }
{ const px = await Ev(async () => { const pg = window.__pdfapp.S.pages[2], vp = pg.page.getViewport({scale:.5}), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await pg.page.render({canvasContext:c.getContext('2d'), viewport:vp}).promise; const g = c.getContext('2d'), at = (x, y) => [...g.getImageData(Math.round(x * c.width), Math.round(y * c.height), 1, 1).data.slice(0, 3)];
    return {top:at(.5, .08), bottom:at(.5, .8)}; });
  check('…its red end at the top, as the phone showed it', px.top[0] > 200 && px.top[1] < 80 && px.bottom[1] > 200, px); }
// own size, 10 mm margin
await win.setInputFiles('#fImgPdf', [P('1_風景.png')]); await win.waitForTimeout(1500);
await Ev(() => { const s = document.querySelector('#ipSize'); s.value = 'own'; s.dispatchEvent(new Event('change', {bubbles:true})); const m = document.querySelector('#ipMargin'); m.value = '10'; m.dispatchEvent(new Event('change', {bubbles:true})); });
await press('建立'); await win.waitForTimeout(3000);
{ const s = await Ev(() => window.__pdfapp.S.pages.map(p => [Math.round(p.w), Math.round(p.h)]));
  check('own size (96 dpi: 400 × 300 px = 300 × 225 pt) plus 10 mm each side', JSON.stringify(s) === JSON.stringify([[357, 282]]), s); }

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
