// 直接儲存: 另存新檔 stays the default, but the person can choose to save over the file they opened — from 〔另存新檔 ▾〕
// → 〔儲存〕, or by making it what Ctrl+S and the button do (設定 → 存檔). The file as it was is copied into the program's
// own folder (userData/originals) first. Asked first (until 「以後不要再問」); a file changed by another program since it
// was opened is never written over without asking; a document with no file of its own (or one converted from Word) is
// saved as a new file instead; a file opened with a password is told it will have none.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const make = async (label, n = 2) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let k = 1; k <= n; k++) d.addPage([595, 842]).drawText(`${label} ${k}`, {x:60, y:760, size:24, font:f}); return d.save(); };
const P = n => path.join(TMP, n);
const rot = async p => (await PDFDocument.load(fs.readFileSync(p))).getPages().map(g => g.getRotation().angle);
const pages = async p => (await PDFDocument.load(fs.readFileSync(p))).getPageCount();
fs.writeFileSync(P('合約.pdf'), await make('Contract')); fs.writeFileSync(P('另一份.pdf'), await make('Other', 3));
const orig = fs.readFileSync(P('合約.pdf'));

const { app } = await launchPath(P('合約.pdf'));
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message));
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000});
await win.waitForTimeout(1200);
const Ev = win.evaluate.bind(win);
const userData = await app.evaluate(({app}) => app.getPath('userData'));
await app.evaluate(({dialog}, TMP) => { global.__saves = []; let n = 0; dialog.showSaveDialog = async (w, o) => { global.__saves.push(o.defaultPath); return {canceled:false, filePath:TMP + '/新檔-' + (++n) + '.pdf'}; }; }, TMP);
await Ev(() => { window.__toasts = []; new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.classList && n.classList.contains('toast') && window.__toasts.push(n.textContent)))).observe(document.querySelector('#toasts'), {childList:true}); });
const toasts = () => Ev(() => window.__toasts.splice(0));
const modal = () => Ev(() => document.querySelector('#mask').classList.contains('show') ? {title:document.querySelector('#modal .mh').textContent, body:document.querySelector('#modal .mb').textContent, buttons:[...document.querySelectorAll('#modal .mf button')].map(b => b.textContent)} : null);
const press = async label => { await win.click(`#modal .mf button:has-text("${label}")`); await win.waitForTimeout(1500); };
const saves = () => app.evaluate(() => global.__saves.splice(0));
const rotate = async () => { await Ev(() => window.__pdfapp.actions.rotR()); await win.waitForTimeout(1500); };
const backups = () => { const d = path.join(userData, 'originals'); return fs.existsSync(d) ? fs.readdirSync(d) : []; };
const mainLabel = () => Ev(() => document.querySelector('[data-amenu="savem"] .sp-lab').textContent);

// the button: 另存新檔 by default; its ▾ has 另存新檔 and 儲存
check('the save button: 另存新檔 by default', await mainLabel() === '另存新檔', await mainLabel());
check('…its ▾ lists 另存新檔 and 儲存（覆蓋原檔）', await Ev(() => { const l = window.__pdfapp.menuItems('savem'); return l.includes('另存新檔') && l.includes('儲存'); }), await Ev(() => window.__pdfapp.menuItems('savem')));

// 儲存: asked first; then written over, the file as it was kept
await rotate();
await Ev(() => { window.__pdfapp.actions.saveOver(); }); await win.waitForTimeout(800);
{ const m = await modal();
  check('儲存: asked first, naming the file and the copy kept of it', !!m && /合約\.pdf/.test(m.body) && /備份/.test(m.body) && m.buttons.includes('儲存') && m.buttons.includes('取消'), m);
  check('…with 「以後不要再問」', await Ev(() => !!document.querySelector('#modal #soNoAsk'))); }
