// 修改原文 leaves the look of the text alone: the gaps in a line, the indents, the distance between lines, and the side it is set
// against (numbers to the right in a table, a title in the middle); also when it is opened and changed again.
import { start, makePdf, lib, fontkit, TTF, check, done } from './_files.mjs';
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(5000);
// the page's pieces of text: [words, left, right, baseline (from the top)]
const items = (i = 0) => Ev(async i => { const p = window.__pdfapp.S.pages[i], vp = p.vp1; return (await p.page.getTextContent()).items.filter(t => t.str.trim()).map(t => { const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]); return [t.str.trim(), +x.toFixed(1), +(x + t.width).toFixed(1), +y.toFixed(1)]; }); }, i);
const find = (l, s) => l.find(t => t[0].includes(s)) || [s + '？', NaN, NaN, NaN], near = (a, b, t = 1) => Math.abs(a - b) <= t;
const put = () => o.change(() => pg.keyboard.press('Escape'));
const click = async (x, y, i = 0) => { await o.tool('textbox'); await pg.mouse.click(...await o.at(i, x, y)); await pg.waitForFunction(() => !!window.__pdfapp.TBE()); await W(150); };
const drag = async (x1, y1, x2, y2, i = 0) => { await o.tool('textbox'); const a = await o.at(i, x1, y1), b = await o.at(i, x2, y2); await pg.mouse.move(...a); await pg.mouse.down(); await pg.mouse.move(...b, {steps:6}); await pg.mouse.up(); await pg.waitForFunction(() => !!window.__pdfapp.TBE()); await W(250); };
// where the editor shows some words, in page units: [left, right, middle]
const shown = s => Ev(s => { const el = document.querySelector('.tbed'), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const k = n.data.indexOf(s); if (k < 0) continue; const r = document.createRange(); r.setStart(n, k); r.setEnd(n, k + s.length); const q = r.getBoundingClientRect(), p = el.closest('.page').getBoundingClientRect(), z = window.__pdfapp.S.scale; return [(q.left - p.left) / z, (q.right - p.left) / z, (q.top + q.height / 2 - p.top) / z].map(v => +v.toFixed(1)); } return null; }, s);
const pdf = async draw => { const d = await lib.PDFDocument.create(); d.registerFontkit(fontkit); const f = await d.embedFont(TTF(), {subset:true}), p = d.addPage([595, 842]); const T = (s, x, y, z = 13) => p.drawText(s, {x, y:842 - y, size:z, font:f}), wd = (s, z = 13) => f.widthOfTextAtSize(s, z); draw({T, wd, p, R:(s, x, y, z = 13) => T(s, x - wd(s, z), y, z), C:(s, x, y, z = 13) => T(s, x - wd(s, z) / 2, y, z)}); return Buffer.from(await d.save()); };
let a, b, s;

// ---- the gaps in a line, and the distance between the lines
await o.open('條款.pdf', await makePdf([[['第一條　保養項目：空調主機與管路。', 72, 120], ['第二條　保養費用：每月付款。', 72, 150], ['第三條　付款方式：甲方於月底付款。', 72, 180], ['第四條　本合約一式兩份。', 72, 210]]]));
a = await items(); await click(200, 116); s = await shown('保養項目');
check('打開修改：全形空格後面的字還在原來的位置', s && near(s[0], find(a, '保養項目')[1]), [s, find(a, '保養項目')]);
await pg.keyboard.press('End'); await pg.keyboard.type('等'); await put(); b = await items();
check('改了字：空格後面的字沒有移動', near(find(b, '保養項目')[1], find(a, '保養項目')[1]) && near(find(b, '保養項目')[3], 120, .3), find(b, '保養項目'));
await o.undo();
await drag(60, 100, 420, 216); s = [await shown('第二條'), await shown('第四條')];
check('一次改四行：打開時行距不變', s[0] && s[1] && near(s[1][2] - s[0][2], 60), s);
await pg.keyboard.press('Control+End'); await pg.keyboard.type('謝謝'); await put(); b = await items();
check('　存下來：每一行都在原來的高度，空格後面的字也是', ['保養項目', '保養費用', '付款方式', '本合約'].every((t, k) => near(find(b, t)[3], 120 + 30 * k, .5) && near(find(b, t)[1], find(a, t)[1])), b);
await click(200, 176); s = [await shown('第二條'), await shown('第四條')]; check('　再打開來：行距還是一樣', s[0] && s[1] && near(s[1][2] - s[0][2], 60), s);
await pg.keyboard.press('Control+End'); await pg.keyboard.type('！'); await put(); b = await items(); check('　再改一次：高度還是一樣', ['保養項目', '本合約'].every((t, k) => near(find(b, t)[3], 120 + 90 * k, .5)), b);

