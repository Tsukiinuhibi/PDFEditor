// 擷取圖片 works like a screenshot: what is dragged out is taken, nothing more. A picture filling (nearly) the whole page
// (a scanned page) gets no red box: a click there selects nothing, and a dragged box is not pulled out to its edges.
// The whole page is 另存新檔's job; a double-click still selects that picture (to delete or replace it).
// Smaller pictures keep their red box and a click still selects them.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, PDFName } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const doc = await PDFDocument.create(), ctx = doc.context, N = n => PDFName.of(n);
const pixels = (w, h, f) => { const b = Buffer.alloc(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b.set(f(x, y), (y * w + x) * 3); return b; };
const image = (w, h, f) => ctx.register(ctx.flateStream(pixels(w, h, f), {Type:'XObject', Subtype:'Image', Width:w, Height:h, ColorSpace:'DeviceRGB', BitsPerComponent:8}));
const content = s => ctx.register(ctx.flateStream(Buffer.from(s, 'latin1')));
const page = (c, r) => { const p = doc.addPage([595, 842]); p.node.set(N('Contents'), content(c)); p.node.set(N('Resources'), ctx.obj(r)); };
// page 1: a scan, 10 pt in from every edge (95 % of the page)
page('q 575 0 0 822 10 10 cm /Sc Do Q\n', {XObject:{Sc:image(60, 80, (x, y) => [(x * 4) & 255, (y * 3) & 255, 180])}});
// page 2: a small picture (200 × 100 at 100, 650)
page('q 200 0 0 100 100 650 cm /Sm Do Q\n', {XObject:{Sm:image(40, 20, x => x < 20 ? [255, 0, 0] : [0, 0, 255])}});
const file = path.join(TMP, 'extract-screenshot.pdf'); fs.writeFileSync(file, await doc.save());

const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message));
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
const near = (a, b, d = 1.5) => Math.abs(a - b) <= d;
const P = (i, x, y) => Ev(([i, x, y]) => { const r = window.__pdfapp.S.els[i].getBoundingClientRect(), s = window.__pdfapp.S.scale; return [r.left + x * s, r.top + y * s]; }, [i, x, y]);
const see = async (i, x, y) => {
  await Ev(([i, x, y]) => { const S = window.__pdfapp.S, vw = document.querySelector('#viewer'), vr = vw.getBoundingClientRect(), r = S.els[i].getBoundingClientRect();
    vw.scrollTop += r.top + y * S.scale - (vr.top + vr.height / 2); vw.scrollLeft += r.left + x * S.scale - (vr.left + vr.width / 2); }, [i, x, y]);
  await win.waitForTimeout(600); return P(i, x, y);
};
// the selection box in page points (null: none)
const sel = i => Ev(i => { const S = window.__pdfapp.S, x = S.els[i].querySelector('.xsel'); if (!x) return null;
  const r = x.getBoundingClientRect(), p = S.els[i].getBoundingClientRect(), s = S.scale; return {x:(r.left - p.left) / s, y:(r.top - p.top) / s, w:r.width / s, h:r.height / s}; }, i);
const bar = () => Ev(() => [...document.querySelectorAll('.xbar:not(.abar) button')].map(b => b.dataset.x));
const red = i => Ev(i => [...window.__pdfapp.S.els[i].querySelectorAll('.imgbox')].filter(d => getComputedStyle(d).display !== 'none').length, i);
const cancel = async () => { if ((await bar()).includes('cancel')) await win.click('.xbar [data-x="cancel"]'); await win.waitForTimeout(400); };   // (Esc with nothing selected leaves the tool)
const drag = async (i, a, b) => { await win.mouse.move(...await P(i, ...a)); await win.mouse.down(); await win.mouse.move(...await P(i, ...b), {steps:4}); await win.mouse.up(); await win.waitForTimeout(500); };

await Ev(() => window.__pdfapp.setTool('extract')); await win.waitForTimeout(300);
await see(0, 300, 420); await win.waitForTimeout(1500);
check('the hint: drag out the area like a screenshot; the whole page is 另存新檔', await Ev(() => { const t = document.querySelector('#hint').textContent; return /截圖/.test(t) && /另存新檔/.test(t); }), await Ev(() => document.querySelector('#hint').textContent));
check('a scanned page (one picture over nearly all of it): no red box', await red(0) === 0, await red(0));

// a click on it: nothing selected
await win.mouse.click(...await P(0, 300, 420)); await win.waitForTimeout(600);
check('a click on the scanned page: nothing selected (not the whole page)', await sel(0) === null, await sel(0));
await cancel();

// a dragged box: exactly what was dragged, not pulled out to the scan's edges (4 pt away)
await see(0, 60, 300);
await drag(0, [14, 260], [130, 380]);
{ const s = await sel(0), b = await bar();
  check('a dragged box near the scan\'s edge: where it was dragged (14), not pulled to the edge (10)', !!s && near(s.x, 14) && near(s.y, 260) && near(s.w, 116) && near(s.h, 120), s);
  check('…its bar: 確定擷取, not 刪除圖片／更換圖片', b.includes('ok') && !b.includes('del') && !b.includes('rep'), b); }
await cancel();

// a double-click: the scan itself (to delete or replace it)
{ const xy = await see(0, 300, 420); await win.mouse.dblclick(...xy); await win.waitForTimeout(700); }
{ const s = await sel(0), b = await bar();
  check('a double-click on the scanned page: the whole picture selected, with 刪除圖片 and 更換圖片…', !!s && near(s.x, 10) && near(s.y, 10) && near(s.w, 575) && near(s.h, 822) && b.includes('del') && b.includes('rep'), {s, b}); }
await cancel();

// a small picture: red box, a click selects it
{ const xy = await see(1, 200, 142); await win.waitForTimeout(1500);
  check('a small picture: its red box', await red(1) === 1, await red(1));
  await win.mouse.click(...xy); await win.waitForTimeout(600); }
{ const s = await sel(1), b = await bar();
  check('…a click selects it (with 刪除圖片)', !!s && near(s.x, 100) && near(s.y, 92) && near(s.w, 200) && near(s.h, 100) && b.includes('del'), {s, b}); }
await cancel();
// …and a drag starting on it is still a free box
await drag(1, [150, 120], [260, 170]);
{ const s = await sel(1);
  check('a drag starting on a small picture: the dragged box', !!s && near(s.x, 150) && near(s.y, 120) && near(s.w, 110) && near(s.h, 50), s); }

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
