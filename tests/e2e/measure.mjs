// 量測 (箭頭 ▾ → 量測距離 / 量測面積): a distance (two clicks) or an area (its corners, closed like a polygon) measured at
// the scale set in the bar (1:100, in m), written on the page as an object with its value on it (Contents too, and the
// /IT other readers know). Moved, it keeps its value; drawn larger, the value is worked out again. One undo step each.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, PDFName, PDFDict, StandardFonts, decodePDFRawStream } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const doc = await PDFDocument.create(); doc.addPage([842, 595]).drawText('Plan 1:100', {x:40, y:560, size:16, font:await doc.embedFont(StandardFonts.Helvetica)});
const file = path.join(TMP, '平面圖.pdf'); fs.writeFileSync(file, await doc.save());
const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 1), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
await win.click('[data-view="single"]').catch(() => {}); await win.waitForTimeout(400);
await Ev(() => window.__pdfapp.noSnap());
const at = (x, y) => Ev(({x, y}) => { const a = window.__pdfapp, r = a.S.els[0].getBoundingClientRect(); return {x:r.left + x * a.S.scale, y:r.top + y * a.S.scale}; }, {x, y});
const click = async (x, y) => { const p = await at(x, y); await win.mouse.click(p.x, p.y); await win.waitForTimeout(250); };
const mm = v => v * 72 / 25.4;
const objs = async () => { const b64 = await Ev(() => { let s = ''; const b = window.__pdfapp.S.bytes; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); });
  const d = await PDFDocument.load(Buffer.from(b64, 'base64')), an = d.getPage(0).node.lookup(PDFName.of('Annots'));
  return an ? an.asArray().map(r => { const o = d.context.lookup(r), ap = o.lookup(PDFName.of('AP')), n = ap && ap.lookup(PDFName.of('N'));
    return {sub:String(o.get(PDFName.of('Subtype'))), it:String(o.get(PDFName.of('IT'))), c:o.lookup(PDFName.of('Contents')) ? o.lookup(PDFName.of('Contents')).decodeText() : '', ap:n ? Buffer.from(decodePDFRawStream(n).decode()).toString('latin1') : ''}; }) : []; };

check('the shapes menu has 量測距離 and 量測面積', await Ev(() => window.__pdfapp.toolMenu('drawMenu').includes('measureDist') && window.__pdfapp.toolMenu('drawMenu').includes('measureArea')));
await Ev(() => window.__pdfapp.setTool('measureDist')); await win.waitForTimeout(400);
check('the bar offers the scale and the unit', await Ev(() => !!document.querySelector('#hint #msScale') && !!document.querySelector('#hint #msUnit')));
await Ev(() => { const s = document.querySelector('#hint #msScale'); s.value = '100'; s.dispatchEvent(new Event('change', {bubbles:true})); const u = document.querySelector('#hint #msUnit'); u.value = 'm'; u.dispatchEvent(new Event('change', {bubbles:true})); });
// 100 mm on the page = 10 m at 1:100
await click(100, 200); await click(100 + mm(100), 200); await win.waitForTimeout(2500);
{ const o = await objs(), d = o.find(x => x.it === '/PolyLineDimension');
  check('two clicks: a distance, 10.00 m at 1:100 (in its Contents and on the page)', !!d && /10\.00 m/.test(d.c) && /10\.00 m/.test(d.ap), o.map(x => [x.sub, x.it, x.c])); }
check('one undo step', await Ev(() => window.__pdfapp.S.undo.length) === 1);
// a 100 × 50 mm rectangle = 10 m × 5 m = 50 m²
await Ev(() => window.__pdfapp.setTool('measureArea')); await win.waitForTimeout(300);
const x0 = 300, y0 = 150;
await click(x0, y0); await click(x0 + mm(100), y0); await click(x0 + mm(100), y0 + mm(50)); await click(x0, y0 + mm(50)); await click(x0, y0); await win.waitForTimeout(2500);
{ const o = await objs(), a = o.find(x => x.it === '/PolygonDimension');
  check('an area: 50.00 m² (its corners, closed)', !!a && /50\.00 m²/.test(a.c) && /50\.00 m\\262/.test(a.ap), o.map(x => [x.sub, x.it, x.c])); }
