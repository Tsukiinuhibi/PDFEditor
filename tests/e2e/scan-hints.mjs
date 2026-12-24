// (v4.40.0) A scan has no text to find or select, and the program says so: under the search box how many pages were not
// searched, with a button that reads them and searches again; and after a drag over a scanned page a line that says why
// nothing was selected, with buttons that read what was boxed, or make the whole document searchable.
import { start, makePdf, lib, check, done } from './_files.mjs';

const x = await start(), {pg, Ev, W} = x;
const png = Buffer.from(await Ev(async () => { const c = document.createElement('canvas'); c.width = 1240; c.height = 1754; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1240, 1754); g.fillStyle = '#000'; g.font = '64px sans-serif'; g.fillText('HELLO WORLD 2026', 140, 260); g.fillText('SECOND LINE OF TEXT', 140, 420); const b = await new Promise(r => c.toBlob(r, 'image/png')); return [...new Uint8Array(await b.arrayBuffer())]; }));
const build = async (text, scans, blank = 0) => { const d = text.length ? await lib.PDFDocument.load(await makePdf(text)) : await lib.PDFDocument.create(), im = await d.embedPng(png); for (let k = 0; k < scans; k++) d.addPage([595, 842]).drawImage(im, {x:0, y:0, width:595, height:842}); for (let k = 0; k < blank; k++) d.addPage([595, 842]); return Buffer.from(await d.save()); };
const bar = () => Ev(() => { const r = document.querySelector('#findBar .fb-scan'); return {n:document.querySelector('#findN').textContent, note:r && !r.hidden ? r.innerText.replace(/\s+/g, ' ').trim() : '', btn:r && !r.hidden ? [...r.querySelectorAll('button')].map(b => b.textContent.trim()) : []}; });
const find = async (q, ms = 1200) => { await pg.keyboard.press('Control+f'); await W(250); await pg.fill('#findQ', q); await pg.keyboard.press('Enter'); await W(ms); };

await x.open('有文字.pdf', await makePdf([[['這一頁有文字 HELLO', 60, 60]], [['第二頁', 60, 60]]]));
await find('沒有的字'); { const b = await bar(); check('a document with text: nothing is said about scans', b.note === '' && /沒有找到/.test(b.n), b); } await x.esc();

await x.open('混合.pdf', await build([[['第一頁有文字 HELLO', 60, 60]]], 2, 1));
await find('HELLO'); { const b = await bar(); check('some pages are scans: how many were not searched (a blank page is not one)', /1／1/.test(b.n) && /2 頁/.test(b.note) && /掃描/.test(b.note), b); check('…with a button that reads and searches them', b.btn.some(t => /辨識/.test(t) && /搜尋/.test(t)), b); }
await x.esc();
await Ev(() => document.querySelector('[data-tab="find"], .tab[data-tab="find"]').click()); await W(300); await pg.fill('#fdQ', 'SECOND'); await W(1200);
{ const t = await Ev(() => document.querySelector('#p-find').innerText.replace(/\s+/g, ' ')); check('the 搜尋 panel says it too', /2 頁/.test(t) && /掃描/.test(t) && await Ev(() => !!document.querySelector('#p-find [data-scan="read"]')), t); }

await x.open('掃描.pdf', await build([], 1));
await find('SECOND'); { const b = await bar(); check('all of it a scan: it says why nothing was found', /這份文件是掃描/.test(b.note) && /辨識/.test(b.note), b);
  if (!b.btn.length) { await done(x); process.exit(1); } }
await Ev(() => { localStorage.setItem('pdfeditor.ocrEngine.v1', 'tesseract'); }); await Ev(() => document.querySelector('#findBar [data-scan="read"]').click());
await pg.waitForFunction(() => /第 1／1 筆/.test(document.querySelector('#findN').textContent) && !/辨識/.test(document.querySelector('#findN').textContent), null, {timeout:45000}).catch(() => {});
{ const b = await bar(); check('〔辨識並搜尋〕: the words on the scan are found', /第 1／1 筆/.test(b.n), b); check('…and nothing is left to say', b.note === '', b); }
await x.esc(); await x.esc();

// a drag over the scan with 選取
await x.tool('select'); const drag = async (a, b) => { const p = await x.at(0, ...a), q = await x.at(0, ...b); await pg.mouse.move(...p); await W(200); await pg.mouse.down(); await pg.mouse.move(...q, {steps:6}); await pg.mouse.up(); await W(500); };
const ask = () => Ev(() => { const d = document.querySelector('.scanask'); return d ? {t:d.innerText.replace(/\s+/g, ' ').trim(), b:[...d.querySelectorAll('button')].map(b => b.textContent.trim())} : null; });
await drag([60, 100], [420, 150]); { const a = await ask(); check('a drag over a scan: it says why nothing is selected', a && /掃描/.test(a.t) && /沒有.*文字/.test(a.t), a); check('…and offers to read what was boxed, or the whole document', a && a.b.some(t => /辨識/.test(t)) && a.b.some(t => /整份/.test(t)), a);
  if (a) { await Ev(() => document.querySelector('.scanask [data-sa="read"]').click()); await W(500); check('…read: the result window for what was boxed', await Ev(() => { const p = document.querySelector('#ocrPanel'); return !!p && p.offsetParent !== null || (p && getComputedStyle(p).display !== 'none'); }) && !(await ask())); await x.esc(); await Ev(() => document.querySelector('#ocrPanel .ocr-x') && document.querySelector('#ocrPanel .ocr-x').click());
    await x.tool('select'); await drag([60, 200], [300, 240]); await Ev(() => document.querySelector('.scanask [data-sa="all"]').click()); await W(500); check('…the whole document: the window 可搜尋 PDF', /可搜尋 PDF/.test(await x.modal()), (await x.modal()).slice(0, 60)); await x.esc();
    await drag([60, 200], [300, 240]); const p = await x.at(0, 300, 500); await pg.mouse.click(...p); await W(300); check('a click elsewhere: it goes away', !(await ask()));
    await drag([60, 200], [300, 240]); await Ev(() => document.querySelector('.scanask [data-sa="no"]').click()); await drag([60, 200], [300, 240]); check('closed with ×: not asked again in this document', !(await ask()), await ask()); } }
await x.open('有文字2.pdf', await makePdf([[['這一頁有文字', 60, 60]]])); await x.tool('select'); await drag([60, 300], [300, 340]); check('a drag over empty paper of a page with text: nothing', !(await ask()));
await done(x);
