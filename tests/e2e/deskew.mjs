// 扶正掃描頁 (頁面 ▾ → 扶正掃描頁): a scan put in askew is turned straight and the dark bands a scanner leaves at the
// edges are cut off, without touching the picture itself.
// - page 1: askew 3° with dark bands left and top → straight, no bands; page 4: straight with a band on the right → only cut
// - page 2 (a straight clean scan) and page 3 (real text) left as they were; the picture's bytes unchanged; one undo step
// - page 5, shown turned (/Rotate 90) and askew: straight as seen
// - again: nothing left to do, and says so; 停止 at once: nothing changed
// - 批次處理 → 扶正掃描頁: the scan saved as name_扶正.pdf; a file without scans not saved
import { launch, launchPath, TMP } from './_env.mjs';
import { PDFDocument, PDFName, StandardFonts, degrees } from 'pdf-lib';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const K = 150 / 72, W = 595, H = 842;
const LINES = ['年度營運報告 Annual Report 2026', 'The quick brown fox jumps over the lazy dog.', '本合約自簽署日起生效，有效期間為一年。', 'Section 2: Terms and conditions apply here.', '第三條　雙方同意依下列條款履行合約義務。', 'Lorem ipsum dolor sit amet, consectetur adipiscing.'];

// the scans, drawn in the app's own font: {deg: how askew, bands: [[x, y, w, h] in pt, dark]}
let { app } = await launch('dsk0.pdf');
let win = await app.firstWindow(); await win.waitForTimeout(3000);
const pics = await win.evaluate(async ({K, W, H, LINES}) => {
  await document.fonts.load('400 40px "PDFE Sans"', '繁體中文字');
  const make = (deg, bands, turn = false) => {
    const c = document.createElement('canvas'); c.width = Math.round(W * K); c.height = Math.round(H * K);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.save(); g.translate(c.width / 2, c.height / 2); g.rotate(deg * Math.PI / 180); g.translate(-c.width / 2, -c.height / 2);
    g.fillStyle = '#111'; g.textBaseline = 'alphabetic';
    for (let r = 0; r < 4; r++) LINES.forEach((t, k) => { g.font = `400 ${14 * K}px "PDFE Sans"`; g.fillText(t, 80 * K, (120 + (r * LINES.length + k) * 26) * K); });
    g.restore();
    g.fillStyle = '#151515'; bands.forEach(([x, y, w, h]) => g.fillRect(x * K, y * K, w * K, h * K));
    if (!turn) return c.toDataURL('image/png').split(',')[1];
    const r = document.createElement('canvas'); r.width = c.height; r.height = c.width;   // a quarter left (shown upright on a page turned right)
    const h = r.getContext('2d'); h.translate(0, c.width); h.rotate(-Math.PI / 2); h.drawImage(c, 0, 0);
    return r.toDataURL('image/png').split(',')[1];
  };
  return [make(3, [[0, 0, 22, H], [0, 0, W, 16]]), make(0, []), make(0, [[W - 28, 0, 28, H]]), make(-2, [], true)];
}, {K, W, H, LINES});
await app.evaluate(({app}) => app.exit(0)).catch(() => {});

const doc = await PDFDocument.create(), [askew, clean, band, turned] = await Promise.all(pics.map(p => doc.embedPng(Buffer.from(p, 'base64'))));
doc.addPage([W, H]).drawImage(askew, {x:0, y:0, width:W, height:H});   // 1: askew, bands left and top
doc.addPage([W, H]).drawImage(clean, {x:0, y:0, width:W, height:H});   // 2: straight and clean
{ const p = doc.addPage([W, H]), f = await doc.embedFont(StandardFonts.Helvetica); p.drawText('Real text page', {x:60, y:760, size:24, font:f}); }   // 3: text
doc.addPage([W, H]).drawImage(band, {x:0, y:0, width:W, height:H});   // 4: straight, a band on the right
{ const p = doc.addPage([H, W]); p.setRotation(degrees(90)); p.drawImage(turned, {x:0, y:0, width:H, height:W}); }   // 5: shown turned, askew
const file = path.join(TMP, '掃描.pdf'), orig = await doc.save(); fs.writeFileSync(file, orig);
// the picture of each page: its stream's bytes, hashed
const picHash = async bytes => { const d = await PDFDocument.load(bytes); return d.context.enumerateIndirectObjects().filter(([, o]) => o.dict && String(o.dict.get(PDFName.of('Subtype'))) === '/Image').map(([, o]) => crypto.createHash('md5').update(o.contents).digest('hex')).sort(); };
const pics0 = await picHash(orig);

