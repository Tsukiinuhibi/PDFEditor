// 可搜尋 PDF (輸出 ▾ → 可搜尋 PDF): scanned pages read by OCR and the words written on the page as text nobody sees,
// so another program (pdftotext here) finds, selects and copies them, while the page looks as it did.
// - a scan page gets its text, each word where it is on the page (a page turned 90° too); the picture is unchanged
// - a page with real text, a blank scan and pages outside the range are left alone; one undo step
// - again: pages already read are skipped, or read again (重新辨識: the old hidden text out first, not twice); a page
//   with only 頁碼浮水印 text on it is still a scan
// - 直書: a column read top to bottom; 停止 at once: nothing written
// - 批次處理 → 辨識掃描頁: a scan file saved as name_可搜尋.pdf with its text; a file without scans not saved
import { launch, launchPath, TMP } from './_env.mjs';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
// how much of the expected text was read: longest common subsequence over the characters (spaces ignored)
const score = (got, want) => { const a = [...got.replace(/\s/g, '')], b = [...want.replace(/\s/g, '')], d = Array(b.length + 1).fill(0);
  for (const x of a) { let prev = 0; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = x === b[j - 1] ? prev + 1 : Math.max(d[j], d[j - 1]); prev = t; } }
  return Math.round(d[b.length] / b.length * 100); };
const K = 300 / 72, LINES = [['年度營運報告', 28], ['Annual Report 2026 Searchable', 18], ['本合約自簽署日起生效，有效期間為一年。', 14]];
const WANT = LINES.map(l => l[0]).join(''), PIC = {x:60, y:80, w:470, h:170}, VERT = '直書測試文字由上而下';

// the pictures, drawn in the app's own font: the scan (upright, and turned for a page shown turned), a column
let { app } = await launch('spdf0.pdf');
let win = await app.firstWindow(); await win.waitForTimeout(3000);
const pics = await win.evaluate(async ({LINES, K, PIC, VERT}) => {
  await document.fonts.load('400 40px "PDFE Sans"', '繁體中文字');
  const c = document.createElement('canvas'); c.width = Math.round(PIC.w * K); c.height = Math.round(PIC.h * K);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#111'; g.textBaseline = 'alphabetic';
  let y = 14 * K; for (const [t, fs] of LINES) { y += fs * 1.6 * K; g.font = `400 ${fs * K}px "PDFE Sans"`; g.fillText(t, 16 * K, y); }
  const r = document.createElement('canvas'); r.width = c.height; r.height = c.width;   // turned a quarter left (shown upright on a page turned right)
  const h = r.getContext('2d'); h.translate(0, c.width); h.rotate(-Math.PI / 2); h.drawImage(c, 0, 0);
  const v = document.createElement('canvas'); v.width = Math.round(70 * K); v.height = Math.round(420 * K);
  const q = v.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, v.width, v.height); q.fillStyle = '#111'; q.font = `400 ${30 * K}px "PDFE Sans"`; q.textBaseline = 'top';
  [...VERT].forEach((ch, k) => q.fillText(ch, 18 * K, (12 + k * 40) * K));
  const w = document.createElement('canvas'); w.width = 300; w.height = 400; const wg = w.getContext('2d'); wg.fillStyle = '#fff'; wg.fillRect(0, 0, 300, 400);
  return [c, r, v, w].map(x => x.toDataURL('image/png').split(',')[1]);
}, {LINES, K, PIC, VERT});
await app.evaluate(({app}) => app.exit(0)).catch(() => {});

