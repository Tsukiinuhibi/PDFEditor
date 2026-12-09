// 開啟 PowerPoint／Excel 檔, the main-process side (word.js officeToPdf): PowerPoint or Excel on this computer turns the
// file into a PDF through PowerShell. Linux has neither, so the programs it runs are replaced by a recorder here; what is
// checked: the right program and script for each kind, a copy (never the user's file), a file with a password said at
// once without starting anything, PowerPoint never closed while the user has their own presentations open in it, 取消
// and the time limit close the program this run started.
import { createRequire } from 'module';
import { ROOT } from './_env.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const require = createRequire(import.meta.url);
const W = require(path.join(ROOT, 'word.js'));
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfe-officemain-'));
const tempLeft = () => fs.readdirSync(os.tmpdir()).filter(n => n.startsWith('pdfe-word-'));
const before = new Set(tempLeft());

// the kinds
check('officeKind: Word, PowerPoint and Excel files by their extension; others null',
  typeof W.officeKind === 'function'
  && ['a.docx', 'a.DOC', 'a.rtf', 'a.odt'].every(n => W.officeKind(n) === 'word')
  && ['a.pptx', 'a.PPT', 'a.ppsx', 'a.pps', 'a.pptm', 'a.potx', 'a.odp'].every(n => W.officeKind(n) === 'ppt')
  && ['a.xlsx', 'a.XLS', 'a.xlsm', 'a.xlsb', 'a.xltx', 'a.ods'].every(n => W.officeKind(n) === 'excel')
  && ['a.pdf', 'a.txt', 'a.csv', 'pptx', 'a.pptx.bak'].every(n => W.officeKind(n) === null));
check('OFFICE_EXT matches all three kinds, not a PDF', W.OFFICE_EXT && W.OFFICE_EXT.test('x.pptx') && W.OFFICE_EXT.test('x.xls') && W.OFFICE_EXT.test('x.docx') && !W.OFFICE_EXT.test('x.pdf'));
check('OFFICE names the programs', W.OFFICE && W.OFFICE.ppt.label === 'PowerPoint' && W.OFFICE.excel.label === 'Excel' && W.OFFICE.word.label === 'Word'
  && W.OFFICE.ppt.exe === 'POWERPNT.EXE' && W.OFFICE.excel.exe === 'EXCEL.EXE' && W.OFFICE.word.exe === 'WINWORD.EXE');

// the scripts
const PPT = W.PPT_PDF_PS || '', XL = W.XL_PDF_PS || '';
check('PowerPoint script: PowerPoint.Application, macros off, opened read-only without a window, saved as PDF (32)',
  /PowerPoint\.Application/.test(PPT) && /AutomationSecurity\s*=\s*3/.test(PPT) && /Presentations\.Open\(\$in, -1, 0, 0\)/.test(PPT) && /SaveAs\(\$out, 32\)/.test(PPT), PPT.slice(0, 400));
check('PowerPoint script: quits only when no other presentation is open (the user\'s own PowerPoint is the same program)',
  /Presentations\.Count -eq 0/.test(PPT) && /\.Quit\(\)/.test(PPT));
check('(review) …and only while it is still hidden (the user did not open its window meanwhile)', /\$mine -and \$ppt\.Visible -eq 0 -and \$ppt\.Presentations\.Count -eq 0/.test(PPT));
check('(review) Excel: the plain Open (when named arguments cannot be used) still passes the made-up password', /\$books\.Open\(\$path, 0, \$true, \[Type\]::Missing, 'pdfe-no-password'\)/.test(XL));
check('PowerPoint script: the alert setting it changes is put back', /\$alerts = \$ppt\.DisplayAlerts/.test(PPT) && /DisplayAlerts = \$alerts/.test(PPT));
check('Excel script: Excel.Application hidden, no alerts, macros off, no link updates, read-only with a made-up password, exported as PDF (0)',
  /Excel\.Application/.test(XL) && /Visible = \$false/.test(XL) && /DisplayAlerts = \$false/.test(XL) && /AutomationSecurity\s*=\s*3/.test(XL)
  && /AskToUpdateLinks = \$false/.test(XL) && /'pdfe-no-password'/.test(XL) && /ExportAsFixedFormat\(0, \$out\)/.test(XL) && /\.Quit\(\)/.test(XL), XL.slice(0, 400));
check('both scripts print PDFE_OK / PDFE_ERR and the error number', [PPT, XL].every(s => /PDFE_OK/.test(s) && /PDFE_ERR:/.test(s) && /PDFE_HR:/.test(s)));