// the value shown on the page
{ const px = await Ev(async () => { const pg = window.__pdfapp.S.pages[0], vp = pg.page.getViewport({scale:2}), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await pg.page.render({canvasContext:c.getContext('2d'), viewport:vp, annotationMode:pdfjsLib.AnnotationMode.ENABLE}).promise;
    const g = c.getContext('2d'), mid = 100 + 100 * 72 / 25.4 / 2, d = g.getImageData((mid - 30) * 2, (200 - 22) * 2, 60 * 2, 20 * 2).data; let ink = 0; for (let k = 0; k < d.length; k += 4) if (d[k + 1] < 120) ink++; return ink; });   // (the value is drawn in the measure's colour, red)
  check('the distance\'s value is drawn above its line', px > 40, px); }
// moved: the same value; made larger: worked out again
await Ev(() => window.__pdfapp.setTool('select')); await win.waitForTimeout(300);
const moved = await Ev(async () => { const a = window.__pdfapp, l = (await a.getAnns(0)).find(x => x.subtype === 'PolyLine'); return l ? {id:l.id, x:l.x, y:l.y, w:l.w, h:l.h} : null; });
await Ev(async b => { await window.__pdfapp.boxAnnot(0, b.id, {x:b.x, y:b.y + 120, w:b.w, h:b.h}); }, moved); await win.waitForTimeout(2500);
{ const d = (await objs()).find(x => x.it === '/PolyLineDimension'); check('moved: still 10.00 m', !!d && /10\.00 m/.test(d.c) && /10\.00 m/.test(d.ap), d && d.c); }
const big = await Ev(async () => { const a = window.__pdfapp, l = (await a.getAnns(0)).find(x => x.subtype === 'PolyLine'); return l ? {id:l.id, x:l.x, y:l.y, w:l.w, h:l.h} : null; });
await Ev(async b => { await window.__pdfapp.boxAnnot(0, b.id, {x:b.x, y:b.y, w:b.w * 2, h:b.h}); }, big); await win.waitForTimeout(2500);
{ const d = (await objs()).find(x => x.it === '/PolyLineDimension'); check('made larger (about twice as long): its value worked out again (about 20 m)', !!d && /(19|20|21)\.\d\d m/.test(d.c), d && d.c); }

// the corners clicked crossing (a zigzag): the value stays on the shape, not thousands of points away
await Ev(() => window.__pdfapp.setTool('measureArea')); await win.waitForTimeout(300);
for (const [x, y] of [[500, 400], [600, 500], [600, 400], [500, 500.5]]) await click(x, y);
await click(500, 400); await win.waitForTimeout(2500);
{ const r = await Ev(async () => { const l = (await window.__pdfapp.getAnns(0)).filter(x => x.subtype === 'Polygon'); const a = l[l.length - 1]; return a && {x:a.x, y:a.y, w:a.w, h:a.h}; });
  check('corners clicked crossing: the measure stays on the page, about the size of its corners', !!r && r.x > 450 && r.x + r.w < 650 && r.w < 200 && r.h < 200, r); }
// the fill tool on the measured area: its value stays
await Ev(() => window.__pdfapp.setTool('fill')); await win.waitForTimeout(300);
await click(x0 + 20, y0 + 20); await win.waitForTimeout(2500);
{ const a = (await objs()).find(x => x.it === '/PolygonDimension' && /50\.00/.test(x.c)); check('filled with the fill tool: its value still drawn', !!a && /50\.00 m\\262/.test(a.ap), a && a.ap.slice(-160)); }
// a small value in a large unit: not 0.00
await Ev(() => window.__pdfapp.setTool('measureDist')); await win.waitForTimeout(300);
await Ev(() => { const s = document.querySelector('#hint #msScale'); s.value = '1'; s.dispatchEvent(new Event('input', {bubbles:true})); s.dispatchEvent(new Event('change', {bubbles:true})); });
await click(100, 450); await click(100 + mm(4), 450); await win.waitForTimeout(2500);
{ const o = await objs(), d = o.filter(x => x.it === '/PolyLineDimension').pop(); check('4 mm at 1:1 in m: 0.004 m (not 0.00 m)', !!d && /^0\.004 m$/.test(d.c), d && d.c); }

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
