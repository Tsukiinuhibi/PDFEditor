// 比對兩個版本 (開啟 ▾ → 比對版本): the document open now and another version (another tab or a file), page by page —
// the pages that differ listed, what is drawn differently outlined in red, the text word by word (only in the other
// version struck through, only in this one underlined), a page only one of them has said so. Nothing is changed.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const make = async (pages) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (const p of pages) { const pg = d.addPage([595, 842]); p.forEach((t, k) => pg.drawText(t, {x:60, y:760 - k * 40, size:22, font:f})); if (p.box) pg.drawRectangle({x:300, y:200, width:120, height:80, color:rgb(.2, .4, .9)}); }
  return d.save(); };
const old = [['Quarterly report', 'Sales rose in spring'], ['Unchanged page', 'nothing new here']];
const now = [['Quarterly report', 'Sales rose sharply in spring'], ['Unchanged page', 'nothing new here'], ['Appendix']];
now[0].box = true;
const A = path.join(TMP, '報告_舊版.pdf'), B = path.join(TMP, '報告_新版.pdf');
fs.writeFileSync(A, await make(old)); fs.writeFileSync(B, await make(now));
const aBefore = fs.readFileSync(A), bBefore = fs.readFileSync(B);

const { app } = await launchPath(A);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 2), null, {timeout:30000});
await win.waitForTimeout(1200);
const Ev = win.evaluate.bind(win);
await app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), B); await win.waitForTimeout(2500);
check('開啟 ▾ has 比對版本', await Ev(() => window.__pdfapp.menuItems('openm').some(x => /比對/.test(x))), await Ev(() => window.__pdfapp.menuItems('openm')));
await Ev(() => { window.__pdfapp.actions.compare(); }); await win.waitForTimeout(700);
{ const m = await Ev(() => ({title:document.querySelector('#modal .mh').textContent, text:document.querySelector('#modal .mb').textContent}));
  check('the window 比對兩個版本 offers the other open tab', m.title === '比對兩個版本' && /報告_舊版/.test(m.text), m); }
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === '比對').click()); await win.waitForSelector('#mask.show .cmp-sum');
const rows = await Ev(() => [...document.querySelectorAll('#modal [data-cmp]')].map(b => ({k:+b.dataset.cmp, t:b.textContent, blocks:+b.dataset.blocks})));
check('比對結果: every page listed (3)', await Ev(() => document.querySelector('#modal .mh').textContent) === '比對結果' && rows.length === 3, rows);
check('…page 1: text and what is drawn differ', /文字/.test(rows[0].t) && /畫面/.test(rows[0].t) && rows[0].blocks > 0, rows[0]);
check('…page 2: the same', /相同/.test(rows[1].t) && rows[1].blocks === 0, rows[1]);
check('…page 3: only in this one', /只有目前的文件/.test(rows[2].t), rows[2]);
{ const sum = await Ev(() => document.querySelector('#modal .cmp-sum').textContent); check('the summary: 2 of 3 pages differ, 第 1、3 頁', /3 頁，2 頁不同：第 1、3 頁/.test(sum), sum); }
await win.waitForTimeout(1500);
{ const t = await Ev(() => ({add:[...document.querySelectorAll('#cmpText .cmp-add')].map(x => x.textContent), del:[...document.querySelectorAll('#cmpText .cmp-del')].map(x => x.textContent)}));
  check('page 1 shown first: the word added underlined (sharply), nothing struck out', JSON.stringify(t.add) === '["sharply"]' && t.del.length === 0, t); }
{ const px = await Ev(() => { const c = document.querySelector('#cmpR'), g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data; let red = 0; for (let k = 0; k < d.length; k += 4) if (d[k] > 180 && d[k + 1] < 110 && d[k + 2] < 110) red++; return {red, w:c.width}; });
  check('…the pictures drawn, the box drawn only in this one outlined in red', px.w > 100 && px.red > 50, px); }
await Ev(() => document.querySelector('#modal [data-cmp="1"]').click()); await win.waitForTimeout(1500);
check('page 2 chosen: 文字相同', /文字相同/.test(await Ev(() => document.querySelector('#cmpText').textContent)));
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === '關閉').click()); await win.waitForTimeout(500);
check('nothing changed: no undo step in either, the files the same', await Ev(() => window.__pdfapp.S.undo.length) === 0 && fs.readFileSync(A).equals(aBefore) && fs.readFileSync(B).equals(bBefore));

// a file picked, then a tab, then the file again: the file is compared
const C = path.join(TMP, '報告_第三版.pdf'); fs.writeFileSync(C, await make([['Quarterly report', 'Sales rose in spring'], ['Unchanged page', 'nothing new here'], ['Appendix']]));
await app.evaluate(({ipcMain}, p) => { ipcMain.removeHandler('file:open-dialog'); ipcMain.handle('file:open-dialog', () => [p]); }, C);
await Ev(() => { window.__pdfapp.actions.compare(); }); await win.waitForTimeout(700);
await Ev(() => document.querySelector('#modal [data-pick]').click()); await win.waitForSelector('#modal input[data-file]', {state:'attached'});
const radio = sel => Ev(sel => { const r = document.querySelector(sel); r.checked = true; r.dispatchEvent(new Event('change', {bubbles:true})); }, sel);
await radio('#modal input[data-tab]'); await radio('#modal input[data-file]');
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === '比對').click()); await win.waitForSelector('#mask.show .cmp-sum');
{ const sum = await Ev(() => document.querySelector('#modal .cmp-sum') && document.querySelector('#modal .cmp-sum').textContent);
  check('a file picked, a tab, the file again: the file is the one compared', !!sum && /報告_第三版/.test(sum), sum); }
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === '關閉').click()); await win.waitForTimeout(500);

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