({ app } = await launchPath(file));
win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 5), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
const press = label => Ev(l => { const b = [...document.querySelectorAll('#modal .mf button')].find(x => x.textContent.trim() === l); if (!b) throw new Error('no button ' + l); b.click(); }, label);
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (!el) throw new Error('no ' + sel); if (el.type === 'radio' || el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
const toasts = () => Ev(() => [...document.querySelectorAll('#toasts .toast')].map(t => t.textContent).join(' | '));
const clearToasts = () => Ev(() => document.querySelectorAll('#toasts .toast').forEach(t => t.remove()));
// each page measured again: {deg, edges: which edges still have a band} (null: nothing to do)
const measure = () => Ev(async () => { const S = window.__pdfapp.S, out = []; for (let i = 0; i < S.pages.length; i++) { const r = await window.__pdfapp.dskAnalyze(S.pages[i].page); out.push(r && {deg:r.deg, edges:r.edges ? Object.keys(r.edges).filter(k => r.edges[k]) : []}); } return out; });
const contents = () => Ev(async () => { const S = window.__pdfapp.S, d = await PDFLib.PDFDocument.load(S.bytes); return d.getPages().map(p => { const c = p.node.get(PDFLib.PDFName.of('Contents')), l = d.context.lookup(c); return (l.asArray ? l.asArray() : [c]).map(x => new TextDecoder('latin1').decode(PDFLib.decodePDFRawStream ? PDFLib.decodePDFRawStream(d.context.lookup(x)).decode() : d.context.lookup(x).contents)).join('\n'); }); });
const bytesB64 = () => Ev(() => { const b = window.__pdfapp.S.bytes; let s = ''; for (let k = 0; k < b.length; k += 0x8000) s += String.fromCharCode.apply(null, b.subarray(k, k + 0x8000)); return btoa(s); });
const run = async (opts, {stopAt = false} = {}) => {
  await clearToasts();
  const u0 = await Ev(() => window.__pdfapp.S.undo.length);
  await Ev(() => { window.__pdfapp.actions.deskew(); }); await win.waitForTimeout(400);
  for (const [k, v] of opts) await set(k, v);
  await press('開始');
  if (stopAt) { await win.waitForFunction(() => /分析中/.test((document.querySelector('#modal .mh') || {}).textContent || ''), null, {timeout:10000}); await press('停止'); }
  await win.waitForFunction(() => document.querySelector('#toasts .toast'), null, {timeout:120000}); await win.waitForTimeout(1500);
  return {toast:await toasts(), steps:await Ev(() => window.__pdfapp.S.undo.length) - u0};
};

const m0 = await measure();
check('before: page 1 askew about 3° with bands left and top; page 4 a band on the right; page 5 askew about 2°', m0[0] && Math.abs(Math.abs(m0[0].deg) - 3) < .25 && m0[0].edges.includes('left') && m0[0].edges.includes('top') && m0[1] === null && m0[3] && m0[3].deg === 0 && m0[3].edges.join() === 'right' && m0[4] && Math.abs(Math.abs(m0[4].deg) - 2) < .25, m0);
check('the menu has it', await Ev(() => window.__pdfapp.menuItems('rotate').includes('扶正掃描頁')));
await Ev(() => { window.__pdfapp.actions.deskew(); }); await win.waitForTimeout(400);
check('the window: range, 扶正, 黑邊', await Ev(() => ['#dkAll', '#dkCur', '#dkSome', '#dkPages', '#dkStraight', '#dkEdges'].every(s => document.querySelector(s))));
await press('取消'); await win.waitForTimeout(300);

// 1. 停止 at once
let r = await run([['#dkAll', true]], {stopAt:true});
check('停止 at once: nothing changed', r.steps === 0 && /停止/.test(r.toast), r);

// 2. all pages
r = await run([['#dkAll', true], ['#dkStraight', true], ['#dkEdges', true]]);
check('one undo step, and what was done', r.steps === 1 && /扶正 2 頁/.test(r.toast) && /去除黑邊 2 頁/.test(r.toast) && /1 頁不是掃描頁/.test(r.toast), r);
const m1 = await measure();
check('after: nothing left to turn or cut on any page', m1.every(x => x === null), m1);
const cs = await contents();
check('pages 2 and 3 left as they were; 1, 4, 5 wrapped', !/PDFE_DSK/.test(cs[1]) && !/PDFE_DSK/.test(cs[2]) && /PDFE_DSK/.test(cs[0]) && /PDFE_DSK/.test(cs[3]) && /PDFE_DSK/.test(cs[4]), cs.map(c => c.slice(0, 80)));
const firstOwn = c => c.split('/PDFE_DSK MP q\n')[1].split('\n').find(l => l.trim() && !/W n$/.test(l));
check('page 4: cut only (no turn); page 1: turned', / W n/.test(cs[3]) && !/ cm$/.test(firstOwn(cs[3])) && / cm$/.test(firstOwn(cs[0])), [firstOwn(cs[3]), firstOwn(cs[0])]);
const pics1 = await picHash(Buffer.from(await bytesB64(), 'base64'));
check('the pictures themselves unchanged', JSON.stringify(pics1) === JSON.stringify(pics0), {pics0, pics1});
// the band's place is white now: the left 15 pt of page 1 as drawn
const dark = await Ev(async () => { const pg = window.__pdfapp.S.pages[0].page, vp = pg.getViewport({scale:1}), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); await pg.render({canvasContext:g, viewport:vp}).promise;
  const strip = (x, y, w, h) => { const d = g.getImageData(x, y, w, h).data; let n = 0; for (let k = 0; k < d.length; k += 4) if (d[k] < 100) n++; return n / (w * h); };
  return {left:strip(0, 100, 15, 600), top:strip(100, 0, 400, 10)}; });
