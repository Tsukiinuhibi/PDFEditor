// 書籤 (the side panel's 書籤 tab): the document's outline as a tree — a bookmark clicked goes to its page (a page
// reference, a named destination, a GoTo action); ＋ adds one at the page shown, after the one chosen; double-click
// renames; 刪除, ↑ ↓ (order) and ← → (out of / into the one above) change it. Each change is one undo step, written
// into the document's own /Outlines (other readers show the same). A document with no outline gets one.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, PDFName, PDFString, PDFHexString, PDFDict, PDFArray, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

// five pages; Ch1 → page 1 (open, with 1.1 → page 2), Ch2 → page 4 by a named destination, Ch3 → page 5 by a GoTo action
const doc = await PDFDocument.create(), ctx = doc.context, f = await doc.embedFont(StandardFonts.Helvetica), N = n => PDFName.of(n);
for (let k = 1; k <= 5; k++) doc.addPage([595, 842]).drawText(`Page ${k}`, {x:60, y:760, size:30, font:f});
const pr = k => doc.getPage(k).ref;
const ol = ctx.register(ctx.obj({Type:'Outlines'})), c1 = ctx.nextRef(), c11 = ctx.nextRef(), c2 = ctx.nextRef(), c3 = ctx.nextRef();
ctx.assign(c1, ctx.obj({Title:PDFString.of('Ch1'), Parent:ol, Next:c2, First:c11, Last:c11, Count:1, Dest:[pr(0), N('XYZ'), null, 842, null]}));
ctx.assign(c11, ctx.obj({Title:PDFString.of('1.1'), Parent:c1, Dest:[pr(1), N('Fit')]}));
ctx.assign(c2, ctx.obj({Title:PDFString.of('Ch2'), Parent:ol, Prev:c1, Next:c3, Dest:PDFString.of('chap2')}));
ctx.assign(c3, ctx.obj({Title:PDFString.of('Ch3'), Parent:ol, Prev:c2, A:{S:'GoTo', D:[pr(4), N('Fit')]}}));
const old = ctx.lookup(ol); old.set(N('First'), c1); old.set(N('Last'), c3); old.set(N('Count'), ctx.obj(4));
doc.catalog.set(N('Outlines'), ol);
doc.catalog.set(N('Names'), ctx.obj({Dests:{Names:[PDFString.of('chap2'), [pr(3), N('Fit')]]}}));
const file = path.join(TMP, '目錄.pdf'); fs.writeFileSync(file, await doc.save());
const before = fs.readFileSync(file);

const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 5), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
await win.click('[data-view="single"]').catch(() => {}); await win.waitForTimeout(400);
const rows = () => Ev(() => [...document.querySelectorAll('#p-marks .bm-row')].map(r => ({t:r.querySelector('.bm-t').textContent, d:+r.dataset.depth, id:r.dataset.id})));
const row = t => Ev(t => { const r = [...document.querySelectorAll('#p-marks .bm-row')].find(x => x.querySelector('.bm-t').textContent === t); r.querySelector('.bm-t').click(); }, t);
const btn = a => Ev(a => document.querySelector(`#p-marks [data-bm="${a}"]`).click(), a);
const settle = () => win.waitForTimeout(2500);
// the outline as the document now holds it (titles, depth, page), read with pdf-lib
const outline = async () => {
  const b64 = await Ev(() => { let s = ''; const b = window.__pdfapp.S.bytes; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); });
  const d = await PDFDocument.load(Buffer.from(b64, 'base64')), refs = d.getPages().map(p => p.ref.toString()), out = [];
  const o = d.catalog.lookup(N('Outlines')); if (!(o instanceof PDFDict)) return out;
  const walk = (it, depth) => { for (let n = 0; it && n < 500; n++) { const dd = d.context.lookup(it); const dest = dd.lookup(N('Dest')) || (dd.lookup(N('A')) && dd.lookup(N('A')).lookup(N('D')));
    const pg = dest instanceof PDFArray ? refs.indexOf(dest.get(0).toString()) : null;
    out.push({t:dd.lookup(N('Title')).decodeText(), depth, pg}); walk(dd.get(N('First')), depth + 1); it = dd.get(N('Next')); } };
  walk(o.get(N('First')), 0); return out; };

await Ev(() => document.querySelector('.tab[data-tab="marks"]').click()); await win.waitForTimeout(1200);
check('the 書籤 tab shows the outline as a tree (Ch1 open with 1.1 under it)', JSON.stringify((await rows()).map(r => [r.t, r.d])) === JSON.stringify([['Ch1', 0], ['1.1', 1], ['Ch2', 0], ['Ch3', 0]]), await rows());
await row('Ch2'); await win.waitForTimeout(800);
check('Ch2 clicked (a named destination): page 4', await Ev(() => window.__pdfapp.S.current) === 3);
await row('Ch3'); await win.waitForTimeout(800);
check('Ch3 clicked (a GoTo action): page 5', await Ev(() => window.__pdfapp.S.current) === 4);
await row('1.1'); await win.waitForTimeout(800);
check('1.1 clicked: page 2', await Ev(() => window.__pdfapp.S.current) === 1);

