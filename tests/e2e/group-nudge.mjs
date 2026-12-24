// The arrow keys with several objects selected: all of them move (Shift: 10 pt), the page does not change; one step to undo,
// written before anything else is done with them.
import { start, makePdf, check, done } from './_files.mjs';
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(5000);
await o.open('三頁.pdf', await makePdf([[['第一頁', 60, 60]], [['第二頁', 60, 60]], [['第三頁', 60, 60]]]));
const anns = i => Ev(async i => (await window.__pdfapp.getAnns(i)).filter(a => /Square|Circle/.test(a.subtype)).map(a => [Math.round(a.x), Math.round(a.y)]).sort((a, b) => a[0] - b[0]), i);
const outlines = () => Ev(() => { const p = document.querySelector('.page').getBoundingClientRect(), z = window.__pdfapp.S.scale; return [...document.querySelectorAll('.asel.multi')].map(e => { const r = e.getBoundingClientRect(); return [Math.round((r.left - p.left) / z), Math.round((r.top - p.top) / z)]; }).sort((a, b) => a[0] - b[0]); });
const page = () => Ev(() => +document.querySelector('#pgIn').value), still = async () => { await pg.waitForFunction(() => { const n = window.__pdfapp.nudgeState(); return !n.pending && !n.running && !document.querySelector('#busy.show'); }); await W(300); };
await o.tool('rect'); const draw = async (x, y) => { const a = await o.at(0, x, y), b = await o.at(0, x + 60, y + 40); await o.change(async () => { await pg.mouse.move(...a); await pg.mouse.down(); await pg.mouse.move(...b, {steps:5}); await pg.mouse.up(); }); };
await draw(100, 200); await draw(250, 220); await draw(400, 240); await o.tool('select');
const at0 = await anns(0), moved = (l, dx, dy) => l.length === 3 && l.every(([x, y], k) => Math.abs(x - at0[k][0] - dx) <= 1 && Math.abs(y - at0[k][1] - dy) <= 1);
const all = async () => { await pg.keyboard.press('Control+a'); await pg.waitForFunction(() => document.querySelectorAll('.asel.multi').length === 3); };
await all(); const n = await o.steps();
for (let k = 0; k < 5; k++) await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('Shift+ArrowDown');
check('按方向鍵：框線馬上跟著移動，還在同一頁', moved(await outlines(), 5, 10) && await page() === 1, [await outlines(), await page()]);
await still(); check('　停下來就寫進去：三個一起移動，只算一步', moved(await anns(0), 5, 10) && await o.steps() === n + 1, [await anns(0), at0]);
check('　還是選取著，可以繼續按', moved(await outlines(), 5, 10)); await pg.keyboard.press('ArrowLeft'); await still(); check('　再按：從現在的位置移動', moved(await anns(0), 4, 10), await anns(0));
await o.undo(); await o.undo(); check('復原兩次：回到原來的位置', moved(await anns(0), 0, 0), await anns(0));
await all(); await pg.keyboard.press('Shift+ArrowRight'); await o.change(() => pg.keyboard.press('Control+z')); check('按了馬上復原：復原的就是剛才的移動', moved(await anns(0), 0, 0) && await o.steps() === n, [await anns(0), await o.steps(), n]);
await all(); await pg.keyboard.press('Shift+ArrowRight'); { const a = await o.at(0, 280, 220), b = await o.at(0, 280, 260); await pg.mouse.move(...a); await pg.mouse.down(); await pg.mouse.move(...b, {steps:6}); await pg.mouse.up(); await W(900); await still(); }
check('按了馬上拖曳：兩個都算', moved(await anns(0), 10, 40), await anns(0)); await o.undo(); await o.undo();
await all(); await pg.keyboard.press('Shift+ArrowUp'); await pg.mouse.click(...await o.at(0, 300, 600)); await W(300); await still(); check('按了馬上點空白處：還是會寫進去，選取取消', moved(await anns(0), 0, -10) && !(await outlines()).length, [await anns(0), await outlines()]); await o.undo();
await all(); await Ev(() => window.__pdfapp.nudgeDelay(700)); await pg.keyboard.press('ArrowRight'); await W(650); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowRight'); await W(200); await still(); await Ev(() => window.__pdfapp.nudgeDelay(0));
check('正在寫入時又按了兩下：都算', moved(await anns(0), 3, 0), await anns(0)); await o.undo(); await o.undo();
await all(); for (let k = 0; k < 60; k++) await pg.keyboard.press('Shift+ArrowLeft'); await still(); check('一直按到底：不會跑出頁面', (await anns(0))[0][0] >= -32 && (await anns(0))[0][0] < 0, await anns(0)); await o.undo();
await all(); await pg.keyboard.press('ArrowRight'); await o.change(() => pg.keyboard.press('Delete')); await still(); check('按了馬上刪除：三個都刪掉，框線也不見', !(await anns(0)).length && !(await outlines()).length, [await anns(0), await outlines()]); await o.undo(); await o.undo();
await pg.mouse.click(...await o.at(0, 300, 600)); await W(300); await pg.keyboard.press('ArrowRight'); await W(500); check('沒有選物件時，方向鍵還是換頁', await page() === 2, await page());
check('沒有留下暫時的圖', await Ev(() => document.querySelectorAll('.asel,.aveil').length) === 0);
await done(o);