// ---- indents, lines at different distances, other sizes, words set apart by a tab
await o.open('公文.pdf', await pdf(({T}) => { T('主旨', 72, 100, 18); T('說明：', 72, 140); T('一、依據合約辦理。', 98, 160); T('二、請於期限內回覆。', 98, 180); T('（一）附件一份。', 124, 215); T('承辦人', 72, 250); T('電話', 300, 250); }));
a = await items(); await drag(60, 82, 420, 256); await pg.keyboard.press('Control+End'); await pg.keyboard.type('：分機'); await put(); b = await items();
const same = ['主旨', '說明', '一、', '二、', '附件', '承辦人', '電話'].map(t => { const p = a.find(x => x[0].includes(t)), q = b.find(x => x[0].includes(t)); return [t, q ? +(q[1] - p[1]).toFixed(1) : null, q ? +(q[3] - p[3]).toFixed(1) : null]; });
check('縮排、不一樣的行距、字級、隔開的欄位都不變', same.every(([, x, y]) => x != null && near(x, 0, 2) && near(y, 0, .6)), same);
check('　標題的字級沒有變小', await Ev(async () => { const c = await window.__pdfapp.S.pages[0].page.getTextContent(), t = c.items.find(t => t.str.includes('主旨')); return Math.round(Math.hypot(t.transform[2], t.transform[3])) === 18; }));

// ---- set against the right, or in the middle
const cells = ({T, R, C, p, wd}) => {
  C('設備報價單', 297.5, 72, 24); ['1,200', '35,000', '800'].forEach((t, k) => { T(['保養費', '零件費', '運費'][k], 80, 142 + k * 28); C(['1', '12', '3'][k], 270, 142 + k * 28); R(t, 500, 142 + k * 28); });
  for (let k = 0; k < 4; k++) p.drawLine({start:{x:70, y:718 - k * 28}, end:{x:510, y:718 - k * 28}, thickness:.7}); for (const x of [70, 240, 300, 510]) p.drawLine({start:{x, y:718}, end:{x, y:634}, thickness:.7});
  T('備註：以上金額未稅，', 72, 300); T('有效期限三十天。', 72, 320); R('中華民國一一五年一月', 523, 380); R('合計', 460, 420); R('39,000', 500, 440); R('1,950', 500, 460); R('40,950', 500, 480);
};
await o.open('報價.pdf', await pdf(cells)); a = await items();
const edit = async (x, y, t) => { await click(x, y); await pg.keyboard.press('Control+a'); await pg.keyboard.type(t); const s = await shown(t); await put(); return [s, find(await items(), t)]; };
{ const [s, q] = await edit(485, 138, '1,234,500'); check('表格裡靠右的數字：改長了還是靠右', near(q[2], 500) && near(q[3], 142, .3), q); check('　修改時看到的也一樣', s && near(s[1], 500), s); }
{ await click(480, 138); await pg.keyboard.press('Control+a'); await pg.keyboard.type('9'); await put(); const q = (await items()).find(t => t[0] === '9'); check('　再改短：還是靠右', q && near(q[2], 500) && near(q[3], 142, .3), q); }
{ const [, q] = await edit(269, 138, '1000'); check('表格裡置中的數字：還是置中', near((q[1] + q[2]) / 2, 270), q); }
{ const [s, q] = await edit(297, 64, '冷卻水塔設備保養報價單'); check('置中的標題：改長了還是置中', near((q[1] + q[2]) / 2, 297.5) && near(q[3], 72, .3), [s, q]); }
{ const [, q] = await edit(100, 138, '冷卻水塔保養費'); check('靠左的項目：還是靠左', near(q[1], 80), q); }
{ const [, q] = await edit(120, 296, '備註：以上金額已含稅與運費，'); check('一般的段落：還是靠左', near(q[1], 72), q); }
{ const [, q] = await edit(485, 436, '139,000'); check('沒有格線、靠右對齊的一欄數字：還是靠右', near(q[2], 500), q); }
{ const [, q] = await edit(470, 376, '中華民國一一五年十二月三十一日'); check('靠右的日期：還是靠右', near(q[2], 523), q); }
b = await items(); check('　其他的字都沒有動', ['35,000', '零件費', '有效期限', '40,950'].every(t => near(find(b, t)[1], find(a, t)[1], .2) && near(find(b, t)[3], find(a, t)[3], .2)), b.length);

