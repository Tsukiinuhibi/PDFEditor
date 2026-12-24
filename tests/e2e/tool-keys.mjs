// (v4.40.0) A letter chooses a tool (V 選取, H 手形, N 便利貼, T 文字方塊, L 高亮, U 底線, P 畫筆, E 橡皮擦, A 箭頭); the letters
// show on the buttons and in the menus, are set in 設定 → 按鍵 like the others, never act while something is typed, and give
// way to a key the person had already set for something else.
import { start, makePdf, check, done } from './_files.mjs';

const x = await start(), {pg, Ev, W} = x, tool = () => x.S('tool'), KEY = 'pdfeditor.bindings.v1';
await x.open('按鍵.pdf', await makePdf([[['第一行的文字內容', 60, 80, 16], ['第二行的文字內容', 60, 120, 16]], [['第二頁', 60, 80]]]));
await x.tool('select');
const got = {}; for (const [k, t] of [['h', 'hand'], ['n', 'note'], ['t', 'textbox'], ['l', 'hlText'], ['u', 'underline'], ['p', 'pen'], ['e', 'eraser'], ['a', 'arrow'], ['v', 'select']]) { await pg.keyboard.press(k); await W(120); got[k] = await tool() === t ? 'ok' : await tool(); }
check('each letter chooses its tool', Object.values(got).every(v => v === 'ok'), got);

const title = t => Ev(t => document.querySelector(`.ribbon [data-tool="${t}"]`).title, t);
check('the letter shows when the pointer is on the button', /（V）/.test(await title('select')) && /（H）/.test(await title('hand')) && /（N）/.test(await title('note')), [await title('select'), await title('note')]);
check('…a tool without one: its title as it was', !/（.）$/.test(await title('stamp')), await title('stamp'));
await Ev(() => document.querySelector('[data-menu="markText"] .sp-arr, [data-menu="markText"] .sp-dd, [data-menu="markText"]').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true}))); await W(150);
if (!await Ev(() => document.querySelector('#toolMenu').style.display === 'block')) { const r = await Ev(() => { const b = document.querySelector('[data-menu="markText"]').getBoundingClientRect(); return [b.right - 5, b.top + b.height / 2]; }); await pg.mouse.click(...r); await W(200); }
check('…and in the menu of 標示 ▾', await Ev(() => { const b = [...document.querySelectorAll('#toolMenu button')].find(b => /高亮/.test(b.textContent)); return !!b && !!b.querySelector('kbd') && b.querySelector('kbd').textContent === 'L'; }), await Ev(() => document.querySelector('#toolMenu').innerText));
await pg.keyboard.press('Escape'); await Ev(() => { document.querySelector('#toolMenu').style.display = 'none'; }); await x.tool('select');

// not while typing: a text box, the page number, the search box; not with a window open
await pg.keyboard.press('t'); await W(150); { const p = await x.at(0, 200, 300); await pg.mouse.click(...p); await W(400); await pg.keyboard.type('help van'); await W(200); check('letters typed in a text box are typed', await tool() === 'textbox' && await Ev(() => /help van/.test((document.querySelector('.tb-edit, [contenteditable="true"]') || {}).textContent || '')), await tool()); await x.change(() => pg.keyboard.press('Escape')).catch(() => {}); }
await x.tool('select'); await pg.keyboard.press('Control+f'); await W(200); await pg.keyboard.type('hn'); await W(400); check('…in the search box too', await tool() === 'select' && await Ev(() => document.querySelector('#findQ').value) === 'hn'); await x.esc(); await x.esc();
await Ev(() => { window.__pdfapp.actions.keySettings(); }); await W(500); await pg.keyboard.press('h'); await W(150); check('with a window open: nothing', await tool() === 'select');

// 設定 → 按鍵
const rows = await Ev(() => [...document.querySelectorAll('#kbBody tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim())); check('設定 → 按鍵 lists the tools with their letters', rows.some(r => /手形/.test(r) && / H /.test(r + ' ')) && rows.some(r => /高亮/.test(r) && /L/.test(r)) && rows.some(r => /塗黑/.test(r) && /未設定/.test(r)), rows);
if (!rows.some(r => /手形/.test(r))) { await done(x); process.exit(1); }
await Ev(() => document.querySelector('.kcell[data-a="t:hand"][data-k="0"]').click()); await W(100); await pg.keyboard.press('g'); await W(150); await Ev(() => document.querySelector('.kcell[data-a="t:redact"][data-k="0"]').click()); await W(100); await pg.keyboard.press('b'); await W(150); await x.esc(); await W(200);
await pg.keyboard.press('g'); await W(120); const g = await tool(); await pg.keyboard.press('b'); await W(120); const b = await tool(); await x.tool('select'); await pg.keyboard.press('h'); await W(120); check('changed there: the new keys act, the old one no longer', g === 'hand' && b === 'redact' && await tool() === 'select', {g, b, h:await tool()});
check('…and the button says the new one', /（G）/.test(await title('hand')), await title('hand'));
await Ev(() => { window.__pdfapp.actions.keySettings(); }); await W(400); await Ev(() => document.querySelector('[data-kb="nokeys"]').click()); await W(150); check('〔取消單鍵選工具〕: no letter chooses a tool any more, page keys stay', await Ev(k => { const b = JSON.parse(localStorage.getItem(k)); return Object.keys(b).filter(a => a.startsWith('t:')).every(a => !b[a].some(x => !x.ctrl && !x.alt && !x.shift)) && b.nextPage.length > 0; }, KEY)); await x.esc();
await pg.keyboard.press('l'); await W(120); check('…pressed: nothing', await tool() === 'select'); check('…and the titles are plain again', !/（.）$/.test(await title('note')), await title('note'));
await Ev(() => { window.__pdfapp.actions.keySettings(); }); await W(400); await Ev(() => document.querySelector('[data-kb="reset"]').click()); await W(150); await x.esc(); await pg.keyboard.press('h'); await W(120); check('〔恢復預設〕 brings them back', await tool() === 'hand'); await x.tool('select');

// words selected on the page: the letter marks them
{ const p = await x.at(0, 64, 75), q = await x.at(0, 170, 75); await pg.mouse.move(...p); await W(400); await pg.mouse.down(); await pg.mouse.move(...q, {steps:6}); await pg.mouse.up(); await W(300);
  const sel = await Ev(() => document.querySelectorAll('.tsel').length); await x.change(() => pg.keyboard.press('l')); const n = await Ev(async () => (await window.__pdfapp.getAnns(0)).filter(a => a.subtype === 'Highlight').length).catch(async () => -1); check('words selected: L highlights them, the tool stays 選取', sel > 0 && n === 1 && await tool() === 'select', {sel, n, tool:await tool()}); }

// someone who had set V and H for other things keeps them
await Ev(k => localStorage.setItem(k, JSON.stringify({prevTab:[{type:'key', code:'KeyV', label:'V', ctrl:false, shift:false, alt:false}], nextPage:[{type:'key', code:'KeyH', label:'H', ctrl:false, shift:false, alt:false}]})), KEY); await pg.reload(); await pg.waitForFunction(() => !!window.__pdfapp, null, {timeout:20000}); await W(900); await x.disk();
await x.open('按鍵2.pdf', await makePdf([[['一', 60, 80]], [['二', 60, 80]]])); await x.tool('select'); await pg.keyboard.press('h'); await W(300); check('a key set before for something else stays with it', await tool() === 'select' && await x.S('current') === 1, {tool:await tool(), page:await x.S('current')}); await pg.keyboard.press('n'); await W(120); check('…the other letters are there', await tool() === 'note');
await done(x);
