// A window being filled in is not lost by a click beside it; Esc asks first. Windows with nothing filled in still close.
import { start, makePdf, lib, check, done } from './_files.mjs';
const o = await start(), {pg, Ev, W} = o;
pg.setDefaultTimeout(2500);
const TXT = '#modal .mb :is(input:not([type]),input[type=text]):visible';
const outside = async () => { await pg.mouse.click(8, 450); await W(250); };
// 頁碼、浮水印: its text boxes show once something is ticked
const headOn = () => Ev(() => { const m = document.querySelector('#modal'); if (![...m.querySelectorAll('input')].some(x => (x.type === 'text') && x.offsetParent)) m.querySelectorAll('.mb input[type=checkbox]').forEach(c => { if (!c.checked) c.click(); }); }).then(() => W(200));
const over = () => Ev(() => { const x = document.querySelector('.ask-over'); return x ? x.innerText.replace(/\s+/g, ' ').trim() : ''; });
const pick = async t => { await pg.locator('.ask-over .mf button', {hasText:t}).click(); await W(250); };
await o.open('資料.pdf', await makePdf([[['第一頁', 60, 100, 20]], [['第二頁', 60, 100, 20]], [['第三頁', 60, 100, 20]]]));

for (const [act, name, sel] of [['pageMarks', '頁碼、浮水印', TXT], ['protectPdf', '加密另存', '#pwOpen'], ['properties', '文件屬性', TXT]]) {
  await o.act(act, 700); if (act === 'pageMarks') await headOn(); const f = pg.locator(sel).first();
  if (!await f.count()) { check(`${name}：找得到欄位`, false, await o.modal()); await o.esc(); continue; }
  await f.fill(''); await f.pressSequentially('王小明 abc'); const val = await f.inputValue(); await o.clear(); await outside();
  check(`${name}：填到一半點外面，視窗和內容都還在`, !!(await o.modal()) && await f.inputValue().catch(() => '') === val && val.includes('abc'), (await o.modal()).slice(0, 40));
  check('　有說怎麼關閉', (await o.toasts()).some(t => /取消/.test(t)), await o.toasts());
  if (!await o.modal()) continue;
  await o.esc(); check(`${name}：按 Esc 先問`, /放棄/.test(await over()), await over());
  await o.esc(); check('　再按 Esc：回去繼續填', !(await over()) && !!(await o.modal()) && await f.inputValue() === val);
  await o.esc(); if (await over()) await pick('放棄'); check('　按〔放棄〕才關閉', !(await o.modal()) && !(await over()));
}
// 填寫表單
{ const d = await lib.PDFDocument.create(), p = d.addPage([595, 842]), form = d.getForm();
  ['name', 'phone'].forEach((n, k) => { const f = form.createTextField(n); f.addToPage(p, {x:60, y:700 - 60 * k, width:200, height:24}); });
  await o.open('申請表.pdf', Buffer.from(await d.save())); await o.act('fillForm', 700);
  const f = pg.locator(TXT).first(); await f.pressSequentially('abc'); await outside();
  check('填寫表單：點外面不會不見', !!(await o.modal()) && await f.inputValue() === 'abc'); await o.esc(); check('　Esc 先問', /放棄/.test(await over())); if (await over()) await pick('放棄'); else await o.esc(); }
// 排列頁面: dragged, nothing typed
await pg.click('#tabbar .dtab'); await W(500); await pg.click('#p-thumbs .thumb', {button:'right'}); await W(200); await pg.click('[data-c="arrange"]'); await W(700);
if (await o.modal()) { const a = await pg.locator('#arGrid .ar-pg').nth(0).boundingBox(), b = await pg.locator('#arGrid .ar-pg').nth(2).boundingBox();
  await pg.mouse.move(a.x + 30, a.y + 40); await pg.mouse.down(); await pg.mouse.move(b.x + b.width - 4, b.y + 40, {steps:8}); await pg.mouse.up(); await W(300);
  await outside(); check('排列頁面：拖曳過以後點外面不會關', !!(await o.modal())); await o.esc(); check('　Esc 先問', /放棄/.test(await over()), await over()); if (await over()) await pick('放棄'); else if (await o.modal()) await o.esc(); } else check('排列頁面開得起來', false);
// nothing filled in: as before
await o.act('protectPdf', 600); await outside(); check('什麼都沒填：點外面照樣關閉', !(await o.modal()));
await o.act('protectPdf', 600); await o.esc(); check('什麼都沒填：Esc 照樣關閉', !(await o.modal()) && !(await over()));
await o.act('pageMarks', 600); await headOn(); await pg.locator(TXT).first().fill('x'); await pg.locator('#modal .mf button', {hasText:/^取消$/}).click(); await W(200); check('按〔取消〕：直接關閉，不多問', !(await o.modal()) && !(await over()));
await o.act('findTools', 600).catch(() => {}); if (!await o.modal()) { await pg.keyboard.press('Control+k'); await W(500); }
if (await o.modal()) { await pg.keyboard.type('分割'); await outside(); check('搜尋工具打了字：點外面照樣關閉', !(await o.modal()) && !(await over())); } else check('搜尋工具開得起來', false);
await done(o);