// ---- the side can be chosen while editing
await o.open('靠左.pdf', await makePdf([[['一般文字', 200, 120]]])); await click(215, 116);
const press = k => Ev(k => { const b = document.querySelector(`#hint [data-tba="${k}"]`); if (b) b.click(); return !!b; }, k);
check('修改原文時可以選靠左、置中、靠右', await press('right')); a = await shown('一般文字'); check('　選了靠右：字還在原來的位置', a && near(a[0], 200, 1.5), a);
await pg.keyboard.press('Control+a'); await pg.keyboard.type('改成比較長的一般文字'); await put(); b = find(await items(), '改成比較長'); check('　改長了：往左邊長', near(b[2], 256, 1.5) && b[1] < 150, b);
// ---- a paragraph: its first line set in, the lines full to the right edge. It is not text set right (v4.42.1)
{ const Z = n => '保養合約內容應依照雙方約定辦理並於期限內完成各項工作不得無故拖延或變更其中任何條款內容'.slice(0, n), z = 13.2, ln = (n, y, x = 60) => [Z(n), x, y, z], at = async y => find((await items()).map(t => [String(t[3]), ...t.slice(1)]), String(y)), cut = async (n = 6) => { await pg.keyboard.press('End'); for (let k = 0; k < n; k++) await pg.keyboard.press('Backspace'); };
  const one = async (what, lines, y, x0) => { await o.open(what + '.pdf', await makePdf([lines])); await click(200, y - 4); await cut(); await put(); const t = (await items()).find(t => near(t[3], y, .5)); check(`內文刪幾個字，左邊不動：${what}`, t && near(t[1], x0), t); };
  await one('縮排的第一行寫滿', [ln(34, 100, 86.4), ln(36, 120), ln(12, 140)], 100, 86.4);
  await one('縮排的第一行寫滿，段落很長', [ln(34, 100, 86.4), ln(36, 120), ln(36, 140), ln(36, 160), ln(20, 180)], 100, 86.4);
  await one('兩行的段落，改第二行', [ln(20, 60), ln(34, 100, 86.4), ln(36, 120), ln(34, 160, 86.4), ln(36, 180)], 120, 60);
  await one('兩行的段落，改第一行', [ln(20, 60), ln(34, 100, 86.4), ln(36, 120), ln(34, 160, 86.4), ln(36, 180)], 160, 86.4);
  await one('縮排的一行，兩邊留白剛好一樣', [ln(36, 100), ln(36, 120), ln(30, 140), ln(32, 160, 86.4), ln(36, 180), ln(9, 200)], 160, 86.4);
  await one('頁面上只有兩行，都寫滿，改第二行', [ln(34, 100, 86.4), ln(36, 120)], 120, 60);
  await o.open('兩行一起改.pdf', await makePdf([[ln(34, 100, 86.4), ln(36, 120), ln(12, 140), ln(20, 200)]])); await drag(55, 84, 540, 126); await cut(); await put(); const l = await items(), p = l.find(t => near(t[3], 100, .5)), q = l.find(t => near(t[3], 120, .5)); check('　一次選兩行（都寫滿）：刪字後左邊不動', p && q && near(q[1], 60) && near(p[1], 86.4, 14), [p, q]);
  // and text that is set right stays so beside a paragraph
  await o.open('長標題.pdf', await pdf(({T, C}) => { C('設備保養合約書暨附件清單補充協議內容說明', 297.5, 70, 20); C('（本協議自簽訂日起生效，雙方均應遵守）', 297.5, 95, z); T(Z(34), 86.4, 130, z); T(Z(36), 60, 150, z); T(Z(12), 60, 170, z); }));
  for (const [y, n] of [[70, '長的標題'], [95, '標題下面的一行小字']]) { await click(297, y - 4); await cut(4); await put(); const t = (await items()).find(t => near(t[3], y, .5)); check(`段落上面${n}：還是置中`, t && near((t[1] + t[2]) / 2, 297.5, 1.5), t); }
  await o.open('靠右的落款 二.pdf', await pdf(({T, R}) => { T(Z(34), 86.4, 100, z); T(Z(36), 60, 120, z); T(Z(12), 60, 140, z); R('立合約書人：範例股份有限公司', 535.2, 200); R('代表人：王小明', 535.2, 225); R('中華民國一一五年一月一日', 535.2, 250); }));
  await click(500, 221); await pg.keyboard.press('End'); await pg.keyboard.type('（簽章）'); await put(); const t = (await items()).find(t => near(t[3], 225, .5)); check('段落下面靠右的落款：還是靠右', t && near(t[2], 535.2, 1.5), t);
}
await done(o);
