// 我的最愛 and 常用文件 (開啟 ▾ → 我的最愛 / 常用文件, the welcome screen, a tab's right-click menu). Run in Chromium with a stand-in for the
// desktop bridge, so it needs no real files: they live in a fake disk (__FS), and the 開啟 dialog returns __pick. Chromium: Playwright's
// own, else PW_CHROMIUM or /opt/pw-browsers/chromium; with none, the test says so and is skipped.
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let failed = 0; const check = (n, ok, d = '') => { console.log(`${ok ? '✔' : '✘'} ${n}${d !== '' ? '  ' + JSON.stringify(d) : ''}`); if (!ok) failed++; };
const PDF = [...fs.readFileSync(path.join(ROOT, 'tests/e2e/fixtures/sample.pdf'))];
const args = ['--allow-file-access-from-files'];
let b = await chromium.launch({args}).catch(() => null);
for (const exe of [process.env.PW_CHROMIUM, '/opt/pw-browsers/chromium'].filter(Boolean)) if (!b && fs.existsSync(exe)) b = await chromium.launch({args, executablePath:exe}).catch(() => null);
if (!b) { console.log('(skipped: no Chromium for Playwright here; set PW_CHROMIUM to one)'); process.exit(0); }
const pg = await b.newPage({viewport:{width:1300, height:900}});
pg.on('pageerror', e => console.log('PAGEERR', e.message));
await pg.exposeFunction('__pdfBytes', () => PDF);
await pg.addInitScript(() => {
  window.__pick = [];
  window.__FS = new Set(['C:\\docs\\合約.pdf', 'C:\\docs\\報價單.pdf', 'C:\\docs\\手冊.pdf', 'C:\\docs\\舊檔.pdf', 'D:\\新位置\\舊檔.pdf']);
  const known = {
    ready: async () => [], info: async () => ({version:'0.0.0', user:'', usedBefore:true}), recovery: {list: async () => [], begin: async () => {}, drop: async () => {}, url: async () => null}, fileUrl: async () => null, statFile: async () => null,
    fileExists: async p => window.__FS.has(p),
    readFile: async p => { if (!window.__FS.has(p)) throw new Error('no file'); return {name:p.split('\\').pop(), path:p, data:new Uint8Array(await window.__pdfBytes())}; },
    openDialog: async () => window.__pick,
  };
  const deep = () => new Proxy(function(){ return Promise.resolve(undefined); }, {get:(t, k) => k === 'then' ? undefined : deep(), apply:() => Promise.resolve(undefined)});
  window.desktop = new Proxy(known, {get:(t, k) => k in t ? t[k] : k === 'then' || k === 'win' ? undefined : deep()});
});
await pg.goto('file://' + path.join(ROOT, 'app/index.html'));
await pg.waitForFunction(() => !!window.__pdfapp, null, {timeout:20000});
await pg.waitForTimeout(1000);
const Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms);
await Ev(() => { localStorage.clear(); document.querySelector('#mask').classList.remove('show'); });
const toasts = () => Ev(() => [...document.querySelectorAll('.toast')].map(x => x.textContent));
const closeAll = async () => { for (let k = 0; k < 6; k++) { await Ev(() => { const a = window.__pdfapp; if (a.activeIndex() >= 0) a.closeTab(a.activeIndex()); }); await W(250); } };
const wel = () => Ev(() => ({shown:getComputedStyle(document.querySelector('#welcome')).display !== 'none', html:document.querySelector('#recentWel').innerText,
  fav:[...document.querySelectorAll('#recentWel [data-fav]')].map(x => x.querySelector('b').textContent),
  freq:[...document.querySelectorAll('#recentWel [data-freq]')].map(x => x.querySelector('b').textContent),
  recent:[...document.querySelectorAll('#recentWel [data-recent]')].map(x => x.querySelector('b').textContent)}));
const clickWel = (sel) => Ev(s => document.querySelector('#recentWel ' + s).click(), sel);

// open files: 合約 3 times, 報價單 2 times, 手冊 once (through the welcome's way of opening: a recent row click → openRecent)
// the welcome screen at start with nothing opened: no list
check('nothing opened yet: no list on the welcome screen', (await wel()).html.trim() === '', await wel());
// put files in the recent list the way an open does, using the 開啟 action (openDialog → openPath)
for (const [p, n] of [['C:\\docs\\合約.pdf', 3], ['C:\\docs\\報價單.pdf', 2], ['C:\\docs\\手冊.pdf', 1]]) for (let k = 0; k < n; k++) {
  await Ev(p => { window.__pick = [p]; }, p); await Ev(() => window.__pdfapp.actions.open()); await W(1500);
  await closeAll();
}
{ const f = await Ev(() => window.__pdfapp.freqFiles().map(x => [x.name, x.n]));
  check('常用文件: files opened twice or more, the most opened first', JSON.stringify(f) === JSON.stringify([['合約.pdf', 3], ['報價單.pdf', 2]]), f); }
{ const w = await wel();
  check('welcome: 我的最愛 header with a hint, 常用文件 and 最近開啟', w.shown && /★ 我的最愛/.test(w.html) && /點檔案旁邊的 ☆/.test(w.html) && JSON.stringify(w.freq) === '["合約.pdf","報價單.pdf"]' && w.recent[0] === '手冊.pdf', w); }
