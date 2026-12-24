// 註解清單 (side panel → 註解): every annotation of the document with its page, kind, author, time, colour and text;
// for a highlight / underline / strike-out the words it marks; a reply under the note it answers. Search, 類型, 作者 and
// 排序 narrow and order the list; a click goes to the annotation and selects it (a note opens). The list follows
// changes. 匯出: a text file, a table for Excel (CSV with a BOM) and a summary PDF in a new tab — of what the list shows.
import { launchPath, TMP } from './_env.mjs';
import { PDFDocument, PDFName, PDFString, PDFHexString, StandardFonts } from 'pdf-lib';
import fs from 'fs';
import path from 'path';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

// two pages of text and five annotations: a highlight (Alice), a note (Bob) and its reply (Alice) on page 1; a
// rectangle (Bob) and a text box (Carol) on page 2
const doc = await PDFDocument.create(), f = await doc.embedFont(StandardFonts.Helvetica), ctx = doc.context;
const p1 = doc.addPage([595, 842]), p2 = doc.addPage([595, 842]);
p1.drawText('The quick brown fox jumps over the lazy dog', {x:60, y:760, size:18, font:f});
p2.drawText('Second page text', {x:60, y:760, size:18, font:f});
const x0 = 60 + f.widthOfTextAtSize('The ', 18), x1 = 60 + f.widthOfTextAtSize('The quick brown', 18);
const add = (page, o) => { const r = ctx.register(ctx.obj({Type:'Annot', P:page.ref, ...o})); let a = page.node.lookupMaybe(PDFName.of('Annots'), (ctx.obj([])).constructor); if (!a) { a = ctx.obj([]); page.node.set(PDFName.of('Annots'), a); } a.push(r); return r; };
const T = s => PDFHexString.fromText(s);
add(p1, {Subtype:'Highlight', Rect:[x0, 754, x1, 780], QuadPoints:[x0, 778, x1, 778, x0, 756, x1, 756], C:[1, 1, 0], T:T('Alice'), Contents:T('重要'), M:PDFString.of('D:20261201100000')});
const note = add(p1, {Subtype:'Text', Rect:[400, 700, 420, 720], C:[1, .8, 0], T:T('Bob'), Contents:T('請確認數字'), M:PDFString.of('D:20261203090000'), Name:'Comment'});
add(p1, {Subtype:'Text', Rect:[400, 700, 420, 720], C:[1, .8, 0], T:T('Alice'), Contents:T('已確認，沒問題'), M:PDFString.of('D:20261204120000'), IRT:note, Name:'Comment'});
add(p2, {Subtype:'Square', Rect:[100, 500, 300, 600], C:[1, 0, 0], T:T('Bob'), Contents:T(''), M:PDFString.of('D:20261202080000'), BS:{W:2}});
add(p2, {Subtype:'FreeText', Rect:[100, 300, 400, 340], T:T('Carol'), Contents:T('修改這段文字'), M:PDFString.of('D:20261205150000'), DA:PDFString.of('/Helv 12 Tf 0 g')});
const file = path.join(TMP, '審稿.pdf'); fs.writeFileSync(file, await doc.save());

const { app } = await launchPath(file);
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length === 2), null, {timeout:30000});
await win.waitForTimeout(1500);
const Ev = win.evaluate.bind(win);
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); if (!el) throw new Error('no ' + sel); el.value = v; el.dispatchEvent(new Event('input', {bubbles:true})); el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
const rows = () => Ev(() => [...document.querySelectorAll('#p-anns .annitem')].map(d => ({id:d.dataset.id, reply:d.classList.contains('reply'), text:d.textContent.replace(/\s+/g, ' ').trim(), color:d.style.borderLeftColor})));
const count = () => Ev(() => (document.querySelector('#p-anns .an-count') || {}).textContent || '');
const settle = () => win.waitForTimeout(700);

await Ev(() => document.querySelector('.tab[data-tab="anns"]').click()); await settle();
let r = await rows();
check('all five, in page order', r.length === 5 && /第 1 頁/.test(r[0].text) && /第 2 頁/.test(r[4].text), r.map(x => x.text));
check('the count', /共 5 筆/.test(await count()), await count());
const hl = r.find(x => /螢光|高亮/.test(x.text));
check('a highlight shows the words it marks, its author, time and note', hl && /quick brown/.test(hl.text) && /Alice/.test(hl.text) && /2026\/12\/01/.test(hl.text) && /重要/.test(hl.text), hl);
check('its colour on the row', hl && /rgb\(255, 255, 0\)/.test(hl.color), hl && hl.color);
const k = r.findIndex(x => /請確認數字/.test(x.text));
check('a reply right under the note it answers', k >= 0 && r[k + 1] && r[k + 1].reply && /已確認/.test(r[k + 1].text) && !r[k].reply, r.map(x => [x.reply, x.text.slice(0, 30)]));
check('a rectangle with no text still listed', r.some(x => /矩形/.test(x.text) && /Bob/.test(x.text)));

