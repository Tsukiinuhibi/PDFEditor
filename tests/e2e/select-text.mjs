// 選取 over text (Chromium + stand-in): a drag that starts on a character selects text (Chinese, English, vertical, a turned page, a
// column), Ctrl+C copies it, a small bar copies or marks it; from an empty place the drag still boxes objects.
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { openBrowser, ROOT } from './_browser.mjs';
const req = createRequire(path.join(ROOT, 'package.json')), { PDFDocument, StandardFonts, PDFName, degrees } = req('pdf-lib'), N = PDFName.of, fkm = req('@pdf-lib/fontkit');
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const TTF = fs.readFileSync(path.join(ROOT, 'app/fonts/NotoSansTC-Regular.ttf')), d = await PDFDocument.create(); d.registerFontkit(fkm.default || fkm);
const C = await d.embedFont(TTF, {subset:true}), H = await d.embedFont(StandardFonts.Helvetica), V = await d.embedFont(TTF, {subset:true, features:{vert:true}});
const lines = (p, x, y, l, f = C, size = 12, lead = 20) => l.forEach((t, k) => p.drawText(t, {x, y:y - k * lead, size, font:f}));
{ const p = d.addPage([500, 500]); lines(p, 60, 440, ['乙方應於驗收合格後三十日內向甲方請款', '甲方應於收到發票後付清全部價金', '逾期每日計算遲延利息']); lines(p, 60, 340, ['The buyer will issue a purchase', 'order to the supplier.'], H, 14, 20);
  lines(p, 60, 260, ['左欄第一行', '左欄第二行', '左欄第三行']); lines(p, 260, 260, ['右欄第一行', '右欄第二行', '右欄第三行']); p.drawText('項目', {x:60, y:160, size:12, font:C}); p.drawText('金額', {x:200, y:160, size:12, font:C}); }
{ const p = d.addPage([500, 500]); p.node.setFontDictionary(N('V1'), V.ref); p.node.set(N('Contents'), d.context.register(d.context.stream(['直書的文字往下寫', '第二行在左邊'].map((l, k) => `BT /V1 16 Tf 1 0 0 1 ${400 - k * 26} 440 Tm ${V.encodeText(l)} Tj ET`).join('\n')))); }
{ const p = d.addPage([500, 500]); lines(p, 60, 440, ['轉了方向的頁面', '第二行文字']); p.setRotation(degrees(90)); }
await d.save(); d.context.lookup(V.ref).set(N('Encoding'), N('Identity-V'));
const file = path.join(fs.mkdtempSync('/tmp/select-text-'), 'a.pdf'); fs.writeFileSync(file, await d.save());
const { browser, page:pg } = await openBrowser(['C:\\docs\\a.pdf'], {pdf:file}); pg.on('pageerror', e => console.log('PAGEERR', e.message));
const Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms);
await Ev(() => { window.__clip = []; navigator.clipboard.writeText = async t => { window.__clip.push(t); }; window.__pick = ['C:\\docs\\a.pdf']; window.__pdfapp.actions.open(); }); await pg.waitForFunction(() => window.__pdfapp.S.pages.length > 0); await W(900);
await Ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
// a point of page i in page view units → on the screen
const at = async (i, x, y) => { const p = await Ev(([i, x, y]) => { const a = window.__pdfapp, el = a.S.els[i], v = document.querySelector('#viewer'), r0 = el.getBoundingClientRect(), vr = v.getBoundingClientRect(); const y0 = r0.top + y * a.S.scale; if (y0 < vr.top + 60 || y0 > vr.bottom - 60) v.scrollTop += y0 - vr.top - 200; const r = el.getBoundingClientRect(); return [r.left + x * a.S.scale, r.top + y * a.S.scale]; }, [i, x, y]); await W(60); return p; };
const drag = async (i, a, b, {shift = false} = {}) => { await at(i, ...a); const p = await at(i, ...a), q = await at(i, ...b); await pg.mouse.move(...p); await W(250); if (shift) await pg.keyboard.down('Shift'); await pg.mouse.down(); await pg.mouse.move((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, {steps:4}); await pg.mouse.move(...q, {steps:4}); await W(150); await pg.mouse.up(); if (shift) await pg.keyboard.up('Shift'); await W(250); };
const sel = i => Ev(i => { const a = window.__pdfapp, el = a.S.els[i], r0 = el.getBoundingClientRect(); return [...el.querySelectorAll('.tsel')].map(d => { const r = d.getBoundingClientRect(), k = a.S.scale; return {x:Math.round((r.x - r0.x) / k), y:Math.round((r.y - r0.y) / k), w:Math.round(r.width / k), h:Math.round(r.height / k)}; }); }, i);
const copy = async () => { await Ev(() => { window.__clip = []; document.querySelectorAll('.toast').forEach(t => t.remove()); }); await pg.keyboard.press('Control+c'); await W(250); return Ev(() => ({t:window.__clip.join('|'), toast:[...document.querySelectorAll('.toast')].map(t => t.textContent).join('|')})); };
const near = (a, b, e = 3) => Math.abs(a - b) <= e, anns = i => Ev(i => window.__pdfapp.annots(i).then(l => l.map(a => ({s:a.subtype, x:Math.round(a.x), y:Math.round(a.y), w:Math.round(a.w), h:Math.round(a.h)}))), i).catch(() => null);

{ await drag(0, [60 + 12 * 4 + 2, 56], [60 + 12 * 9 - 2, 56]); const s = await sel(0), c = await copy();
  check('在文字上拖曳：選到拖過的那幾個字', s.length === 1 && near(s[0].x, 108) && near(s[0].w, 60), s); check('Ctrl+C 複製的是選取的文字，不是頁面', c.t === '驗收合格後' && /已複製 5 個字/.test(c.toast), c); }
{ await drag(0, [60 + 12 * 14 + 2, 56], [60 + 12 * 4 - 2, 76]); const s = await sel(0), c = await copy(); check('跨兩行：每一行都標出來，複製時換行', s.length === 2 && c.t === '甲方請款\n甲方應於', [s, c.t]); }
{ await drag(0, [60 + 12 * 9 - 2, 56], [60 + 12 * 4 + 2, 56]); check('從右往左拖也一樣', (await copy()).t === '驗收合格後'); }
{ const w = t => H.widthOfTextAtSize(t, 14), a = 60 + w('The '), b = 60 + w('The buyer will'); await drag(0, [a + 1, 156], [b + .5, 156]); const s = await sel(0), c = await copy(); check('英文字寬不一樣，也選得準', c.t === 'buyer will' && near(s[0].x, a, 2) && near(s[0].w, b - a, 3), [c.t, s, a, b - a]); }
{ await drag(0, [62, 236], [60 + 58, 276]); const c = await copy(); check('分欄：只選到這一欄', c.t === '左欄第一行\n左欄第二行\n左欄第三行', c.t); }
{ await drag(0, [62, 336], [222, 336]); const c = await copy(); check('同一列隔開的字：中間加一個空格', c.t === '項目 金額', c.t); }
// 小工具列
{ await drag(0, [62, 56], [60 + 12 * 4 - 2, 56]); const b = await Ev(() => { const x = document.querySelector('.tsbar'); return x ? {t:[...x.querySelectorAll('button')].map(b => b.textContent.trim()), r:x.getBoundingClientRect().toJSON()} : null; }); check('旁邊出現小工具列：複製、高亮、底線、刪除線、留言', !!b && b.t.join() === '複製,高亮,底線,刪除線,留言', b);
  await Ev(() => { window.__clip = []; }); await pg.click('.tsbar button >> nth=0'); await W(200); check('…按「複製」', (await Ev(() => window.__clip.join())) === '乙方應於');
  await drag(0, [62, 56], [60 + 12 * 4 - 2, 76]); const u = await Ev(() => window.__pdfapp.S.undo.length); await pg.click('.tsbar button >> nth=1'); await W(900); const r = await Ev(async () => { const p = await window.__pdfapp.S.pdf.getPage(1), a = await p.getAnnotations(); return a.map(x => ({s:x.subtype, q:(x.quadPoints || []).length, r:x.rect.map(Math.round)})); });
  check('…按「高亮」：兩行都畫上螢光', r.length === 1 && r[0].s === 'Highlight' && r[0].q >= 2 && near(r[0].r[0], 58, 4) && (await Ev(() => window.__pdfapp.S.undo.length)) === u + 1, r); check('…選取就取消', (await sel(0)).length === 0 && await Ev(() => !document.querySelector('.tsbar'))); await Ev(() => { window.__pdfapp.actions.undo(); }); await W(800); }
{ await drag(0, [62, 56], [60 + 12 * 4 - 2, 56]); const far = await at(0, 420, 420), back = await at(0, 80, 56); await pg.mouse.move(...far, {steps:3}); await W(150); const gone = await Ev(() => !document.querySelector('.tsbar')), kept = (await sel(0)).length === 1; await pg.mouse.move(...back, {steps:3}); await W(150);
  check('滑鼠移遠：小工具列收起來，選取還在；移回選取的文字又出現', gone && kept && await Ev(() => !!document.querySelector('.tsbar')), [gone, kept]); }
// 取消選取
{ const p = await at(0, 420, 420); await drag(0, [62, 56], [120, 56]); check('（有選取）', (await sel(0)).length === 1); await pg.mouse.click(...p); await W(200); check('點空白處：取消選取', (await sel(0)).length === 0); const c = await copy(); check('…這時 Ctrl+C 照舊是複製頁面', /^（PDF 工作台：已複製第 1 頁/.test(c.t) && /頁/.test(c.toast), c);
  await drag(0, [62, 56], [120, 56]); await pg.keyboard.press('Escape'); await W(150); check('按 Esc：取消選取', (await sel(0)).length === 0 && await Ev(() => window.__pdfapp.S.tool) === 'select');
  await drag(0, [62, 56], [120, 56]); await Ev(() => document.querySelector('[data-tool="hand"]').click()); await W(200); check('換工具：取消選取', (await sel(0)).length === 0); await Ev(() => window.__pdfapp.setTool ? window.__pdfapp.setTool('select') : document.querySelector('[data-tool="select"]').click()); await W(200); }
{ const p = await at(0, 60 + H.widthOfTextAtSize('The buyer will is', 14), 156); await pg.mouse.dblclick(...p); await W(300); const c = await copy(); check('點兩下選一個英文字', c.t === 'issue', c.t); const q = await at(0, 60 + 12 * 4 + 5, 56); await pg.mouse.dblclick(...q); await W(300); const e = await copy(); check('點兩下選一個中文詞', e.t === '驗收', e.t); }
{ const c0 = await at(0, 100, 56); await pg.mouse.move(...c0); await W(350); const on = await Ev(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, c0), c1 = await at(0, 420, 420); await pg.mouse.move(...c1); await W(250); const off = await Ev(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)).cursor, c1); check('滑鼠移到文字上變成選字的游標', on === 'text' && off !== 'text', [on, off]); }
// 直書、轉向的頁面
{ await drag(1, [400, 62 + 16 * 0], [400, 60 + 16 * 5 - 3]); const s = await sel(1), c = await copy(); check('直書：往下拖', c.t === '直書的文字' && s.length === 1 && near(s[0].h, 80, 4) && near(s[0].x, 392, 3), [c.t, s]); }
{ await pg.keyboard.press('Escape'); await drag(1, [400, 60 + 16 * 6 + 2], [374, 60 + 16 * 3 - 2]); const c = await copy(); check('直書：接到左邊那一行', c.t === '下寫\n第二行', [c.t, await sel(1)]); }
{ const c = await drag(2, [436, 62], [436, 60 + 12 * 4 - 2]).then(copy); check('旋轉過的頁面', c.t === '轉了方向', [c.t, await sel(2)]); }
// 物件
{ await Ev(async () => { const a = window.__pdfapp; await a.mutate('加方塊', doc => { const p = doc.getPage(0); const L = window.PDFLib, ap = doc.context.register(doc.context.stream('1 0 0 RG 2 w 1 1 58 38 re S', {Type:'XObject', Subtype:'Form', BBox:[0, 0, 60, 40]})); p.node.addAnnot(doc.context.register(doc.context.obj({Type:'Annot', Subtype:'Square', Rect:[380, 60, 440, 100], C:[1, 0, 0], F:4, AP:{N:ap}}))); }); }); await W(900);
  await drag(0, [360, 385], [470, 460]); const a = await Ev(() => document.querySelectorAll('.asel').length); check('從空白處拖曳：照舊框選物件', a > 0 && (await sel(0)).length === 0, a); await pg.keyboard.press('Escape'); await W(200);
  await drag(0, [240, 236], [470, 460], {shift:true}); check('從空白處按 Shift 拖曳：照舊框選', (await Ev(() => document.querySelectorAll('.asel').length)) > 0); await pg.keyboard.press('Escape'); await W(200);
  await drag(0, [270, 236], [470, 460], {shift:true}); check('從文字上按 Shift 拖曳：也是框選物件', (await Ev(() => document.querySelectorAll('.asel').length)) > 0 && (await sel(0)).length === 0); await pg.keyboard.press('Escape'); await W(200); }
{ await drag(0, [62, 56], [120, 56]); const p = await at(0, 410, 420), n = await Ev(() => window.__pdfapp.S.pages.length); await Ev(() => { window.__clip = []; document.querySelectorAll('.toast').forEach(t => t.remove()); }); await pg.keyboard.press('Control+x'); await W(400);
  check('選了字按 Ctrl+X：複製文字並說明，不會剪掉整頁', (await Ev(() => window.__clip.join())) === '乙方應於驗' && (await Ev(() => window.__pdfapp.S.pages.length)) === n && /不會被剪掉/.test(await Ev(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join())));
  await pg.mouse.click(...p); await W(400); check('點到物件：選物件，不再是選字', (await Ev(() => document.querySelectorAll('.asel').length)) > 0 && (await sel(0)).length === 0); await pg.keyboard.press('Escape'); await W(200); }
// 右鍵
{ await drag(0, [62, 56], [120, 56]); const p = await at(0, 90, 56); await pg.mouse.click(...p, {button:'right'}); await W(350); const m = await Ev(() => { const c = document.querySelector('#ctx'); return c.style.display === 'block' ? c.innerText.replace(/\s+/g, ' ') : ''; }); check('在選取的文字上按右鍵：選單有複製、高亮、底線、刪除線', /複製文字/.test(m) && /高亮/.test(m) && /底線/.test(m) && /刪除線/.test(m), m);
  await Ev(() => { window.__clip = []; [...document.querySelectorAll('#ctx button')].find(b => /複製/.test(b.textContent)).click(); }); await W(250); check('…按複製文字', (await Ev(() => window.__clip.join())) === '乙方應於驗', await Ev(() => window.__clip)); }
{ await drag(0, [62, 56], [120, 56]); const n = (await sel(0)).length; await pg.keyboard.press('Control+='); await W(900); const s = await sel(0); check('放大之後選取還在，位置跟著', n === 1 && s.length === 1 && near(s[0].x, 60) && near(s[0].w, 60), s); }
console.log(failed ? `\n${failed} 項沒有通過` : '\n全部通過'); await browser.close();
