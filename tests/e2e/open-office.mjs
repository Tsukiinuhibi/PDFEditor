// 開啟 PowerPoint／Excel 檔: like a Word file (open-word.mjs), a PowerPoint or Excel file (from 開啟, given to the program,
// from the recent files) is turned into a PDF by that program and opens in a new tab as that PDF (named .pdf, saved as a
// new file next to it; the original is never written). Linux has neither: the real handler says so; then word:open is
// replaced by a fake Office here.
import { launch, TMP } from './_env.mjs';
import { PDFDocument } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const { app } = await launch('first.pdf');
// Simulate a computer without Office while exercising the real IPC handlers.
if (process.platform === 'win32') await app.evaluate(({app}) => {
  const office = process.mainModule.require(app.getAppPath() + '/word.js');
  office.officeVersion = office.wordVersion = async () => 0;
});
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
const send = p => app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), p);
const toasts = () => Ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent));
const clearToasts = () => Ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
const tabs = () => Ev(() => [...document.querySelectorAll('.dtab .nm')].map(t => t.textContent));
const modal = () => Ev(() => document.querySelector('#mask').classList.contains('show') ? document.querySelector('#modal').textContent : null);
const pptx = path.join(TMP, '季報 簡報.pptx'); fs.writeFileSync(pptx, 'PK not really slides');
const xlsx = path.join(TMP, '預算.xlsx'); fs.writeFileSync(xlsx, 'PK not really a sheet');
const before = fs.readFileSync(pptx);

// ---- the real handler, without PowerPoint / Excel: said plainly ------------------------------------------------------
await send(pptx); await win.waitForTimeout(2500);
{ const t = await toasts(); check('no PowerPoint on this computer: says Microsoft PowerPoint is needed; no new tab', t.some(x => /Microsoft PowerPoint/.test(x)) && (await tabs()).length === 1, {t, tabs:await tabs()}); }
await clearToasts(); await send(xlsx); await win.waitForTimeout(2500);
{ const t = await toasts(); check('no Excel: says Microsoft Excel is needed', t.some(x => /Microsoft Excel/.test(x)) && (await tabs()).length === 1, t); }

// ---- a fake Office in the main process -------------------------------------------------------------------------------
const mk = await PDFDocument.create(); for (let i = 0; i < 3; i++) mk.addPage([720, 405]);
const PDF64 = Buffer.from(await mk.save()).toString('base64');
await app.evaluate(({ipcMain}, PDF64) => {
  global.__w = {calls:[], cancelled:[]};
  ipcMain.removeHandler('word:open'); ipcMain.handle('word:open', async (_e, id, p) => {
    global.__w.calls.push({id, p});
    if (/slow/.test(p)) { await new Promise(r => { global.__w.release = r; }); return {ok:false, why:'cancel'}; }
    if (/locked/.test(p)) return {ok:false, why:'password', msg:'「locked.xlsx」有密碼保護，請先在 Excel 裡移除密碼再開啟'};
    return {ok:true, data:Buffer.from(PDF64, 'base64')};
  });
  ipcMain.removeHandler('word:cancel'); ipcMain.handle('word:cancel', (_e, id) => { global.__w.cancelled.push(id); if (global.__w.release) global.__w.release(); });
  ipcMain.removeHandler('word:zone'); ipcMain.handle('word:zone', (_e, p) => /web/.test(p) ? 3 : 0);
}, PDF64);
const W = () => app.evaluate(() => ({calls:global.__w.calls, cancelled:global.__w.cancelled}));

await clearToasts(); await send(pptx); await win.waitForTimeout(3000);
{ const st = await Ev(() => ({n:window.__pdfapp.S.pages.length, name:window.__pdfapp.S.name, path:window.__pdfapp.S.handle && window.__pdfapp.S.handle.path})), t = await tabs();
  check('a PowerPoint file: converted (its own path), opens in a new tab as 季報 簡報.pdf with its pages', (await W()).calls.some(c => c.p === pptx) && t.includes('季報 簡報.pdf') && st.n === 3 && st.name === '季報 簡報.pdf', {t, st});
  check('…the tab remembers the PowerPoint file (saved as a new PDF next to it); the file untouched', st.path === pptx && fs.readFileSync(pptx).equals(before) && !fs.existsSync(pptx.replace(/\.pptx$/, '.pdf')), st);
  const tt = await toasts(); check('…said: opened with PowerPoint, save it as a new file', tt.some(x => /PowerPoint/.test(x) && /季報 簡報/.test(x) && /另存新檔/.test(x)), tt); }
