// 尋找 over the end of a line (Chromium + stand-in): words broken over two or three lines are found and marked on each of them, Chinese,
// English (a space or a hyphen at the break), vertical text; not over things that only stand above each other (cells of a table,
// a paragraph's end and the next one, the column beside). 取代 changes all of such a match or none of it.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { openBrowser, ROOT } from './_browser.mjs';
const req = createRequire(path.join(ROOT, 'package.json')), { PDFDocument, StandardFonts, PDFName } = req('pdf-lib'), N = PDFName.of, fkm = req('@pdf-lib/fontkit');
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 600) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const TTF = fs.readFileSync(path.join(ROOT, 'app/fonts/NotoSansTC-Regular.ttf')), d = await PDFDocument.create(); d.registerFontkit(fkm.default || fkm);
const C = await d.embedFont(TTF, {subset:true}), H = await d.embedFont(StandardFonts.Helvetica), V = await d.embedFont(TTF, {subset:true, features:{vert:true}});
const lines = (p, x, y, l, f = C, size = 12, lead = 18) => l.forEach((t, k) => t && p.drawText(t, {x, y:y - k * lead, size, font:f}));
{ const p = d.addPage([500, 700]);
  lines(p, 60, 640, ['乙方應於驗收合格後三十日內向甲方請款，甲方應於收到發票後付', '清全部價金，逾期每日按未付金額千分之一計算遲延利息，但不可抗', '力所致者不在此限。', '本合約一式兩份，由甲乙雙方各執一份為憑。']);
  lines(p, 60, 520, ['The buyer shall issue a purchase', 'order to the supplier within ten work-', 'ing days, and the supplier shall accept', 'it by return.'], H, 12, 16);
  // a table: 是 over 否, 100 over 200, names of the same width over each other
  lines(p, 60, 420, ['合格', '是', '否'], C, 12, 24); lines(p, 160, 420, ['數量', '100', '200'], H.x || C, 12, 24); lines(p, 260, 420, ['廠商', '大同公司', '東元公司'], C, 12, 24);
  // two columns side by side
  lines(p, 60, 300, ['左欄第一行文字寫到這裡就會換', '行到第二行，然後就結束了。']); lines(p, 280, 300, ['右欄第一行也寫到這裡就會折', '返到第二行，也是結束了。']); }
{ const p = d.addPage([500, 700]); const t = ['直書的文字從右邊開始往下寫到底', '部之後換到左邊的下一行繼續寫。'];
  p.node.setFontDictionary(N('V1'), V.ref); const s = d.context.stream(t.map((l, k) => `BT /V1 14 Tf 1 0 0 1 ${400 - k * 22} 640 Tm ${V.encodeText(l)} Tj ET`).join('\n')); p.node.set(N('Contents'), d.context.register(s)); }
{ const p = d.addPage([300, 300]); lines(p, 40, 240, ['很窄的欄位裡面要寫', '的字一二三四五六七', '八九十就會跨過三行']); }
{ const p = d.addPage([300, 300]); lines(p, 40, 240, ['這一行的後面寫著保證']);   // (the next line stands inside a form object: it cannot be taken out)
  const form = d.context.register(d.context.stream(`BT /C1 12 Tf 1 0 0 1 40 222 Tm ${C.encodeText('金')} Tj ET`, {Type:'XObject', Subtype:'Form', BBox:[0, 0, 300, 300], Resources:{Font:{C1:C.ref}}})); p.node.setXObject(N('Fm1'), form); p.node.addContentStream(d.context.register(d.context.stream('q /Fm1 Do Q'))); }
await d.save(); d.context.lookup(V.ref).set(N('Encoding'), N('Identity-V'));
const file = path.join(fs.mkdtempSync('/tmp/find-across-'), 'a.pdf'); fs.writeFileSync(file, await d.save());
const { browser, page:pg } = await openBrowser(['C:\\docs\\a.pdf'], {pdf:file}); pg.on('pageerror', e => console.log('PAGEERR', e.message));
const Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms);
await Ev(() => { window.__pick = ['C:\\docs\\a.pdf']; window.__pdfapp.actions.open(); }); await pg.waitForFunction(() => window.__pdfapp.S.pages.length > 0); await W(600);
await pg.keyboard.press('Control+f'); await W(200); await pg.click('[data-fa="rep"]');
const find = async q => { await pg.fill('#findQ', q); await W(650); return Ev(() => ({n:window.__pdfapp.find().n, hits:window.__pdfapp.find().hits, label:document.querySelector('#findN').textContent, marks:[...document.querySelectorAll('.fhit')].map(f => { const p = f.closest('.ovl').getBoundingClientRect(), r = f.getBoundingClientRect(), k = window.__pdfapp.S.scale; return {x:(r.x - p.x) / k, y:(r.y - p.y) / k, w:r.width / k, h:r.height / k}; })})); };
const near = (a, b, e = 4) => Math.abs(a - b) < e;

