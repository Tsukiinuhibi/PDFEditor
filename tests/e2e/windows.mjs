// 多視窗: a tab moved into a window of its own — from its menu (移到新視窗, 在新視窗左右並排: the two windows side by side,
// each half the screen) or by dragging it out of the tab bar — keeps its changes not saved and its undo steps; the
// window it left no longer has it (nothing asked). 開啟 ▾ → 新視窗 opens an empty one. A window opened later does not
// offer to restore another window's backups.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const make = async (label) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let k = 1; k <= 2; k++) d.addPage([595, 842]).drawText(`${label} ${k}`, {x:60, y:760, size:24, font:f}); return d.save(); };
const P = n => path.join(TMP, n);
fs.writeFileSync(P('原.pdf'), await make('Orig')); fs.writeFileSync(P('改.pdf'), await make('Edit')); fs.writeFileSync(P('三.pdf'), await make('Third'));

const { app } = await launchPath(P('原.pdf'));
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000});
await win.waitForTimeout(1200);
const openIn = (p) => app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows().find(w => w.id === 1).webContents.send('open-path', p), p);   // (the first window)
const tabs = w => w.evaluate(() => [...document.querySelectorAll('.dtab .nm')].map(x => x.textContent));
const ready = async w => { w.on('pageerror', e => console.log('PAGEERR2', e.message)); await w.waitForFunction(() => !!window.__pdfapp, null, {timeout:30000}); await w.waitForTimeout(1500); return w; };
const bounds = () => app.evaluate(({BrowserWindow, screen}) => BrowserWindow.getAllWindows().map(w => ({b:w.getBounds(), wa:screen.getDisplayMatching(w.getBounds()).workArea, t:w.webContents.getURL() && w.id})));

await openIn(P('改.pdf')); await win.waitForTimeout(2500);
await win.evaluate(() => window.__pdfapp.actions.rotR()); await win.waitForTimeout(2500);   // (改.pdf changed, not saved: one undo step)
check('two tabs, 改.pdf changed', JSON.stringify(await tabs(win)) === JSON.stringify(['原.pdf', '改.pdf']) && await win.evaluate(() => window.__pdfapp.S.dirty && window.__pdfapp.S.undo.length === 1));

// the tab's menu: 在新視窗左右並排
await win.evaluate(() => { const t = [...document.querySelectorAll('.dtab')].find(x => /改/.test(x.textContent)); t.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, clientX:200, clientY:100})); }); await win.waitForTimeout(400);
check('the tab\'s menu offers 移到新視窗 and 在新視窗左右並排', await win.evaluate(() => { const t = document.querySelector('#ctx').textContent; return /移到新視窗/.test(t) && /左右並排/.test(t); }));
const nw = app.waitForEvent('window');
await win.evaluate(() => [...document.querySelectorAll('#ctx button')].find(b => /左右並排/.test(b.textContent)).click());
const w2 = await ready(await nw);
await w2.waitForFunction(() => window.__pdfapp.S.pages.length === 2, null, {timeout:20000}).catch(() => {});
{ const s = await w2.evaluate(() => ({name:window.__pdfapp.S.name, dirty:window.__pdfapp.S.dirty, undo:window.__pdfapp.S.undo.length, w:Math.round(window.__pdfapp.S.pages[0].w), path:window.__pdfapp.S.handle && window.__pdfapp.S.handle.path}));
  check('a new window with 改.pdf: its change kept (turned, not saved, one undo step), belonging to its file', s.name === '改.pdf' && s.dirty && s.undo === 1 && s.w === 842 && s.path === P('改.pdf'), s); }
check('…the first window no longer has it (nothing asked)', JSON.stringify(await tabs(win)) === JSON.stringify(['原.pdf']) && !(await win.evaluate(() => document.querySelector('#mask').classList.contains('show'))));
{ const b = await bounds(), [a, c] = b.map(x => x.b).sort((p, q) => p.x - q.x), wa = b[0].wa;
  check('…side by side: each half the screen', Math.abs(a.x - wa.x) <= 2 && Math.abs(c.x - (wa.x + wa.width / 2)) <= 3 && Math.abs(a.width - wa.width / 2) <= 3 && Math.abs(c.width - wa.width / 2) <= 3, b); }
await w2.keyboard.press('Control+z'); await w2.waitForTimeout(2500);
check('undo in the new window: the page upright again', await w2.evaluate(() => Math.round(window.__pdfapp.S.pages[0].w)) === 595);

// dragged out of the tab bar (held by its name, not the × beside it)
await openIn(P('三.pdf')); await win.waitForTimeout(2500);
const nw3 = app.waitForEvent('window');
{ const r = await win.evaluate(() => { const t = [...document.querySelectorAll('.dtab')].find(x => /三/.test(x.textContent)).querySelector('.nm').getBoundingClientRect(); return {x:t.x + t.width / 2, y:t.y + t.height / 2}; });
  await win.mouse.move(r.x, r.y); await win.mouse.down(); await win.mouse.move(r.x + 40, r.y + 120, {steps:6}); await win.mouse.move(r.x + 80, r.y + 260, {steps:6});
  check('…dragging it down out of the bar says it will open in a new window', await win.evaluate(() => /新視窗/.test((document.querySelector('.tab-ghost') || {}).textContent || '')));
  await win.mouse.up(); }
const w3 = await ready(await nw3);
await w3.waitForFunction(() => window.__pdfapp.S.name === '三.pdf', null, {timeout:20000}).catch(() => {});
check('a tab dragged out of the bar: a window of its own', await w3.evaluate(() => window.__pdfapp.S.name) === '三.pdf' && JSON.stringify(await tabs(win)) === JSON.stringify(['原.pdf']));

// 新視窗: empty; another window's backups not offered there
await win.evaluate(() => window.__pdfapp.actions.rotR()); await win.waitForTimeout(2500); await win.evaluate(() => window.__pdfapp.backupNow()); await win.waitForTimeout(1500);
check('開啟 ▾ has 新視窗', await win.evaluate(() => window.__pdfapp.menuItems('openm').some(x => /新視窗/.test(x))));
const nw4 = app.waitForEvent('window');
await win.evaluate(() => { window.__pdfapp.actions.newWindow(); });
const w4 = await ready(await nw4); await w4.waitForTimeout(2000);
check('新視窗: an empty window, nothing offered to restore (the first window\'s backup is its own)', await w4.evaluate(() => window.__pdfapp.S.pages.length) === 0 && !(await w4.evaluate(() => document.querySelector('#mask').classList.contains('show'))));
check('four windows open', (await bounds()).length === 4);

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
