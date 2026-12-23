// Pages chosen in the thumbnails are what a page tool works on (Chromium): its 頁面 box starts with them, not empty (which is every page).
import { start, makePdf, check, done } from './_files.mjs';
const x = await start(), {pg, Ev, W} = x; await x.open('五頁.pdf', await makePdf([1, 2, 3, 4, 5].map(k => [[`PAGE${k} 第${k}頁的文字`, 60, 100]])));
const range = () => Ev(() => { const i = document.querySelector('#modal [name=range]'); return i ? i.value : null; });
await x.thumbs(1, 2);
for (const [a, name] of [['grayPages', '轉成灰階'], ['flattenPages', '平面化'], ['resizePages', '調整頁面大小'], ['trimPages', '去白邊'], ['letterhead', '信紙抬頭'], ['longImage', '轉長圖'], ['exportText', '轉存文字']]) {
  await x.act(a); const r = await range(), m = await x.modal(); check(`選了第 2、3 頁 →「${name}」的頁面帶入 2-3，並且說明`, r === '2-3' && /選好的 2 頁/.test(m), [r, m.slice(0, 80)]); await x.esc(); }
await x.act('pageMarks', 600); { const r = await Ev(() => [document.querySelector('#hfRange').value, document.querySelector('#hfSome').value]); check('「頁碼、頁首頁尾、浮水印」套用到指定頁面 2-3', r.join() === 'some,2-3', r); }
await x.change(() => x.ok(100)); { const t = []; for (let i = 0; i < 5; i++) t.push(await x.text(i)); check('…套用後只有第 2、3 頁有頁碼', t.map(s => /共|\//.test(s)).join() === 'false,true,true,false,false', t); } await x.undo();
await x.act('ocrPdf', 600); check('「可搜尋 PDF」選到指定頁 2-3', (await Ev(() => [document.querySelector('#spSome').checked, document.querySelector('#spPages').value].join())) === 'true,2-3'); await x.esc();
await x.act('exportWord', 700); check('「轉存 Word」指定範圍 2-3', (await Ev(() => [document.querySelector('#wdScope').value, document.querySelector('#wdRange').value].join())) === 'range,2-3'); await x.esc();
await x.act('grayPages'); await x.change(() => x.ok(100)); { const im = await Ev(async () => (await Promise.all(window.__pdfapp.S.pages.map(async p => (await p.page.getOperatorList()).fnArray.some(f => f === pdfjsLib.OPS.paintImageXObject)))).join()); check('直接按下去：只有第 2、3 頁轉成灰階圖片', im === 'false,true,true,false,false', im); } await x.undo();
// one page (just the current one), all of them, or after 頁碼 was used on chosen pages once: every page, as before
await x.thumbs(3); await x.act('grayPages'); check('只點了一頁（目前頁）：照舊是空白，全部頁面', (await range()) === '' && !/選好的/.test(await x.modal())); await x.esc();
await x.act('pageMarks', 600); check('頁碼視窗也照舊是全部頁面，沒有記住上次帶入的範圍', (await Ev(() => document.querySelector('#hfRange').value)) === 'all'); await x.esc();
await x.thumbs(0, 4); await x.act('trimPages'); check('全部都選：空白就是全部', (await range()) === ''); await x.esc();
await done(x);
