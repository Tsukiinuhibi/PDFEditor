// The thumbnails on the left: dragged to another place, the page moves there (several selected ones together), one step; Esc, or
// let go beside the list, changes nothing; a click, Ctrl+click and the right-click menu as before.
import { start, makePdf, check, done } from './_files.mjs';
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(4000);
await o.open('十頁.pdf', await makePdf(Array.from({length:10}, (_, k) => [[`原第${k + 1}頁`, 60, 80, 20]]), {size:[400, 300]})); await W(500);
const order = async () => { const out = []; for (let i = 0; i < await Ev(() => window.__pdfapp.S.pages.length); i++) out.push(+(await o.text(i)).replace(/\D/g, '')); return out.join(' '); };
const mid = (i, f = .5) => Ev(([i, f]) => { const r = document.querySelector(`.thumb[data-i="${i}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * f]; }, [i, f]);
const drag = async (i, j, f, {esc = false, aside = false} = {}) => { const p = await mid(i), q = await mid(j, f); await pg.mouse.move(...p); await pg.mouse.down(); await pg.mouse.move(p[0] + 4, p[1] + 12, {steps:3}); await pg.mouse.move(...q, {steps:6}); await W(80);
  if (aside) await pg.mouse.move(700, 400, {steps:4}); const r = await Ev(j => ({mark:!!document.querySelector('.th-mark') && getComputedStyle(document.querySelector('.th-mark')).display !== 'none', ghost:!!document.querySelector('.th-ghost'), n:(document.querySelector('.th-ghost') || {}).innerText || '', y:(m => m ? Math.round(m.getBoundingClientRect().top - document.querySelector(`.thumb[data-i="${j}"]`).getBoundingClientRect().bottom) : null)(document.querySelector('.th-mark'))}), j);
  if (esc) { await pg.keyboard.press('Escape'); await W(80); await pg.mouse.up(); await W(300); } else if (aside) { await pg.mouse.up(); await W(400); } else { await o.change(() => pg.mouse.up()).catch(() => {}); await W(400); } return r; };
const picked = () => Ev(() => [...window.__pdfapp.S.thumbSel].sort((a, b) => a - b).map(i => i + 1).join(' ')), cur = () => Ev(() => window.__pdfapp.S.current + 1);
const n0 = await o.steps();
let r = await drag(0, 2, .9); let l = await order();
check('第 1 頁拖到第 3 頁後面：頁面換過去了', l === '2 3 1 4 5 6 7 8 9 10', l); check('　拖曳時有插入線和跟著游標的小圖', r.mark && r.ghost && Math.abs(r.y) <= 4, r);
check('　換過的那一頁是目前的頁，也選著', await cur() === 3 && await picked() === '3', [await cur(), await picked()]); check('　算一次修改，會說明', await o.steps() === n0 + 1 && (await o.toasts()).some(t => /第 1 頁.*第 3 頁/.test(t)), await o.toasts());
await o.undo(); check('　可以復原', await order() === '1 2 3 4 5 6 7 8 9 10', await order());
await drag(3, 0, .1); check('往前拖也可以', (l = await order()) === '4 1 2 3 5 6 7 8 9 10', l); await o.undo();
// several at once
await pg.click('.thumb[data-i="0"]'); await pg.click('.thumb[data-i="2"]', {modifiers:['Control']}); await W(150); r = await drag(2, 3, .9); l = await order();
check('選了兩頁：一起移動，順序不變', l === '2 4 1 3 5 6 7 8 9 10' && await picked() === '3 4', [l, await picked()]); check('　小圖上寫幾頁', /2/.test(r.n), r); await o.undo();
// a page that is not one of those selected: that page alone
await pg.click('.thumb[data-i="0"]'); await pg.click('.thumb[data-i="1"]', {modifiers:['Shift']}); await W(100); await drag(3, 0, .1); check('拖曳沒選到的頁：只移那一頁', (l = await order()) === '4 1 2 3 5 6 7 8 9 10', l); await o.undo();
// nothing changed
{ const n = await o.steps(), v = await o.ver(); await drag(0, 2, .9, {esc:true}); check('按 Esc：不移動', await order() === '1 2 3 4 5 6 7 8 9 10' && !await pg.locator('.th-ghost,.th-mark').count(), await order());
  await drag(0, 2, .9, {aside:true}); check('拖到旁邊放開：不移動', await order() === '1 2 3 4 5 6 7 8 9 10'); await drag(1, 1, .9); await drag(1, 0, .9); check('放回原來的地方：不算修改', await o.steps() === n && await o.ver() === v, [n, await o.steps()]); }
await pg.click('.thumb[data-i="1"]'); await W(200); check('只點一下：和以前一樣跳到那一頁', await cur() === 2 && await picked() === '2'); await pg.click('.thumb[data-i="3"]', {modifiers:['Control']}); await W(150); check('　Ctrl+點：加選', await picked() === '2 4', await picked());
await pg.click('.thumb[data-i="4"]', {button:'right'}); await W(150); check('　按右鍵：選單', /刪除/.test(await Ev(() => document.querySelector('#ctx').innerText))); await pg.keyboard.press('Escape'); await W(100);
// to a place further down: the list scrolls while the pointer waits at its foot
{ await pg.click('.thumb[data-i="0"]'); await W(200); const p = await mid(0), b = await Ev(() => { const r = document.querySelector('#p-thumbs').getBoundingClientRect(); return [r.left + r.width / 2, r.bottom - 8]; }); await pg.mouse.move(...p); await pg.mouse.down(); await pg.mouse.move(...b, {steps:6});
  await pg.waitForFunction(() => { const q = document.querySelector('#p-thumbs'); return q.scrollTop + q.clientHeight >= q.scrollHeight - 2; }, null, {timeout:6000}).catch(() => {}); await o.change(() => pg.mouse.up()).catch(() => {}); await W(400);
  check('拖到清單下緣會自動捲動，放在最後面', (l = await order()) === '2 3 4 5 6 7 8 9 10 1', l); check('　清單留在放下的地方', await Ev(() => { const q = document.querySelector('#p-thumbs').getBoundingClientRect(), r = document.querySelector('.thumb[data-i="9"]').getBoundingClientRect(); return r.top >= q.top - 2 && r.bottom <= q.bottom + 2; })); }
await done(o);