// a fake PowerShell + reg
let seen = null;
const fake = ({ps = 'ok', job = null, ver = 16} = {}) => { const calls = [];
  return {calls, run:async (file, args, opts = {}) => { calls.push([file, ...args]);
    if (file === 'reg') { const prog = /HKCR\\(\w+)\.Application/.exec(args[1]); return {stdout:ver ? `(預設值)    REG_SZ    ${prog[1]}.Application.${ver}\r\n` : '', stderr:'', err:ver ? null : {code:1}}; }
    if (file === 'powershell.exe' && args.includes('-File')) {
      if (opts.onChild) opts.onChild({kill:() => calls.push(['kill'])});
      const inp = opts.env.PDFE_IN, out = opts.env.PDFE_OUT, script = fs.readFileSync(args[args.indexOf('-File') + 1], 'utf8');
      seen = {inp, content:fs.existsSync(inp) ? fs.readFileSync(inp, 'utf8') : null, script};
      if (ps === 'ok') { fs.writeFileSync(out, '%PDF-1.7 made by office'); return {stdout:'PDFE_OK\r\n', stderr:'', err:null}; }
      if (ps === 'password') return {stdout:'PDFE_HR:800A03EC\r\nPDFE_ERR:您提供的密碼不正確。\r\n', stderr:'', err:{code:2}};
      if (ps === 'fail') return {stdout:'PDFE_HR:80004005\r\nPDFE_ERR:沒有可列印的內容\r\n', stderr:'', err:{code:2}};
      if (ps === 'cancel') { job.cancelled = true; return {stdout:'', stderr:'', err:{killed:true}}; }
      if (ps === 'timeout') return {stdout:'', stderr:'', err:{killed:true}};
    }
    return {stdout:'', stderr:'', err:null}; }}; };

check('officeVersion reads each program\'s registry entry', typeof W.officeVersion === 'function');
if (typeof W.officeVersion === 'function' && process.platform === 'win32') {
  const g = fake(); check('…PowerPoint 16', await W.officeVersion(g.run, 'ppt') === 16 && g.calls.some(c => /PowerPoint\.Application/.test(c[2])));
}

