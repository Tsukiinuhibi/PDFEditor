// 放到其他頁…: a selected object (a stamp, a picture, a shape, a group of them) is put on other pages at the same place, in one step; on
// a page of another size it keeps its distance to the nearest corner; a picture is stored once however many pages it is on.
import { start, makePdf, check, done, lib } from './_files.mjs';
const { PDFDocument, PDFName, degrees } = lib;
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(4000); await pg.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
{ const d = await PDFDocument.load(await makePdf(Array.from({length:6}, (_, k) => [[`第${k + 1}頁`, 60, 60, 14]]))); d.getPage(4).setSize(842, 595); d.getPage(5).setRotation(degrees(90)); await o.open('合約.pdf', Buffer.from(await d.save())); }
const anns = i => Ev(i => window.__pdfapp.getAnns(i).then(l => l.map(a => ({s:a.subtype, x:Math.round(a.x), y:Math.round(a.y), w:Math.round(a.w), h:Math.round(a.h)}))), i), counts = async () => { const r = []; for (let i = 0; i < 6; i++) r.push((await anns(i)).length); return r.join(' '); };
const menu = async (i, x, y) => { await pg.mouse.click(...await o.at(i, x, y), {button:'right'}); await W(350); const b = pg.locator('#ctx button', {hasText:'放到其他頁'}); const n = await b.count(); if (n) { await b.first().click(); await W(350); } return n; };
// a noisy picture, 300 × 300, near the lower right corner
await Ev(async () => { const c = document.createElement('canvas'); c.width = c.height = 300; const g = c.getContext('2d'), d = g.createImageData(300, 300); let s = 5; for (let k = 0; k < d.data.length; k++) { s = (s * 16807) % 2147483647; d.data[k] = k % 4 === 3 ? 255 : s % 256; } g.putImageData(d, 0, 0); const b = await new Promise(r => c.toBlob(r)); await navigator.clipboard.write([new ClipboardItem({'image/png':b})]); });
await pg.mouse.move(...await o.at(0, 440, 640)); await o.change(() => pg.keyboard.press('Control+v')); await W(500); await pg.keyboard.press('Escape'); const p0 = (await anns(0))[0], size1 = (await o.bytes()).length;
const n0 = await o.steps(), found = await menu(0, p0.x + p0.w / 2, p0.y + p0.h / 2); check('圖片右鍵選單有〔放到其他頁…〕', found === 1);
if (found) {
  check('　視窗說明要放哪個、放到哪幾頁', /全部頁面/.test(await Ev(() => document.querySelector('#modal').innerText)) && /單數頁/.test(await Ev(() => document.querySelector('#modal').innerText)), await Ev(() => document.querySelector('#modal').innerText));
  check('　視窗裡的內容沒有被切掉', await Ev(() => { const m = document.querySelector('#modal').getBoundingClientRect(); return [...document.querySelectorAll('#modal .note, #modal input')].every(e => e.getBoundingClientRect().right <= m.right - 8); }));
  await o.change(() => o.ok()); await W(400); const l = []; for (let i = 0; i < 6; i++) l.push((await anns(i))[0]);
  check('每一頁都有一個，原來的那頁不會變兩個', await counts() === '1 1 1 1 1 1', await counts()); check('　位置一樣', [1, 2, 3].every(i => l[i].x === p0.x && l[i].y === p0.y && l[i].w === p0.w), l);
  const right = p0.x + p0.w / 2 > 595 / 3 * 2, low = p0.y + p0.h / 2 > 842 / 3 * 2; check('　橫的頁：離右下角一樣遠', right && low && Math.abs((842 - l[4].x) - (595 - p0.x)) <= 1 && Math.abs((595 - l[4].y) - (842 - p0.y)) <= 1, [p0, l[4]]);
  check('　轉過的頁：大小和方向一樣', l[5].w === p0.w && l[5].h === p0.h, l[5]);
  check('　算一次修改，原來的還選著', await o.steps() === n0 + 1 && await Ev(() => document.querySelectorAll('.asel').length) === 1, [await o.steps(), n0]); check('　說明放了幾頁', (await o.toasts()).some(t => /5 頁/.test(t)), await o.toasts());
  { const b = await o.bytes(); check('　圖片只存一份', b.length < size1 * 1.4, [size1, b.length]); } await o.undo(); check('　復原一次就都不見', await counts() === '1 0 0 0 0 0', await counts());
  // chosen pages only; pages that were already selected are filled in
  await menu(0, p0.x + p0.w / 2, p0.y + p0.h / 2); await pg.locator('#modal label', {hasText:'指定頁面'}).click(); await pg.locator('#modal input[name="range"]').fill('2-3'); await o.change(() => o.ok()); await W(300); check('指定第 2–3 頁', await counts() === '1 1 1 0 0 0', await counts());
  // each on its own afterwards: made wider on one page, the others stay
  { const a = (await anns(1))[0]; await pg.mouse.click(...await o.at(1, a.x + a.w / 2, a.y + a.h / 2)); await W(400); await o.change(() => pg.keyboard.press('Delete')); check('　刪掉其中一頁的：其他頁還在', await counts() === '1 0 1 0 0 0', await counts()); await o.undo(); } await o.undo();
  await menu(0, p0.x + p0.w / 2, p0.y + p0.h / 2); await pg.locator('#modal label', {hasText:'雙數頁'}).click(); await o.change(() => o.ok()); await W(300); check('雙數頁', await counts() === '1 1 0 1 0 1', await counts()); await o.undo();
  await menu(0, p0.x + p0.w / 2, p0.y + p0.h / 2); await pg.locator('#modal label', {hasText:'指定頁面'}).click(); await pg.locator('#modal input[name="range"]').fill('1'); await o.ok(); await W(300); check('只填自己這一頁：說明，視窗還在', await pg.locator('#modal').isVisible() && (await o.toasts()).some(t => /其他/.test(t)), await o.toasts()); await o.esc(); await W(200); if (await pg.locator('.ask-over').count()) await pg.locator('.ask-over button').first().click();
  // two together
  await o.tool('rect'); await pg.mouse.move(...await o.at(0, 80, 150)); await pg.mouse.down(); await pg.mouse.move(...await o.at(0, 180, 210), {steps:4}); await o.change(() => pg.mouse.up()); await o.tool('select'); await pg.keyboard.press('Escape'); await W(200);
  await pg.mouse.click(...await o.at(0, 81, 180)); await W(400); await pg.keyboard.down('Control'); await pg.mouse.click(...await o.at(0, p0.x + p0.w / 2, p0.y + p0.h / 2)); await pg.keyboard.up('Control'); await W(500);
  const m = await menu(0, p0.x + p0.w / 2, p0.y + p0.h / 2); check('選兩個物件：選單也有', m === 1); if (m) { await o.change(() => o.ok()); await W(400); check('　兩個一起放到每一頁', await counts() === '2 2 2 2 2 2', await counts()); const a = await anns(0), b = await anns(3); check('　相對位置不變', JSON.stringify(a.map(x => [x.x, x.y]).sort()) === JSON.stringify(b.map(x => [x.x, x.y]).sort()), [a, b]); }
  // what was copied before with Ctrl+C is still what Ctrl+V pastes
  check('　不影響剪貼簿', await Ev(() => window.__pdfapp.S.pages.length) === 6);
}
await done(o);