await press('取消');
check('取消: the file untouched, the change still not saved', Buffer.compare(fs.readFileSync(P('合約.pdf')), orig) === 0 && await Ev(() => window.__pdfapp.S.dirty));
await Ev(() => { window.__pdfapp.actions.saveOver(); }); await win.waitForTimeout(800);
await press('儲存');
check('儲存: the file itself now has the change (page 1 turned), nothing else asked', JSON.stringify(await rot(P('合約.pdf'))) === '[90,0]' && (await saves()).length === 0, await rot(P('合約.pdf')));
check('…the document is saved (not dirty), its name and place the same', await Ev(() => !window.__pdfapp.S.dirty && window.__pdfapp.S.name === '合約.pdf'));
{ const b = backups(), same = b.some(f => /合約\.pdf$/.test(f) && Buffer.compare(fs.readFileSync(path.join(userData, 'originals', f)), orig) === 0);
  check('…the file as it was is kept in the program\'s folder (originals)', same, b); }
check('…said so', (await toasts()).some(t => /已儲存/.test(t)));

// changed by another program since: asked, never written over quietly
fs.writeFileSync(P('合約.pdf'), await make('Changed elsewhere', 4));
await rotate();
await Ev(() => { window.__pdfapp.actions.saveOver(); }); await win.waitForTimeout(800);
{ let m = await modal(); if (m && /以後不要再問/.test(m.body)) { await press('儲存'); m = await modal(); }
  check('a file changed by another program since: said so before writing over it', !!m && /其他程式/.test(m.body) && m.buttons.includes('仍要覆蓋'), m);
  await press('取消'); }
check('…取消: the other program\'s version stays', await pages(P('合約.pdf')) === 4);
await Ev(() => { window.__pdfapp.actions.saveOver(); }); await win.waitForTimeout(800);
{ let m = await modal(); if (m && /以後不要再問/.test(m.body)) { await win.check('#modal #soNoAsk'); await press('儲存'); } }
await press('仍要覆蓋');
check('…仍要覆蓋: written (the document\'s 2 pages, page 1 turned twice)', await pages(P('合約.pdf')) === 2 && JSON.stringify(await rot(P('合約.pdf'))) === '[180,0]', await rot(P('合約.pdf')));

// 設定 → 存檔: Ctrl+S and the button save over the file (not asked any more: 「以後不要再問」 was ticked)
await Ev(() => { window.__pdfapp.actions.settings(); }); await win.waitForTimeout(500);
await Ev(() => document.querySelector('[data-st="save"]').click()); await win.waitForTimeout(300);
check('設定 has 存檔: 另存新檔（預設）or 直接儲存', await Ev(() => !!document.querySelector('.set-pane input[name="saveMode"][value="saveAs"]:checked') && !!document.querySelector('.set-pane input[name="saveMode"][value="over"]')));
await Ev(() => { const r = document.querySelector('.set-pane input[name="saveMode"][value="over"]'); r.click(); });
await win.waitForTimeout(300);
await Ev(() => { const b = [...document.querySelectorAll('#modal .mf button')].pop(); b && b.click(); }); await win.waitForTimeout(500);
check('…直接儲存 chosen: the button says 儲存', await mainLabel() === '儲存', await mainLabel());
await rotate();
await win.keyboard.press('Control+s'); await win.waitForTimeout(2000);
check('Ctrl+S: saved over the file at once (not asked again)', !(await modal()) && JSON.stringify(await rot(P('合約.pdf'))) === '[270,0]' && (await saves()).length === 0, {m:await modal(), r:await rot(P('合約.pdf'))});

// the close-tab question offers 儲存 too
await rotate();
await Ev(() => { window.__pdfapp.closeTab && window.__pdfapp.closeTab(0); }); await win.waitForTimeout(600);
{ const m = await modal(); check('closing a changed tab: 儲存 offered beside 另存新檔', !!m && m.buttons.includes('儲存') && m.buttons.includes('另存新檔'), m); if (m) await press('取消'); }

// a document with no file of its own: saved as a new file
await Ev(() => window.__pdfapp.S.handle = null);
await win.keyboard.press('Control+s'); await win.waitForTimeout(2000);
{ const s = await saves(); check('a document with no file of its own: Ctrl+S saves a new file instead', s.length === 1 && fs.existsSync(P('新檔-1.pdf')), s); }

