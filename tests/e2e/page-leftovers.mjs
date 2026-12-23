// 刪頁、剪下、擷取、分割、插入、貼上、合併: nothing of a page that was deleted or not chosen stays in the file, however it was
// pointed at (bookmarks, links, named destinations, form fields, the structure tree, shared resources); bookmarks and links to
// deleted pages go with them and come back with 復原; links between the pages taken along still work. In Chromium (_browser.mjs).
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import zlib from 'zlib';
import { openBrowser, ROOT } from './_browser.mjs';
const req = createRequire(path.join(ROOT, 'package.json')), { PDFDocument, StandardFonts, PDFName, PDFString, PDFHexString, PDFDict, PDFArray, PDFRef } = req('pdf-lib'), N = PDFName.of;
const pdfjs = await import(path.join(ROOT, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs'));
let bad = 0; const check = (name, ok, got) => { console.log((ok ? '✔' : '✖') + ' ' + name + (ok ? '' : '  → ' + JSON.stringify(got))); if (!ok) bad++; };
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leftovers-'));

// four pages, each with words of its own, tied together in every way a PDF has
async function make({tag = '', orphan = false} = {}){
  const d = await PDFDocument.create(), ctx = d.context, H = await d.embedFont(StandardFonts.Helvetica), pages = [];
  const png = n => { const w = 8, raw = Buffer.alloc(w * (w * 3 + 1)); for (let y = 0; y < w; y++) for (let x = 0; x < w * 3; x++) raw[y * (w * 3 + 1) + 1 + x] = (n * 53 + x * y) & 255; return raw; };
  for (let k = 1; k <= 4; k++) { const p = d.addPage([400, 500]); pages.push(p); p.drawText(`${tag}WORDS-P${k}`, {x:40, y:440, size:20, font:H}); }
  const pics = [1, 2, 3, 4].map(k => ctx.register(ctx.flateStream(png(k).filter((_, i) => i % 25), {Type:'XObject', Subtype:'Image', Width:8, Height:8, ColorSpace:'DeviceRGB', BitsPerComponent:8, PicOf:k})));
  const xo = ctx.register(ctx.obj(Object.fromEntries(pics.map((r, k) => ['Pic' + (k + 1), r]))));   // (one list of pictures shared by every page, as some programs write it)
  pages.forEach((p, k) => { p.node.Resources().set(N('XObject'), xo); p.pushOperators(...[]); const add = ctx.register(ctx.stream(`q 60 0 0 60 40 200 cm /Pic${k + 1} Do Q`)); p.node.normalizedEntries().Contents.push(add); });
  const an = (k, o) => { const r = ctx.register(ctx.obj({Type:'Annot', P:pages[k].ref, F:4, Border:[0, 0, 0], ...o})), l = pages[k].node.lookup(N('Annots')); if (l) l.push(r); else pages[k].node.set(N('Annots'), ctx.obj([r])); return r; };
  an(0, {Subtype:'Link', Rect:[40, 400, 140, 420], A:{S:'URI', URI:PDFString.of('https://example.com/')}});
  an(0, {Subtype:'Link', Rect:[40, 370, 140, 390], Dest:[pages[2].ref, 'XYZ', 0, 400, 0]});
  an(0, {Subtype:'Link', Rect:[40, 340, 140, 360], A:{S:'GoTo', D:PDFString.of('to-p2')}});
  an(0, {Subtype:'Link', Rect:[40, 310, 140, 330], Dest:[pages[3].ref, 'Fit']});
  an(0, {Subtype:'Link', Rect:[40, 280, 140, 300], Dest:PDFString.of('to-p4')});
  an(1, {Subtype:'Highlight', Rect:[40, 400, 140, 420], QuadPoints:[40, 420, 140, 420, 40, 400, 140, 400], C:[1, .9, .2], Contents:PDFHexString.fromText(tag + 'NOTE-P2')});
  // form fields: one on page 3 only, one with a box on page 1 and one on page 3
  const form = d.getForm(), t3 = form.createTextField('only3'); t3.setText(tag + 'FIELD-P3'); t3.addToPage(pages[2], {x:40, y:300, width:150, height:24});
  const both = form.createTextField('both'); both.setText('SHARED'); both.addToPage(pages[0], {x:200, y:300, width:120, height:24}); both.addToPage(pages[2], {x:200, y:300, width:120, height:24}); form.updateFieldAppearances(H);
  // named destinations, bookmarks (a chapter on page 2 with a section on page 2 and one on page 4), the opening view
  d.catalog.set(N('Names'), ctx.obj({Dests:{Names:[PDFString.of('to-p2'), [pages[1].ref, 'Fit'], PDFString.of('to-p4'), [pages[3].ref, 'Fit']]}}));
  const root = ctx.nextRef(), T = t => PDFHexString.fromText(t), item = o => ctx.register(ctx.obj(o));
  const s1 = item({Title:T('2.1'), Dest:[pages[1].ref, 'Fit']}), s2 = item({Title:T('2.2'), Dest:[pages[3].ref, 'Fit']});
  const top = [item({Title:T('第1章'), Dest:[pages[0].ref, 'Fit']}), item({Title:T('第2章'), Dest:PDFString.of('to-p2'), First:s1, Last:s2, Count:2}), item({Title:T('第3章'), A:{S:'GoTo', D:[pages[2].ref, 'Fit']}}), item({Title:T('第4章'), Dest:[pages[3].ref, 'Fit']})];
  const D = r => ctx.lookup(r); D(s1).set(N('Next'), s2); D(s2).set(N('Prev'), s1); [s1, s2].forEach(r => D(r).set(N('Parent'), top[1]));
  top.forEach((r, k) => { D(r).set(N('Parent'), root); if (k) D(r).set(N('Prev'), top[k - 1]); if (k < 3) D(r).set(N('Next'), top[k + 1]); });
  ctx.assign(root, ctx.obj({Type:'Outlines', First:top[0], Last:top[3], Count:6})); d.catalog.set(N('Outlines'), root);
  d.catalog.set(N('OpenAction'), ctx.obj([pages[1].ref, 'Fit']));
  // the structure tree, with the pages' words again as replacement text
  const st = ctx.nextRef(), el = pages.map((p, k) => ctx.register(ctx.obj({Type:'StructElem', S:'P', P:st, Pg:p.ref, K:0, ActualText:PDFString.of(`${tag}ALT-P${k + 1}`)})));
  ctx.assign(st, ctx.obj({Type:'StructTreeRoot', K:el, ParentTree:{Nums:el.flatMap((r, k) => [k, [r]])}})); pages.forEach((p, k) => p.node.set(N('StructParents'), ctx.obj(k))); d.catalog.set(N('StructTreeRoot'), st);
  if (orphan) d.removePage(1);   // (as versions up to 4.37.11 deleted a page: only taken out of the list)
  const f = path.join(dir, `${tag || 'main'}${orphan ? '-old' : ''}.pdf`); fs.writeFileSync(f, await d.save()); return f;
}
// what a file holds: every page's words found anywhere in it, how many page objects, how many pages, which pictures
async function look(bytes){
  const d = await PDFDocument.load(bytes, {ignoreEncryption:true, updateMetadata:false}), hit = new Set(), pics = new Set(); let objs = 0;
  for (const [, o] of d.context.enumerateIndirectObjects()) {
    let s = ''; if (o.contents) { s = Buffer.from(o.contents); try { s = zlib.inflateSync(s); } catch (_) {} s = s.toString('latin1') + String(o.dict); const n = o.dict.get(N('PicOf')); if (n) pics.add(+String(n)); }
    else { s = String(o); if (/\/Type \/Page\b(?!s)/.test(s)) objs++; }
    s += ' ' + (s.match(/<([0-9A-Fa-f]{4,})>/g) || []).map(h => Buffer.from(h.slice(1, -1), 'hex').toString('latin1').replace(/\0/g, '')).join(' ');
    for (const m of s.match(/[A-Z]*(?:WORDS|NOTE|FIELD|ALT)-P\d/g) || []) hit.add(m);
  }
  return {words:[...hit].sort(), objs, pages:d.getPageCount(), pics:[...pics].sort()};
}
// what a reader sees: words, links (→ page), fields, bookmarks (→ page)
async function read(bytes){
  const d = await pdfjs.getDocument({data:new Uint8Array(bytes), verbosity:0}).promise, to = async x => { try { if (typeof x === 'string') x = await d.getDestination(x); return x ? 1 + await d.getPageIndex(x[0]) : null; } catch (_) { return 'x'; } }, pages = [];
  for (let k = 1; k <= d.numPages; k++) { const p = await d.getPage(k), links = [], fields = []; for (const a of await p.getAnnotations()) { if (a.subtype === 'Link') links.push(a.url || '→' + await to(a.dest)); if (a.subtype === 'Widget') fields.push(a.fieldName + '=' + a.fieldValue); }
    pages.push({text:(await p.getTextContent()).items.map(t => t.str).join('').trim(), links, fields}); }
  const walk = async l => { const o = []; for (const x of l || []) { const k = await walk(x.items); o.push(x.title + '→' + await to(x.dest) + (k.length ? `(${k.join(' ')})` : '')); } return o; };
  const r = {pages, marks:(await walk(await d.getOutline())).join(' '), fields:Object.keys(await d.getFieldObjects() || {}).sort().join()}; await d.destroy(); return r;
}
const main = await make(), other = await make({tag:'OTHER'}), old = await make({orphan:true}), FILES = {'C:\\docs\\main.pdf':main, 'C:\\docs\\other.pdf':other, 'C:\\docs\\old.pdf':old};
const o = await openBrowser(Object.keys(FILES), {pdf:main}); if (!o) process.exit(0);
const pg = o.page, Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms); pg.setDefaultTimeout(8000);
await pg.exposeFunction('__file', p => fs.readFileSync(FILES[p]).toString('base64'));
await Ev(() => { window.desktop.readFile = async p => ({name:p.split('\\').pop(), path:p, data:Uint8Array.from(atob(await window.__file(p)), c => c.charCodeAt(0))}); });
const grab = async e => { const s = await Ev(e => { const b = e === 'S' ? window.__pdfapp.S.bytes : window.__saved && window.__saved.data; if (!b) return null; let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }, e); return s && Buffer.from(s, 'base64'); };
const act = async a => { await Ev(a => { window.__pdfapp.actions[a](); }, a); await W(400); };
const open = async f => { const n = await Ev(() => document.querySelectorAll('.dtab').length); await Ev(f => { window.__pick = [f]; window.__pdfapp.actions.open(); }, f); await pg.waitForFunction(n => document.querySelectorAll('.dtab').length > n && window.__pdfapp.S.pages.length > 0, n); await W(600); };
const save = async () => { await Ev(() => { window.__saved = null; window.__pdfapp.actions.saveAsNew(); }); await pg.waitForFunction(() => window.__saved); return grab('saved'); };
const changed = async f => { const v = await Ev(() => window.__pdfapp.S.version); await f(); await pg.waitForFunction(v => window.__pdfapp.S.version !== v, v); await W(300); };
const choose = async l => { await Ev(l => { window.__pdfapp.S.thumbSel = new Set(l); window.__pdfapp.S.current = l[0]; }, l); };
const pri = () => pg.click('#modal .mf .pri'), toasts = () => Ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));