// Ch1 folded, then Ch2 moved above it: Ch1 stays folded (the fold goes with the bookmark, not its place)
await Ev(() => { const r = [...document.querySelectorAll('#p-marks .bm-row')].find(x => x.querySelector('.bm-t').textContent === 'Ch1'); r.querySelector('.bm-c').click(); }); await win.waitForTimeout(600);
await row('Ch2'); await btn('up'); await settle();
check('Ch1 folded, Ch2 moved above it: Ch1 still folded (1.1 not shown)', JSON.stringify((await rows()).map(r => r.t)) === JSON.stringify(['Ch2', 'Ch1', 'Ch3']), await rows());
await row('Ch2'); await btn('down'); await settle();
await Ev(() => { const r = [...document.querySelectorAll('#p-marks .bm-row')].find(x => x.querySelector('.bm-t').textContent === 'Ch1'); r.querySelector('.bm-c').click(); }); await win.waitForTimeout(600);
// ＋ at page 3, after Ch1 (chosen)
await Ev(() => window.__pdfapp.goPage(2)); await win.waitForTimeout(800);
await row('Ch1'); await win.waitForTimeout(400); await Ev(() => window.__pdfapp.goPage(2)); await win.waitForTimeout(600);
await btn('add'); await win.waitForTimeout(800);
{ const inp = await Ev(() => { const i = document.querySelector('#p-marks input.bm-ren'); return i ? i.value : null; });
  check('＋: a new bookmark named after what its page says, its name ready to type', inp === 'Page 3', inp); }
await Ev(() => { const i = document.querySelector('#p-marks input.bm-ren'); i.value = '附錄'; i.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true})); }); await settle();
{ const o = await outline(); check('…written: 附錄 → page 3, after Ch1 (at Ch1\'s level)', JSON.stringify(o.map(x => [x.t, x.depth, x.pg])) === JSON.stringify([['Ch1', 0, 0], ['1.1', 1, 1], ['附錄', 0, 2], ['Ch2', 0, null], ['Ch3', 0, 4]]), o); }
// rename by double-click
await Ev(() => { const r = [...document.querySelectorAll('#p-marks .bm-row')].find(x => x.querySelector('.bm-t').textContent === 'Ch2'); r.querySelector('.bm-t').dispatchEvent(new MouseEvent('dblclick', {bubbles:true})); });
await win.waitForTimeout(400);
await Ev(() => { const i = document.querySelector('#p-marks input.bm-ren'); i.value = '第二章'; i.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true})); }); await settle();
// delete Ch3
await row('Ch3'); await btn('del'); await settle();
// 附錄 down (after 第二章), then into it
await row('附錄'); await btn('down'); await settle();
await row('附錄'); await btn('in'); await settle();
{ const o = await outline(), r = await rows();
  check('renamed, deleted, moved down and into 第二章: Ch1 [1.1], 第二章 [附錄]', JSON.stringify(o.map(x => [x.t, x.depth])) === JSON.stringify([['Ch1', 0], ['1.1', 1], ['第二章', 0], ['附錄', 1]]), o);
  check('…the panel shows the same', JSON.stringify(r.map(x => [x.t, x.d])) === JSON.stringify([['Ch1', 0], ['1.1', 1], ['第二章', 0], ['附錄', 1]]), r);
  check('…第二章 still goes to page 4 (its named destination kept)', await (async () => { await row('第二章'); await win.waitForTimeout(800); return await Ev(() => window.__pdfapp.S.current) === 3; })()); }
{ const titles = await Ev(async () => { const o = await window.__pdfapp.S.pdf.getOutline(); const w = l => l.map(x => x.title + (x.items.length ? '[' + w(x.items) + ']' : '')).join(','); return w(o || []); });
  check('another reader (pdf.js) reads the same outline', titles === 'Ch1[1.1],第二章[附錄]', titles); }
// out again, then undo
await row('附錄'); await btn('out'); await settle();
check('← : 附錄 out of 第二章, right after it', JSON.stringify((await outline()).map(x => [x.t, x.depth])) === JSON.stringify([['Ch1', 0], ['1.1', 1], ['第二章', 0], ['附錄', 0]]));
const undo0 = await Ev(() => window.__pdfapp.S.undo.length);
check('each change one undo step', undo0 === 8, undo0);
await win.keyboard.press('Control+z'); await settle();
check('undo: 附錄 back inside 第二章', JSON.stringify((await outline()).map(x => [x.t, x.depth])) === JSON.stringify([['Ch1', 0], ['1.1', 1], ['第二章', 0], ['附錄', 1]]));
// all deleted: none left; ＋ again makes a new outline
for (const t of ['Ch1', '第二章']) { await row(t); await btn('del'); await settle(); }
check('all deleted: the panel says there are none', await Ev(() => /沒有書籤/.test(document.querySelector('#p-marks').textContent)) && (await outline()).length === 0);
await btn('add'); await win.waitForTimeout(800);
await Ev(() => { const i = document.querySelector('#p-marks input.bm-ren'); i.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter', bubbles:true})); }); await settle();
check('＋ on a document with none: a new outline with it', (await outline()).length === 1);
check('the file itself not changed', fs.readFileSync(file).equals(before));

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