// opened from Word: never written over the Word file
await app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), P('另一份.pdf')); await win.waitForTimeout(2500);
await Ev(() => { window.__pdfapp.S.handle.word = true; }); await rotate();
await win.keyboard.press('Control+s'); await win.waitForTimeout(2000);
check('a PDF made from a Word file: not written over the Word file; saved as a new file', (await saves()).length === 1 && await pages(P('另一份.pdf')) === 3);

// opened with a password: asked (whatever 「以後不要再問」), told it will have none
await Ev(() => { window.__pdfapp.S.handle.word = false; window.__pdfapp.S.handle.locked = true; }); await rotate();
await win.keyboard.press('Control+s'); await win.waitForTimeout(800);
{ const m = await modal(); check('a file opened with a password: asked, told the saved file will have no password', !!m && /密碼/.test(m.body), m); if (m) await press('取消'); }

// ---- (review) ------------------------------------------------------------------------------------------------------
const openPath = async p => { await app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), p); await win.waitForTimeout(2500); };
const setAsk = async on => { await Ev(() => { window.__pdfapp.actions.settings(); }); await win.waitForTimeout(400); await Ev(() => document.querySelector('[data-st="save"]').click()); await win.waitForTimeout(200);
  await Ev(on => { const c = document.querySelector('.set-pane input[name="saveAsk"]'); if (c.checked !== on) c.click(); }, on); await Ev(() => [...document.querySelectorAll('#modal .mf button')].pop().click()); await win.waitForTimeout(300); };
fs.writeFileSync(P('甲.pdf'), await make('Alpha', 2)); fs.writeFileSync(P('乙.pdf'), await make('Beta', 3)); fs.writeFileSync(P('丙.pdf'), await make('Gamma', 2));
// another file opened (double-clicked in Explorer) while 直接儲存 asks: never its content into this file
await setAsk(true);
await openPath(P('甲.pdf')); await rotate();
await Ev(() => { window.__pdfapp.actions.saveOver(); }); await win.waitForTimeout(800);
await openPath(P('乙.pdf'));
if (await modal()) await press('儲存');
await win.waitForTimeout(1000);
check('(review) another file opened while 直接儲存 asks: 甲.pdf never gets 乙.pdf\'s pages', await pages(P('甲.pdf')) === 2 && await pages(P('乙.pdf')) === 3, {a:await pages(P('甲.pdf')), b:await pages(P('乙.pdf'))});
await setAsk(false);
// no record of the file's time (not known when it was opened): asked as if it changed
await openPath(P('丙.pdf')); await rotate();
await Ev(() => { window.__pdfapp.S.handle.stamp = null; window.__pdfapp.actions.saveOver(); }); await win.waitForTimeout(800);
{ const m = await modal(); check('(review) not known whether the file changed since: asked before writing over it', !!m && /無法確認|其他程式/.test(m.body), m); if (m) await press('取消'); }
check('…取消: 丙.pdf untouched', JSON.stringify(await rot(P('丙.pdf'))) === '[0,0]');
// saved twice at once (Ctrl+S pressed twice quickly): no error, written once
await Ev(() => { window.__pdfapp.S.handle.stamp = undefined; }); await Ev(async () => { const st = await window.desktop.statFile(window.__pdfapp.S.handle.path); window.__pdfapp.S.handle.stamp = st; });
await toasts();
await Ev(() => { window.__pdfapp.actions.saveOver(); window.__pdfapp.actions.saveOver(); }); await win.waitForTimeout(2500);
{ const t = await toasts(); check('(review) 儲存 twice at once: no error, the file written', !t.some(x => /失敗|不能寫入/.test(x)) && JSON.stringify(await rot(P('丙.pdf'))) === '[90,0]', {t, r:await rot(P('丙.pdf'))}); }
// moved to a new window: a change made by another program before the move is still noticed
await rotate(); fs.writeFileSync(P('丙.pdf'), await make('Gamma changed', 5));
const nw = app.waitForEvent('window');
await Ev(() => { const t = [...document.querySelectorAll('.dtab')].find(x => /丙/.test(x.textContent)); t.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, clientX:200, clientY:100})); });
await win.waitForTimeout(300); await Ev(() => [...document.querySelectorAll('#ctx button')].find(b => /移到新視窗/.test(b.textContent)).click());
const w2 = await nw; await w2.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000}); await w2.waitForTimeout(2000);
await w2.evaluate(() => { window.__pdfapp.actions.saveOver(); }); await w2.waitForTimeout(1000);
{ const m = await w2.evaluate(() => document.querySelector('#mask').classList.contains('show') ? document.querySelector('#modal .mb').textContent : null);
  check('(review) moved to a new window: the change by another program (before the move) is still noticed', !!m && /其他程式/.test(m), m);
  if (m) await w2.click('#modal .mf button:has-text("取消")'); }
