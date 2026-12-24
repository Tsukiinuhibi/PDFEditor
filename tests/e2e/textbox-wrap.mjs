// Long text in a text box, or 修改原文 made longer, wraps at the edge of the page: in the editor and in what is saved, the same
// lines; opened again it is one paragraph. A line ended with Enter stays one.
import { start, makePdf, lib, check, done } from './_files.mjs';
const { PDFDocument, PDFName, PDFDict, PDFArray, PDFHexString, PDFString } = lib, N = k => PDFName.of(k);
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(4000);
const ZH = '本公司同意於民國一百一十五年一月一日起，依照雙方簽訂的合約內容提供保養服務，每月到府檢查一次，並於檢查完成後三日內提出書面報告；如有緊急狀況，應於接到通知後四小時內派員到場處理。';
await o.open('通知.pdf', await makePdf([[['原本的一行字', 60, 400, 14], ['下一行', 60, 700, 14]], [['第二頁', 60, 100, 14]]]));
const xy = async (i, x, y) => { const p = await o.at(i, x, y); return [p.x ?? p[0], p.y ?? p[1]]; };
const box = async (x, y, t, {keys = false, i = 0} = {}) => { await o.tool('textbox'); await pg.mouse.click(...await xy(i, x, y)); await W(250); for (const [k, s] of t.split('\n').entries()) { if (k) await pg.keyboard.press('Enter'); if (keys) await pg.keyboard.type(s); else await pg.keyboard.insertText(s); } await W(150); };
// the lines the editor shows: how many, and the first one's words
const seen = () => Ev(() => { const el = document.querySelector('.tbed'); if (!el) return null; const out = []; let last = null; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) for (let k = 0; k < n.data.length; k++) { const r = document.createRange(); r.setStart(n, k); r.setEnd(n, k + 1); const q = r.getClientRects()[0]; if (!q) continue; if (last && q.left <= last.left && q.top > last.top + 2) out.push(''); if (!out.length) out.push(''); out[out.length - 1] += n.data[k]; last = q; }
  const p = document.querySelector('.page').getBoundingClientRect(), b = el.getBoundingClientRect(); return {lines:out.map(s => s.trimEnd()), over:Math.round(b.right - p.right)}; });
const put = async () => { await o.change(() => pg.keyboard.press('Escape')); };
const anns = i => Ev(async i => (await window.__pdfapp.getAnns(i)).filter(a => a.subtype === 'FreeText').map(a => ({id:a.id, x:a.x, y:a.y, w:a.w, h:a.h, t:a.contents})), i);
const saved = async () => { const d = await PDFDocument.load(await o.bytes()), out = []; for (const p of d.getPages()) for (const r of (p.node.lookupMaybe(N('Annots'), PDFArray) || {asArray:() => []}).asArray()) { const a = d.context.lookup(r, PDFDict), v = a.lookupMaybe(N('PDFE_RT'), PDFHexString, PDFString); if (v) out.push(JSON.parse(v.decodeText()).lines.map(l => l.map(x => x.text).join(''))); } return out; };

await box(60, 150, ZH, {keys:true}); let s = await seen();
check('打字時就會換行，不超出頁面', s.lines.length > 1 && s.over <= 0, s); await put();
let a = (await anns(0))[0], v = (await saved())[0];
check('存下來也在頁面裡', a.x + a.w <= 595 && a.h > 30, a); check('　每一行和編輯時看到的一樣', JSON.stringify(v) === JSON.stringify(s.lines), {v, s:s.lines});
check('　標點不會跑到行首', v.every(l => !/^[，。；、]/.test(l)), v); check('　內容仍是一整段', a.t === ZH, a.t);
// opened and left: nothing changes. Opened and added to: one paragraph, wrapped again
const open = async (i, a) => { await o.tool('select'); await W(200); const p = await xy(i, a.x + 20, a.y + 12); await pg.mouse.dblclick(...p, {delay:60}); await W(500); if (!await seen()) { await pg.mouse.dblclick(...p, {delay:60}); await W(500); } };
{ const n = await o.steps(); await open(0, a); check('再打開來：還是一段', (await seen() || {lines:[]}).lines.length === s.lines.length && await Ev(() => document.querySelectorAll('.tbed>div').length) === 1); await pg.keyboard.press('Escape'); await W(500); check('　沒有改就離開：不算修改', await o.steps() === n); }
await open(0, a); await pg.keyboard.press('Control+Home'); await pg.keyboard.insertText('重要通知：'); await W(100); s = await seen(); await put(); v = (await saved())[0];
check('在前面加字：整段重新排', v[0].startsWith('重要通知：') && v.slice(0, -1).every(l => l.length > 28) && JSON.stringify(v) === JSON.stringify(s.lines), v);
await o.undo(); await o.undo();