const doc = await PDFDocument.create(), [scan, turned, column, white] = await Promise.all(pics.map(p => doc.embedPng(Buffer.from(p, 'base64'))));
{ const p = doc.addPage([595, 842]); p.drawImage(scan, {x:PIC.x, y:842 - PIC.y - PIC.h, width:PIC.w, height:PIC.h}); }   // 1: a scan
{ const p = doc.addPage([595, 842]), f = await doc.embedFont(StandardFonts.Helvetica); p.drawText('Real text page', {x:60, y:760, size:24, font:f}); }   // 2: text
{ const p = doc.addPage([595, 842]); p.drawImage(white, {x:0, y:0, width:595, height:842}); }   // 3: a blank scan
{ const p = doc.addPage([842, 595]); p.setRotation(degrees(90)); p.drawImage(turned, {x:PIC.y, y:PIC.x, width:PIC.h, height:PIC.w}); }   // 4: shown turned right
{ const p = doc.addPage([595, 842]); p.drawImage(column, {x:400, y:842 - 60 - 420, width:70, height:420}); }   // 5: a column (直書)
{ const p = doc.addPage([595, 842]); p.drawImage(scan, {x:PIC.x, y:842 - PIC.y - PIC.h, width:PIC.w, height:PIC.h, rotate:degrees(2)}); }   // 6: a scan put in 2° askew
const file = path.join(TMP, '掃描.pdf'); fs.writeFileSync(file, await doc.save());

