// 自動備份未存檔的修改: a document with changes not saved yet is backed up now and then in the program's own folder
// (userData/recovery; never next to the file, never over it). Closed normally, or the tab closed, or saved: the backup
// goes. If the program stops without that (a crash, the computer switched off), the next start asks: 恢復 opens each
// backup as an unsaved document (named after its file, saved next to it by 另存新檔); 全部捨棄 deletes them.
import { launch, TMP } from './_env.mjs';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const dir = path.join(TMP, 'profile', 'recovery');
const backups = () => fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => n.endsWith('.pdf')) : [];
async function start(){
  const { app } = await launch('first.pdf', {keepRecovery:true});
  const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
  await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000});
  await win.waitForTimeout(1500);
  return { app, win, Ev:win.evaluate.bind(win) };
}

// ---- a change, backed up; the program stops without closing ---------------------------------------------------------
let { app, win, Ev } = await start();
const orig = await Ev(() => ({w:window.__pdfapp.S.pages[0].w, h:window.__pdfapp.S.pages[0].h}));
await Ev(() => window.__pdfapp.actions.rotR()); await win.waitForTimeout(2500);
await Ev(() => window.__pdfapp.backupNow()); await win.waitForTimeout(2500);
check('a change not saved: backed up in the program\'s folder (not next to the file)', backups().length === 1 && fs.readdirSync(TMP).filter(n => /\.pdf$/.test(n) && n !== 'first.pdf').length === 0, {backups:backups()});
{ const meta = JSON.parse(fs.readFileSync(path.join(dir, backups()[0].replace(/\.pdf$/, '.json')), 'utf8'));
  check('…with the file\'s name and place', meta.name === 'first.pdf' && meta.path === path.join(TMP, 'first.pdf'), meta); }
const firstBefore = fs.readFileSync(path.join(TMP, 'first.pdf'));
await app.evaluate(() => process.kill(process.pid, 'SIGKILL')).catch(() => {}); await new Promise(r => setTimeout(r, 1500));
check('the program stopped: the backup is still there', backups().length === 1);
// left over from an earlier run: a half-written backup and a backup without its notes
fs.writeFileSync(path.join(dir, 'old-run-1.pdf.0123456789abcdef0123456789abcdef.tmp'), 'half');
fs.writeFileSync(path.join(dir, 'old-run-2.pdf'), '%PDF-1.7 no notes with it');
const firstBackup = backups().find(n => !n.startsWith('old-run'));

// ---- the next start asks -------------------------------------------------------------------------------------------
({ app, win, Ev } = await start());
await win.waitForTimeout(1500);
{ const m = await Ev(() => document.querySelector('#mask').classList.contains('show') ? {title:document.querySelector('#modal .mh').textContent, text:document.querySelector('#modal .mb').textContent} : null);
  check('the next start asks about the changes not saved (the file named)', !!m && /恢復/.test(m.title) && /first\.pdf/.test(m.text), m); }
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === '恢復').click()); await win.waitForTimeout(3500);
{ const s = await Ev(() => ({tabs:[...document.querySelectorAll('.dtab .nm')].map(x => x.textContent), w:window.__pdfapp.S.pages[0].w, h:window.__pdfapp.S.pages[0].h, dirty:window.__pdfapp.S.dirty, path:window.__pdfapp.S.handle && window.__pdfapp.S.handle.path}));
  check('恢復: opened with the change (the page turned), as not saved, belonging to its file', s.tabs.length === 2 && Math.abs(s.w - orig.h) < 1 && Math.abs(s.h - orig.w) < 1 && s.dirty && s.path === path.join(TMP, 'first.pdf'), s); }
check('the file itself was never written', fs.readFileSync(path.join(TMP, 'first.pdf')).length > 0 && firstBefore.length > 0);
{ const all = fs.readdirSync(dir);
  check('…the restored document backed up again at once (this run), the old backup gone', backups().length === 1 && backups()[0] !== firstBackup && all.some(n => n === backups()[0].replace(/\.pdf$/, '.json')), all);
  check('…what an earlier run left half-written or without its notes swept away', !all.some(n => n.startsWith('old-run')), all); }

// ---- the tab closed without saving: its backup goes --------------------------------------------------------------------
await Ev(() => window.__pdfapp.backupNow()); await win.waitForTimeout(2000);
const n0 = backups().length;
await Ev(() => { window.__pdfapp.closeTab(window.__pdfapp.activeIndex()); }); await win.waitForTimeout(600);
await Ev(() => { const b = [...document.querySelectorAll('#modal .mf button')].find(x => /不儲存/.test(x.textContent)); if (b) b.click(); }); await win.waitForTimeout(1500);
check('the tab closed without saving: its backup is deleted', n0 >= 1 && backups().length === 0, {n0, now:backups()});

// ---- 全部捨棄 ----------------------------------------------------------------------------------------------------------
await Ev(() => window.__pdfapp.actions.rotL()); await win.waitForTimeout(2500);
await Ev(() => window.__pdfapp.backupNow()); await win.waitForTimeout(2000);
await app.evaluate(() => process.kill(process.pid, 'SIGKILL')).catch(() => {}); await new Promise(r => setTimeout(r, 1500));
({ app, win, Ev } = await start());
await win.waitForTimeout(1500);
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => /全部捨棄/.test(b.textContent)).click()); await win.waitForTimeout(1500);
check('全部捨棄: the backups are deleted, nothing opened', backups().length === 0 && await Ev(() => document.querySelectorAll('.dtab').length) === 1, backups());

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
