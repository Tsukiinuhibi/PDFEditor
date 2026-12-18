// 保留開啟密碼: a PDF opened with its open password is saved (另存新檔, 儲存, 壓縮另存) encrypted again with the same password
// when the person chooses 保留密碼 — asked once per document, when it is first saved; 不要密碼 saves it without. Opened with
// the permissions password the open password is not known: only 不要密碼. (Chromium + stand-in, pdfcrypt.js for real;
// fixtures/encrypted/r6-userpw.pdf: open password "secret", permissions password "owner-pw".)
import { openBrowser, ROOT } from './_browser.mjs';
import { createRequire } from 'module';
import path from 'path';
const C = createRequire(import.meta.url)(path.join(ROOT, 'pdfcrypt.js'));
let failed = 0; const check = (n, ok, d = '') => { console.log(`${ok ? '✔' : '✘'} ${n}${d !== '' ? '  ' + JSON.stringify(d) : ''}`); if (!ok) failed++; };
const o = await openBrowser(['C:\\docs\\a.pdf', 'C:\\docs\\b.pdf', 'C:\\docs\\c.pdf'], {pdf:path.join(ROOT, 'tests/e2e/fixtures/encrypted/r6-userpw.pdf'), crypt:true}); if (!o) process.exit(0);
const {browser, page:pg} = o, Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms);
const press = label => Ev(l => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === l).click(), label);
const modal = () => Ev(() => document.querySelector('#mask').classList.contains('show') ? {title:document.querySelector('#modal .mh').textContent, text:document.querySelector('#modal .mb').textContent, buttons:[...document.querySelectorAll('#modal .mf button')].map(b => b.textContent.trim())} : null);
const toasts = () => Ev(() => [...document.querySelectorAll('.toast')].map(x => x.textContent));
const openWith = async (p, pw) => {
  await Ev(p => { window.__pick = [p]; window.__pdfapp.actions.open(); }, p);
  await pg.waitForFunction(() => !!document.querySelector('#pwAsk'), null, {timeout:20000});
  await Ev(pw => { const i = document.querySelector('#pwAsk input'); i.value = pw; document.querySelector('#pwAsk [data-pw="ok"]').click(); }, pw);
  await pg.waitForFunction(n => window.__pdfapp.S.name === n && window.__pdfapp.S.pages.length > 0, p.split('\\').pop(), {timeout:30000}); await W(800);
};
const take = async k => { const d = await Ev(k => { const s = window[k]; window[k] = null; return s ? [...s.data] : null; }, k); return d && Buffer.from(d); };
const state = async (b, pw = '') => (await C.decryptPdf(b, pw)).state;

// opened with the open password
await openWith('C:\\docs\\a.pdf', 'secret');
check('opened with the open password: says the password can be kept', (await toasts()).some(t => /保留原本的開啟密碼/.test(t)), await toasts());
await Ev(() => { window.__pdfapp.actions.saveAsNew(); }); await W(600);
{ const m = await modal(); check('first 另存新檔: asked 保留密碼 / 不要密碼', m && m.title === '這份文件原本有密碼' && m.buttons.includes('保留密碼') && m.buttons.includes('不要密碼'), m); }
await press('保留密碼'); await W(1500);
{ const b = await take('__saved');
  check('保留密碼: the new file needs the password to open', b && await state(b) === 'password', b && await state(b));
  check('… and "secret" opens it', b && await state(b, 'secret') === 'decrypted');
  check('… said so', (await toasts()).some(t => /已另存新檔.*保留原本的開啟密碼/.test(t)), await toasts()); }
await Ev(() => { window.__pdfapp.actions.saveAsNew(); }); await W(2500);
{ const m = await modal(), b = await take('__saved'); check('saved again: not asked again, kept', !m && b && await state(b) === 'password', m); }
// 直接儲存 keeps it too
await Ev(() => { window.__pdfapp.actions.saveOver(); }); await W(800);
if (await modal()) { await press('儲存'); await W(2000); }
{ const b = await take('__over'); check('儲存 (over the file): still needs the password', b && await state(b) === 'password' && await state(b, 'secret') === 'decrypted', b && b.length); }
// 壓縮另存 keeps it: what it makes is encrypted (so a size limit counts the encrypted file)
{ const b = Buffer.from(await Ev(async () => [...await window.__pdfapp.compressOnce(false, null, true, () => {})]));
  check('壓縮另存: the compressed copy needs the password too', await state(b) === 'password' && await state(b, 'secret') === 'decrypted', await state(b)); }
// opened with the open password, 不要密碼
await openWith('C:\\docs\\b.pdf', 'secret');
await Ev(() => { window.__pdfapp.actions.saveAsNew(); }); await W(600); await press('不要密碼'); await W(2500);
{ const b = await take('__saved'); check('不要密碼: the new file opens without a password', b && await state(b) === 'plain', b && await state(b)); }

// opened with the permissions password: the open password is not known
await openWith('C:\\docs\\c.pdf', 'owner-pw');
await Ev(() => { window.__pdfapp.actions.saveAsNew(); }); await W(600);
{ const m = await modal(); check('opened with the permissions password: only 不要密碼 offered, 加密另存 pointed to', m && !m.buttons.includes('保留密碼') && m.buttons.includes('不要密碼') && /加密另存/.test(m.text), m); }
await press('取消'); await W(600);
check('… 取消: nothing saved', !(await take('__saved')) && (await toasts()).some(t => /已取消儲存/.test(t)));
// the password is not kept anywhere on disk
check('the password is not in localStorage', await Ev(() => !Object.keys(localStorage).some(k => (localStorage.getItem(k) || '').includes('secret'))));
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
if (failed) process.exitCode = 1;
await browser.close();
