// 最近開啟的檔案: files opened from the disk (PDF and Word) are listed, newest first (at most 15): 開啟 ▾ → 最近開啟 and the
// welcome screen. A click opens one again; a file no longer there says so and leaves the list; 清除全部 empties it. The list
// stays on this computer (not in an exported settings file).
import { launch, TMP } from './_env.mjs';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const { app } = await launch('first.pdf');
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000});
await win.waitForTimeout(1200);
const Ev = win.evaluate.bind(win);
const send = p => app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), p);
const recent = () => Ev(() => window.__pdfapp.recentFiles().map(r => r.name));

const a = path.join(TMP, '承攬商名冊.pdf'), b = path.join(TMP, '要刪掉的.pdf');
fs.copyFileSync(path.join(TMP, 'first.pdf'), a); fs.copyFileSync(path.join(TMP, 'first.pdf'), b);
check('the file the program was opened with is listed', (await recent()).includes('first.pdf'), await recent());
await send(a); await win.waitForTimeout(2500);
await send(b); await win.waitForTimeout(2500);
check('files opened from the disk: listed, newest first', JSON.stringify((await recent()).slice(0, 3)) === JSON.stringify(['要刪掉的.pdf', '承攬商名冊.pdf', 'first.pdf']), await recent());

// 開啟 ▾ → 最近開啟
await Ev(() => document.querySelector('[data-amenu="openm"] .sp-arr').click()); await win.waitForTimeout(300);
check('開啟 ▾ has 最近開啟', await Ev(() => [...document.querySelectorAll('#toolMenu *')].some(x => x.children.length <= 3 && /最近開啟/.test(x.textContent))));
await Ev(() => { const m = document.querySelector('#toolMenu'); if (m) m.style.display = 'none'; });
await Ev(() => { window.__pdfapp.actions.recent(); }); await win.waitForTimeout(600);
{ const r = await Ev(() => document.querySelector('#mask').classList.contains('show') ? {title:document.querySelector('#modal .mh').textContent, rows:[...document.querySelectorAll('#modal [data-recent]')].map(x => x.textContent)} : null);
  check('the window 最近開啟的檔案 lists them, with their folders', !!r && r.title === '最近開啟的檔案' && r.rows.length >= 3 && /要刪掉的\.pdf/.test(r.rows[0]) && r.rows.every(x => x.includes(path.basename(TMP))), r); }
// a file no longer there
fs.unlinkSync(b);
await Ev(() => document.querySelector('#modal [data-recent="0"] .rf-open').click()); await win.waitForTimeout(1500);
{ const toasts = await Ev(() => [...document.querySelectorAll('.toast')].map(x => x.textContent));
  check('a file no longer there: said so, and it leaves the list', toasts.some(x => /找不到/.test(x)) && !(await recent()).includes('要刪掉的.pdf'), {toasts, list:await recent()}); }
await win.keyboard.press('Escape'); await win.waitForTimeout(300);

// the welcome screen (every tab closed)
for (let k = 0; k < 4; k++) { await Ev(() => { if (window.__pdfapp.activeIndex() >= 0) window.__pdfapp.closeTab(window.__pdfapp.activeIndex()); }); await win.waitForTimeout(500); }
{ const w = await Ev(() => ({shown:getComputedStyle(document.querySelector('#welcome')).display !== 'none', rows:[...document.querySelectorAll('#welcome [data-recent]')].map(x => x.textContent)}));
  check('the welcome screen lists the recent files', w.shown && w.rows.length >= 2 && /承攬商名冊\.pdf/.test(w.rows[0]), w); }
await Ev(() => document.querySelector('#welcome [data-recent="0"] .rf-open').click()); await win.waitForTimeout(2500);
check('a click on the welcome screen opens it', await Ev(() => window.__pdfapp.S.name) === '承攬商名冊.pdf');

// not in an exported settings file; 清除全部
check('the list is not put in an exported settings file', await Ev(() => !Object.keys(window.__pdfapp.settingsSnapshot().settings).some(k => /recent/.test(k) && !/font/.test(k))));
await Ev(() => { window.__pdfapp.actions.recent(); }); await win.waitForTimeout(600);
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(x => /清除全部/.test(x.textContent)).click()); await win.waitForTimeout(500);
check('清除全部: the list is empty', (await recent()).length === 0, await recent());

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