if (process.env.SHOT) { await Ev(() => window.__pdfapp.scrollToPage(0)); await win.waitForTimeout(1500); await win.screenshot({path:process.env.SHOT + '/dsk-after.png'}); }
check('page 1: the bands gone (white)', dark.left < .01 && dark.top < .01, dark);

// 3. again: nothing to do
r = await run([['#dkAll', true]]);
check('again: nothing to do, and says so', r.steps === 0 && /沒有找到歪斜或有黑邊的掃描頁/.test(r.toast), r);

// 4. undo: back as it was; then only this page (5), only 扶正
await Ev(() => window.__pdfapp.actions.undo()); await win.waitForTimeout(1500);
check('undo: back as it was', !(await contents()).some(c => /PDFE_DSK/.test(c)));
await Ev(() => window.__pdfapp.scrollToPage(4)); await win.waitForTimeout(600);
r = await run([['#dkCur', true], ['#dkEdges', false]]);
const m2 = await measure();
check('目前這頁 only: page 5 straight, page 1 still askew', r.steps === 1 && m2[4] === null && m2[0] && Math.abs(m2[0].deg) > 2, {r, m2});
await set('#dkEdges', true).catch(() => {});
await Ev(() => { try { localStorage.setItem('pdfeditor.deskew.v1', JSON.stringify({straight:true, edges:true})); } catch (_) {} });

// 5. 批次處理 → 扶正掃描頁
const IN = path.join(TMP, 'in'), OUT = path.join(TMP, 'out'); fs.mkdirSync(IN); fs.mkdirSync(OUT);
const A = path.join(IN, '掃描A.pdf'), B = path.join(IN, '文字B.pdf');
{ const d = await PDFDocument.create(), img = await d.embedPng(Buffer.from(pics[0], 'base64')); d.addPage([W, H]).drawImage(img, {x:0, y:0, width:W, height:H}); fs.writeFileSync(A, await d.save()); }
{ const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); d.addPage([W, H]).drawText('Only text', {x:60, y:760, size:24, font:f}); fs.writeFileSync(B, await d.save()); }
await app.evaluate(({ipcMain}, ps) => { ipcMain.removeHandler('file:open-dialog'); ipcMain.handle('file:open-dialog', () => ps); }, [A, B]);
await app.evaluate(({ipcMain}, d) => { ipcMain.removeHandler('export:choose-dir'); ipcMain.handle('export:choose-dir', () => d); }, OUT);
await Ev(() => { window.__pdfapp.actions.batch(); }); await win.waitForTimeout(800);
await Ev(() => document.querySelector('#modal [data-add]').click()); await win.waitForTimeout(500);
await set('#btJob', 'deskew'); await win.waitForTimeout(200);
check('批次處理 has 扶正掃描頁, with its two choices', await Ev(() => !!document.querySelector('#btStraight') && !!document.querySelector('#btEdges')));
await Ev(() => document.querySelector('#modal [data-dir]').click()); await win.waitForTimeout(300);
await press('開始');
await win.waitForFunction(() => /批次處理(完成|已停止)/.test(document.querySelector('#modal .mh').textContent), null, {timeout:180000});
const res = await Ev(() => document.querySelector('#modal .mb').textContent);
const outA = path.join(OUT, '掃描A_扶正.pdf');
let mA = null;
if (fs.existsSync(outA)) {
  await press('關閉'); await win.waitForTimeout(300);
  mA = await Ev(async b64 => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k); return window.__pdfapp.dskBytes(u); }, fs.readFileSync(outA).toString('base64'));
}
check('the scan saved as 掃描A_扶正.pdf, straight and without bands', mA && mA.length === 1 && mA[0] === null, {files:fs.readdirSync(OUT), mA});
check('the file without scans not saved, and why', !fs.existsSync(path.join(OUT, '文字B_扶正.pdf')) && /沒有歪斜或有黑邊的掃描頁/.test(res), res);

await app.evaluate(({app}) => app.exit(0)).catch(() => {});
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
