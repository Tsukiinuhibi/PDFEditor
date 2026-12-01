// 裁切頁面 (加頁 ▾ → 裁切頁面): a box dragged on a page is what stays of it (its /CropBox); 套用到 this page, all pages,
// odd or even pages, or pages typed in — each page keeps the same margins as seen (a turned page too). 還原整頁 takes
// the cropping off. One undo step; the file itself not changed.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, PDFName, StandardFonts, degrees } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const doc = await PDFDocument.create(), f = await doc.embedFont(StandardFonts.Helvetica);
for (let k = 1; k <= 4; k++) { const p = doc.addPage([595, 842]); p.drawText(`Page ${k}`, {x:250, y:420, size:24, font:f}); }
doc.getPage(2).setRotation(degrees(90));
const file = path.join(TMP, '掃描白邊.pdf'); fs.writeFileSync(file, await doc.save());
const before = fs.readFileSync(file);

const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 4), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
await win.click('[data-view="single"]').catch(() => {}); await win.waitForTimeout(400);
const sizes = () => Ev(() => window.__pdfapp.S.pages.map(p => [Math.round(p.w), Math.round(p.h)]));
const at = (x, y) => Ev(({x, y}) => { const a = window.__pdfapp, r = a.S.els[a.S.current].getBoundingClientRect(); return {x:r.left + x * a.S.scale, y:r.top + y * a.S.scale}; }, {x, y});
const drag = async (x0, y0, x1, y1) => { const a = await at(x0, y0), b = await at(x1, y1); await win.mouse.move(a.x, a.y); await win.mouse.down(); await win.mouse.move(b.x, b.y, {steps:8}); await win.mouse.up(); await win.waitForTimeout(800); };
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (el.type === 'radio' || el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
const press = label => Ev(l => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === l).click(), label);
const crops = async () => { const b64 = await Ev(() => { let s = ''; const b = window.__pdfapp.S.bytes; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); });
  const d = await PDFDocument.load(Buffer.from(b64, 'base64')); return d.getPages().map(p => { const c = p.node.lookup(PDFName.of('CropBox')); return c ? c.asArray().map(v => Math.round(v.asNumber())) : null; }); };

check('加頁 ▾ has 裁切頁面', await Ev(() => window.__pdfapp.menuItems('pageAdd').some(x => /裁切/.test(x))), await Ev(() => window.__pdfapp.menuItems('pageAdd')));
await Ev(() => window.__pdfapp.setTool('cropPage')); await win.waitForTimeout(400);
await drag(100, 100, 495, 742);
{ const m = await Ev(() => document.querySelector('#mask').classList.contains('show') ? {t:document.querySelector('#modal .mh').textContent, b:document.querySelector('#modal .mb').textContent} : null);
  check('a box dragged: 裁切頁面 asks which pages (the box\'s size said)', !!m && m.t === '裁切頁面' && /139/.test(m.b) && /226/.test(m.b), m); }   // (395 × 642 pt ≈ 139 × 226 mm)
await set('#cpAll', true); await press('裁切'); await win.waitForTimeout(3000);
{ const s = await sizes(), c = await crops();
  check('all pages: each 395 × 642 as seen; the turned page 642 × 395', JSON.stringify(s) === JSON.stringify([[395, 642], [395, 642], [642, 395], [395, 642]]), s);
  check('…page 1\'s /CropBox is the box (100 100 495 742)', JSON.stringify(c[0]) === '[100,100,495,742]', c); }
check('one undo step; the file itself not changed', await Ev(() => window.__pdfapp.S.undo.length) === 1 && fs.readFileSync(file).equals(before));
// 還原整頁 (the hint bar), all pages
await Ev(() => [...document.querySelectorAll('#hint button')].find(b => /還原整頁/.test(b.textContent)).click()); await win.waitForTimeout(800);
check('還原整頁 asks too', await Ev(() => document.querySelector('#modal .mh') && document.querySelector('#modal .mh').textContent) === '還原整頁');
await set('#cpAll', true); await press('還原'); await win.waitForTimeout(3000);
check('還原整頁: every page whole again', JSON.stringify(await sizes()) === JSON.stringify([[595, 842], [595, 842], [842, 595], [595, 842]]) && (await crops()).every(c => c === null), await sizes());
// odd pages only
await Ev(() => window.__pdfapp.setTool('cropPage')); await win.waitForTimeout(300);
await drag(50, 50, 545, 792);
await set('#cpOdd', true); await press('裁切'); await win.waitForTimeout(3000);
check('odd pages only: pages 1 and 3 cropped, 2 and 4 not', JSON.stringify(await sizes()) === JSON.stringify([[495, 742], [595, 842], [742, 495], [595, 842]]), await sizes());
await win.keyboard.press('Control+z'); await win.waitForTimeout(2500);
check('undo: as before', JSON.stringify(await sizes()) === JSON.stringify([[595, 842], [595, 842], [842, 595], [595, 842]]), await sizes());

// a document whose pages take their /CropBox from the page tree: 還原整頁 shows the whole page
{ const d2 = await PDFDocument.create(); for (let k = 0; k < 2; k++) d2.addPage([595, 842]);
  d2.catalog.lookup(PDFName.of('Pages')).set(PDFName.of('CropBox'), d2.context.obj([50, 50, 545, 792]));
  fs.writeFileSync(path.join(TMP, '繼承裁切.pdf'), await d2.save()); }
await app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), path.join(TMP, '繼承裁切.pdf')); await win.waitForTimeout(2500);
check('a page tree with a /CropBox: the pages show cropped', JSON.stringify(await sizes()) === JSON.stringify([[495, 742], [495, 742]]), await sizes());
await Ev(() => window.__pdfapp.setTool('cropPage')); await win.waitForTimeout(300);
await Ev(() => [...document.querySelectorAll('#hint button')].find(b => /還原整頁/.test(b.textContent)).click()); await win.waitForTimeout(800);
await set('#cpAll', true); await press('還原'); await win.waitForTimeout(3000);
check('…還原整頁: the whole page (its /MediaBox) shows', JSON.stringify(await sizes()) === JSON.stringify([[595, 842], [595, 842]]), await sizes());
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