check('…the other program\'s version stays', await pages(P('丙.pdf')) === 5);

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});

// ---- (review) a document recovered after a crash, saved as another file before: 儲存 goes to that file ----------------
{ fs.writeFileSync(P('原始.pdf'), await make('Source', 2)); const src = fs.readFileSync(P('原始.pdf'));
  const r1 = await launchPath(P('原始.pdf')); const w = await r1.app.firstWindow();
  await w.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000}); await w.waitForTimeout(1500);
  await r1.app.evaluate(({dialog}, TMP) => { dialog.showSaveDialog = async () => ({canceled:false, filePath:TMP + '/另存.pdf'}); }, TMP);
  await w.evaluate(() => window.__pdfapp.actions.rotR()); await w.waitForTimeout(1500);
  await w.evaluate(() => window.__pdfapp.actions.saveAsNew()); await w.waitForTimeout(2000);
  const saved = fs.readFileSync(P('另存.pdf'));
  await w.evaluate(() => window.__pdfapp.actions.rotR()); await w.waitForTimeout(1500);
  await w.evaluate(() => window.__pdfapp.backupNow()); await w.waitForTimeout(1500);
  await r1.app.evaluate(() => process.kill(process.pid, 'SIGKILL')).catch(() => {}); await new Promise(r => setTimeout(r, 1500));   // (a crash: the backup stays)
  const r2 = await launchPath(P('丙.pdf'), {keepRecovery:true}); const w3 = await r2.app.firstWindow();
  await w3.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000}); await w3.waitForTimeout(2500);
  if (await w3.evaluate(() => document.querySelector('#mask').classList.contains('show'))) { await w3.click('#modal .mf button:has-text("恢復")'); await w3.waitForTimeout(3000); }
  await w3.evaluate(() => { const t = [...document.querySelectorAll('.dtab')].find(x => /另存/.test(x.textContent)); t && t.querySelector('.nm').click(); }); await w3.waitForTimeout(1500);   // (the recovered tab; the file the app was started with may have opened after it)
  const h = await w3.evaluate(() => ({tabs:[...document.querySelectorAll('.dtab .nm')].map(x => x.textContent), name:window.__pdfapp.S.name, path:window.__pdfapp.S.handle && window.__pdfapp.S.handle.path}));
  await w3.evaluate(() => { window.__pdfapp.actions.saveOver(); }); await w3.waitForTimeout(1000);
  const m = await w3.evaluate(() => document.querySelector('#mask').classList.contains('show') ? document.querySelector('#modal .mb').textContent : null);
  check('(review) recovered after saving as 另存.pdf: 儲存 asks about 另存.pdf, not the file it came from', !!m && /另存\.pdf/.test(m) && !/原始\.pdf/.test(m), {h, m});
  if (m) { await w3.click('#modal .mf button:has-text("取消")'); await w3.waitForTimeout(500); }
  check('…原始.pdf and 另存.pdf untouched', Buffer.compare(fs.readFileSync(P('原始.pdf')), src) === 0 && Buffer.compare(fs.readFileSync(P('另存.pdf')), saved) === 0);
  console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
  await r2.app.evaluate(({app}) => app.exit(0)).catch(() => {}); }