check('officeToPdf exists', typeof W.officeToPdf === 'function');
if (typeof W.officeToPdf === 'function') {
  const pptx = path.join(TMP, '簡報 一.pptx'); fs.writeFileSync(pptx, 'PK the users slides');
  const xlsx = path.join(TMP, '報表.xlsx'); fs.writeFileSync(xlsx, 'PK the users sheet');
  let g = fake(), r = await W.officeToPdf({file:pptx, kind:'ppt', version:16, run:g.run, job:{cancelled:false}});
  check('a PowerPoint file: the PDF comes back', r.ok && Buffer.from(r.data).toString() === '%PDF-1.7 made by office', r);
  check('…PowerPoint gets a copy (.pptx, same content) in a temporary folder, its own script', seen && seen.inp !== pptx && /\.pptx$/.test(seen.inp) && seen.content === 'PK the users slides' && /PowerPoint\.Application/.test(seen.script), seen && {inp:seen.inp});
  check('…the user\'s file untouched, nothing written next to it, the temporary folder gone', fs.readFileSync(pptx, 'utf8') === 'PK the users slides' && fs.readdirSync(TMP).length === 2 && tempLeft().filter(n => !before.has(n)).length === 0, fs.readdirSync(TMP));
  g = fake(); r = await W.officeToPdf({file:xlsx, kind:'excel', version:16, run:g.run, job:{cancelled:false}});
  check('an Excel file: the PDF comes back, by the Excel script', r.ok && /Excel\.Application/.test(seen.script) && /\.xlsx$/.test(seen.inp), r);
  g = fake({ps:'password'}); r = await W.officeToPdf({file:xlsx, kind:'excel', version:16, run:g.run, job:{cancelled:false}});
  check('Excel says the password is wrong: 「password」, the message names Excel', !r.ok && r.why === 'password' && /密碼/.test(r.msg) && /Excel/.test(r.msg) && /報表\.xlsx/.test(r.msg), r);
  g = fake({ps:'fail'}); r = await W.officeToPdf({file:pptx, kind:'ppt', version:16, run:g.run, job:{cancelled:false}});
  check('PowerPoint fails: its message comes back', !r.ok && r.why === 'word' && r.msg === '沒有可列印的內容', r);
  // a .pptx / .xlsx with a password is not a zip (an OLE container): said at once, nothing started
  const OLEHDR = Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]), u16 = t => Buffer.from(t, 'utf16le');
  const enc = path.join(TMP, '加密.pptx'); fs.writeFileSync(enc, Buffer.concat([OLEHDR, Buffer.alloc(504), u16('EncryptionInfo'), Buffer.alloc(40), u16('EncryptedPackage')]));
  g = fake(); r = await W.officeToPdf({file:enc, kind:'ppt', version:16, run:g.run, job:{cancelled:false}});
  check('a .pptx with a password (an encrypted container, not a zip): 「password」 at once, PowerPoint not started (it would ask)', !r.ok && r.why === 'password' && /PowerPoint/.test(r.msg) && !g.calls.some(c => c[0] === 'powershell.exe'), {r, calls:g.calls});
  const encx = path.join(TMP, '加密.xlsx'); fs.copyFileSync(enc, encx);
  g = fake(); r = await W.officeToPdf({file:encx, kind:'excel', version:16, run:g.run, job:{cancelled:false}});
  check('…the same for a .xlsx', !r.ok && r.why === 'password' && !g.calls.some(c => c[0] === 'powershell.exe'), r);
  const xls = path.join(TMP, '舊.xls'); fs.copyFileSync(enc, xls);
  g = fake(); r = await W.officeToPdf({file:xls, kind:'excel', version:16, run:g.run, job:{cancelled:false}});
  check('an old .xls (always that container): converted as usual', r.ok, r);
  // (review) only a password container counts: a rights-managed (IRM) file, or a .doc renamed .docx, goes to the program
  const irm = path.join(TMP, '公司保護.pptx'); fs.writeFileSync(irm, Buffer.concat([OLEHDR, Buffer.alloc(504), u16('\u0006DataSpaces'), u16('DRMEncryptedDataSpace'), Buffer.alloc(40), u16('EncryptedPackage')]));
  g = fake(); r = await W.officeToPdf({file:irm, kind:'ppt', version:16, run:g.run, job:{cancelled:false}});
  check('(review) a rights-managed .pptx (no EncryptionInfo): not called a password file, PowerPoint is asked', r.ok && g.calls.some(c => c[0] === 'powershell.exe'), r);
  const renamed = path.join(TMP, '舊檔改名.docx'); fs.writeFileSync(renamed, Buffer.concat([OLEHDR, Buffer.alloc(504), u16('WordDocument')]));
  g = fake(); r = await W.officeToPdf({file:renamed, kind:'word', version:16, run:g.run, job:{cancelled:false}});
  check('(review) a .doc renamed .docx: Word is asked as before', r.ok && g.calls.some(c => c[0] === 'powershell.exe'), r);
  const busy = fake(); busy.run = (orig => async (file, args, opts) => { const x = await orig(file, args, opts); return file === 'powershell.exe' && args.includes('-File') ? {stdout:'PDFE_HR:80010001\r\nPDFE_ERR:Call was rejected by callee. (0x80010001)\r\n', stderr:'', err:{code:2}} : x; })(busy.run);
  r = await W.officeToPdf({file:pptx, kind:'ppt', version:16, run:busy.run, job:{cancelled:false}});
  check('(review) PowerPoint busy (a dialog open in it, 80010001): a plain message to close the dialog and try again', !r.ok && r.why === 'word' && /對話框/.test(r.msg) && /PowerPoint/.test(r.msg), r);
  // 取消 and the time limit close the program of that kind
  const job = {cancelled:false}, killed = [];
  g = fake({ps:'cancel', job}); r = await W.officeToPdf({file:pptx, kind:'ppt', version:16, run:g.run, job});
  check('取消 during the run: nothing comes back, the PowerPoint this run started is closed', !r.ok && r.why === 'cancel'
    && g.calls.some(c => c[0] === 'powershell.exe' && c.includes('-Command') && /POWERPNT\.EXE/.test(c[c.length - 1])), g.calls.map(c => c.slice(0, 3).join(' ')));
  g = fake({ps:'timeout'}); r = await W.officeToPdf({file:xlsx, kind:'excel', version:16, run:g.run, job:{cancelled:false}, killWord:async since => { killed.push(since); }});
  check('the time limit: 「timeout」, the program closed', !r.ok && r.why === 'timeout' && killed.length === 1, r);
  check('wordToPdf still works (a Word file, the Word script)', typeof W.wordToPdf === 'function' && await (async () => { const d = path.join(TMP, 'a.docx'); fs.writeFileSync(d, 'PK'); const g = fake(); const r = await W.wordToPdf({file:d, version:16, run:g.run, job:{cancelled:false}}); fs.rmSync(d); return r.ok && /Word\.Application/.test(seen.script); })());
  check('stopOffice closes only the program started for automation (its exe, Automation, after `since`)', typeof W.stopOffice === 'function' && await (async () => { const g = fake(); await W.stopOffice(g.run, new Date(0), 'EXCEL.EXE'); const c = g.calls[0]; return /Name='EXCEL\.EXE'/.test(c[c.length - 1]) && /Automation/.test(c[c.length - 1]); })());
  check('(review) …never one with a window on the screen (the user\'s own presentation opened into the hidden PowerPoint)', await (async () => { const g = fake(); await W.stopOffice(g.run, new Date(0), 'POWERPNT.EXE'); const c = g.calls[0][g.calls[0].length - 1]; return /MainWindowHandle -eq 0/.test(c); })());
}

// main.js: the files it accepts
const MAIN = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
check('main.js: given to the program (開啟檔案) — PowerPoint and Excel files too', /pdfArgs = argv => argv\.slice\(1\)\.filter\(a => \(\/\\\.pdf\$\/i\.test\(a\) \|\| OFFICE_EXT\.test\(a\)\)/.test(MAIN));
check('main.js: the open dialog lists PowerPoint and Excel files', /PowerPoint 簡報/.test(MAIN) && /Excel 活頁簿/.test(MAIN));

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
fs.rmSync(TMP, {recursive:true, force:true});
