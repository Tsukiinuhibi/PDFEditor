// 加密另存 (輸出 ▾ → 加密另存): a copy saved with an open password and/or a permissions password (no printing, no
// copying, no changes), AES-256 (R6) — other readers (pdf.js, qpdf through pikepdf) open it with the password and see
// the same pages. The document and its file stay as they are. And a PDF that needs a password now opens here: the
// password is asked for (a wrong one said so), then it opens as an unsaved copy without the password.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, StandardFonts, PDFName, PDFString } from 'pdf-lib';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const doc = await PDFDocument.create(), f = await doc.embedFont(StandardFonts.Helvetica);
doc.setTitle('Secret plan');
for (let k = 1; k <= 2; k++) doc.addPage([595, 842]).drawText(`Confidential page ${k}`, {x:60, y:760, size:24, font:f});
const file = path.join(TMP, '機密.pdf'); fs.writeFileSync(file, await doc.save());
const before = fs.readFileSync(file);

const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error' && !/PasswordException|No password given|Incorrect Password/.test(m.text())) console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 2), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
await app.evaluate(({ipcMain}) => { ipcMain.removeHandler('file:save-as'); ipcMain.handle('file:save-as', (_e, suggested, data) => { const p = global.__saveTo; process.mainModule.require('fs').writeFileSync(p, Buffer.from(data)); global.__suggested = suggested; return p; }); });
const saveTo = p => app.evaluate((_, p) => { global.__saveTo = p; }, p);
await Ev(() => { window.__toasts = []; new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.classList && n.classList.contains('toast') && window.__toasts.push(n.textContent)))).observe(document.querySelector('#toasts'), {childList:true}); });
const toasts = () => Ev(() => window.__toasts.splice(0));
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
const press = label => Ev(l => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === l).click(), label);
const pdfjs = await import('../../node_modules/pdfjs-dist/legacy/build/pdf.mjs');
const open = async (p, password) => pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(p)), password, verbosity:0}).promise;
const textOf = async d => (await (await d.getPage(1)).getTextContent()).items.map(t => t.str).join('');
const pike = (p, pw) => { const r = spawnSync(process.env.PDFE_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'), ['-I', '-c', `import pikepdf,sys\np=pikepdf.open(sys.argv[1], password=sys.argv[2])\nprint(p.is_encrypted, p.encryption.R, p.encryption.bits, str(p.encryption.stream_method).split('.')[-1], len(p.pages), p.allow.print_highres, p.allow.extract, p.allow.modify_other, p.owner_password_matched)`, p, pw], {encoding:'utf8'});
  return r.status === 0 ? r.stdout.trim() : 'ERR ' + (r.stderr || '').trim().split('\n').pop(); };

check('輸出 ▾ has 加密另存', await Ev(() => window.__pdfapp.menuItems('output').some(x => /加密/.test(x))), await Ev(() => window.__pdfapp.menuItems('output')));
// the two passwords not the same: said, nothing saved
const A = path.join(TMP, 'out-open.pdf'); await saveTo(A);
await Ev(() => { window.__pdfapp.actions.protectPdf(); }); await win.waitForTimeout(700);
check('the window 加密另存 opens', await Ev(() => document.querySelector('#modal .mh').textContent) === '加密另存');
await set('#pwOpen', 'abc123'); await set('#pwOpen2', 'abc124'); await toasts(); await press('加密另存'); await win.waitForTimeout(800);
check('the two typed differently: said so, the window stays, nothing saved', (await toasts()).some(x => /不一樣/.test(x)) && !fs.existsSync(A) && await Ev(() => document.querySelector('#mask').classList.contains('show')));
// an open password
await set('#pwOpen2', 'abc123'); await press('加密另存'); await win.waitForTimeout(3000);
{ const ok = fs.existsSync(A); let noPw = '', withPw = '';
  try { await open(A); noPw = 'opened'; } catch (e) { noPw = e.name; }
  try { withPw = await textOf(await open(A, 'abc123')); } catch (e) { withPw = e.name; }
  check('an open password: saved; pdf.js asks for it, and with it reads the pages', ok && noPw === 'PasswordException' && /Confidential page 1/.test(withPw), {ok, noPw, withPw});
  check('…qpdf (pikepdf) opens it too: AES-256, revision 6, 2 pages, nothing restricted', pike(A, 'abc123') === 'True 6 256 aesv3 2 True True True True', pike(A, 'abc123'));   // (the same password for both: no limits)
  check('…the title (document information) is encrypted too', !fs.readFileSync(A).includes(Buffer.from('Secret plan'))); }
check('the suggested name: 機密_加密.pdf; the document and its file as they were', /機密_加密\.pdf$/.test(await app.evaluate(() => global.__suggested)) && fs.readFileSync(file).equals(before) && !(await Ev(() => window.__pdfapp.S.dirty)));
// no open password, a permissions password: no printing, no copying
const B = path.join(TMP, 'out-limit.pdf'); await saveTo(B);
await Ev(() => { window.__pdfapp.actions.protectPdf(); }); await win.waitForTimeout(700);
await set('#pwLimit', true); await set('#pwOwner', 'boss'); await set('#pwPrint', false); await set('#pwCopy', false); await set('#pwEdit', false);
await press('加密另存'); await win.waitForTimeout(3000);
{ const d = await open(B), perms = await d.getPermissions();
  check('permissions only: opens without a password; printing and copying not allowed', /Confidential/.test(await textOf(d)) && Array.isArray(perms) && !perms.includes(4) && !perms.includes(16) && !perms.includes(8), perms);
  check('…qpdf agrees (and takes the permissions password as the owner\'s)', pike(B, '') === 'True 6 256 aesv3 2 False False False False' && pike(B, 'boss') === 'True 6 256 aesv3 2 False False False True', [pike(B, ''), pike(B, 'boss')]); }

// a PDF that needs a password, opened here
await toasts();
await app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), A); await win.waitForTimeout(2500);
{ const m = await Ev(() => document.querySelector('#pwAsk') ? document.querySelector('#pwAsk').textContent : null);
  check('opening it asks for the password (the file named)', !!m && /密碼/.test(m) && /out-open\.pdf/.test(m), m); }
