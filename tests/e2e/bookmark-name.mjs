// A new bookmark is named by itself: the words selected on the page (it then points at them), else the page's title; 「第 N 頁」 only when
// the page has none.
import { start, makePdf, lib, check, done } from './_files.mjs';
const { PDFDocument, PDFName, PDFDict, PDFArray, PDFHexString, PDFString } = lib, N = k => PDFName.of(k);
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(4000);
const HEAD = ['測試工程股份有限公司', 60, 40, 18], body = (y, n = 6) => Array.from({length:n}, (_, k) => [`承包商應依照圖說施工，並於期限內完成第${k + 1}項工作，不得延誤。`, 60, y + k * 24, 12]);
await o.open('手冊.pdf', await makePdf([
  [HEAD, ['第二章　施工', 60, 90, 22], ...body(140)], [HEAD, ['施工計畫說明', 200, 100, 16], ...body(140)], [HEAD, ...body(100)], [HEAD, ['三、驗收', 60, 90, 12], ...body(120)],
  [HEAD, ['第三章', 250, 90, 20], ['品質管理', 240, 118, 20], ...body(170)], [], [HEAD, ['7', 290, 800, 30], ...body(100)], [['報 價 單', 230, 90, 24], ...body(150)], [['附件一', 270, 400, 14]], [HEAD, ['12 月 24 日', 60, 90, 12], ...body(120)], [HEAD, ['2.1 工程概要', 60, 90, 12], ...body(120)]]));
await Ev(() => document.querySelector('[data-tab="marks"]').click()); await W(500);
const start_ = async i => { await Ev(i => window.__pdfapp.scrollToPage(i), i); await W(400); await Ev(() => document.querySelector('#p-marks [data-bm="add"]').click()); await W(500); return Ev(() => { const n = document.querySelector('#p-marks input.bm-ren'); return n && {v:n.value, all:n.selectionEnd - n.selectionStart === n.value.length, on:document.activeElement === n}; }); };
const drop = async () => { await pg.keyboard.press('Escape'); await W(250); };
const want = ['第二章 施工', '施工計畫說明', '第 3 頁', '三、驗收', '第三章 品質管理', '第 6 頁', '第 7 頁', '報價單', '附件一', '第 10 頁', '2.1 工程概要'], why = ['章名', '比內文大的標題（不是每頁都有的公司名稱）', '只有內文：第 N 頁', '和內文一樣大的「三、」', '分兩行的章名', '空白頁：第 N 頁', '頁碼不算標題', '字中間有空格的標題', '只有一行字', '開頭是日期：不算標題', '數字編號的標題'];
for (let i = 0; i < want.length; i++) { const r = await start_(i); check(`第 ${i + 1} 頁 ${why[i]}`, r && r.v === want[i] && r.all && r.on, r); await drop(); }
const marks = async () => { const d = await PDFDocument.load(await o.bytes()), ol = d.catalog.lookupMaybe(N('Outlines'), PDFDict), out = []; for (let n = ol && ol.lookupMaybe(N('First'), PDFDict); n; n = n.lookupMaybe(N('Next'), PDFDict)) { const dest = n.lookup(N('Dest'), PDFArray); out.push([n.lookup(N('Title'), PDFString, PDFHexString).decodeText(), d.getPages().findIndex(p => p.ref === dest.get(0)) + 1, Math.round(842 - dest.get(3).asNumber())]); } return out; };
{ await start_(0); await o.change(() => pg.keyboard.press('Enter')); check('按 Enter 就加好', JSON.stringify(await marks()) === '[["第二章 施工",1,0]]', await marks()); }
{ await start_(1); await pg.keyboard.insertText('我的名稱'); await o.change(() => pg.keyboard.press('Enter')); check('直接打字：換成自己的名稱', (await marks())[1][0] === '我的名稱', await marks()); }
{ const n = await o.steps(); await start_(4); await pg.mouse.click(...await o.at(4, 400, 600)); await W(400); check('沒有打字就點別的地方：和以前一樣不加', await o.steps() === n, await marks()); }
// the words selected
await o.tool('select'); await Ev(() => window.__pdfapp.scrollToPage(3)); await W(400); { const p = await o.at(3, 62, 188), q = await o.at(3, 205, 188); await pg.mouse.move(...p); await W(150); await pg.mouse.down(); await pg.mouse.move(...q, {steps:6}); await pg.mouse.up(); await W(200); }
await Ev(() => document.querySelector('#p-marks [data-bm="add"]').click()); await W(400); { const v = await Ev(() => (document.querySelector('#p-marks input.bm-ren') || {}).value); check('選了字：用選取的字', /^承包商應依照圖說施工/.test(v || ''), v); await o.change(() => pg.keyboard.press('Enter')); const m = (await marks()).pop(); check('　書籤指到那一行', m[1] === 4 && m[2] > 160 && m[2] < 185, m); }
{ const p = await o.at(3, 62, 212), q = await o.at(3, 150, 212); await pg.mouse.move(...p); await W(150); await pg.mouse.down(); await pg.mouse.move(...q, {steps:6}); await pg.mouse.up(); await W(200); await pg.mouse.click((p[0] + q[0]) / 2, p[1], {button:'right'}); await W(250); const has = await Ev(() => { const b = [...document.querySelectorAll('#ctx button')].find(b => /加成書籤/.test(b.textContent)); if (b) b.click(); return b ? true : [document.querySelector('#ctx').innerText.slice(0, 200), document.querySelectorAll('.tsel').length]; }); await W(500); const v = await Ev(() => (document.querySelector('#p-marks input.bm-ren') || {}).value); check('選取的字按右鍵：也可以加成書籤', has === true && /^承包商應依照/.test(v || ''), [has, v]); await drop(); }
{ await Ev(() => window.__pdfapp.scrollToPage(7)); await W(400); const r = await start_(7); check('選取的字已經捲到看不到：用這一頁的標題', r.v === '報價單', r); await drop(); }
await done(o);