await set('#anAuthor', 'Bob'); await settle(); r = await rows();
check('作者 Bob: his two', r.length === 2 && r.every(x => /Bob/.test(x.text)) && /共 5 筆，顯示 2 筆/.test(await count()), {r:r.map(x => x.text), c:await count()});
await set('#anAuthor', ''); await set('#anType', 'Text'); await settle(); r = await rows();
check('類型 便利貼: the note and its reply (named 回覆)', r.length === 2 && /便利貼/.test(r[0].text) && /回覆/.test(r[1].text), r.map(x => x.text));
await set('#anType', ''); await set('#anQ', '確認'); await settle(); r = await rows();
check('search 確認: the note and the reply', r.length === 2, r.map(x => x.text));
await set('#anQ', 'quick'); await settle(); r = await rows();
check('search finds the marked words too', r.length === 1 && /quick brown/.test(r[0].text), r.map(x => x.text));
await set('#anQ', ''); await set('#anSort', 'time'); await settle(); r = await rows();
check('排序 newest first: the text box (12/05) on top, no row nested', /修改這段/.test(r[0].text) && r.every(x => !x.reply), r.map(x => x.text.slice(0, 40)));
const times = r.map(x => (x.text.match(/2026\/12\/\d\d \d\d:\d\d/) || [''])[0]);
check('排序 by time: each newer than the next', times.every((t, j) => !j || times[j - 1] >= t), times);
await set('#anSort', 'page'); await settle();
if (process.env.SHOT) await win.screenshot({path:process.env.SHOT + '/ann-panel.png'});

// a click: the page shown and the annotation chosen
r = await rows();
const sq = r.find(x => /矩形/.test(x.text));
await Ev(id => document.querySelector(`#p-anns .annitem[data-id="${id}"]`).click(), sq.id); await win.waitForTimeout(900);
check('click: goes to page 2 and selects it', await Ev(id => window.__pdfapp.S.current === 1 && window.__pdfapp.sel() && window.__pdfapp.sel().id === id, sq.id), await Ev(() => [window.__pdfapp.S.current, window.__pdfapp.sel()]));

// the list follows a change (the rectangle deleted)
await Ev(() => { document.dispatchEvent(new KeyboardEvent('keydown', {key:'Delete', code:'Delete', bubbles:true})); }); await win.waitForTimeout(1500);
r = await rows();
check('after deleting the rectangle the list has four', r.length === 4 && !r.some(x => /矩形/.test(x.text)), r.map(x => x.text.slice(0, 30)));

// 匯出: captured instead of a save dialog
await app.evaluate(({ipcMain}) => { global.__saved = []; ipcMain.removeHandler('file:save-as'); ipcMain.handle('file:save-as', (_e, name, data) => { global.__saved.push({name, data:Buffer.from(data).toString('base64')}); return '/tmp/x/' + name; }); });
const saved = () => app.evaluate(() => global.__saved);
await Ev(() => document.querySelector('#p-anns [data-an="export"]').click()); await win.waitForTimeout(300);
check('匯出 offers text, table and PDF', await Ev(() => ['txt', 'csv', 'pdf'].every(k => document.querySelector(`#toolMenu [data-ex="${k}"]`))));
await Ev(() => document.querySelector('#toolMenu [data-ex="txt"]').click()); await win.waitForTimeout(1200);
let s = await saved(); const txt = s[0] && Buffer.from(s[0].data, 'base64').toString('utf8');
check('text file: name, title, each one with page, kind, author, marked words', s[0] && /審稿_註解摘要\.txt$/.test(s[0].name) && /審稿\.pdf/.test(txt) && /共 4 筆/.test(txt) && /第 1 頁/.test(txt) && /quick brown/.test(txt) && /請確認數字/.test(txt) && /回覆/.test(txt) && /Carol/.test(txt), {name:s[0] && s[0].name, txt});
await set('#anAuthor', 'Alice'); await settle();
await Ev(() => document.querySelector('#p-anns [data-an="export"]').click()); await win.waitForTimeout(300);
await Ev(() => document.querySelector('#toolMenu [data-ex="csv"]').click()); await win.waitForTimeout(1200);
s = await saved(); const csvB = s[1] && Buffer.from(s[1].data, 'base64'), csv = csvB && csvB.toString('utf8');
check('table: a BOM (Excel reads it as UTF-8), a header, only what the list shows (Alice: two)', csvB && csvB[0] === 0xEF && csvB[1] === 0xBB && /^\uFEFF頁碼,類型,作者,時間,標示的文字,內容/.test(csv) && csv.trim().split(/\r?\n/).length === 3 && /"已確認，沒問題"/.test(csv), csv);
await set('#anAuthor', ''); await settle();
const tabs0 = await Ev(() => document.querySelectorAll('#tabs .tab, .tabbar .tab').length);
await Ev(() => document.querySelector('#p-anns [data-an="export"]').click()); await win.waitForTimeout(300);
await Ev(() => document.querySelector('#toolMenu [data-ex="pdf"]').click());
await win.waitForFunction(() => /註解摘要/.test(window.__pdfapp.S.name || ''), null, {timeout:20000}); await win.waitForTimeout(1200);
if (process.env.SHOT) await win.screenshot({path:process.env.SHOT + '/ann-sum.png'});
const sum = await Ev(async () => { const S = window.__pdfapp.S; let t = ''; for (const pg of S.pages) t += (await pg.page.getTextContent()).items.map(x => x.str).join(''); return {name:S.name, n:S.pages.length, t, dirty:S.dirty}; });
check('summary PDF: every character in the font (no blank boxes)', !/\u0000/.test(sum.t), sum.t);
check('summary PDF: a new tab, not saved, with the annotations', /審稿_註解摘要\.pdf/.test(sum.name) && sum.dirty && /quick brown/.test(sum.t) && /請確認數字/.test(sum.t) && /修改這段文字/.test(sum.t) && /Carol/.test(sum.t), sum);

await app.evaluate(({app}) => app.exit(0)).catch(() => {});
console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