const typePw = pw => Ev((pw => { const i = document.querySelector('#pwAsk input'); i.value = pw; document.querySelector('#pwAsk [data-pw="ok"]').click(); }), pw);
await typePw('wrong'); await win.waitForTimeout(1500);
check('a wrong password: said so, asked again', await Ev(() => !!document.querySelector('#pwAsk') && /不正確/.test(document.querySelector('#pwAsk').textContent)));
await typePw('abc123'); await win.waitForTimeout(3500);
{ const s = await Ev(async () => ({name:window.__pdfapp.S.name, n:window.__pdfapp.S.pages.length, t:(await (await window.__pdfapp.S.pdf.getPage(1)).getTextContent()).items.map(x => x.str).join('')}));
  check('the right one: it opens (its pages, its text)', s.name === 'out-open.pdf' && s.n === 2 && /Confidential page 1/.test(s.t), s); }
// a change to it works (decrypted for editing)
await Ev(() => window.__pdfapp.actions.rotR()); await win.waitForTimeout(2500);
check('…and can be changed', await Ev(() => window.__pdfapp.S.undo.length) === 1);

// a password asked for while 合併 is open: the merge window stays, the file in its list
await app.evaluate(({ipcMain}, p) => { ipcMain.removeHandler('file:open-dialog'); ipcMain.handle('file:open-dialog', () => [p]); }, A);
await Ev(() => { window.__pdfapp.actions.mergePdf(); }); await win.waitForTimeout(800);
await Ev(() => [...document.querySelectorAll('#modal button')].find(b => /加入檔案/.test(b.textContent)).click()); await win.waitForTimeout(1500);
check('合併 → 加入檔案 that needs a password: asked over the merge window', await Ev(() => !!document.querySelector('#pwAsk') && document.querySelector('#mask').classList.contains('show') && /合併/.test(document.querySelector('#modal .mh').textContent)));
await typePw('abc123'); await win.waitForTimeout(2500);
{ const rows = await Ev(() => document.querySelector('#mask').classList.contains('show') ? [...document.querySelectorAll('#modal [data-mg]')].map(r => r.textContent) : null);
  check('…the merge window still open, the file in its list', !!rows && rows.some(r => /out-open\.pdf/.test(r)), rows); }
await Ev(() => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === '取消').click()); await win.waitForTimeout(500);

// a password with full-width characters: other readers take it as typed, and so does this program
const W = path.join(TMP, 'out-wide.pdf'); await saveTo(W);
await Ev(() => { window.__pdfapp.actions.protectPdf(); }); await win.waitForTimeout(700);
await set('#pwOpen', 'ＡＢＣ１２３'); await set('#pwOpen2', 'ＡＢＣ１２３'); await press('加密另存'); await win.waitForTimeout(3000);
{ let t = ''; try { t = await textOf(await open(W, 'ＡＢＣ１２３')); } catch (e) { t = e.name; }
  check('a full-width password: pdf.js opens it with the password as typed', /Confidential/.test(t), t); }
await app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), W); await win.waitForTimeout(2500);
await typePw('ＡＢＣ１２３'); await win.waitForTimeout(3500);
check('…and this program opens it with it too', await Ev(() => window.__pdfapp.S.name) === 'out-wide.pdf');

// a signed document: 加密另存 says the signature will no longer be valid
{ const sd = await PDFDocument.create(), sf = await sd.embedFont(StandardFonts.Helvetica), sctx = sd.context; sd.addPage([595, 842]).drawText('Signed', {x:60, y:760, size:24, font:sf});
  const sig = sctx.register(sctx.obj({Type:'Sig', Filter:'Adobe.PPKLite', SubFilter:'adbe.pkcs7.detached', ByteRange:[0, 10, 20, 30]}));
  const fld = sctx.register(sctx.obj({FT:'Sig', T:PDFString.of('Sig1'), V:sig, Type:'Annot', Subtype:'Widget', Rect:[0, 0, 0, 0], P:sd.getPage(0).ref}));
  sd.getPage(0).node.set(PDFName.of('Annots'), sctx.obj([fld])); sd.catalog.set(PDFName.of('AcroForm'), sctx.obj({Fields:[fld], SigFlags:3}));
  fs.writeFileSync(path.join(TMP, 'signed.pdf'), await sd.save()); }
await app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), path.join(TMP, 'signed.pdf')); await win.waitForTimeout(2500);
await Ev(() => { window.__pdfapp.actions.protectPdf(); }); await win.waitForTimeout(1000);
check('a signed document: 加密另存 says first that the signature will no longer be valid', await Ev(() => document.querySelector('#mask').classList.contains('show') && /數位簽章/.test(document.querySelector('#modal').textContent)));

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
