// The handles at the left and right of a text box: its width, the text wrapped again and as large as before (the corners scale it).
// The width stays when it is opened again, restyled or scaled; two clicks on a handle: as wide as the text again.
import { start, makePdf, lib, check, done } from './_files.mjs';
const { PDFDocument, PDFName, PDFArray, PDFDict, PDFHexString, PDFString, degrees } = lib, N = k => PDFName.of(k);
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(4000);
const ZH = '本公司同意自下個月起，依照雙方簽訂的內容提供保養服務，每月到府檢查一次，並於檢查完成後三日內提出書面報告。';
{ const d = await PDFDocument.load(await makePdf([[['一', 60, 60]], [['二', 60, 60]]])); d.getPage(1).setRotation(degrees(90)); await o.open('通知.pdf', Buffer.from(await d.save())); }
const anns = i => Ev(async i => (await window.__pdfapp.getAnns(i)).filter(a => a.subtype === 'FreeText').map(a => ({x:a.x, y:a.y, w:a.w, h:a.h, t:a.contents})), i);
const saved = async i => { const d = await PDFDocument.load(await o.bytes()), l = d.getPage(i).node.lookupMaybe(N('Annots'), PDFArray); const a = l.lookup(l.size() - 1, PDFDict), rt = JSON.parse(a.lookup(N('PDFE_RT'), PDFHexString, PDFString).decodeText()); return {lines:rt.lines.map(l => l.map(r => r.text).join('')), size:rt.lines.flat()[0].size, box:rt.box}; };
const put = async (i, x, y, t) => { await o.tool('textbox'); await pg.mouse.click(...await o.at(i, x, y)); await W(250); for (const [k, s] of t.split('\n').entries()) { if (k) await pg.keyboard.press('Enter'); await pg.keyboard.insertText(s); } await o.change(() => pg.keyboard.press('Escape')); };
const pick = async (i, a) => { await o.tool('select'); await pg.keyboard.press('Escape'); await pg.mouse.click(...await o.at(i, a.x + a.w / 2, a.y + a.h / 2)); await pg.waitForSelector('.asel'); await W(200); };
const grip = d => Ev(d => { const h = document.querySelector(`.asel .h[data-d="${d}"]`); if (!h) return null; const r = h.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, d);
const z = () => o.S('scale');
// what the box shows while it is dragged: its lines, and the frame's height (pt)
const seen = () => Ev(() => { const s = document.querySelector('.asel'), el = s && s.querySelector('.tbed'); if (!el) return null; const out = []; let last = null; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) for (let k = 0; k < n.data.length; k++) { const r = document.createRange(); r.setStart(n, k); r.setEnd(n, k + 1); const q = r.getClientRects()[0]; if (!q) continue; if (last == null || Math.abs(q.top - last) > 3) out.push(''); out[out.length - 1] += n.data[k]; last = q.top; } return {lines:out, h:s.getBoundingClientRect().height / window.__pdfapp.S.scale}; });
const pull = async (d, dx, {esc = false} = {}) => { const g = await grip(d); if (!g) throw new Error('no handle ' + d); const s = await z(); await pg.mouse.move(...g); await pg.mouse.down(); await pg.mouse.move(g[0] + dx * s / 2, g[1] + 2, {steps:4}); await pg.mouse.move(g[0] + dx * s, g[1] + 3, {steps:4}); await W(250); const v = await seen();
  if (esc) { await pg.keyboard.press('Escape'); await pg.mouse.up(); await W(300); } else await o.change(() => pg.mouse.up()); return v; };
const near = (a, b, t = 2) => Math.abs(a - b) <= t;