await box(60, 150, '第一行\n第二行', {}); await put(); v = (await saved())[0]; check('按 Enter 的地方照樣換行', JSON.stringify(v) === '["第一行","第二行"]' && (await anns(0))[0].t === '第一行\n第二行', v); await o.undo();
await box(60, 150, 'The maintenance contract covers inspection, cleaning and replacement of worn parts for every unit listed in the schedule attached to this agreement.', {}); s = await seen(); await put(); v = (await saved())[0];
check('英文從空格換行，不會切斷單字', v.length > 1 && v.every(l => /[A-Za-z.,]$/.test(l) && !/^\s/.test(l)) && v.join(' ') === (await anns(0))[0].t, v); await o.undo();
await box(60, 150, 'https://example.com/' + 'abcdefghij'.repeat(12), {}); await put(); a = (await anns(0))[0]; check('很長的網址：也不會超出', a.x + a.w <= 595, a); await o.undo();
await box(560, 830, '靠近右下角的文字方塊，打了比較多的字，也要看得到', {}); await put(); a = (await anns(0))[0]; check('在右下角加文字：整塊都在頁面裡', a.x + a.w <= 595.5 && a.y + a.h <= 842.5 && a.w > 80, a); await o.undo();
// bigger letters afterwards (the bar of a selected box)
await box(60, 150, ZH, {}); await put(); await o.tool('select'); a = (await anns(0))[0]; await pg.mouse.click(...await xy(0, a.x + 20, a.y + 12)); await W(500);
{ const f = pg.locator('#hint input[type=text], #hint input[data-tb="size"], #hint input[type=number]').first(); if (await f.count()) { await o.change(async () => { await f.fill('24'); await f.press('Enter'); }); a = (await anns(0))[0]; check('選起來改大字級：重新換行，不超出頁面', a.x + a.w <= 595 && a.h > 120, a); await o.undo(); } else check('找得到字級欄位', false, await Ev(() => document.querySelector('#hint').innerText)); }
await o.undo();
// 修改原文 made longer
await o.tool('textbox');
{ const p = await xy(0, 80, 396); await pg.mouse.move(...p); await W(300); await pg.mouse.click(...p); await W(900); } s = await seen();
if (s) { await pg.keyboard.press('Control+End'); await pg.keyboard.insertText('，' + ZH); await W(150); s = await seen(); check('修改原文變長：編輯時就換行', s.lines.length > 1 && s.over <= 0, s); await put(); await W(300);
  const r = await Ev(async () => { const p = window.__pdfapp.S.pages[0], c = await p.page.getTextContent(); return c.items.filter(t => t.str.trim()).map(t => ({s:t.str, r:Math.round(t.transform[4] + t.width)})); });
  check('　存下來的字都在頁面裡', Math.max(...r.map(t => t.r)) <= 595 && r.some(t => /四小時/.test(t.s) || /派員/.test(t.s)), r); } else check('修改原文打得開', false, await o.S('tool'));
// a real A4 page (595.28 wide), upright and turned: the room is seldom a whole number of the browser's 1/64
{ const d = await PDFDocument.load(await makePdf([1, 2].map(k => [[`第 ${k} 頁`, 60, 60, 14]]), {size:[595.28, 841.89]})); d.getPage(1).setRotation(lib.degrees(90)); await o.open('A4.pdf', Buffer.from(await d.save()));
  const out = []; for (const i of [0, 1]) for (let k = 0; k < 6; k++) { await box(90 + k * 13.37, 200, ZH, {i}); const n = (await seen()).lines.length; await put(); const a = (await anns(i))[0], w = await Ev(i => window.__pdfapp.S.pages[i].w, i); out.push([i + 1, n, Math.round(a.h), a.x + a.w <= w + .5 && a.h > 14 * n]); await o.undo(); }
  check('A4 頁面的 12 個位置：存下來都有換行', out.every(r => r[3]), out); }
await done(o);