// ☆ on a recent row → in 我的最愛, ★ on it; 常用文件 leaves out files in 我的最愛
await clickWel('[data-recent="0"] .rf-star'); await W(300);
await Ev(() => { const r = [...document.querySelectorAll('#recentWel [data-freq]')].find(x => /合約/.test(x.textContent)); r.querySelector('.rf-star').click(); }); await W(300);
{ const w = await wel();
  check('☆ puts it in 我的最愛 (shown at the top, ★)', JSON.stringify(w.fav) === '["手冊.pdf","合約.pdf"]' && await Ev(() => document.querySelectorAll('#recentWel [data-fav] .rf-star.on').length === 2), w);
  check('常用文件 leaves out files in 我的最愛', JSON.stringify(w.freq) === '["報價單.pdf"]', w); }
// a click on a 我的最愛 row opens it
await clickWel('[data-fav="1"] .rf-open'); await W(1800);
check('a click on 我的最愛 opens the file', await Ev(() => window.__pdfapp.S.name) === '合約.pdf', await Ev(() => window.__pdfapp.S.name));
// tab right-click: 從我的最愛移除 / 加入我的最愛
const tabMenu = () => Ev(() => { const t = document.querySelector('.dtab.on'); t.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, clientX:200, clientY:60})); const c = document.querySelector('#ctx'); return c && c.style.display === 'block' ? [...c.querySelectorAll('[data-tw]')].map(x => x.textContent) : null; });
{ const m = await tabMenu(); check('the tab menu offers 從我的最愛移除 for a file in it', !!m && m.some(x => /從我的最愛移除/.test(x)), m);
  await Ev(() => document.querySelector('#ctx [data-tw="fav"]').click()); await W(300);
  check('… and it takes it out', JSON.stringify(await Ev(() => window.__pdfapp.favFiles().map(f => f.path))) === JSON.stringify(['C:\\docs\\手冊.pdf']));
  const m2 = await tabMenu(); check('… then offers 加入我的最愛', !!m2 && m2.some(x => /加入我的最愛/.test(x)), m2);
  await Ev(() => document.querySelector('#ctx [data-tw="fav"]').click()); await W(300);
  check('… which puts it back (at the end)', JSON.stringify(await Ev(() => window.__pdfapp.favFiles().map(f => f.path))) === JSON.stringify(['C:\\docs\\手冊.pdf', 'C:\\docs\\合約.pdf'])); }
