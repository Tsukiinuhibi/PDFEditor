// 分割與合併 (加頁 ▾): 分割 cuts the open document into several files (every N pages, each page, or ranges such as
// 1-3, 4-6, 7-) in a chosen folder, never over a file that is there; 合併 puts open documents and files from the disk
// together, in the order set, into a new tab (not saved yet: nothing on the disk changes).
import { launchPath, TMP, ROOT } from './_env.mjs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const make = async (label, n) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let k = 1; k <= n; k++) d.addPage([400, 300]).drawText(`${label}${k}`, {x:50, y:150, size:30, font:f}); return d.save(); };
const outDir = path.join(TMP, 'split'); fs.mkdirSync(outDir, {recursive:true});
const A = path.join(outDir, '拆分測試.pdf'); fs.writeFileSync(A, await make('A', 6));
const B = path.join(TMP, '附件B.pdf'); fs.writeFileSync(B, await make('B', 2));
const C = path.join(TMP, '附件C.pdf'); fs.writeFileSync(C, await make('C', 1));
const aBefore = fs.readFileSync(A);
const pdfjs = await import('../../node_modules/pdfjs-dist/legacy/build/pdf.mjs');
const textsOf = async file => { const d = await pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(file)), verbosity:0}).promise, out = [];
  for (let k = 1; k <= d.numPages; k++) out.push((await (await d.getPage(k)).getTextContent()).items.map(t => t.str).join('')); return out; };

const { app } = await launchPath(A);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 6), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (el.type === 'radio' || el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
const press = label => Ev(l => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === l).click(), label);
const files = () => fs.readdirSync(outDir).filter(n => n !== '拆分測試.pdf').sort();

check('加頁 ▾ has 分割 and 合併', await Ev(() => { const m = window.__pdfapp.menuItems('pageAdd'); return m.some(x => /分割/.test(x)) && m.some(x => /合併/.test(x)); }), await Ev(() => window.__pdfapp.menuItems('pageAdd')));

// ---- 分割: every 2 pages, into the file's own folder --------------------------------------------------------------------
await Ev(() => { window.__pdfapp.actions.splitPdf(); }); await win.waitForTimeout(700);
check('the window 分割 PDF opens, the file\'s folder chosen', await Ev(() => document.querySelector('#modal .mh').textContent) === '分割 PDF' && await Ev(() => document.querySelector('#spDir').textContent) === path.dirname(A));
await set('#spEvery', true); await set('#spN', '2');
await press('分割'); await win.waitForTimeout(3500);
{ const f = files(); check('every 2 pages: three files named after the pages', JSON.stringify(f) === JSON.stringify(['拆分測試_第1-2頁.pdf', '拆分測試_第3-4頁.pdf', '拆分測試_第5-6頁.pdf']), f);
  const t = await textsOf(path.join(outDir, '拆分測試_第3-4頁.pdf')); check('…each with its pages (第3-4頁: A3, A4)', JSON.stringify(t) === JSON.stringify(['A3', 'A4']), t); }
// again: nothing written over
await Ev(() => { window.__pdfapp.actions.splitPdf(); }); await win.waitForTimeout(700);
await set('#spEvery', true); await set('#spN', '2'); await press('分割'); await win.waitForTimeout(3500);
{ const f = files(); check('split again: new names, the first files kept', f.length === 6 && f.includes('拆分測試_第1-2頁 (2).pdf'), f); }
// ranges
for (const n of files()) fs.unlinkSync(path.join(outDir, n));
await Ev(() => { window.__pdfapp.actions.splitPdf(); }); await win.waitForTimeout(700);
await set('#spRanges', true); await set('#spR', '1, 3-4, 6-'); await press('分割'); await win.waitForTimeout(3500);
{ const f = files(), t = await Promise.all(f.map(n => textsOf(path.join(outDir, n))));
  check('ranges 1, 3-4, 6-: three files (A1 / A3 A4 / A6)', f.length === 3 && JSON.stringify(t) === JSON.stringify([['A1'], ['A3', 'A4'], ['A6']]), {f, t}); }
check('the file itself is not changed', fs.readFileSync(A).equals(aBefore));

