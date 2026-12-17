// 壓縮另存 → 壓到指定大小以下 (MB, the user's own number; 1,000,000 bytes a MB, as upload limits count): the best quality
// whose copy fits, as close under the limit as it gets. A target the copy already fits
// with pictures as they are: only 輕量化; a smaller one: pictures made smaller (the dpi and JPEG quality are said); one out
// of reach: said so, with the smallest size, 改用每頁轉成一張圖 to try again that way, 仍要另存 to keep it. The target is
// remembered. (Chromium + stand-in.)
import { openBrowser } from './_browser.mjs';
import { createRequire } from 'module';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
const require = createRequire(import.meta.url);
const { PDFDocument, PDFName, PDFRawStream, StandardFonts } = require('pdf-lib');
let failed = 0; const check = (n, ok, d = '') => { console.log(`${ok ? '✔' : '✘'} ${n}${d !== '' ? '  ' + JSON.stringify(d) : ''}`); if (!ok) failed++; };

// two pages, each a 2000 × 1500 picture of noise (it hardly compresses: about 9 MB each) drawn at 300 × 225 pt, and a line of text
const doc = await PDFDocument.create(), ctx = doc.context, N = n => PDFName.of(n), font = await doc.embedFont(StandardFonts.Helvetica);
for (let k = 0; k < 2; k++) {
  const p = doc.addPage([400, 300]), W = 2000, H = 1500;
  const img = ctx.register(PDFRawStream.of(ctx.obj({Type:'XObject', Subtype:'Image', Width:W, Height:H, ColorSpace:'DeviceRGB', BitsPerComponent:8, Filter:'FlateDecode'}), zlib.deflateSync(crypto.randomBytes(W * H * 3), {level:1})));
  p.node.set(N('Resources'), ctx.obj({XObject:{Im0:img}, Font:{F0:font.ref}}));
  p.node.set(N('Contents'), ctx.register(PDFRawStream.of(ctx.obj({}), new TextEncoder().encode(`q 300 0 0 225 50 60 cm /Im0 Do Q BT /F0 12 Tf 50 30 Td (Page ${k + 1} text) Tj ET`))));
}
const src = await doc.save(), file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pdfe-tgt-')), '大檔.pdf'); fs.writeFileSync(file, src);
const MB = 1e6;   // (the target counts 1,000,000 bytes a MB, as upload limits do)

const o = await openBrowser(['C:\\docs\\大檔.pdf'], {pdf:file}); if (!o) process.exit(0);
const {browser, page:pg} = o, Ev = pg.evaluate.bind(pg), Wt = ms => pg.waitForTimeout(ms);
await Ev(() => { window.__pick = ['C:\\docs\\大檔.pdf']; window.__pdfapp.actions.open(); });
await pg.waitForFunction(() => window.__pdfapp.S.pages.length === 2 && window.__pdfapp.S.name === '大檔.pdf', null, {timeout:60000}); await Wt(1000);
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (el.type === 'radio' || el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
const press = label => Ev(l => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === l).click(), label);
const modal = () => Ev(() => document.querySelector('#mask').classList.contains('show') ? {title:document.querySelector('#modal .mh').textContent, text:document.querySelector('#modal .mb').textContent, buttons:[...document.querySelectorAll('#modal .mf button')].map(b => b.textContent.trim())} : null);
const waitModal = async title => { for (let k = 0; k < 240; k++) { const m = await modal(); if (m && m.title !== '壓縮另存' && (!title || title.test(m.title))) return m; await Wt(500); } return null; };
// what was saved, looked at in the page (it can be large): its size and the first page's picture
const saved = () => Ev(async () => { const s = window.__saved; if (!s) return null; const d = await PDFLib.PDFDocument.load(s.data), N = n => PDFLib.PDFName.of(n), xo = d.getPage(0).node.Resources().lookup(N('XObject')), im = xo.lookup(xo.keys()[0]);
  return {length:s.data.length, i:{w:im.dict.get(N('Width')).asNumber(), f:String(im.dict.get(N('Filter')))}}; });
const run = async (mb, flat = false) => { await Ev(() => { window.__saved = null; window.__pdfapp.actions.compressPdf(); }); await Wt(500); await set(flat ? '#cpFlat' : '#cpKeep', true); await set('#cpTgt', true); await set('#cpMB', String(mb)); await press('壓縮另存'); };
check('the file to compress is about 18 MB', src.length > 17 * MB, src.length);

// a target the file already fits: said so, nothing compressed or saved
await run(40); await Wt(1500);
{ const t = await Ev(() => [...document.querySelectorAll('.toast')].map(x => x.textContent).join(' | '));
  check('40 MB: the file is already under it, said so (not compressed), nothing saved', /本來就在 40 MB 以下，不需要壓縮/.test(t) && !(await saved()), t); }
// 3 MB: pictures made smaller
await run(3);
{ const m = await waitModal(); check('3 MB: done, the dpi and JPEG quality said', m && m.title === '壓縮完成' && /已壓到 3 MB 以下/.test(m.text) && /\d+ dpi、JPEG 品質 \d+%/.test(m.text), m);
  await press('另存'); await Wt(800); const b = await saved(), i = b && b.i;
  check('… saved: 3 MB or less, the pictures JPEG', b && b.length <= 3 * MB && /DCTDecode/.test(i.f) && i.w < 2000, b && {size:b.length, i});
  check('… at the best quality there is (pictures at about 300 dpi: 3 MB is more than they need)', b && b.length > 1.2 * MB, b && b.length); }
// a target below what the best quality needs: as close under it as it gets
await run(0.8);
{ const m = await waitModal(); check('0.8 MB: done, how much of the limit is used said', m && m.title === '壓縮完成' && /上限 0\.8 MB，用了 \d+(\.\d)?%/.test(m.text) && /位元組/.test(m.text), m);
  await press('另存'); await Wt(800); const b = await saved();
  check('… just under the limit: 85% to 100% of 800,000 bytes', b && b.length <= 0.8 * MB && b.length >= 0.85 * 0.8 * MB, b && b.length); }
check('the target is remembered (0.8)', await Ev(() => { window.__pdfapp.actions.compressPdf(); return true; }) && (await Wt(400), await Ev(() => document.querySelector('#cpTgt').checked && document.querySelector('#cpMB').value === '0.8')));
await press('取消'); await Wt(300);
// out of reach: said so; 改用每頁轉成一張圖; 仍要另存
await run(0.003);
{ const m = await waitModal(); check('0.003 MB: out of reach, the smallest size said, 改用每頁轉成一張圖 offered', m && m.title === '壓不到指定大小' && /最小只能壓到/.test(m.text) && m.buttons.includes('改用每頁轉成一張圖'), m);
  await press('改用每頁轉成一張圖'); const m2 = await waitModal(/壓不到|完成/);
  check('… tried again a page a picture (still out of reach here), small sizes in KB', m2 && /每頁轉成一張圖/.test(m2.text) && /\d\.\d KB/.test(m2.text) && !m2.buttons.includes('改用每頁轉成一張圖'), m2);
  await press('仍要另存這個版本'); await Wt(800); const b = await saved(); check('… 仍要另存: saved', !!b && b.length < src.length, b && b.length); }
check('the document stays as it was', !(await Ev(() => window.__pdfapp.S.dirty)) && await Ev(() => window.__pdfapp.S.bytes.length) === src.length);
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
if (failed) process.exitCode = 1;
await browser.close();
