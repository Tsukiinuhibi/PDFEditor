// 批次處理 (輸出 ▾ → 批次處理): many files, one job — 頁碼／浮水印 (the settings of 頁碼浮水印), 壓縮 (保留文字), 加上密碼 —
// each saved as a new file (name_頁碼.pdf …) in a chosen folder, never over a file there; the files themselves untouched.
// A file that cannot be done (not a PDF) is listed, the others are done. The documents open in tabs are not changed.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, PDFName, PDFHexString, StandardFonts, degrees } from 'pdf-lib';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const IN = path.join(TMP, 'in'), OUT = path.join(TMP, 'out'); fs.mkdirSync(IN); fs.mkdirSync(OUT);
const make = async (label, n, {turn = false, big = false} = {}) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (let k = 1; k <= n; k++) { const p = d.addPage([595, 842]); p.drawText(`${label} ${k}`, {x:60, y:760, size:24, font:f}); }
  if (turn) d.getPage(0).setRotation(degrees(90));
  if (big) { const W = 1600, H = 1200, rows = Buffer.alloc((W * 3 + 1) * H); let s = 7; for (let i = 0; i < rows.length; i++) rows[i] = i % (W * 3 + 1) === 0 ? 0 : (s = (s * 16807) % 2147483647) & 255;
    const im = d.context.register(d.context.stream(zlib.deflateSync(rows), {Type:'XObject', Subtype:'Image', Width:W, Height:H, ColorSpace:'DeviceRGB', BitsPerComponent:8, Filter:'FlateDecode'}));
    const pg = d.getPage(0); pg.node.Resources().set(PDFName.of('XObject'), d.context.obj({Im0:im}));
    const c0 = pg.node.lookup(PDFName.of('Contents')), own = c0.asArray ? c0.asArray() : [pg.node.get(PDFName.of('Contents'))];   // (one array of streams, not one inside another)
    pg.node.set(PDFName.of('Contents'), d.context.obj([...own, d.context.register(d.context.flateStream(Buffer.from('q 200 0 0 150 100 300 cm /Im0 Do Q')))])); }
  return d.save(); };
const files = {A:path.join(IN, '報告A.pdf'), B:path.join(IN, '報告B.pdf'), C:path.join(IN, '壞掉.pdf'), D:path.join(IN, '簽署.pdf')};
fs.writeFileSync(files.A, await make('Alpha', 3, {turn:true, big:true})); fs.writeFileSync(files.B, await make('Beta', 2)); fs.writeFileSync(files.C, 'not a pdf at all');
{ const sd = await PDFDocument.load(await make('Signed', 1)), c = sd.context;   // a signed document: left as it is (its signature would break)
  const sig = c.register(c.obj({Type:'Sig', Filter:'Adobe.PPKLite', ByteRange:[0, 10, 20, 30]})), fld = c.register(c.obj({FT:'Sig', T:PDFHexString.fromText('S'), V:sig, Type:'Annot', Subtype:'Widget', Rect:[0, 0, 0, 0]}));
  sd.catalog.set(PDFName.of('AcroForm'), c.obj({Fields:[fld], SigFlags:3})); fs.writeFileSync(files.D, await sd.save()); }
const before = Object.fromEntries(Object.entries(files).map(([k, f]) => [k, fs.readFileSync(f)]));
const start = path.join(TMP, 'start.pdf'); fs.writeFileSync(start, await make('Start', 1));

const { app } = await launchPath(start);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 1), null, {timeout:30000});
await win.waitForTimeout(1200);
const Ev = win.evaluate.bind(win);
await app.evaluate(({ipcMain}, ps) => { ipcMain.removeHandler('file:open-dialog'); ipcMain.handle('file:open-dialog', () => ps); }, [files.A, files.B, files.C, files.D]);
await app.evaluate(({ipcMain}, d) => { ipcMain.removeHandler('export:choose-dir'); ipcMain.handle('export:choose-dir', () => d); }, OUT);
const press = label => Ev(l => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === l).click(), label);
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (el.type === 'radio' || el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
const pdfjs = await import('../../node_modules/pdfjs-dist/legacy/build/pdf.mjs');
const texts = async (f, password) => { const d = await pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(f)), password, verbosity:0}).promise, out = [];
  for (let k = 1; k <= d.numPages; k++) out.push((await (await d.getPage(k)).getTextContent()).items.map(t => t.str).join('|')); return out; };
const run = async (job, setup, {pick = true} = {}) => {
  await Ev(() => { window.__pdfapp.actions.batch(); }); await win.waitForTimeout(800);
  await Ev(() => [...document.querySelectorAll('#modal button')].find(b => /加入檔案/.test(b.textContent)).click()); await win.waitForTimeout(800);
  if (pick) { await Ev(() => [...document.querySelectorAll('#modal button')].find(b => /選擇資料夾/.test(b.textContent)).click()); await win.waitForTimeout(500); }
  await set('#btJob', job); if (setup) await setup();
  await press('開始'); await win.waitForTimeout(8000);
};