await put(0, 60, 150, ZH); let a = (await anns(0))[0], s0 = await saved(0), n = await o.steps();
await pick(0, a); check('文字方塊左右有把手', !!(await grip('e')) && !!(await grip('w')) && !!(await grip('se')));
let v = await pull('e', -200), b = (await anns(0))[0], s = await saved(0);
check('把右邊往左拉：變窄，文字重新換行', near(b.w, a.w - 200, 3) && b.h > a.h + 15 && s.lines.length > s0.lines.length, [a, b, s.lines]); check('　字的大小不變，左上角不動', s.size === s0.size && near(b.x, a.x, .5) && near(b.y, a.y, .5), [s.size, s0.size]);
check('　內容一字不少，還是一整段', b.t === ZH && s.lines.join('') === ZH, b.t); check('　拖曳時就看得到換行的樣子，和存下來的一樣', v && JSON.stringify(v.lines) === JSON.stringify(s.lines) && near(v.h, b.h, 3), [v, b.h]);
check('　算一步，還是選取著', await o.steps() === n + 1 && !!(await grip('e')), await o.steps() - n);
{ const c = b; await pull('w', 60); b = (await anns(0))[0]; check('把左邊往右拉：右邊不動', near(b.x + b.w, c.x + c.w, 1) && near(b.w, c.w - 60, 3) && b.h >= c.h, [c, b]); await o.undo(); }
// opened again and added to: as wide as before
b = (await anns(0))[0]; await o.tool('select'); await pg.keyboard.press('Escape'); await pg.mouse.dblclick(...await o.at(0, b.x + 30, b.y + 12), {delay:60}); await pg.waitForSelector('.tbed'); await W(300);
{ const w = await Ev(() => document.querySelector('.tbed').offsetWidth); await pg.keyboard.press('Control+End'); await pg.keyboard.insertText('費用另計，並開立發票，於次月十日前以匯款方式支付。'); await o.change(() => pg.keyboard.press('Escape')); const c = (await anns(0))[0]; check('再打開來加字：寬度一樣', near(w, b.w, 1.5) && near(c.w, b.w, 1) && c.h > b.h && c.t === ZH + '費用另計，並開立發票，於次月十日前以匯款方式支付。', [w, b.w, c]); await o.undo(); }
{ const n = await o.steps(); await pg.mouse.dblclick(...await o.at(0, b.x + 30, b.y + 12), {delay:60}); await pg.waitForSelector('.tbed'); await W(300); await pg.keyboard.press('Escape'); await W(500); check('打開來沒有改：不算修改', await o.steps() === n); }
// Esc while dragging
await pick(0, b); { const n = await o.steps(); await pull('e', 80, {esc:true}); const c = (await anns(0))[0]; check('拖曳時按 Esc：不變', await o.steps() === n && near(c.w, b.w, .1) && !(await seen()), c); }
// the corners still scale
await pick(0, b); { const g = await grip('se'), k = await z(); await pg.mouse.move(...g); await pg.mouse.down(); await pg.mouse.move(g[0] + b.w * .5 * k, g[1] + b.h * .5 * k, {steps:6}); await o.change(() => pg.mouse.up()); const c = (await anns(0))[0], q = await saved(0); check('拖角落：字和寬度一起放大，換行不變', near(q.size / s.size, 1.5, .06) && near(c.w / b.w, 1.5, .06) && JSON.stringify(q.lines) === JSON.stringify(s.lines), [q.size, c.w / b.w, q.lines]); await o.undo(); }
// restyled: larger letters in the same width
await pick(0, b); { await o.change(async () => { await pg.fill('#hint input[data-tb="size"]', '24'); await pg.press('#hint input[data-tb="size"]', 'Enter'); }).catch(() => {}); const c = (await anns(0))[0]; check('改字級：寬度不變，重新換行', near(c.w, b.w, 1) && c.h > b.h * 1.3, [b, c]); await o.undo(); }
await o.undo(); check('復原：回到原來的寬度', near((await anns(0))[0].w, a.w, .1));
// two clicks: automatic again
await pick(0, a); await pull('e', -200); { const g = await grip('e'); await o.change(() => pg.mouse.dblclick(...g, {delay:40})).catch(() => {}); const c = (await anns(0))[0]; check('在把手點兩下：回到自動的寬度', near(c.w, a.w, 1) && near(c.h, a.h, 1) && !(await Ev(() => document.querySelector('.tbed'))), [a, c]); }
while (await o.steps() > 0) await o.undo();
// short text made wide: an empty part at the right, frame and all; a line ended with Enter stays one
await put(0, 60, 300, '短短的\n兩行'); a = (await anns(0))[0]; await pick(0, a); await pull('e', 150); b = (await anns(0))[0]; s = await saved(0); check('短的文字拉寬：方塊變寬，換行的地方不變', near(b.w, a.w + 150, 3) && near(b.h, a.h, .5) && JSON.stringify(s.lines) === '["短短的","兩行"]', [a, b, s.lines]);
await pick(0, b); await pull('e', 900); b = (await anns(0))[0]; check('　拉得再寬也不超出頁面', b.x + b.w <= 595.5 && b.x + b.w > 560, b); await pull('e', -900).catch(() => {}); b = (await anns(0))[0]; s = await saved(0); check('　拉到最窄：一行至少一個字', b.w >= 14 && s.lines.every(l => l.length >= 1) && s.lines.join('') === '短短的兩行', [b, s.lines]);
while (await o.steps() > 0) await o.undo();
// a page that is turned
await Ev(() => window.__pdfapp.scrollToPage && window.__pdfapp.scrollToPage(1)); await W(500); await put(1, 100, 150, ZH); a = (await anns(1))[0]; await pick(1, a); await pull('e', -450); b = (await anns(1))[0]; s = await saved(1); check('轉了方向的頁面也一樣', near(b.w, a.w - 450, 3) && near(b.x, a.x, .5) && near(b.y, a.y, .5) && b.h > a.h && s.lines.join('') === ZH, [a, b, s.lines]);
await done(o);
