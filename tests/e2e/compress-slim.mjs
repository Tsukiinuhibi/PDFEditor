// 壓縮另存（輕量化）, now also in 另存新檔 ▾: 輕量化 takes out page thumbnails and other programs' private data
// (/PieceInfo) and deflates streams stored without compression — the page looks the same; 不縮小圖片 leaves pictures as
// they are. How much smaller is shown first (取消: nothing saved). The choices are remembered. The document stays as it
// was. (Chromium + stand-in; 壓縮另存's picture work is in compress.mjs.)
import { openBrowser } from './_browser.mjs';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
const require = createRequire(import.meta.url);
const { PDFDocument, PDFName, PDFRawStream, StandardFonts } = require('pdf-lib');
let failed = 0; const check = (n, ok, d = '') => { console.log(`${ok ? '✔' : '✘'} ${n}${d !== '' ? '  ' + JSON.stringify(d) : ''}`); if (!ok) failed++; };

// a page with text in an uncompressed content stream, a 1600 × 1200 picture (Flate) drawn small, a thumbnail and a large
// /PieceInfo (another program's copy of the artwork)
const doc = await PDFDocument.create(), ctx = doc.context, N = n => PDFName.of(n), page = doc.addPage([400, 300]);
const W = 1600, H = 1200, px = Buffer.alloc(W * H * 3); for (let k = 0; k < px.length; k++) px[k] = (k * 7 + (k >> 9) * 13) & 255;
const img = ctx.register(PDFRawStream.of(ctx.obj({Type:'XObject', Subtype:'Image', Width:W, Height:H, ColorSpace:'DeviceRGB', BitsPerComponent:8, Filter:'FlateDecode'}), zlib.deflateSync(px)));
const font = await doc.embedFont(StandardFonts.Helvetica);
let ops = 'q 200 0 0 150 20 120 cm /Im0 Do Q BT /F0 10 Tf 20 100 Td 12 TL\n'; for (let k = 0; k < 120; k++) ops += `(Keep this line of text number ${k}) '\n`; ops += 'ET\n';
const cs = ctx.register(PDFRawStream.of(ctx.obj({}), new TextEncoder().encode(ops)));
page.node.set(N('Contents'), cs);
page.node.set(N('Resources'), ctx.obj({XObject:{Im0:img}, Font:{F0:font.ref}}));
const thumb = ctx.register(PDFRawStream.of(ctx.obj({Width:100, Height:75, ColorSpace:'DeviceRGB', BitsPerComponent:8}), new Uint8Array(100 * 75 * 3).fill(200)));
page.node.set(N('Thumb'), thumb);
const piece = ctx.register(PDFRawStream.of(ctx.obj({}), new Uint8Array(200000).map((_, k) => (k * 31 + (k >> 7)) & 255)));
page.node.set(N('PieceInfo'), ctx.obj({Illustrator:{Private:piece}}));
const src = await doc.save({useObjectStreams:false}), file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pdfe-slim-')), '輕量.pdf');
fs.writeFileSync(file, src);

const o = await openBrowser(['C:\\docs\\輕量.pdf'], {pdf:file}); if (!o) process.exit(0);
const {browser, page:pg} = o, Ev = pg.evaluate.bind(pg), Wt = ms => pg.waitForTimeout(ms);
await Ev(() => { window.__pick = ['C:\\docs\\輕量.pdf']; window.__pdfapp.actions.open(); }); await Wt(2500);
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (el.type === 'radio' || el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
const press = label => Ev(l => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === l).click(), label);
const modal = () => Ev(() => document.querySelector('#mask').classList.contains('show') ? {title:document.querySelector('#modal .mh').textContent, text:document.querySelector('#modal .mb').textContent} : null);
const saved = async () => { const s = await Ev(() => window.__saved ? {name:window.__saved.name, data:Array.from(window.__saved.data)} : null); return s && {name:s.name, bytes:new Uint8Array(s.data)}; };
const pdfjs = await import('../../node_modules/pdfjs-dist/legacy/build/pdf.mjs');
const textOf = async b => { const d = await pdfjs.getDocument({data:b.slice(), verbosity:0}).promise; return (await (await d.getPage(1)).getTextContent()).items.map(t => t.str).join(' '); };
const info = async b => { const d = await PDFDocument.load(b), p = d.getPage(0).node, xo = p.Resources().lookup(N('XObject')), im = xo.lookup(N(xo.keys()[0].asString().slice(1)));
  const c = p.lookup(N('Contents')); return {thumb:p.has(N('Thumb')), piece:p.has(N('PieceInfo')), imgW:im.dict.get(N('Width')).asNumber(), imgF:String(im.dict.get(N('Filter'))), csF:String(c.dict ? c.dict.get(N('Filter')) : c.lookup ? '' : '')}; };

check('另存新檔 ▾ has 壓縮另存', (await Ev(() => window.__pdfapp.menuItems('savem'))).includes('壓縮另存'), await Ev(() => window.__pdfapp.menuItems('savem')));
// 輕量化 only, pictures left as they are; 取消 on the sizes first: nothing saved
await Ev(() => { window.__pdfapp.actions.compressPdf(); }); await Wt(500);
check('the window 壓縮另存 opens with 輕量化 ticked', (await modal())?.title === '壓縮另存' && await Ev(() => document.querySelector('#cpSlim').checked));
await set('#cpKeep', true); await set('#cpQ', 'none'); await set('#cpSlim', true); await press('壓縮另存'); await Wt(4000);
{ const m = await modal(); check('how much smaller is shown before it is saved', m && m.title === '壓縮完成' && /→/.test(m.text) && /小了 \d+%/.test(m.text), m); }
await press('取消'); await Wt(500);
check('取消: nothing saved', !(await saved()));
await Ev(() => { window.__pdfapp.actions.compressPdf(); }); await Wt(500);
check('the choices are remembered (不縮小圖片, 輕量化)', await Ev(() => document.querySelector('#cpQ').value === 'none' && document.querySelector('#cpSlim').checked && document.querySelector('#cpKeep').checked));
await press('壓縮另存'); await Wt(4000); await press('另存'); await Wt(1000);
{ const s = await saved(), i = s && await info(s.bytes), t = s && await textOf(s.bytes);
  check('輕量化: saved as 輕量_壓縮.pdf, much smaller', !!s && /輕量_壓縮\.pdf$/.test(s.name) && s.bytes.length < src.length * .5, s && {name:s.name, size:s.bytes.length, was:src.length});
  check('… thumbnail and /PieceInfo gone, the text stream deflated, the picture untouched', i && !i.thumb && !i.piece && /FlateDecode/.test(i.csF) && i.imgW === W, i);
  const t0 = await textOf(new Uint8Array(src));
  check('… the text the same as in the original', /Keep this line of text number 0/.test(t) && t === t0, {t:(t || '').slice(0, 60), same:t === t0}); }
// with a picture quality as well: the picture made smaller (JPEG)
await Ev(() => { window.__saved = null; window.__pdfapp.actions.compressPdf(); }); await Wt(500);
await set('#cpQ', 'screen'); await press('壓縮另存'); await Wt(5000); await press('另存'); await Wt(1000);
{ const s = await saved(), i = s && await info(s.bytes); check('螢幕瀏覽 too: the picture made smaller, as JPEG', i && i.imgW < W && /DCTDecode/.test(i.imgF), i); }
check('the document stays as it was (not changed, nothing to save)', !(await Ev(() => window.__pdfapp.S.dirty)) && await Ev(() => window.__pdfapp.S.bytes.length) === src.length);
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
if (failed) process.exitCode = 1;
await browser.close();
