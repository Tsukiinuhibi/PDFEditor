// 多核心解圖: a page with several large pictures is cut into parts at the top level of its drawing (q…Q, BT…ET,
// BDC…EMC), each part drawn by its own render worker at the same time (each reads only its pictures), and the parts laid
// over each other in their order — the page looks exactly as when drawn at once. Pages with blend modes or soft masks,
// or a clip at the top level, are drawn at once as before. The thumbnail of a page drawn already is that page made small.
import { launch, TMP } from './_env.mjs';
import { PDFDocument, PDFName, PDFString, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

// ---- the test PDF ----------------------------------------------------------------------------------------------------
const doc = await PDFDocument.create(), ctx = doc.context, N = n => PDFName.of(n);
const helv = await doc.embedFont(StandardFonts.Helvetica);
let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const picture = (w, h, rgb) => { const raw = Buffer.alloc(w * h * 3); for (let k = 0; k < w * h; k++) { const n = (rnd() * 24) | 0; raw[k * 3] = Math.min(255, rgb[0] + n); raw[k * 3 + 1] = Math.min(255, rgb[1] + n); raw[k * 3 + 2] = Math.min(255, rgb[2] + n); }
  return ctx.register(ctx.stream(zlib.deflateSync(raw, {level:1}), {Type:'XObject', Subtype:'Image', Width:w, Height:h, ColorSpace:'DeviceRGB', BitsPerComponent:8, Filter:'FlateDecode'})); };
const content = s => ctx.register(ctx.flateStream(Buffer.from(s)));
// page 1: four pictures overlapping each other in quadrants, a gray box and text between them, an optional content block
// around two of them (shown), a state set at the top level (a line width, a colour) used by a later part, and a note
const oc = ctx.register(ctx.obj({Type:'OCG', Name:PDFString.of('Layer')}));
const pics = [picture(800, 600, [200, 40, 40]), picture(800, 600, [40, 160, 40]), picture(800, 600, [40, 40, 200]), picture(800, 600, [200, 180, 40])];
{ const p = doc.addPage([600, 800]);
  p.node.set(N('Resources'), ctx.obj({XObject:{Im0:pics[0], Im1:pics[1], Im2:pics[2], Im3:pics[3]}, Font:{F1:helv.ref}, Properties:{oc1:oc}}));
  p.node.set(N('Contents'), content([
    '0 0 1 rg 3 w\n',
    'q 300 0 0 300 50 450 cm /Im0 Do Q\n',
    '0.5 g 100 380 400 60 re f\n',
    '/OC /oc1 BDC\nq 300 0 0 300 250 350 cm /Im1 Do Q\nq 300 0 0 300 50 150 cm /Im2 Do Q\nEMC\n',
    'BT /F1 36 Tf 60 100 Td (Parallel) Tj ET\n',
    'q 300 0 0 300 250 50 cm /Im3 Do Q\n',
    '0 0 m 600 800 l S\n'].join('')));
  doc.catalog.set(N('OCProperties'), ctx.obj({OCGs:[oc], D:{ON:[oc]}}));
  p.node.set(N('Annots'), ctx.obj([ctx.register(ctx.obj({Type:'Annot', Subtype:'Square', Rect:[400, 600, 560, 760], C:[1, 0, 1], BS:{W:6}, F:4}))])); }
// page 2: the same pictures with a blend mode: drawn at once
{ const p = doc.addPage([600, 800]);
  p.node.set(N('Resources'), ctx.obj({XObject:{Im0:pics[0], Im1:pics[1], Im2:pics[2], Im3:pics[3]}, ExtGState:{GM:{Type:'ExtGState', BM:'Multiply'}}}));
  p.node.set(N('Contents'), content('q 300 0 0 300 50 450 cm /Im0 Do Q\n/GM gs\nq 300 0 0 300 250 350 cm /Im1 Do Q\nq 300 0 0 300 50 150 cm /Im2 Do Q\nq 300 0 0 300 250 50 cm /Im3 Do Q\n')); }
// (review) pages 3 and 4: two more pages cut in parts in the same file — page 3 with a state set inside a text block at the
// top level (font, red) that a later text block uses; page 4 with a highlight (Multiply) over a picture
{ const p = doc.addPage([600, 800]);
  p.node.set(N('Resources'), ctx.obj({XObject:{Im0:pics[0], Im1:pics[1], Im2:pics[2], Im3:pics[3]}, Font:{F1:helv.ref}}));
  p.node.set(N('Contents'), content(['BT /F1 40 Tf 1 0 0 rg 60 740 Td (Red) Tj ET\n', 'q 300 0 0 300 0 400 cm /Im0 Do Q\n', 'q 300 0 0 300 300 400 cm /Im1 Do Q\n',
    'q 300 0 0 300 0 100 cm /Im2 Do Q\n', 'q 300 0 0 300 300 100 cm /Im3 Do Q\n', 'BT 60 40 Td (Still red) Tj ET\n'].join(''))); }
{ const p = doc.addPage([600, 800]);
  p.node.set(N('Resources'), ctx.obj({XObject:{Im0:pics[0], Im1:pics[1], Im2:pics[2], Im3:pics[3]}}));
  p.node.set(N('Contents'), content('q 600 0 0 200 0 600 cm /Im0 Do Q\nq 600 0 0 200 0 400 cm /Im1 Do Q\nq 600 0 0 200 0 200 cm /Im2 Do Q\nq 600 0 0 200 0 0 cm /Im3 Do Q\n'));
  const ap = ctx.register(ctx.stream('/GS0 gs 1 1 0 rg 0 0 300 200 re f\n', {Type:'XObject', Subtype:'Form', BBox:[0, 0, 300, 200], Resources:{ExtGState:{GS0:{Type:'ExtGState', BM:'Multiply'}}}}));
  p.node.set(N('Annots'), ctx.obj([ctx.register(ctx.obj({Type:'Annot', Subtype:'Highlight', Rect:[100, 500, 400, 700], QuadPoints:[100, 700, 400, 700, 100, 500, 400, 500], C:[1, 1, 0], F:4, AP:{N:ap}}))])); }
const file = path.join(TMP, 'parallel.pdf'); fs.writeFileSync(file, await doc.save());

const { app } = await launch('first.pdf');
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000});
await win.waitForTimeout(1200);
const Ev = win.evaluate.bind(win);
await Ev(() => window.__pdfapp.splitMin(1));   // (the test's pictures are small: cut any page with two or more)
await win.click('[data-view="single"]').catch(() => {}); await win.waitForTimeout(300);
await app.evaluate(({BrowserWindow}, p) => BrowserWindow.getAllWindows()[0].webContents.send('open-path', p), file);
await win.waitForFunction(() => window.__pdfapp.S.name === 'parallel.pdf' && window.__pdfapp.S.timing && window.__pdfapp.S.timing.first, null, {timeout:60000});
await win.waitForTimeout(2500);
const stats = () => Ev(() => window.__pdfapp.rw.stats());