// ---- 刪除頁面 ----
await open('C:\\docs\\main.pdf');
const was = await grab('S'), seen0 = await read(was);
check('(the file to start from: every page\'s words, bookmarks, links and fields)', (await look(was)).words.length === 10 && seen0.marks === '第1章→1 第2章→2(2.1→2 2.2→4) 第3章→3 第4章→4', {words:(await look(was)).words, marks:seen0.marks});
await choose([1, 2]); await act('delPage'); await changed(pri);
const said = await toasts(), saved = await save(), k = await look(saved), r = await read(saved);
check('刪掉第 2、3 頁再另存：檔案裡找不到那兩頁的文字、註解、欄位和替代文字', !k.words.some(w => /P[23]$/.test(w)) && k.words.filter(w => /P[14]$/.test(w)).length === 4, k);
check('刪頁後檔案裡只剩看得到的 2 頁', k.objs === 2 && k.pages === 2, k);
check('刪頁後，共用圖片清單裡只有那兩頁用到的圖片也不在了', k.pics.join() === '1,4', k.pics);
check('指向刪除頁的書籤一起移除；還有子書籤的章節留著，改到第一個還在的子書籤', r.marks === '第1章→1 第2章→2(2.2→2) 第4章→2', r.marks);
check('指向刪除頁的連結一起移除，其他連結都還能用', r.pages[0].links.join() === 'https://example.com/,→2,→2', r.pages[0].links);
check('只在刪除頁上的表單欄位移除；第 1 頁也有的欄位留著', r.fields === 'both' && r.pages[0].fields.join() === 'both=SHARED', [r.fields, r.pages[0].fields]);
check('訊息說明一併移除了幾個書籤和連結', /已刪除 2 頁.*2 個書籤.*2 個連結/.test(said), said);
await pg.click('[data-tab="marks"]'); await W(400);
check('書籤面板裡沒有點了去不了的書籤', !/2\.1|第3章/.test(await Ev(() => document.querySelector('#p-marks').innerText)), await Ev(() => document.querySelector('#p-marks').innerText));
await changed(() => act('undo'));
check('復原一次：書籤、連結、欄位和頁面都完全回來', (await grab('S')).equals(was), JSON.stringify((await read(await grab('S'))).marks));

