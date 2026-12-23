// Ctrl+V (Chromium): a picture (a screenshot) or words copied in another program are put on the page at the pointer; what was copied here last
// is still what is pasted, until something newer is copied elsewhere.
import { start, makePdf, check, done } from './_files.mjs';
const x = await start(), {pg, Ev, W} = x; await pg.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
await x.open('文件.pdf', await makePdf([[['第一頁的內容', 60, 100]], [['第二頁的內容', 60, 100]]]));
const image = () => Ev(async () => { const c = document.createElement('canvas'); c.width = 400; c.height = 240; const g = c.getContext('2d'); g.fillStyle = '#26c'; g.fillRect(0, 0, 400, 240); const b = await new Promise(r => c.toBlob(r)); await navigator.clipboard.write([new ClipboardItem({'image/png':b})]); }), words = t => Ev(t => navigator.clipboard.writeText(t), t);
const anns = i => Ev(async i => (await window.__pdfapp.S.pages[i].page.getAnnotations()).map(a => ({s:a.subtype, r:a.rect.map(Math.round), t:(a.contentsObj || {}).str || (a.textContent || []).join('\n')})), i), mid = r => [(r[0] + r[2]) / 2, 842 - (r[1] + r[3]) / 2], near = (a, b, e = 6) => Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e;
const paste = async () => { await x.clear(); const v = await x.ver(); await pg.keyboard.press('Control+v'); await pg.waitForFunction(v => window.__pdfapp.S.version !== v, v, {timeout:4000}).catch(() => {}); await W(600); };
await image(); await pg.mouse.move(...await x.at(0, 300, 330)); await paste(); { const a = await anns(0); check('截圖後按 Ctrl+V：圖片貼在滑鼠的位置，已經選好', a.length === 1 && a[0].s === 'Stamp' && near(mid(a[0].r), [300, 330]) && await Ev(() => document.querySelectorAll('.asel').length) > 0, [a, await x.toasts()]); }
await words('貼上的第一行\r\n第二行 hello'); await pg.mouse.move(...await x.at(0, 200, 480)); await paste(); { const a = (await anns(0)).filter(a => a.s === 'FreeText'); check('在別的程式複製文字後按 Ctrl+V：貼成文字方塊', a.length === 1 && /貼上的第一行\s*第二行 hello/.test(a[0].t), [await anns(0), await x.toasts()]); }
{ const n = (await anns(0)).length; await words('很長的一段文字，貼上時要自動換行，不可以超出頁面右邊。'.repeat(6)); await pg.mouse.move(...await x.at(0, 420, 560)); await paste(); const a = (await anns(0)).slice(n); check('很長的文字：自動換行，不超出頁面', a.length === 1 && a[0].r[0] >= 0 && a[0].r[2] <= 595 && a[0].r[1] >= 0, a); }
// what was copied here
await x.thumbs(1); await pg.keyboard.press('Control+c'); await W(700); await x.clear(); await pg.keyboard.press('Control+v'); await W(1200); check('在這裡複製頁面後按 Ctrl+V：照舊貼上頁面', await x.n() === 3, [await x.n(), await x.toasts()]); await x.undo();
await image(); await pg.mouse.move(...await x.at(1, 300, 400)); const n1 = (await anns(1)).length; await pg.click('#p-thumbs [data-i="1"]'); await pg.mouse.move(...await x.at(1, 300, 400)); await paste(); check('複製頁面之後又截圖：貼的是比較新的截圖', await x.n() === 2 && (await anns(1)).length === n1 + 1, [await x.n(), await x.toasts()]);
await pg.keyboard.press('Control+c'); await W(700); await pg.mouse.move(...await x.at(1, 200, 600)); await paste(); check('複製物件後按 Ctrl+V：照舊貼上物件', (await anns(1)).length === n1 + 2 && await x.n() === 2, [await anns(1), await x.toasts()]);
await words('（PDF 工作台：已複製第 9 頁，在 PDF 工作台按 Ctrl+V 貼上）'); await Ev(() => 0); await paste(); check('在另一個視窗複製的頁面：說明，不會把說明文字貼上去', (await anns(1)).length === n1 + 2, await x.toasts());
await words(''); await paste(); const n2 = (await anns(1)).length;   // (nothing on the clipboard: what was copied here)
// writing in a box is not touched
await x.act('compare', 300).catch(() => {}); await x.esc(); await words('搜尋字'); await pg.keyboard.press('Control+f'); await W(200); await pg.keyboard.press('Control+v'); await W(300); check('在輸入框裡貼上：照常貼進輸入框', (await Ev(() => document.querySelector('#findQ').value)) === '搜尋字' && (await anns(1)).length === n2);
await done(x);