// ---- 合併: two open documents (B first), and a file from the disk ------------------------------------------------------
await app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), B); await win.waitForTimeout(2500);
await app.evaluate(({ipcMain}, p) => { ipcMain.removeHandler('file:open-dialog'); ipcMain.handle('file:open-dialog', () => [p]); }, C);
await Ev(() => { window.__pdfapp.actions.mergePdf(); }); await win.waitForTimeout(800);
{ const rows = await Ev(() => [...document.querySelectorAll('#modal [data-mg]')].map(r => r.textContent));
  check('the window 合併 PDF lists the open documents', rows.length === 2 && rows.some(x => /拆分測試/.test(x)) && rows.some(x => /附件B/.test(x)), rows); }
// B to the top, then a file from the disk
await Ev(() => { const r = [...document.querySelectorAll('#modal [data-mg]')].find(x => /附件B/.test(x.textContent)); r.querySelector('[data-up]').click(); });
await Ev(() => [...document.querySelectorAll('#modal button')].find(b => /加入檔案/.test(b.textContent)).click()); await win.waitForTimeout(1500);
await press('合併'); await win.waitForTimeout(3500);
{ const st = await Ev(() => ({name:window.__pdfapp.S.name, n:window.__pdfapp.S.pages.length, dirty:window.__pdfapp.S.dirty}));
  const t = await Ev(async () => { const S = window.__pdfapp.S, out = []; for (const pg of S.pages) out.push((await pg.page.getTextContent()).items.map(x => x.str).join('')); return out; });
  check('合併: a new tab, not saved yet, with B, then A, then C', st.name === '合併.pdf' && st.dirty && JSON.stringify(t) === JSON.stringify(['B1', 'B2', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'C1']), {st, t}); }
check('the files merged are not changed', fs.readFileSync(A).equals(aBefore) && fs.existsSync(B) && fs.existsSync(C));

// ---- what cannot be split or merged: a file still encrypted (a signed 「限制編輯」 one), a file that is not a PDF -----------
await Ev(() => { window.__toasts = []; new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.classList && n.classList.contains('toast') && window.__toasts.push(n.textContent))))
  .observe(document.querySelector('#toasts'), {childList:true}); });
const toasts = () => Ev(() => window.__toasts.splice(0));
const ENC = path.join(outDir, 'signed.pdf'); fs.copyFileSync(path.join(ROOT, 'tests', 'e2e', 'fixtures', 'encrypted', 'signed-aes128.pdf'), ENC);
await app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), ENC); await win.waitForTimeout(3000);
await toasts();
for (const n of files()) if (n !== 'signed.pdf') fs.unlinkSync(path.join(outDir, n));
await Ev(() => { window.__pdfapp.actions.splitPdf(); }); await win.waitForTimeout(700);
await set('#spEach', true); await press('分割'); await win.waitForTimeout(2500);
{ const t = await toasts(), f = files().filter(n => n !== 'signed.pdf');
  check('分割 an encrypted file: said so, nothing written', t.some(x => /加密/.test(x)) && f.length === 0, {t, f}); }
const NOTPDF = path.join(TMP, '假的.pdf'); fs.writeFileSync(NOTPDF, 'just some text, not a PDF at all');
await app.evaluate(({ipcMain}, p) => { ipcMain.removeHandler('file:open-dialog'); ipcMain.handle('file:open-dialog', () => [p]); }, NOTPDF);
await Ev(() => { window.__pdfapp.actions.mergePdf(); }); await win.waitForTimeout(800);
await Ev(() => [...document.querySelectorAll('#modal button')].find(b => /加入檔案/.test(b.textContent)).click()); await win.waitForTimeout(1500);
{ const t = await toasts(), rows = await Ev(() => document.querySelectorAll('#modal [data-mg]').length);
  check('加入檔案 that is not a PDF: said so, not listed', t.some(x => /不是 PDF/.test(x)) && rows === 4, {t, rows}); }
const tabs0 = await Ev(() => document.querySelectorAll('.dtab').length);
await press('合併'); await win.waitForTimeout(2500);
{ const t = await toasts(), tabs = await Ev(() => document.querySelectorAll('.dtab').length);
  check('合併 with the encrypted file: said so, no new tab', t.some(x => /加密/.test(x)) && tabs === tabs0, {t, tabs, tabs0}); }

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