// ---- 剪下與貼上 ----
await choose([1]); await changed(() => act('cutPages'));
check('剪下第 2 頁：文件裡沒有第 2 頁的內容', !(await look(await grab('S'))).words.some(w => /P2$/.test(w)), await look(await grab('S')));
await changed(() => act('undo'));
await choose([0]); await act('copyPages'); await W(600); await open('C:\\docs\\other.pdf'); await choose([3]); await changed(() => act('pastePages'));
{ const b = await grab('S'), k = await look(b), r = await read(b);
  check('複製第 1 頁貼到另一份文件：只多第 1 頁，沒有夾帶第 2～4 頁', k.objs === 5 && k.words.filter(w => !w.startsWith('OTHER')).join() === 'WORDS-P1', k);
  check('貼上的頁面：網址連結還在，連到沒複製的頁面的連結拿掉', r.pages[4].links.join() === 'https://example.com/', r.pages[4]); }

// ---- 擷取與分割 ----
await pg.click('.dtab >> nth=0'); await W(500);
const extract = async range => { await act('extractPages'); await pg.locator('#modal [name=range]').fill(range); const n = await Ev(() => document.querySelectorAll('.dtab').length); await pri(); await pg.waitForFunction(n => document.querySelectorAll('.dtab').length > n, n); await W(700); const b = await grab('S'); await pg.click('.dtab >> nth=0'); await W(400); return b; };
{ const k = await look(await extract('1')); check('只擷取第 1 頁：新檔案裡只有第 1 頁的內容和圖片', k.objs === 1 && k.words.join() === 'WORDS-P1' && k.pics.join() === '1', k); }
{ const b = await extract('1,4'), k = await look(b), r = await read(b);
  check('擷取第 1、4 頁：沒有別頁的內容', k.objs === 2 && k.words.join() === 'WORDS-P1,WORDS-P4', k);
  check('擷取第 1、4 頁：這兩頁之間的連結還能用', r.pages[0].links.join() === 'https://example.com/,→2,→2', r.pages[0].links); }
