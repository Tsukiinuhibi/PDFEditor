'use strict';
/*
 * 轉存 Word with Microsoft Word (main process). Word 2013 and later open a PDF as an editable document with their own
 * conversion. Word is found through the registry and run in the background by PowerShell over COM: the PDF opened
 * read-only without the conversion question, saved as .docx, Word always closed. The paths go in environment variables
 * (Chinese paths survive). Word writes into a temporary folder; the .docx is copied to its place only when Word is done.
 * The conversion question (DisableConvertPdfWarning) is turned off for the run here, and put back here too: when a run is
 * stopped (取消, the 10-minute limit) PowerShell is killed and its own finally never runs.
 * Everything that starts a program goes through `run(file, args, opts)`, so the bookkeeping can be tested without Word.
 */
const path = require('path');
const os = require('os');
const fs = require('fs/promises');

// PowerShell helpers for both scripts. Word's own errors (numbers 800A....) are told apart from calls PowerShell cannot
// make; the file is opened by named arguments through IDispatch (Windows PowerShell cannot pass Word's long positional
// argument lists: 「無法將 bool 類型的 True 值轉換成 Object 類型」 on the user's computer), and only when that cannot be
// called at all, by the plain call. Close and Quit fall back to no arguments the same way.
const psHelpers = (names, vals, plain) => `function Test-WordError($err) {
  $ex = $err.Exception; while ($ex.InnerException) { $ex = $ex.InnerException }
  return ('{0:X8}' -f $ex.HResult).StartsWith('800A')
}
function Open-WordDoc($word, $path) {
  $docs = $word.Documents
  $names = [string[]]@(${names.map(n => `'${n}'`).join(', ')})
  $vals = [object[]]@(${vals})
  # (returned as ,$d: PowerShell would otherwise unroll what it can enumerate)
  try { $d = $docs.GetType().InvokeMember('Open', [System.Reflection.BindingFlags]::InvokeMethod, $null, $docs, $vals, $null, $null, $names); return ,$d }
  catch { if (Test-WordError $_) { throw } }
  $d = $docs.${plain}; return ,$d
}
function Close-WordDoc($doc) { try { $doc.Close(0) } catch { if (Test-WordError $_) { throw }; $doc.Saved = $true; $doc.Close() } }
function Quit-Word($word) { try { $word.Quit(0) } catch { try { $word.Quit() } catch { } } }
`;
const WORD_PS = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$in = $env:PDFE_IN; $out = $env:PDFE_OUT
$word = $null; $code = 0
${psHelpers(['FileName', 'ConfirmConversions', 'ReadOnly', 'AddToRecentFiles', 'Visible'], '$path, $false, $true, $false, $false', 'Open($path, $false, $true, $false)')}
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  # FileName, ConfirmConversions, ReadOnly, AddToRecentFiles (by name: Open-WordDoc)
  $doc = Open-WordDoc $word $in
  try { $doc.SaveAs2($out, 16) } finally { Close-WordDoc $doc }
  [Console]::Out.WriteLine('PDFE_OK')
} catch {
  [Console]::Out.WriteLine('PDFE_ERR:' + $_.Exception.Message); $code = 2
} finally {
  if ($word) { Quit-Word $word; [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
}
exit $code
`;
const LIMIT = 10 * 60 * 1000, STALE = 60 * 60 * 1000;
const optionsKey = v => `HKCU\\Software\\Microsoft\\Office\\${v}.0\\Word\\Options`;

// the installed program's major version (16 for 2016 and later), 0 without it. kind: word / ppt / excel
async function officeVersion(run, kind = 'word'){
  if (process.platform !== 'win32') return 0;
  const prog = { word: 'Word', ppt: 'PowerPoint', excel: 'Excel' }[kind];
  const m = new RegExp(prog + '\\.Application\\.(\\d+)').exec((await run('reg', ['query', `HKCR\\${prog}.Application\\CurVer`, '/ve'])).stdout);
  return m ? +m[1] : 0;
}
const wordVersion = run => officeVersion(run, 'word');
// the conversion question's setting as it is: a number, or null when it is not set
async function readPdfWarning(run, v){
  const m = /DisableConvertPdfWarning\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec((await run('reg', ['query', optionsKey(v), '/v', 'DisableConvertPdfWarning'])).stdout);
  return m ? parseInt(m[1], 16) : null;
}
const setPdfWarning = (run, v, val) => val == null
  ? run('reg', ['delete', optionsKey(v), '/v', 'DisableConvertPdfWarning', '/f'])
  : run('reg', ['add', optionsKey(v), '/v', 'DisableConvertPdfWarning', '/t', 'REG_DWORD', '/d', String(val), '/f']);
// close the Word (PowerPoint, Excel: exe) this program started: an /Automation one started after `since`, and never one
// with a window on the screen (PowerPoint is one program: a presentation the user opens meanwhile goes into the hidden
// one, which then shows its window; killing it would lose their work)
const stopOffice = (run, since, exe = 'WINWORD.EXE') => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
  "Get-CimInstance Win32_Process -Filter \"Name='" + exe + "'\" | Where-Object { $_.CommandLine -match 'Automation' -and $_.CreationDate -ge [datetime]::Parse('"
  + since.toISOString() + "') -and (Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue).MainWindowHandle -eq 0 } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }"], { timeout: 20000 });
const stopWord = (run, since) => stopOffice(run, since, 'WINWORD.EXE');

// temporary folders an earlier run could not remove (its Word could not be closed and kept the PDF open): gone after an
// hour (a run takes 10 minutes at most)
async function sweepTemp(now = Date.now()){
  let names = []; try { names = await fs.readdir(os.tmpdir()); } catch (_) { return; }
  for (const n of names) {
    if (!n.startsWith('pdfe-word-')) continue;
    const p = path.join(os.tmpdir(), n);
    try { const st = await fs.stat(p); if (st.isDirectory() && now - st.mtimeMs > STALE) await fs.rm(p, { recursive: true, force: true }); } catch (_) {}
  }
}
// a .docx that cannot be written: open in Word (EBUSY on Windows), read-only, or not a file
const LOCKED = new Set(['EBUSY', 'EPERM', 'EACCES', 'EISDIR', 'EROFS']);
const lockedMsg = out => `這個檔案正被其他程式（例如 Word）開著，或不能寫入：${path.basename(out)}。請先關閉它，或換一個檔名。`;
async function targetLocked(out){
  try {
    if (!(await fs.stat(out)).isFile()) return true;
    const h = await fs.open(out, 'r+'); await h.close(); return false;
  }   // (opened for writing, nothing written)
  catch (err) { return !!(err && LOCKED.has(err.code)); }   // (not there yet: fine)
}

// the PDF (bytes) → the .docx at `out` by Word `version`. job: {cancelled, child} (取消 sets cancelled and kills child);
// killWord(since) closes the Word a stopped run left (stopWord, replaced in tests)
// → {ok: true} | {ok: false, why: 'cancel' | 'timeout' | 'word' | 'locked', msg}
async function convertWithWord({ pdf, out, version, run, job, killWord: kill = since => stopWord(run, since) }){
  if (job.cancelled) return { ok: false, why: 'cancel' };
  if (await targetLocked(out)) return { ok: false, why: 'locked', msg: lockedMsg(out) };   // (before Word is started for nothing)
  await sweepTemp();
  const since = new Date(Date.now() - 3000), had = await readPdfWarning(run, version);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdfe-word-'));
  await setPdfWarning(run, version, 1);
  try {
    const inPdf = path.join(dir, 'in.pdf'), tmpOut = path.join(dir, 'out.docx'), ps1 = path.join(dir, 'convert.ps1');
    await fs.writeFile(inPdf, pdf); await fs.writeFile(ps1, '﻿' + WORD_PS, 'utf8');
    if (job.cancelled) return { ok: false, why: 'cancel' };
    const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1],
      { timeout: LIMIT, env: { ...process.env, PDFE_IN: inPdf, PDFE_OUT: tmpOut }, onChild: c => { job.child = c; } });
    if (job.cancelled) { await kill(since); return { ok: false, why: 'cancel' }; }
    if (r.err && r.err.killed) { await kill(since); return { ok: false, why: 'timeout' }; }
    if (!/PDFE_OK/.test(r.stdout)) { const m = /PDFE_ERR:(.*)/.exec(r.stdout); return { ok: false, why: 'word', msg: (m ? m[1] : r.stderr || (r.err && r.err.message) || '').trim().slice(0, 300) }; }
    try { await fs.copyFile(tmpOut, out); }
    catch (err) { if (err && LOCKED.has(err.code)) return { ok: false, why: 'locked', msg: lockedMsg(out) }; throw err; }
    return { ok: true };
  } catch (err) { return { ok: false, why: 'word', msg: String((err && err.message) || err) }; }
  finally {
    await setPdfWarning(run, version, had).catch(() => {});   // as it was, whatever happened
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

// ---- 開啟 Word 檔: Word turns a Word file into a PDF ------------------------------------------------------------------------
// The file is copied into a temporary folder first (Word never holds the user's file; odd paths do not matter), opened
// read-only with macros switched off and a made-up password (a file with a password fails at once instead of asking),
// and exported as PDF; Word is always closed. The PDF's bytes come back; nothing is written next to the user's file.
const WORD_EXT = /\.(docx|docm|doc|dotx|dotm|dot|rtf|odt)$/i;
const WORD_PDF_PS = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$in = $env:PDFE_IN; $out = $env:PDFE_OUT
$word = $null; $code = 0
${psHelpers(['FileName', 'ConfirmConversions', 'ReadOnly', 'AddToRecentFiles', 'PasswordDocument', 'Visible', 'NoEncodingDialog'], "$path, $false, $true, $false, 'pdfe-no-password', $false, $true", "Open($path, $false, $true, $false, 'pdfe-no-password')")}
try {
  $word = New-Object -ComObject Word.Application
  $word.Visible = $false
  $word.DisplayAlerts = 0
  $word.AutomationSecurity = 3
  $doc = Open-WordDoc $word $in
  try {
    try { $doc.ExportAsFixedFormat($out, 17) }
    catch { if (Test-WordError $_) { throw }; $doc.SaveAs2($out, 17) }
  } finally { Close-WordDoc $doc }
  [Console]::Out.WriteLine('PDFE_OK')
} catch {
  $ex = $_.Exception; while ($ex.InnerException) { $ex = $ex.InnerException }
  [Console]::Out.WriteLine('PDFE_HR:' + ('{0:X8}' -f $ex.HResult))
  [Console]::Out.WriteLine('PDFE_ERR:' + $_.Exception.Message); $code = 2
} finally {
  if ($word) { Quit-Word $word; [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) }
}
exit $code
`;
// ---- 開啟 PowerPoint／Excel 檔: the same, by PowerPoint or Excel -----------------------------------------------------------
// PowerPoint is one program for the whole computer: the one this script talks to may be the user's own, with their own
// presentations open. So it is quit only when it was started for this (not visible) and nothing else is open in it, and
// the alert setting changed here is put back. The presentation is opened without a window. Excel starts a program of
// its own for each script: hidden, no alerts, no link updates, macros off, read-only with a made-up password (Excel
// ignores it when the workbook has none), every sheet exported (its print areas and page setup).
const PPT_EXT = /\.(pptx|pptm|ppt|ppsx|ppsm|pps|potx|potm|pot|odp)$/i;
const XL_EXT = /\.(xlsx|xlsm|xlsb|xls|xltx|xltm|xlt|ods)$/i;
const OFFICE_EXT = /\.(docx|docm|doc|dotx|dotm|dot|rtf|odt|pptx|pptm|ppt|ppsx|ppsm|pps|potx|potm|pot|odp|xlsx|xlsm|xlsb|xls|xltx|xltm|xlt|ods)$/i;
const OFFICE = {
  word: { ext: WORD_EXT, prog: 'Word', exe: 'WINWORD.EXE', label: 'Word' },
  ppt: { ext: PPT_EXT, prog: 'PowerPoint', exe: 'POWERPNT.EXE', label: 'PowerPoint' },
  excel: { ext: XL_EXT, prog: 'Excel', exe: 'EXCEL.EXE', label: 'Excel' },
};
const officeKind = file => (WORD_EXT.test(file) ? 'word' : PPT_EXT.test(file) ? 'ppt' : XL_EXT.test(file) ? 'excel' : null);
const PPT_PDF_PS = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$in = $env:PDFE_IN; $out = $env:PDFE_OUT
$ppt = $null; $alerts = $null; $sec = $null; $mine = $true; $code = 0
try {
  $ppt = New-Object -ComObject PowerPoint.Application
  try { $mine = ($ppt.Visible -eq 0) } catch { }
  $alerts = $ppt.DisplayAlerts
  $ppt.DisplayAlerts = 1
  try { $sec = $ppt.AutomationSecurity } catch { }
  $ppt.AutomationSecurity = 3
  # FileName, ReadOnly (msoTrue), Untitled (msoFalse), WithWindow (msoFalse)
  $pres = $ppt.Presentations.Open($in, -1, 0, 0)
  try { $pres.SaveAs($out, 32) } finally { $pres.Close() }
  [Console]::Out.WriteLine('PDFE_OK')
} catch {
  $ex = $_.Exception; while ($ex.InnerException) { $ex = $ex.InnerException }
  [Console]::Out.WriteLine('PDFE_HR:' + ('{0:X8}' -f $ex.HResult))
  [Console]::Out.WriteLine('PDFE_ERR:' + $_.Exception.Message); $code = 2
} finally {
  if ($ppt) {
    try { if ($alerts -ne $null) { $ppt.DisplayAlerts = $alerts }; if ($sec -ne $null) { $ppt.AutomationSecurity = $sec } } catch { }
    try { if ($mine -and $ppt.Visible -eq 0 -and $ppt.Presentations.Count -eq 0) { $ppt.Quit() } } catch { }
    [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($ppt)
  }
}
exit $code
`;
const XL_PDF_PS = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$in = $env:PDFE_IN; $out = $env:PDFE_OUT
$xl = $null; $wb = $null; $code = 0
function Test-AppError($err) {
  $ex = $err.Exception; while ($ex.InnerException) { $ex = $ex.InnerException }
  return ('{0:X8}' -f $ex.HResult).StartsWith('800A')
}
function Open-Book($xl, $path) {
  $books = $xl.Workbooks
  $names = [string[]]@('Filename', 'UpdateLinks', 'ReadOnly', 'Password', 'IgnoreReadOnlyRecommended', 'Notify', 'AddToMru')
  $vals = [object[]]@($path, 0, $true, 'pdfe-no-password', $true, $false, $false)
  try { $b = $books.GetType().InvokeMember('Open', [System.Reflection.BindingFlags]::InvokeMethod, $null, $books, $vals, $null, $null, $names); return ,$b }
  catch { if (Test-AppError $_) { throw } }
  $b = $books.Open($path, 0, $true, [Type]::Missing, 'pdfe-no-password'); return ,$b
}
try {
  $xl = New-Object -ComObject Excel.Application
  $xl.Visible = $false
  $xl.DisplayAlerts = $false
  $xl.ScreenUpdating = $false
  $xl.AskToUpdateLinks = $false
  $xl.AutomationSecurity = 3
  try { $xl.EnableEvents = $false } catch { }
  $wb = Open-Book $xl $in
  try { $wb.ExportAsFixedFormat(0, $out) }
  finally { try { $wb.Close($false) } catch { $wb.Saved = $true; $wb.Close() } }
  [Console]::Out.WriteLine('PDFE_OK')
} catch {
  $ex = $_.Exception; while ($ex.InnerException) { $ex = $ex.InnerException }
  [Console]::Out.WriteLine('PDFE_HR:' + ('{0:X8}' -f $ex.HResult))
  [Console]::Out.WriteLine('PDFE_ERR:' + $_.Exception.Message); $code = 2
} finally {
  if ($wb) { [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($wb) }
  if ($xl) { try { $xl.Quit() } catch { }; [void][System.Runtime.InteropServices.Marshal]::ReleaseComObject($xl) }
  [GC]::Collect()
}
exit $code
`;
const SCRIPTS = { word: WORD_PDF_PS, ppt: PPT_PDF_PS, excel: XL_PDF_PS };
// a .pptx / .xlsx … is a zip; with a password it is an OLE container instead (D0 CF 11 E0) holding an EncryptionInfo
// stream. PowerPoint would ask for the password (a window waiting, maybe hidden), so such a file is said at once without
// starting anything. Only that: a rights-managed (IRM) file is also an OLE container but has DRM streams and no
// EncryptionInfo, and a .doc renamed .docx is one too; those go to the program. Word files are left to Word (its made-up
// password already fails at once).
const ZIP_KIND = /\.(pptx|pptm|ppsx|ppsm|potx|potm|xlsx|xlsm|xlsb|xltx|xltm)$/i, OLE = Buffer.from([0xD0, 0xCF, 0x11, 0xE0]);
const U16 = t => Buffer.from(t, 'utf16le');
async function passwordZipKind(file){
  if (!ZIP_KIND.test(file)) return false;
  try {
    const b = await fs.readFile(file);
    return b.subarray(0, 4).equals(OLE) && b.includes(U16('EncryptionInfo')) && !b.includes(U16('DRMEncrypted'));
  } catch (_) { return false; }
}
const PASSWORD = /password|密碼/i, PASSWORD_HR = /PDFE_HR:800A1520/i, BUSY_HR = /PDFE_HR:(80010001|8001010A)/i;   // (Word's error 5408: a wrong password, in any language)
const passwordMsg = (file, label) => `「${path.basename(file)}」有密碼保護，請先在 ${label} 裡移除密碼再開啟`;
// the Office file at `file` (kind: word / ppt / excel) → its PDF by that program's `version`. job / killWord as in
// convertWithWord (killWord closes the program of that kind this run started)
// → {ok: true, data (Buffer)} | {ok: false, why: 'cancel' | 'timeout' | 'word' | 'password' | 'read', msg}
async function officeToPdf({ file, kind = officeKind(file) || 'word', version, run, job, killWord: kill = since => stopOffice(run, since, OFFICE[kind].exe) }){
  if (job.cancelled) return { ok: false, why: 'cancel' };
  const app = OFFICE[kind];
  await sweepTemp();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'pdfe-word-'));
  try {
    const ext = (app.ext.exec(file) || ['.' + { word: 'docx', ppt: 'pptx', excel: 'xlsx' }[kind]])[0].toLowerCase(), inDoc = path.join(dir, 'in' + ext), tmpOut = path.join(dir, 'out.pdf'), ps1 = path.join(dir, 'topdf.ps1');
    try { await fs.copyFile(file, inDoc); }
    catch (err) { return { ok: false, why: 'read', msg: `讀不到這個檔案：${path.basename(file)}` + (err && err.code ? `（${err.code}）` : '') }; }
    if (await passwordZipKind(inDoc)) return { ok: false, why: 'password', msg: passwordMsg(file, app.label) };
    await fs.writeFile(ps1, '﻿' + SCRIPTS[kind], 'utf8');
    if (job.cancelled) return { ok: false, why: 'cancel' };
    const since = new Date(Date.now() - 3000);
    const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ps1],
      { timeout: LIMIT, env: { ...process.env, PDFE_IN: inDoc, PDFE_OUT: tmpOut }, onChild: c => { job.child = c; } });
    if (job.cancelled) { await kill(since); return { ok: false, why: 'cancel' }; }
    if (r.err && r.err.killed) { await kill(since); return { ok: false, why: 'timeout' }; }
    if (!/PDFE_OK/.test(r.stdout)) {
      const m = /PDFE_ERR:(.*)/.exec(r.stdout), msg = (m ? m[1] : r.stderr || (r.err && r.err.message) || '').trim().slice(0, 300);
      if (PASSWORD.test(msg) || (kind === 'word' && PASSWORD_HR.test(r.stdout))) return { ok: false, why: 'password', msg: passwordMsg(file, app.label) };
      // (the program refused the call: a dialog is open in it — the user's own PowerPoint, say)
      if (BUSY_HR.test(r.stdout)) return { ok: false, why: 'word', msg: `${app.label} 正在等你處理它的對話框，請先在 ${app.label} 裡關閉對話框，再開啟一次` };
      return { ok: false, why: 'word', msg };
    }
    return { ok: true, data: await fs.readFile(tmpOut) };
  } catch (err) { return { ok: false, why: 'word', msg: String((err && err.message) || err) }; }
  finally { await fs.rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
const wordToPdf = o => officeToPdf({ ...o, kind: 'word' });

// Word jobs (轉存 Word and 開啟 Word 檔) one at a time: a stopped job closes every Word started since it began
// (stopWord), so no other job may be running then. A failed job does not stop the next.
let wordQueue = Promise.resolve();
function oneAtATime(fn){ const run = wordQueue.then(fn, fn); wordQueue = run.catch(() => {}); return run; }
// where a file came from (Windows marks a download: Zone.Identifier, ZoneId 3 internet, 4 untrusted); 0 when unmarked
async function zoneOf(file){
  if (process.platform !== 'win32') return 0;
  try { const m = /ZoneId\s*=\s*(\d)/i.exec(await fs.readFile(file + ':Zone.Identifier', 'utf8')); return m ? +m[1] : 0; } catch (_) { return 0; }
}

module.exports = { WORD_PS, WORD_PDF_PS, PPT_PDF_PS, XL_PDF_PS, WORD_EXT, PPT_EXT, XL_EXT, OFFICE_EXT, OFFICE, officeKind, officeVersion, officeToPdf, stopOffice, wordToPdf, oneAtATime, zoneOf, wordVersion, readPdfWarning, setPdfWarning, stopWord, convertWithWord, sweepTemp, targetLocked };