await clearToasts(); await send(xlsx); await win.waitForTimeout(3000);
{ const t = await tabs(), tt = await toasts();
  check('an Excel file: opens as 預算.pdf; said: opened with Excel', t.includes('預算.pdf') && tt.some(x => /Excel/.test(x) && /預算/.test(x)), {t, tt}); }
// the same file again: its tab
{ const n0 = (await W()).calls.length; await Ev(() => document.querySelectorAll('.dtab')[0].click()); await win.waitForTimeout(800);
  await send(pptx); await win.waitForTimeout(1500);
  check('the same PowerPoint file again: switches to its tab, not converted again', (await W()).calls.length === n0 && await Ev(() => window.__pdfapp.S.name) === '季報 簡報.pdf'); }
// 直接儲存 is not offered over a PowerPoint file
{ const why = await Ev(() => window.__pdfapp.saveOverBlock ? window.__pdfapp.saveOverBlock() : null);
  check('a tab from a PowerPoint file cannot be saved over it (it says PowerPoint)', typeof why === 'string' && /PowerPoint/.test(why), why); }

// a slow conversion: the window names the program; 〔取消〕 stops it
await send(path.join(TMP, 'slow.pptx')); await win.waitForTimeout(1200);
{ const m = await modal();
  check('while PowerPoint works: a window says so (開啟 PowerPoint 檔, with 取消)', !!m && /PowerPoint/.test(m) && !/Word/.test(m) && /slow\.pptx/.test(m) && /取消/.test(m), m);
  await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.includes('取消')).click()); await win.waitForTimeout(1500);
  check('〔取消〕: stopped, no new tab', (await W()).cancelled.length === 1 && !(await tabs()).includes('slow.pdf')); }
// a password
await clearToasts(); await send(path.join(TMP, 'locked.xlsx')); await win.waitForTimeout(2000);
{ const t = await toasts(); check('an Excel file with a password: said so, no new tab', t.some(x => /密碼保護/.test(x) && /Excel/.test(x)) && !(await tabs()).includes('locked.pdf'), t); }
// from the internet: asked first, naming the program
await send(path.join(TMP, 'web-deck.pptx')); await win.waitForTimeout(1500);
{ const m = await modal(); check('a PowerPoint file from the internet: asked first (names PowerPoint)', !!m && /網路/.test(m) && /PowerPoint/.test(m) && !/Word/.test(m), m);
  await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.includes('取消')).click()); await win.waitForTimeout(800); }
// dropped from a mail (not on the disk): asked to save it first
await clearToasts();
await Ev(() => { const dt = new DataTransfer(); dt.items.add(new File(['PK'], '附件.xlsx')); window.dispatchEvent(new DragEvent('drop', {dataTransfer:dt, bubbles:true, cancelable:true})); }); await win.waitForTimeout(1500);
{ const t = await toasts(); check('an Excel file dropped from a mail (no path): asked to save it first (names Excel), not read as a PDF', t.some(x => /存到電腦/.test(x) && /Excel/.test(x)) && !t.some(x => /Invalid PDF|不是 PDF/.test(x)), t); }
// the open-dialog filter and the recent list go through the same path (openPath): the kinds the page accepts
{ const ok = await Ev(() => ['a.pptx', 'b.PPT', 'c.ppsx', 'd.xlsx', 'e.xls', 'f.xlsm', 'g.ods', 'h.odp', 'i.docx'].every(n => window.__pdfapp.OFFICE_EXT.test(n)) && !window.__pdfapp.OFFICE_EXT.test('x.pdf') && !window.__pdfapp.OFFICE_EXT.test('x.csv'));
  check('the page knows the PowerPoint and Excel kinds (OFFICE_EXT)', ok); }

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