check('輸出 ▾ has 批次處理', await Ev(() => window.__pdfapp.menuItems('output').some(x => /批次/.test(x))), await Ev(() => window.__pdfapp.menuItems('output')));
// 頁碼浮水印 never set: 開始 says to set it first, nothing written
await Ev(() => { window.__toasts = []; new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.classList && n.classList.contains('toast') && window.__toasts.push(n.textContent)))).observe(document.querySelector('#toasts'), {childList:true}); });
await Ev(() => { window.__pdfapp.actions.batch(); }); await win.waitForTimeout(800);
await Ev(() => [...document.querySelectorAll('#modal button')].find(b => /加入檔案/.test(b.textContent)).click()); await win.waitForTimeout(800);
await set('#btJob', 'marks'); await press('開始'); await win.waitForTimeout(800);
{ const t = await Ev(() => window.__toasts.splice(0)); check('頁碼浮水印 never set: 開始 asks for the settings first, the window stays', t.some(x => /設定/.test(x)) && await Ev(() => document.querySelector('#mask').classList.contains('show')), t); }
await press('取消'); await win.waitForTimeout(400);
// page numbers and a watermark, with the settings of 頁碼浮水印
await Ev(() => localStorage.setItem('pdfeditor.pagemarks.v1', JSON.stringify({numOn:true, numPos:'fc', numFmt:'第 {頁碼} 頁', wm:'副本', wmOp:30, wmAng:45, range:'all'})));
await run('marks');
{ const r = await Ev(() => document.querySelector('#mask').classList.contains('show') ? document.querySelector('#modal').textContent : '');
  check('the result says 2 done and 壞掉.pdf could not be; the signed one left as it is', /2 個/.test(r) && /壞掉\.pdf/.test(r) && /簽署\.pdf.*數位簽章/.test(r), r);
  check('…each file and the file it became listed', /報告A\.pdf → 報告A_頁碼\.pdf/.test(r), r); }
await Ev(() => { const b = [...document.querySelectorAll('#modal .mf button')].pop(); b && b.click(); }); await win.waitForTimeout(400);
{ const out = fs.readdirSync(OUT).sort(); check('saved as 報告A_頁碼.pdf and 報告B_頁碼.pdf in the folder chosen', JSON.stringify(out) === JSON.stringify(['報告A_頁碼.pdf', '報告B_頁碼.pdf']), out);
  const ta = await texts(path.join(OUT, '報告A_頁碼.pdf')), tb = await texts(path.join(OUT, '報告B_頁碼.pdf'));
  check('…each page numbered (its own count) with the watermark', /第 1 頁/.test(ta[0]) && /第 3 頁/.test(ta[2]) && /副本/.test(ta[1]) && /第 2 頁/.test(tb[1]) && !/第 3 頁/.test(tb.join()), {ta, tb}); }
// again: new names, nothing written over
await run('marks');
await Ev(() => { const b = [...document.querySelectorAll('#modal .mf button')].pop(); b && b.click(); }); await win.waitForTimeout(400);
check('again: new names, the first ones kept', fs.readdirSync(OUT).length === 4 && fs.readdirSync(OUT).includes('報告A_頁碼 (2).pdf'), fs.readdirSync(OUT));
// compression (保留文字): A's large picture made smaller
await run('compress', () => set('#btQ', 'screen'));
await Ev(() => { const b = [...document.querySelectorAll('#modal .mf button')].pop(); b && b.click(); }); await win.waitForTimeout(400);
{ const f = path.join(OUT, '報告A_壓縮.pdf'), ok = fs.existsSync(f); check('壓縮: 報告A_壓縮.pdf smaller than the file, its text kept', ok && fs.statSync(f).size < before.A.length * .5 && /Alpha 1/.test((await texts(f))[0]), ok && fs.statSync(f).size);
  check('…報告B (nothing to make smaller): not saved', !fs.existsSync(path.join(OUT, '報告B_壓縮.pdf')), fs.readdirSync(OUT)); }
// a password
await run('protect', async () => { await set('#btPw', 'k9k9'); await set('#btPw2', 'k9k9'); });
await Ev(() => { const b = [...document.querySelectorAll('#modal .mf button')].pop(); b && b.click(); }); await win.waitForTimeout(400);
{ const f = path.join(OUT, '報告B_加密.pdf'); let noPw = '', t = [];
  try { await texts(f); noPw = 'opened'; } catch (e) { noPw = e.name; } try { t = await texts(f, 'k9k9'); } catch (e) { t = [e.name]; }
  check('加上密碼: 報告B_加密.pdf needs the password, and with it reads', noPw === 'PasswordException' && /Beta 1/.test(t[0]), {noPw, t}); }
// the folder left as it is: the files go next to the first file
await run('protect', async () => { await set('#btPw', 'k9k9'); await set('#btPw2', 'k9k9'); }, {pick:false});
await Ev(() => { const b = [...document.querySelectorAll('#modal .mf button')].pop(); b && b.click(); }); await win.waitForTimeout(400);
check('no folder chosen: saved next to the first file (報告A_加密.pdf in its folder)', fs.existsSync(path.join(IN, '報告A_加密.pdf')) && fs.existsSync(path.join(IN, '報告B_加密.pdf')), fs.readdirSync(IN));
for (const n of fs.readdirSync(IN)) if (/_加密/.test(n)) fs.unlinkSync(path.join(IN, n));
check('the files themselves not changed; the open document not changed', Object.entries(files).every(([k, f]) => fs.readFileSync(f).equals(before[k])) && await Ev(() => window.__pdfapp.S.undo.length) === 0 && !(await Ev(() => window.__pdfapp.S.dirty)));

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