await Ev(() => { window.__out = []; window.desktop.exportImages = {defaultDir:async () => 'C:\\out', chooseDir:async () => 'C:\\out', plan:async (d, s, names) => ({files:names.map(name => ({name}))}), write:async (d, s, name, data) => { let t = ''; const b = new Uint8Array(data); for (let i = 0; i < b.length; i += 0x8000) t += String.fromCharCode(...b.subarray(i, i + 0x8000)); window.__out.push(btoa(t)); }}; });
await act('splitPdf'); await pg.check('#spEach'); await pri(); await pg.waitForFunction(() => window.__out.length === 4); await W(300);
{ const l = []; for (const b of await Ev(() => window.__out)) l.push(await look(Buffer.from(b, 'base64')));
  check('分割成每頁一檔：每個檔案只有自己那一頁', l.every((k, n) => k.objs === 1 && k.words.filter(w => !/FIELD|NOTE/.test(w)).join() === `WORDS-P${n + 1}` && !k.words.some(w => !w.endsWith('P' + (n + 1))) && k.pics.join() === String(n + 1)), l); }

// ---- 插入與合併 ----
await Ev(() => { window.__pdfapp.S.current = 0; });
await pg.setInputFiles('#fInsert', {name:'other.pdf', mimeType:'application/pdf', buffer:fs.readFileSync(other)}); await pg.waitForSelector('#mask.show'); await W(700);
await Ev(() => { const p = document.querySelector('#modal'), none = [...p.querySelectorAll('button')].find(b => /全不選|清除|取消全選/.test(b.textContent)); if (none) none.click(); }); await W(200);
await pg.locator('#modal [data-i="0"], #modal .pk[data-k="0"], #modal .pp-it').first().click(); await W(200); await changed(pri);
{ const k = await look(await grab('S')); check('從另一份 PDF 只插入第 1 頁：沒有夾帶那份的其他頁', k.objs === 5 && k.words.filter(w => w.startsWith('OTHER')).join() === 'OTHERWORDS-P1', k); }
await changed(() => act('undo'));
{ const n = await Ev(() => document.querySelectorAll('.dtab').length); await act('mergePdf'); await Ev(() => document.querySelectorAll('#modal .mg-list input').forEach((c, k) => { if (c.checked !== k < 1) c.click(); })); await W(100);
  await Ev(() => { const l = [...document.querySelectorAll('#modal .mg-list input')], k = [...document.querySelectorAll('#modal .mg-list .rf-row')].findIndex(r => /_擷取/.test(r.textContent)); l[k].click(); }); await pri(); await pg.waitForFunction(n => document.querySelectorAll('.dtab').length > n, n); await W(700);
  const b = await grab('S'), k = await look(b), r = await read(b);
  check('合併：每一頁只存一次，頁面之間的連結還能用', k.objs === k.pages && r.pages[0].links.join() === 'https://example.com/,→3,→2,→4,→4', {k, links:r.pages[0].links}); }

// ---- 以前的版本刪過頁的檔案 ----
await open('C:\\docs\\old.pdf');
{ const b0 = await grab('S'), k0 = await look(b0), m0 = (await read(b0)).marks, b = await save(), k = await look(b), r = await read(b);
  check('(舊版刪過第 2 頁的檔案，內容還留在裡面)', k0.objs === 4 && k0.words.includes('WORDS-P2'), k0);
  check('舊版刪過頁的檔案再另存一次：留在裡面的內容清掉，書籤和看得到的頁面不變', k.objs === 3 && !k.words.some(w => /P2$/.test(w)) && r.marks === m0 && r.pages.map(p => p.text).join() === 'WORDS-P1,WORDS-P3,WORDS-P4', {k, marks:[m0, r.marks]}); }
await o.browser.close(); fs.rmSync(dir, {recursive:true, force:true});
console.log(bad ? `\n${bad} 項沒過` : '\n全部通過'); process.exit(bad ? 1 : 0);
