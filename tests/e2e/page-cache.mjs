// 記住畫好的畫面: a page slow to draw is kept as a picture on this computer (the program's own folder) the first time
// it is drawn; when the same file (same path, size and time it was changed) is opened again, that picture is shown at
// once until the page is drawn anew. A changed file, an edited document, or a converted Word file is not kept or used.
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
const stats = () => Ev(() => window.__pdfapp.rw.stats());
const cacheDir = path.join(TMP, 'profile', 'page-cache');
const send = p => app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), p);
const closeActive = async () => {   // (an edited one asks first: 不儲存並關閉)
  await Ev(() => { window.__pdfapp.closeTab(window.__pdfapp.activeIndex()); }); await win.waitForTimeout(600);
  await Ev(() => { if (!document.querySelector('#mask').classList.contains('show')) return; const b = [...document.querySelectorAll('#modal .mf button')].find(x => /不儲存/.test(x.textContent)); if (b) b.click(); });
};

await Ev(() => window.__pdfapp.pageCacheAfter(0));   // (every page counts as slow here)
const file = path.join(TMP, '海報.pdf'); fs.copyFileSync(path.join(TMP, 'first.pdf'), file);
await send(file);
await win.waitForFunction(() => window.__pdfapp.S.name === '海報.pdf' && window.__pdfapp.S.timing && window.__pdfapp.S.timing.first, null, {timeout:30000});
await win.waitForTimeout(2500);
{ const files = fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir) : [], s = await stats();
  check('a page slow to draw: kept as a picture in the program\'s folder', files.length >= 1 && files.every(f => f.endsWith('.jpg')) && s.cachePut >= 1, {files, s}); }

// opened again: the kept picture first, then the page drawn anew
await closeActive(); await win.waitForTimeout(800);
const h0 = (await stats()).cacheHit;
await send(file);
await win.waitForFunction(() => window.__pdfapp.S.name === '海報.pdf', null, {timeout:30000});
await win.waitForTimeout(2500);
{ const s = await stats(), drawn = await Ev(() => window.__pdfapp.S.st[0].rendered > 0);
  check('the same file opened again: its kept picture shown at once, then the page drawn anew', s.cacheHit > h0 && drawn, {s, drawn}); }

// an edit: not kept (the document is no longer the file)
const p0 = (await stats()).cachePut;
await Ev(() => window.__pdfapp.actions.rotR()); await win.waitForTimeout(3000);
check('an edited document: not kept', (await stats()).cachePut === p0, await stats());

// the file changed on the disk: its old picture not used
await closeActive(); await win.waitForTimeout(800);
const later = new Date(Date.now() + 60000); fs.utimesSync(file, later, later);
const h1 = (await stats()).cacheHit;
await send(file);
await win.waitForFunction(() => window.__pdfapp.S.name === '海報.pdf', null, {timeout:30000});
await win.waitForTimeout(2500);
check('the file changed on the disk (another time): the old picture not used', (await stats()).cacheHit === h1, await stats());

// (review) 設定 → 外觀: turned off, nothing is kept or shown; 清除記住的畫面 empties the folder
await closeActive(); await win.waitForTimeout(800);
await Ev(() => { window.__pdfapp.actions.settings(); }); await win.waitForTimeout(800);
const box = await Ev(() => { const c = document.querySelector('#modal input[name="pcOn"]'); return c ? c.checked : null; });
check('(review) 設定 → 外觀 has 記住畫好的畫面 (on)', box === true, box);
await Ev(() => document.querySelector('#modal [data-pcc]').click()); await win.waitForTimeout(1200);
check('(review) 清除記住的畫面: the folder is empty', !fs.existsSync(cacheDir) || fs.readdirSync(cacheDir).length === 0, fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir) : []);
await Ev(() => { const c = document.querySelector('#modal input[name="pcOn"]'); c.checked = false; c.dispatchEvent(new Event('change', {bubbles:true})); }); await win.waitForTimeout(300);
await win.keyboard.press('Escape'); await win.waitForTimeout(400);
const p1 = (await stats()).cachePut;
const other = path.join(TMP, '另一份.pdf'); fs.copyFileSync(path.join(TMP, 'first.pdf'), other);
await send(other);
await win.waitForFunction(() => window.__pdfapp.S.name === '另一份.pdf' && window.__pdfapp.S.timing && window.__pdfapp.S.timing.first, null, {timeout:30000});
await win.waitForTimeout(2500);
check('(review) turned off: a slow page is not kept', (await stats()).cachePut === p1 && (!fs.existsSync(cacheDir) || fs.readdirSync(cacheDir).length === 0), await stats());

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