{ const r = await find('付清'); check('中文詞在行尾斷開也找得到', r.n === 1 && /1／1/.test(r.label), r); check('…兩行都標出來：第一行的最後一個字、第二行的第一個字', r.marks.length === 2 && near(r.marks[0].x, 60 + 27 * 12, 14) && near(r.marks[0].w, 12) && near(r.marks[1].x, 60) && near(r.marks[1].w, 12) && r.marks[1].y > r.marks[0].y + 12, r.marks); }
{ const r = await find('三十日內向甲方請款，甲方應於收到發票後付清全部價金'); check('整句跨行也找得到', r.n === 1 && r.marks.length >= 2, r.n); }
{ await pg.click('[data-tab="find"]'); await W(200); await find('不可抗力'); const t = await Ev(() => { const e = document.querySelector('#fdList .fd-hit'); return e ? {t:e.textContent, b:e.querySelector('b').textContent} : null; }); check('搜尋清單列出前後文，標出整個詞', !!t && t.b === '不可抗力' && /但不可抗力所致者/.test(t.t), t); }
check('英文：斷在兩個字之間', (await find('purchase order')).n === 1); check('英文：連字號斷開的字', (await find('working days')).n === 1); check('英文：不分大小寫', (await find('SUPPLIER WITHIN TEN WORKING')).n === 1);
{ await pg.click('[data-fo="word"]'); check('全字相符：完整的字才算', (await find('purchase order')).n === 1 && (await find('chase order')).n === 0); await pg.click('[data-fo="word"]'); }
check('直書：換到左邊那一行', await (async () => { const r = await find('到底部之後'); return r.n === 1 && r.marks.length >= 2 && r.marks.some(m => near(m.x, 400 - 22 - 7, 6)); })());
{ const r = await find('寫的字一二三四五六七八九'); check('跨三行', r.n === 1 && r.marks.length >= 3, r); }
check('左右兩欄各自接到自己的下一行', (await find('就會換行到第二行')).n === 1 && (await find('就會折返到第二行')).n === 1 && (await find('就會換返')).n === 0);
check('表格上下兩格不會被當成一個詞', (await find('是否')).n === 0 && (await find('00200')).n === 0, [(await find('是否')).hits, (await find('00200')).hits]);
check('段落的結尾和下一段不會連起來', (await find('此限。本合約')).n === 0);
check('同一行裡面的照舊，不會重複算', (await find('甲方')).n === 2 && (await find('第二行')).n === 2, [(await find('甲方')).n]);

// 取代
const texts = async i => Ev(i => window.__pdfapp.lineTexts(i), i), undo = async () => { await Ev(() => { window.__pdfapp.actions.undo(); }); await W(700); };
const rep = async (q, r, b = 'all') => { await find(q); await pg.fill('#findR', r); await Ev(() => document.querySelectorAll('.toast').forEach(t => t.remove())); await pg.click(`[data-fa="${b}"]`); await W(1300); return {t:await texts(0), toast:await Ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent))}; };
const before = await texts(0);
{ const r = await rep('付清', '結清'); check('取代斷在行尾的詞：兩行都換好，其他字不動', r.t.some(t => t.endsWith('收到發票後結')) && r.t.some(t => t.startsWith('清全部價金')) && r.t.length === before.length, r.t.slice(0, 3)); check('…算一處', r.toast.some(t => /已取代 1 處/.test(t)), r.toast); await undo(); check('…復原', JSON.stringify(await texts(0)) === JSON.stringify(before)); }
{ const r = await rep('purchase order', 'work order', 'one'); check('英文：各換各的行', r.t.some(t => /issue a work$/.test(t.trim())) && r.t.some(t => /^order to the supplier/.test(t)), r.t.filter(t => /issue|supplier/.test(t))); await undo(); }
{ const r = await rep('purchase order', 'contract'); check('換成一個字：放在其中一行，另一行拿掉，不留半個', r.t.join('\n').match(/contract/g)?.length === 1 && !/purchase|order/.test(r.t.join('\n')), r.t.filter(t => /issue|supplier/.test(t))); await undo(); }
{ const r = await rep('甲方', '業主'); check('同時有同一行的和跨行的：只換符合的', r.t.join('').split('業主').length === 3, r.toast); await undo(); }
{ const b = await texts(3), v = await Ev(() => window.__pdfapp.S.undo.length), r = await rep('保證金', ''); check('有一行不能刪（在表單物件裡）：整個都不換，不會只換一半，並且說明', JSON.stringify(await texts(3)) === JSON.stringify(b) && b.some(t => t.endsWith('保證')) && await Ev(() => window.__pdfapp.S.undo.length) === v && r.toast.some(t => /無法取代/.test(t)), [b, r.toast]); }
console.log(failed ? `\n${failed} 項沒有通過` : '\n全部通過'); await browser.close();
