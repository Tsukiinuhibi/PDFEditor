// 塗黑: boxes marked with the 塗黑 tool (red dashed, like any object: moved, resized, deleted), then 套用塗黑: each page
// with marks becomes one picture with the boxes black — nothing under them stays in the file (text, pictures, drawn
// lines, the page's notes); the other pages are untouched. One undo step; the file itself is not changed.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const doc = await PDFDocument.create(), f = await doc.embedFont(StandardFonts.Helvetica);
const p1 = doc.addPage([595, 842]); p1.drawText('Name: SECRET123', {x:80, y:700, size:24, font:f}); p1.drawText('Keep this line', {x:80, y:500, size:24, font:f});
const p2 = doc.addPage([595, 842]); p2.drawText('Page two stays', {x:80, y:700, size:24, font:f});
const file = path.join(TMP, '個資.pdf'); fs.writeFileSync(file, await doc.save());
const before = fs.readFileSync(file);

const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 2), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
await win.click('[data-view="single"]').catch(() => {}); await win.waitForTimeout(400);
const at = (x, y) => Ev(({x, y}) => { const a = window.__pdfapp, r = a.S.els[0].getBoundingClientRect(); return {x:r.left + x * a.S.scale, y:r.top + y * a.S.scale}; }, {x, y});
const texts = i => Ev(async i => (await window.__pdfapp.S.pages[i].page.getTextContent()).items.map(t => t.str).join('|'), i);

// mark the box over SECRET123 (page 1, from the top: 842 - 700 = 142; text about 24 high)
await Ev(() => window.__pdfapp.setTool('redact')); await win.waitForTimeout(300);
{ const a = await at(150, 112), b = await at(300, 150); await win.mouse.move(a.x, a.y); await win.mouse.down(); await win.mouse.move(b.x, b.y, {steps:6}); await win.mouse.up(); await win.waitForTimeout(2500); }
{ const anns = await Ev(async () => (await window.__pdfapp.getAnns(0)).map(a => ({sub:a.subtype, label:a.label, w:Math.round(a.w)})));
  check('the 塗黑 tool marks a box (an object, not yet applied: the text is still there)', anns.some(a => /塗黑/.test(a.label)) && /SECRET123/.test(await texts(0)), anns); }
check('the bar offers 套用塗黑 (1 處)', await Ev(() => [...document.querySelectorAll('#hint button')].some(b => /套用塗黑/.test(b.textContent) && /1/.test(b.textContent))));
await Ev(() => { window.__pdfapp.actions.applyRedact(); }); await win.waitForTimeout(800);
{ const m = await Ev(() => document.querySelector('#mask').classList.contains('show') ? document.querySelector('#modal').textContent : null);
  check('套用塗黑 asks first (the page becomes a picture, the boxes\' content deleted for good)', !!m && /第 1 頁/.test(m) && /圖片/.test(m), m); }
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => /套用/.test(b.textContent)).click()); await win.waitForTimeout(5000);
{ const t0 = await texts(0), t1 = await texts(1), anns = await Ev(async () => (await window.__pdfapp.getAnns(0)).length);
  check('page 1: no text left in it at all (SECRET123 gone), no marks or notes left', t0 === '' && anns === 0, {t0, anns});
  check('page 2: untouched', /Page two stays/.test(t1), t1); }
{ const px = await Ev(async () => { const S = window.__pdfapp.S, pg = S.pages[0], vp = pg.page.getViewport({scale:1}), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await pg.page.render({canvasContext:c.getContext('2d'), viewport:vp}).promise; const g = c.getContext('2d'), p = (x, y) => [...g.getImageData(x, y, 1, 1).data.slice(0, 3)];
    return {box:p(220, 132), keep:p(500, 360)}; });
  check('the box is black; the rest of the page shows as before (white around)', px.box.every(v => v < 40) && px.keep.every(v => v > 200), px); }
check('one undo step; the file itself not changed', await Ev(() => window.__pdfapp.S.undo.length) === 2 && fs.readFileSync(file).equals(before));
await win.keyboard.press('Control+z'); await win.waitForTimeout(3000);
check('undo: the text back', /SECRET123/.test(await texts(0)));

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
