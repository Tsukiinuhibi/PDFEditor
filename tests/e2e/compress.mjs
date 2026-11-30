// 壓縮另存 (輸出 ▾): a smaller copy of the document, saved as a new file (the document and the file stay as they are).
// 保留文字: pictures larger than the chosen resolution needs (螢幕 100 dpi, 一般列印 150 dpi, 高品質列印 300 dpi, by
// the size they are drawn at) are made smaller and stored as JPEG; text and drawings stay. 每頁轉成一張圖: each page
// becomes one picture (smallest; text no longer selectable).
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, PDFName, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

// a picture of 2000 × 1500 drawn at 300 × 225 pt (480 dpi), with PNG-predicted rows; text beside it
const doc = await PDFDocument.create(), ctx = doc.context, N = n => PDFName.of(n), helv = await doc.embedFont(StandardFonts.Helvetica);
const W = 2000, H = 1500, rows = Buffer.alloc((W * 3 + 1) * H);
let seed = 9; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let y = 0; y < H; y++) { rows[y * (W * 3 + 1)] = 0; for (let x = 0; x < W; x++) { const o = y * (W * 3 + 1) + 1 + x * 3, v = (x * 255 / W) | 0; rows[o] = v; rows[o + 1] = (y * 255 / H) | 0; rows[o + 2] = (128 + rnd() * 60) | 0; } }
const im = ctx.register(ctx.stream(zlib.deflateSync(rows), {Type:'XObject', Subtype:'Image', Width:W, Height:H, ColorSpace:'DeviceRGB', BitsPerComponent:8, Filter:'FlateDecode', DecodeParms:{Predictor:15, Colors:3, BitsPerComponent:8, Columns:W}}));
const p = doc.addPage([595, 842]);
p.node.set(N('Resources'), ctx.obj({XObject:{Im0:im}, Font:{F1:helv.ref}}));
p.node.set(N('Contents'), ctx.register(ctx.flateStream(Buffer.from('q 300 0 0 225 100 500 cm /Im0 Do Q\nBT /F1 24 Tf 100 400 Td (Keep me) Tj ET\n'))));
const file = path.join(TMP, '大圖.pdf'); fs.writeFileSync(file, await doc.save());
const before = fs.readFileSync(file);

const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
// 另存新檔 answered here: written to the path the test names
let target = '';
await app.evaluate(({ipcMain}) => { ipcMain.removeHandler('file:save-as'); ipcMain.handle('file:save-as', (_e, suggested, data) => { const p = global.__saveTo; process.mainModule.require('fs').writeFileSync(p, Buffer.from(data)); global.__suggested = suggested; return p; }); });
const saveTo = p => app.evaluate((_, p) => { global.__saveTo = p; }, p);
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (el.type === 'radio' || el.type === 'checkbox') el.checked = !!v; else el.value = v; el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
const press = label => Ev(l => [...document.querySelectorAll('#modal .mf button')].find(b => b.textContent.trim() === l).click(), label);
const pdfjs = await import('../../node_modules/pdfjs-dist/legacy/build/pdf.mjs');
const textOf = async f => { const d = await pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(f)), verbosity:0}).promise; return (await (await d.getPage(1)).getTextContent()).items.map(t => t.str).join(''); };
const imagesOf = async f => { const d = await PDFDocument.load(fs.readFileSync(f)), out = []; for (const [, o] of d.context.enumerateIndirectObjects()) if (o.dict && String(o.dict.get(PDFName.of('Subtype'))) === '/Image') out.push({w:o.dict.get(PDFName.of('Width')).asNumber(), f:String(o.dict.get(PDFName.of('Filter')))}); return out; };

check('輸出 ▾ has 壓縮另存', await Ev(() => window.__pdfapp.menuItems('output').some(x => /壓縮/.test(x))), await Ev(() => window.__pdfapp.menuItems('output')));
// 保留文字, 一般列印 (150 dpi: 300 pt → 625 px)
target = path.join(TMP, 'out-keep.pdf'); await saveTo(target);
await Ev(() => { window.__pdfapp.actions.compressPdf(); }); await win.waitForTimeout(700);
check('the window 壓縮另存 opens', await Ev(() => document.querySelector('#modal .mh').textContent) === '壓縮另存');
await set('#cpKeep', true); await set('#cpQ', 'print'); await press('壓縮另存'); await win.waitForTimeout(6000);
{ const ok = fs.existsSync(target), sz = ok ? fs.statSync(target).size : 0, ims = ok ? await imagesOf(target) : [], t = ok ? await textOf(target) : '';
  check('保留文字: smaller, the text still there', ok && sz < before.length * .5 && /Keep me/.test(t), {sz, was:before.length, t});
  check('…the picture made 150 dpi (about 625 px wide), stored as JPEG', ims.length === 1 && ims[0].w >= 600 && ims[0].w <= 650 && /DCTDecode/.test(ims[0].f), ims); }
check('the suggested name: 大圖_壓縮.pdf', /大圖_壓縮\.pdf$/.test(await app.evaluate(() => global.__suggested)), await app.evaluate(() => global.__suggested));
check('the document and its file stay as they were (not saved, the file the same)', fs.readFileSync(file).equals(before) && await Ev(() => window.__pdfapp.S.name) === '大圖.pdf' && !(await Ev(() => window.__pdfapp.S.dirty)));
// 每頁轉成一張圖, 螢幕
target = path.join(TMP, 'out-flat.pdf'); await saveTo(target);
await Ev(() => { window.__pdfapp.actions.compressPdf(); }); await win.waitForTimeout(700);
await set('#cpFlat', true); await set('#cpQ', 'screen'); await press('壓縮另存'); await win.waitForTimeout(6000);
{ const ok = fs.existsSync(target), ims = ok ? await imagesOf(target) : [], t = ok ? await textOf(target) : 'x';
  check('每頁轉成一張圖: one picture for the page, no text left', ok && ims.length === 1 && /DCTDecode/.test(ims[0].f) && !/Keep me/.test(t), {ims, t}); }

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