// 開啟 ▾ has 我的最愛 and 常用文件
check('開啟 ▾ lists 我的最愛 and 常用文件 before 最近開啟', JSON.stringify(await Ev(() => window.__pdfapp.menuItems('openm').slice(1, 4))) === '["我的最愛","常用文件","最近開啟"]', await Ev(() => window.__pdfapp.menuItems('openm')));
// 我的最愛 window: ＋ 加入檔案… (a file never opened), rename, move, open
await Ev(() => { window.__pick = ['C:\\docs\\舊檔.pdf', 'C:\\docs\\手冊.pdf']; window.__pdfapp.actions.favorites(); }); await W(500);
const favWin = () => Ev(() => [...document.querySelectorAll('#modal [data-fav]')].map(x => (x.querySelector('b') || x.querySelector('input')).textContent || x.querySelector('input').value));
check('the window 我的最愛 lists them', JSON.stringify(await favWin()) === '["手冊.pdf","合約.pdf"]', await favWin());
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(x => /加入檔案/.test(x.textContent)).click()); await W(500);
check('＋ 加入檔案… adds files never opened here (one already in it: not twice)', JSON.stringify(await favWin()) === '["手冊.pdf","合約.pdf","舊檔.pdf"]', {list:await favWin(), t:await toasts()});
await Ev(() => document.querySelector('#modal [data-fav="1"] [data-ren]').click()); await W(200);
await pg.keyboard.press('Control+A'); await pg.keyboard.type('客戶合約（最新）'); await pg.keyboard.press('Enter'); await W(300);
check('✎ gives it a name of its own; the window stays open', JSON.stringify(await favWin()) === '["手冊.pdf","客戶合約（最新）","舊檔.pdf"]' && await Ev(() => document.querySelector('#mask').classList.contains('show')), await favWin());
await Ev(() => document.querySelector('#modal [data-fav="1"] [data-up]').click()); await W(200);
check('↑ moves it up', JSON.stringify(await favWin()) === '["客戶合約（最新）","手冊.pdf","舊檔.pdf"]', await favWin());
await Ev(() => document.querySelector('#modal [data-fav="0"] [data-ren]').click()); await W(200);
await pg.keyboard.press('Control+A'); await pg.keyboard.type('不要的名字'); await pg.keyboard.press('Escape'); await W(300);
check('Esc while naming: the name is kept as it was, the window stays', JSON.stringify(await favWin()) === '["客戶合約（最新）","手冊.pdf","舊檔.pdf"]' && await Ev(() => document.querySelector('#mask').classList.contains('show')), await favWin());
await Ev(() => document.querySelector('#modal [data-fav="0"] [data-ren]').click()); await W(200);
await pg.keyboard.press('Control+A'); await pg.keyboard.press('Backspace'); await pg.keyboard.press('Enter'); await W(300);
check('an empty name: back to the file name', (await favWin())[0] === '合約.pdf', await favWin());
await Ev(() => document.querySelector('#modal [data-fav="0"] [data-ren]').click()); await W(200);
await pg.keyboard.press('Control+A'); await pg.keyboard.type('客戶合約'); await pg.keyboard.press('Enter'); await W(300);
await Ev(() => document.querySelector('#mask').classList.contains('show') && document.querySelector('#modal .mf .btn.pri').click()); await W(300);
await closeAll();
{ const w = await wel(); check('the welcome screen shows the names and order', JSON.stringify(w.fav) === '["客戶合約","手冊.pdf","舊檔.pdf"]', w); }
// a file gone: grey; a click asks; 重新找檔案… points it at the new place, keeps its place and name, and opens it
await Ev(() => window.__FS.delete('C:\\docs\\舊檔.pdf')); await Ev(() => { window.__pdfapp.actions.favorites(); }); await W(400);
await Ev(() => document.querySelector('#modal .mf .btn.pri').click()); await W(300);
await closeAll(); await Ev(() => window.dispatchEvent(new Event('focus'))); await W(300);
check('a file no longer there is grey on the welcome screen', await Ev(() => document.querySelector('#recentWel [data-fav="2"]').classList.contains('rf-gone')));
await clickWel('[data-fav="2"] .rf-open'); await W(500);
check('a click on it asks what to do', await Ev(() => document.querySelector('#mask').classList.contains('show') && document.querySelector('#modal .mh').textContent === '找不到這個檔案'));
await Ev(() => { window.__pick = ['D:\\新位置\\舊檔.pdf']; [...document.querySelectorAll('#modal .mf button')].find(x => /重新找/.test(x.textContent)).click(); }); await W(1800);
check('重新找檔案…: same place in the list, the new path, and it opens', JSON.stringify(await Ev(() => window.__pdfapp.favFiles().map(f => f.path))) === JSON.stringify(['C:\\docs\\合約.pdf', 'C:\\docs\\手冊.pdf', 'D:\\新位置\\舊檔.pdf']) && await Ev(() => window.__pdfapp.S.name) === '舊檔.pdf');
await closeAll();
await Ev(() => window.__FS.delete('C:\\docs\\手冊.pdf')); await Ev(() => { window.__pdfapp.actions.favorites(); }); await W(300); await Ev(() => document.querySelector('#modal .mf .btn.pri').click()); await W(200);
await clickWel('[data-fav="1"] .rf-open'); await W(400);
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(x => /移除/.test(x.textContent)).click()); await W(300);
check('… or 從我的最愛移除', JSON.stringify(await Ev(() => window.__pdfapp.favFiles().map(f => f.name || f.path))) === JSON.stringify(['客戶合約', 'D:\\新位置\\舊檔.pdf']));
// settings file: 我的最愛 goes along, 常用文件's counts do not
{ const k = await Ev(() => Object.keys(window.__pdfapp.settingsSnapshot().settings));
  check('an exported settings file has 我的最愛, not the counts or the recent list', k.includes('pdfeditor.favs.v1') && !k.includes('pdfeditor.usage.v1') && !k.includes('pdfeditor.recent.v1'), k); }
// 常用文件 window: × takes one off, 清除紀錄 empties it
await Ev(() => { window.__pdfapp.actions.frequent(); }); await W(400);
{ const r = await Ev(() => [...document.querySelectorAll('#modal [data-freq]')].map(x => x.textContent));
  check('the window 常用文件 lists them with how often', r.length === 1 && /報價單\.pdf/.test(r[0]) && /開過 2 次/.test(r[0]), r); }
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(x => /清除紀錄/.test(x.textContent)).click()); await W(300);
check('清除紀錄 empties it', (await Ev(() => window.__pdfapp.freqFiles().length)) === 0 && /還沒有常用的檔案/.test(await Ev(() => document.querySelector('#modal').textContent)));
await Ev(() => document.querySelector('#modal .mf .btn.pri').click()); await W(300);
if (process.env.SHOT) { await closeAll(); await pg.screenshot({path:process.env.SHOT}); }
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
if (failed) process.exitCode = 1;
await b.close();