({ app } = await launchPath(file));
win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 6), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
const press = label => Ev(l => { const b = [...document.querySelectorAll('#modal .mf button')].find(x => x.textContent.trim() === l); if (!b) throw new Error('no button ' + l); b.click(); }, label);
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (!el) throw new Error('no ' + sel); if (el.type === 'radio' || el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
const toasts = () => Ev(() => [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join(' | '));
// each page's text as pdf.js reads it, with where each piece starts on the page as seen
const texts = () => Ev(async () => Promise.all(window.__pdfapp.S.pages.map(async pg => { const vp = pg.page.getViewport({scale:1}), tc = await pg.page.getTextContent();
  return {text:tc.items.map(t => t.str + (t.hasEOL ? '\n' : '')).join(''), at:tc.items.filter(t => t.str.trim()).map(t => vp.convertToViewportPoint(t.transform[4], t.transform[5]).map(Math.round))}; })));
// the page drawn (as it shows, notes and all), as a list of grey levels
const look = i => Ev(async i => { const pg = window.__pdfapp.S.pages[i], vp = pg.page.getViewport({scale:1}), c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  await pg.page.render({canvasContext:c.getContext('2d'), viewport:vp}).promise; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, out = [];
  for (let k = 0; k < d.length; k += 4) out.push(d[k] + d[k + 1] + d[k + 2]); return out; }, i);
const run = async (opts, {stopAt = false} = {}) => {
  await Ev(() => { window.__pdfapp.actions.ocrPdf(); }); await win.waitForTimeout(500);
  for (const [sel, v] of opts) await set(sel, v);
  const u0 = await Ev(() => window.__pdfapp.S.undo.length);
  await press('開始辨識');
  if (stopAt) { await win.waitForTimeout(300); await press('停止'); }
  await win.waitForFunction(() => !document.querySelector('#mask.show') && !window.__pdfapp.ocrPdfBusy(), null, {timeout:240000});
  await win.waitForTimeout(800);
  return {added:(await Ev(() => window.__pdfapp.S.undo.length)) - u0, toast:await toasts()};
};

check('輸出 ▾ has 可搜尋 PDF', await Ev(() => window.__pdfapp.menuItems('output').some(x => /可搜尋/.test(x))), await Ev(() => window.__pdfapp.menuItems('output')));
const look1 = await look(0), look4 = await look(3), t0 = await texts();
check('before: no text on the scans', !t0[0].text.trim() && !t0[3].text.trim() && t0[1].text.includes('Real text page'));

// 1. pages 1–4 (橫書)
await Ev(() => { window.__pdfapp.actions.ocrPdf(); }); await win.waitForTimeout(500);
check('the window: range, direction, way, read again', await Ev(() => ['#spAll', '#spCur', '#spSome', '#spPages', '#spDir', '#spWay', '#spRedo'].every(s => document.querySelector(s))), await Ev(() => document.querySelector('#modal .mh').textContent));
await press('取消'); await win.waitForTimeout(300);
let r = await run([['#spSome', true], ['#spPages', '1-4']]);
const t1 = await texts();
check('one undo step', r.added === 1, r);
check('the toast says what was done', /已辨識 2 頁/.test(r.toast) && /另存新檔/.test(r.toast), r.toast);
check('page 1: its text, as it is written', score(t1[0].text, WANT) >= 85 && /Annual Report 2026/.test(t1[0].text), t1[0].text);
check('page 1: a line read as one (pdf.js: no break inside a line)', /年度營運報告/.test(t1[0].text) && /Annual Report 2026 Searchable/.test(t1[0].text) && /本合約自簽署日起生效，有效期間為一年/.test(t1[0].text.replace(/ /g, '')), t1[0].text);
check('page 1: each piece where the picture is', t1[0].at.length > 0 && t1[0].at.every(([x, y]) => x >= PIC.x - 4 && x <= PIC.x + PIC.w + 4 && y >= PIC.y - 4 && y <= PIC.y + PIC.h + 4), t1[0].at.slice(0, 6));
check('page 1: lines in order, top to bottom', (() => { const s = t1[0].text.replace(/\s/g, ''); return s.indexOf('年度') < s.indexOf('Annual') && s.indexOf('Annual') < s.indexOf('合約'); })());
const look1b = await look(0), diff1 = look1.filter((v, k) => Math.abs(v - look1b[k]) > 3).length;
check('page 1 looks the same (the text cannot be seen)', diff1 === 0, diff1);
check('page 2 (real text) and page 3 (blank) left alone; pages 5 and 6 outside the range', t1[1].text === t0[1].text && !t1[2].text.trim() && !t1[4].text.trim() && !t1[5].text.trim(), [t1[1].text, t1[2].text, t1[4].text]);
check('page 4 (turned): its text, upright where the picture shows', score(t1[3].text, WANT) >= 85 && t1[3].at.every(([x, y]) => x >= PIC.x - 4 && x <= PIC.x + PIC.w + 4 && y >= PIC.y - 4 && y <= PIC.y + PIC.h + 4), {text:t1[3].text, at:t1[3].at.slice(0, 4)});
const look4b = await look(3);
check('page 4 looks the same', look4.filter((v, k) => Math.abs(v - look4b[k]) > 3).length === 0);

// another program reads it: saved, then pdftotext
const saved = path.join(TMP, 'saved.pdf');
fs.writeFileSync(saved, Buffer.from(await Ev(() => Array.from(window.__pdfapp.S.bytes))));
const pt = p => execFileSync('pdftotext', ['-enc', 'UTF-8', '-f', String(p), '-l', String(p), saved, '-']).toString();
check('pdftotext finds the words (page 1)', score(pt(1), WANT) >= 85 && /Annual Report 2026/.test(pt(1)), pt(1));
check('pdftotext finds the words (page 4, turned)', score(pt(4), WANT) >= 85, pt(4));
{ const d = await PDFDocument.load(fs.readFileSync(saved)), s = Buffer.from(await d.save({useObjectStreams:false})).toString('latin1');
  check('a font with no glyphs, with /ToUnicode; the text in render mode 3', /PDFEGlyphLess/.test(s) && /ToUnicode/.test(s) && /Identity-H/.test(s)); }

// 2. again: pages already read are skipped
r = await run([['#spSome', true], ['#spPages', '1-4']]);
check('again: nothing more to read (pages read before skipped), no undo step', r.added === 0 && /已經辨識過/.test(r.toast), r);

// 3. 重新辨識, with 頁碼 on every page (their text does not make a scan a text page): the old hidden text out first
await Ev(() => window.__pdfapp.mutate('頁碼', doc => window.__pdfapp.hfMarkDoc(doc, {numOn:true, numPos:'fc', numFmt:'{頁碼}', range:'all', size:10}, window.__pdfapp.S.pages, 'x')));
await win.waitForTimeout(800);
r = await run([['#spSome', true], ['#spPages', '1-4'], ['#spRedo', true]]);
const t3 = await texts(), body = s => s.replace(/\s/g, '').replace(/^\d+|\d+$/g, '');
check('read again: page 1 and 4 again, page 2 (real text) still left alone', /已辨識 2 頁/.test(r.toast) && r.added === 1, r.toast);
check('read again: not twice', score(t3[0].text, WANT) >= 85 && body(t3[0].text).length <= WANT.length * 1.34, t3[0].text);

// 4b. a scan 2° askew: each line still read as one line, by pdf.js and by pdftotext
r = await run([['#spSome', true], ['#spPages', '6'], ['#spDir', 'h']]);
{ const t = (await texts())[5]; fs.writeFileSync(saved, Buffer.from(await Ev(() => Array.from(window.__pdfapp.S.bytes))));
  check('askew: its lines whole (pdf.js)', r.added === 1 && /Annual Report 2026 Searchable/.test(t.text) && score(t.text, WANT) >= 85, t.text);
  check('askew: pdftotext too', /Annual Report 2026 Searchable/.test(pt(6)) && score(pt(6), WANT) >= 85, pt(6)); }

// 4. 直書 on page 5
r = await run([['#spSome', true], ['#spPages', '5'], ['#spDir', 'v']]);
const t4 = await texts();
check('直書: the column read top to bottom', r.added === 1 && score(t4[4].text, VERT) >= 70, {toast:r.toast, text:t4[4].text});

// 5. 停止 at once: nothing written
r = await run([['#spAll', true], ['#spRedo', true]], {stopAt:true});
check('停止 at once: nothing written, says so', r.added === 0 && /停止/.test(r.toast), r);

// 6. 批次處理 → 辨識掃描頁
const IN = path.join(TMP, 'in'), OUT = path.join(TMP, 'out'); fs.mkdirSync(IN); fs.mkdirSync(OUT);
const A = path.join(IN, '掃描A.pdf'), B = path.join(IN, '文字B.pdf');
{ const d = await PDFDocument.create(), [img] = await Promise.all([d.embedPng(Buffer.from(pics[0], 'base64'))]); d.addPage([595, 842]).drawImage(img, {x:PIC.x, y:842 - PIC.y - PIC.h, width:PIC.w, height:PIC.h}); fs.writeFileSync(A, await d.save()); }
{ const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); d.addPage([595, 842]).drawText('Only text', {x:60, y:760, size:24, font:f}); fs.writeFileSync(B, await d.save()); }
await app.evaluate(({ipcMain}, ps) => { ipcMain.removeHandler('file:open-dialog'); ipcMain.handle('file:open-dialog', () => ps); }, [A, B]);
await app.evaluate(({ipcMain}, d) => { ipcMain.removeHandler('export:choose-dir'); ipcMain.handle('export:choose-dir', () => d); }, OUT);
await Ev(() => { window.__pdfapp.actions.batch(); }); await win.waitForTimeout(800);
await Ev(() => document.querySelector('#modal [data-add]').click()); await win.waitForTimeout(500);
await set('#btJob', 'ocr'); await win.waitForTimeout(200);
check('批次處理 remembers the direction last used (直書)', await Ev(() => document.querySelector('#btDir').value === 'v'));
await set('#btDir', 'h');
check('批次處理 has 辨識掃描頁, with its direction', await Ev(() => !!document.querySelector('#btDir')));
await Ev(() => document.querySelector('#modal [data-dir]').click()); await win.waitForTimeout(300);
await press('開始');
await win.waitForFunction(() => /批次處理(完成|已停止)/.test(document.querySelector('#modal .mh').textContent), null, {timeout:180000});
const res = await Ev(() => document.querySelector('#modal .mb').textContent);
const outA = path.join(OUT, '掃描A_可搜尋.pdf');
const ptA = fs.existsSync(outA) ? execFileSync('pdftotext', ['-enc', 'UTF-8', outA, '-']).toString() : '';
check('the scan saved as 掃描A_可搜尋.pdf, with its text', score(ptA, WANT) >= 85, {files:fs.readdirSync(OUT), text:ptA});
check('the file without scans not saved, and why', !fs.existsSync(path.join(OUT, '文字B_可搜尋.pdf')) && /沒有需要辨識的掃描頁/.test(res), res);
await press('關閉');

await app.evaluate(({app}) => app.exit(0)).catch(() => {});
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
