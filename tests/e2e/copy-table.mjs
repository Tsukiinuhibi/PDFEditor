// (v4.40.0) A table selected with the 選取 tool and copied: each column apart with a Tab, so that it pastes into the cells
// of a spreadsheet — empty cells kept, headings spread out ("姓    名") one cell, a cell of two lines one cell. Ordinary
// text, lists and one line of a paragraph are copied as before.
import { start, makePdf, lib, check, done } from './_files.mjs';

const x = await start(), {pg, Ev, W} = x;
await pg.context().grantPermissions(['clipboard-read', 'clipboard-write']);
const clip = () => Ev(() => navigator.clipboard.readText()).then(t => t.replace(/\r/g, ''));
// from one point of a page to another, held down, then Ctrl+C
const copy = async (i, a, b) => {
  const p = await x.at(i, ...a), q = await x.at(i, ...b); await W(250); await pg.mouse.move(p[0], p[1]); await W(350);
  await pg.mouse.down(); await pg.mouse.move((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, {steps:4}); await pg.mouse.move(q[0], q[1], {steps:6}); await pg.mouse.up(); await W(300);
  await x.clear(); await pg.keyboard.press('Control+c'); await W(400); const t = await clip(), toasts = await x.toasts(); await x.esc(); return {t, toasts};
};

const table = [['測試報價單', 60, 60, 20],
  ['品', 60, 100, 12], ['名', 108, 100, 12], ['數量', 220, 100, 12], ['單價', 300, 100, 12], ['備註', 400, 100, 12],
  ['測試螺絲組', 60, 124, 12], ['12', 220, 124, 12], ['1,200', 300, 124, 12], ['現貨', 400, 124, 12],
  ['測試墊片', 60, 148, 12], ['300', 300, 148, 12], ['等三天', 400, 148, 12],   // (no quantity)
  ['測試軸承', 60, 172, 12], ['5', 220, 172, 12], ['80', 300, 172, 12]];        // (no remark)
const prose = [['這是一般的文字，第一行寫到這裡為止。', 60, 60, 14], ['第二行接著寫下去，也是一般的文字。', 60, 84, 14], ['第三行到此結束。', 60, 108, 14]];
const list = [['1.', 60, 60, 14], ['第一點的說明文字寫得比較長，會換到下一行，', 92, 60, 14], ['這是第一點的第二行。', 92, 82, 14], ['2.', 60, 104, 14], ['第二點的說明文字。', 92, 104, 14], ['3.', 60, 126, 14], ['第三點的說明文字。', 92, 126, 14]];
// (cell after cell, as Word writes them: the second cell of row 2 has two lines, the first cell of row 3 too)
const wrapped = [['編號', 60, 60, 12], ['說明', 160, 60, 12], ['金額', 420, 60, 12], ['A1', 60, 90, 12], ['第一行的說明', 160, 90, 12], ['接著第二行', 160, 106, 12], ['100', 420, 90, 12],
  ['很長的編號', 60, 136, 12], ['分兩行', 60, 152, 12], ['一行說明', 160, 136, 12], ['250', 420, 136, 12], ['A3', 60, 182, 12], ['另一行', 160, 182, 12], ['90', 420, 182, 12]];
await x.open('表格.pdf', await makePdf([table, prose, list, wrapped]));
await x.tool('select');

{ const {t, toasts} = await copy(0, [62, 96], [324, 170]), rows = t.split('\n').map(l => l.split('\t'));
  check('a table: four rows, each of four columns', rows.length === 4 && rows.every(r => r.length === 4 || r.length === 3), t);
  check('the heading spread out is one cell', /^品\s?名$/.test(rows[0][0]) && rows[0][1] === '數量' && rows[0][3] === '備註', rows[0]);
  check('an empty cell stays empty: the price does not move under 數量', rows[2] && rows[2][0] === '測試墊片' && rows[2][1] === '' && rows[2][2] === '300' && rows[2][3] === '等三天', rows[2]);
  check('it says that it is a table and can be pasted into Excel', toasts.some(s => /表格/.test(s) && /Excel/.test(s) && /4 列/.test(s) && /4 欄/.test(s)), toasts); }
{ const {t} = await copy(0, [62, 56], [424, 122]), rows = t.split('\n');
  check('with the title above it: the title on its own line, then the table', rows[0] === '測試報價單' && rows[1].split('\t').length === 4 && rows[2].split('\t')[2] === '1,200', t); }
{ const {t} = await copy(0, [62, 146], [430, 146]);
  check('one row of the table alone: its columns apart too, the empty one kept', t === '測試墊片\t\t300\t等三天', t); }
{ const {t, toasts} = await copy(1, [62, 56], [160, 106]);
  check('ordinary text: as before, no Tab', !t.includes('\t') && t.split('\n').length === 3 && t.startsWith('這是一般的文字'), t);
  check('…and the note about it as before', toasts.some(s => /已複製 \d+ 個字/.test(s)), toasts); }
{ const {t} = await copy(2, [62, 56], [210, 124]);
  check('a numbered list is not a table', !t.includes('\t') && /^1\. 第一點/.test(t), t); }
{ const {t} = await copy(3, [62, 56], [438, 180]), rows = t.split('\n').map(l => l.split('\t'));
  check('cells of two lines: each still one cell, four rows in all', rows.length === 4 && rows[1][1] === '第一行的說明接著第二行' && rows[1][2] === '100' && rows[2][0] === '很長的編號分兩行' && rows[2][2] === '250' && rows[3][0] === 'A3', t); }
// a table with lines (thin filled boxes, as Word draws them): cells by the lines — cells that touch, one of two lines
// written last, a heading over two columns, and a cell with two paragraphs
{ const d = await lib.PDFDocument.load(await makePdf([[['項目', 66, 78, 12], ['尺寸', 216, 78, 12], ['數量', 366, 78, 12],   // (尺寸 stands over two columns)
    ['長', 176, 102, 12], ['寬', 256, 102, 12], ['角鋼', 66, 126, 12], ['6000', 176, 126, 12], ['50', 256, 126, 12], ['12支', 366, 126, 12],
    ['合計', 66, 166, 12], ['12支', 366, 166, 12], ['第一行寫滿整個格子', 62, 198, 12], ['第二行', 62, 214, 12], ['甲：一', 176, 198, 12], ['乙：二', 176, 214, 12], ['9', 366, 198, 12]]])), p = d.getPage(0);
  const H = (y, a, b) => p.drawRectangle({x:a, y:842 - y, width:b - a, height:.5}), V = (x, a, b) => p.drawRectangle({x, y:842 - b, width:.5, height:b - a});
  for (const [y, a, b] of [[62, 60, 420], [86, 170, 330], [110, 60, 420], [134, 60, 420], [180, 60, 420], [222, 60, 420]]) H(y, a, b);
  V(60, 62, 222); V(170, 62, 222); V(250, 86, 180); V(330, 62, 222); V(420, 62, 222);
  await x.open('框線表格.pdf', Buffer.from(await d.save())); await x.tool('select');
  const {t, toasts} = await copy(0, [68, 74], [372, 194]), r = t.split('\n').map(l => l.split('\t'));
  check('a ruled table: every row in the same columns', r.length === 5 && r.every(l => l.length === 4), t);
  check('…a heading over two columns is in the first of them', r[0][0] === '項目' && r[0][1] === '尺寸' && r[0][2] === '' && r[0][3] === '數量' && r[1][1] === '長' && r[1][2] === '寬', r.slice(0, 2));
  check('…a cell of two lines is one cell, two short lines stay apart', r[4][0] === '第一行寫滿整個格子第二行' && r[4][1] === '甲：一 乙：二' && r[4][3] === '9', r[4]);
  check('…empty cells kept', r[3].join('|') === '合計|||12支', r[3]); check('…and it says so', toasts.some(s => /已複製表格（5 列 × 4 欄）/.test(s)), toasts);
  { const {t} = await copy(0, [66, 194], [86, 210]); check('text within one cell: as ordinary text', !t.includes('\t'), t); } }
await done(x);