// the page as drawn (in parts) against the same page drawn at once in the window: the same picture
const compare = i => Ev(async i => {
  const c = document.querySelector(`.page[data-i="${i}"] canvas.pc`); if (!c) return null;
  // The backing canvas is rounded down. Inferring scale from its width
  // shifts edges on fractional zoom levels, including offscreen windows.
  const {pages,st} = window.__pdfapp.S, pg = pages[i];
  const scale = Math.min(st[i].rendered * devicePixelRatio, Math.sqrt(16e6 / (pg.w*pg.h)));
  const vp = pg.page.getViewport({scale}), m = document.createElement('canvas');
  m.width = Math.floor(vp.width); m.height = Math.floor(vp.height);
  if (c.width !== m.width || c.height !== m.height) throw Error('Unexpected render dimensions for page ' + (i+1));
  await pg.page.render({canvasContext:m.getContext('2d'), viewport:vp, annotationMode:pdfjsLib.AnnotationMode.ENABLE}).promise;
  const a = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, b = m.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let off = 0; for (let k = 0; k < a.length; k += 4) if (Math.abs(a[k] - b[k]) > 24 || Math.abs(a[k + 1] - b[k + 1]) > 24 || Math.abs(a[k + 2] - b[k + 2]) > 24) off++;
  return {off, px:a.length / 4, share:off / (a.length / 4)};
}, i);
{ const s = await stats(); check('page 1 (four large pictures): cut into parts, drawn by two or more workers at once', s.split >= 1 && s.splitParts >= 2, s); }
{ const r = await compare(0); check('…laid over each other it is the same page as drawn at once (pictures, box, text, the line, the optional block, the note)', !!r && r.share < .003, r); }
{ const b = await Ev(() => window.__pdfapp.detectImages(0)); check('…its pictures\' boxes: all four', Array.isArray(b) && b.length === 4, b && b.length); }
await win.waitForFunction(() => { const c = document.querySelector('.thumb[data-i="0"] canvas.tc'); return !!c && c.width > 0; }, null, {timeout:20000}).catch(() => {});
await win.waitForTimeout(800);
{ const s = await stats(); check('…its thumbnail: the page drawn already, made small (not drawn again)', s.thumbCopy >= 1, s); }

// page 2: a blend mode: drawn at once, still right
const s1 = await stats();
await Ev(() => window.__pdfapp.scrollToPage(1)); await win.waitForTimeout(4000);
{ const s = await stats(), r = await compare(1);
  check('page 2 (a blend mode): not cut, drawn at once — and right', s.split === s1.split && !!r && r.share < .003, {s, r}); }

// an edit (a picture of page 1 moved by its 擷取圖片 box? — simpler: rotate the page and back): drawn in parts again
await Ev(() => window.__pdfapp.scrollToPage(0)); await win.waitForTimeout(800);
const s2 = await stats();
await Ev(() => window.__pdfapp.actions.rotR()); await win.waitForTimeout(4000);
{ const s = await stats(), r = await compare(0); check('after an edit (the page turned): cut again, and right', s.split > s2.split && !!r && r.share < .003, {s, r}); }

// (review) two pages cut in parts in one file: each drawn from its own parts
await Ev(() => window.__pdfapp.scrollToPage(2)); await win.waitForTimeout(4500);
{ const s0 = await stats(), r = await compare(2);
  check('(review) page 3, a second page cut in parts in the same file (a font and colour set in a text block, used by a later one): right', s0.split >= 3 && !!r && r.share < .003, {s0, r}); }
await Ev(() => window.__pdfapp.scrollToPage(3)); await win.waitForTimeout(4500);
{ const r = await compare(3);
  check('(review) page 4, a highlight (Multiply) over the pictures: right (the pictures show through it)', !!r && r.share < .003, r); }

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
