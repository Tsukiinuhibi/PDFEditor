// Text selected over more than one page: a drag that goes on to the next page (or back to the one before) selects to the end of
// the page and from the top of the next; copied in order, marked on every page as one step; Shift+click on another page too.
import { start, makePdf, check, done } from './_files.mjs';
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(4000);
const line = (t, y) => [t, 60, y, 14];
await o.open('合約.pdf', await makePdf([
  [line('第一條 甲方委託乙方辦理保養', 60), line('第二條 保養費用按月計算', 130)],
  [line('第三條 乙方應指派合格人員', 60), line('第四條 零件更換另行報價', 130)],
  [line('第五條 本合約為期一年', 60), line('第六條 未盡事宜另行協議', 130)], [], [line('附件一 設備清單', 60)]], {size:[500, 180]}));
await Ev(() => { window.__clip = []; navigator.clipboard.writeText = async t => { window.__clip.push(t); }; });
await pg.click('[data-view="continuous"]').catch(() => {}); await o.tool('select'); await W(300);
// a point of page i on the screen, without scrolling
const P = (i, x, y) => Ev(([i, x, y]) => { const a = window.__pdfapp, r = a.S.els[i].getBoundingClientRect(); return [r.left + x * a.S.scale, r.top + y * a.S.scale]; }, [i, x, y]);
const show = i => Ev(i => { const v = document.querySelector('#viewer'); v.scrollTop += window.__pdfapp.S.els[i].getBoundingClientRect().top - v.getBoundingClientRect().top - 10; }, i).then(() => W(350));
const zoom = await Ev(() => { const v = document.querySelector('#viewer').getBoundingClientRect(), r = window.__pdfapp.S.els.map(e => e.getBoundingClientRect()); return {v:v.height, h:r[0].height}; });
const drag = async (a, b, {hold = 0} = {}) => { await pg.keyboard.press('Escape'); const p = await P(...a), q = await P(...b); await pg.mouse.move(...p); await W(250); await pg.mouse.down(); await pg.mouse.move((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, {steps:5}); await pg.mouse.move(...q, {steps:3}); await W(hold || 60); await pg.mouse.up(); await W(300); };
const sel = () => Ev(() => window.__pdfapp.S.els.map(e => e.querySelectorAll('.tsel').length));
const copy = async () => { await Ev(() => { window.__clip = []; }); await o.clear(); await pg.keyboard.press('Control+c'); await W(300); return {t:await Ev(() => window.__clip.join('|')), said:(await o.toasts()).join('|')}; };
const marks = async t => Promise.all([0, 1, 2, 3, 4].map(i => Ev(([i, t]) => window.__pdfapp.getAnns(i).then(l => l.filter(a => a.subtype === t).length), [i, t])));

await show(0); await drag([0, 106, 126], [1, 132, 56]); let s = await sel(), c = await copy();
check('從第 1 頁拖到第 2 頁：兩頁都選到', s[0] === 1 && s[1] === 1 && s[2] === 0, [s, zoom]);
check('　複製的文字依順序接在一起', c.t.replace(/\s/g, '') === '保養費用按月計算第三條乙方' && /\n/.test(c.t), c);
check('　快捷列只有一個', await pg.locator('.tsbar').count() === 1);
{ const n = await o.steps(); await o.change(() => pg.locator('.tsbar [data-ts="hlText"]').click()); await W(500); check('　畫螢光：兩頁都有，算一次修改', JSON.stringify(await marks('Highlight')) === '[1,1,0,0,0]' && await o.steps() === n + 1, [await marks('Highlight'), n, await o.steps()]); await o.undo(); check('　復原一次就都不見', JSON.stringify(await marks('Highlight')) === '[0,0,0,0,0]', await marks('Highlight')); }

await show(0); await drag([1, 132, 56], [0, 106, 126]); s = await sel(); c = await copy();
check('從第 2 頁往回拖到第 1 頁也一樣', s[0] === 1 && s[1] === 1 && c.t.replace(/\s/g, '') === '保養費用按月計算第三條乙方', [s, c.t]);

// to a page further down: the view scrolls while the pointer waits at its foot
{ await show(0); await pg.keyboard.press('Escape'); const p = await P(0, 61, 126), v = await Ev(() => { const r = document.querySelector('#viewer').getBoundingClientRect(); return [r.left + r.width / 2, r.bottom - 6]; });
  await pg.mouse.move(...p); await W(250); await pg.mouse.down(); await pg.mouse.move(p[0] + 60, p[1] + 5, {steps:3}); await pg.mouse.move(...v, {steps:4});
  await pg.waitForFunction(() => { const a = window.__pdfapp, b = document.querySelector('#viewer').getBoundingClientRect(), r = a.S.els[2].getBoundingClientRect(); return r.top + 70 * a.S.scale < b.bottom - 60; }, null, {timeout:8000}).catch(() => {});
  const q = await P(2, 60 + 14 * 3 + 2, 56); await pg.mouse.move(...q, {steps:3}); await W(200); await pg.mouse.up(); await W(400); s = await sel(); c = await copy();
  check('拖到更後面的頁：中間那一頁整頁都選到', s[0] === 1 && s[1] === 2 && s[2] === 1, s); check('　複製三頁的文字', c.t.replace(/\s/g, '') === '第二條保養費用按月計算第三條乙方應指派合格人員第四條零件更換另行報價第五條', c.t); }

// Shift + click on the next page
await show(0); { const p = await P(0, 106, 126), q = await P(0, 60 + 14 * 7, 126); await pg.keyboard.press('Escape'); await pg.mouse.move(...p); await W(200); await pg.mouse.down(); await pg.mouse.move(...q, {steps:4}); await pg.mouse.up(); await W(250);
  const r = await P(1, 60 + 14 * 3 - 2, 126); await pg.mouse.move(...r); await W(250); await pg.keyboard.down('Shift'); await pg.mouse.click(...r); await pg.keyboard.up('Shift'); await W(400); s = await sel(); c = await copy();
  check('Shift+點下一頁的字：選到那裡', s[0] === 1 && s[1] === 2 && c.t.replace(/\s/g, '').startsWith('保養費用') && /第四條/.test(c.t) && !/零件/.test(c.t), [s, c.t]);
  await pg.mouse.click(...await P(1, 70, 56), {button:'right'}); await W(300); check('　在第二頁選到的字上按右鍵：是文字的選單', /複製文字/.test(await Ev(() => document.querySelector('#ctx').innerText)), await Ev(() => document.querySelector('#ctx').innerText.slice(0, 80))); await pg.keyboard.press('Escape'); await W(150); }

// 留言 over two pages: marked on both, the note on the first
await show(0); await drag([0, 106, 126], [1, 132, 56]); await pg.locator('.tsbar [data-ts="note"]').click(); await W(900);
check('留言：兩頁都畫螢光，視窗打開一個', JSON.stringify(await marks('Highlight')) === '[1,1,0,0,0]' && await pg.locator('.npop').count() === 1, [await marks('Highlight'), await pg.locator('.npop').count()]);
await pg.keyboard.press('Escape'); await W(400);
// within one page: as before; past the last text of the last page, over a page with nothing on it
await show(0); await drag([0, 61, 56], [0, 60 + 14 * 3 + 2, 56]); s = await sel(); c = await copy(); check('同一頁裡面：和以前一樣', s[0] === 1 && s[1] === 0 && c.t.trim() === '第一條', [s, c.t]);
await show(2); await drag([2, 61, 126], [4, 60 + 14 * 3 + 2, 56]); s = await sel(); c = await copy(); check('中間有空白頁：跳過', s[2] === 1 && s[3] === 0 && s[4] === 1 && c.t.replace(/\s/g, '') === '第六條未盡事宜另行協議附件一', [s, c.t]);
// a click elsewhere: nothing selected any more, on any page
await show(4); { const p = await P(4, 400, 130); await pg.mouse.click(...p); await W(250); check('點別的地方：全部取消', (await sel()).every(n => !n), await sel()); }
await done(o);
