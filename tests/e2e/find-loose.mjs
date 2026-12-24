// 尋找 does not mind the commas of a number (1200 = 1,200) or spaces beside Chinese characters (王小明 = 王 小 明); English words
// still need their spaces. 取代 changes those too, a number written the way it was.
import { start, makePdf, check, done } from './_files.mjs';
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(4000);
const L = (t, y, x = 60) => [t, x, y, 14];
await o.open('報價.pdf', await makePdf([
  [L('總價 1,200 元', 60), L('訂金 1200 元', 90), L('立約人：王 小 明', 120), L('承辦人：王小明', 150), L('合', 180), L('約', 180, 88), L('書', 180, 116), L('合　約　書', 510), L('合約書', 210),
    L('依第 3 條辦理', 240), L('依第3條辦理', 270), L('new line and newline', 300), L('編號 12,34 與 1234', 330), L('大額 1,234,567 元', 360), L('日期１，５００元', 390),
    L('本件由乙方負責保管，並於期滿後三日內交還承辦窗口的王 小', 450), L('明先生，逾期另計。', 470)]]));
await pg.keyboard.press('Control+f'); await W(250);
const box = pg.locator('#findBar input').first();
const find = async q => { await box.fill(q); await pg.waitForFunction(q => { const f = window.__pdfapp.find(); return !f || !f.done || f.done.startsWith(q + '|'); }, q, {timeout:3000}).catch(() => {}); await W(450);
  return Ev(() => { const t = document.querySelector('#findBar').innerText.match(/\/\s*(\d+)|／\s*(\d+)/); return {n:t ? +(t[1] || t[2]) : 0, marks:document.querySelectorAll('.fhit,.fh,.findhit,[class*=fhit]').length, bar:document.querySelector('#findBar').innerText.replace(/\s+/g, ' ').slice(0, 80)}; }); };
let r;
r = await find('1200'); check('找 1200：也找到 1,200', r.n === 2, r);
r = await find('1,200'); check('找 1,200：也找到 1200', r.n === 2, r);
r = await find('1234567'); check('找 1234567：找到 1,234,567', r.n === 1, r);
r = await find('1500'); check('全形的 １，５００ 也一樣', r.n === 1, r);
r = await find('1234'); check('12,34 不是千分位：不算', r.n === 2, r);   // (1234, and in 1,234,567)
r = await find('王小明'); check('找王小明：也找到王 小 明，跨行的也是', r.n === 3, r);
r = await find('王 小 明'); check('　反過來也是', r.n === 3, r);
r = await find('合約書'); check('標題字距很開的「合 約 書」也找得到', r.n === 3, r);
r = await find('第3條'); check('第 3 條＝第3條', r.n === 2, r); r = await find('第 3 條'); check('　反過來也是', r.n === 2, r);
r = await find('newline'); check('英文的空格仍然有分別', r.n === 1, r); r = await find('new line'); check('　（new line）', r.n === 1, r);
r = await find('甲方'); check('沒有的字：找不到', r.n === 0, r);
// replaced: every way it was written
const all = async (q, to) => { await find(q); if (!await pg.locator('#findBar [data-fa="all"], #findBar [data-fa="replaceall"], #findBar [data-fa="repall"]').first().isVisible().catch(() => false)) { const t = pg.locator('#findBar [data-fa="rep"], #findBar [data-fa="toggle"], #findBar [data-fa="replace"]').first(); if (await t.count()) await t.click(); await W(200); }
  await pg.locator('#findBar input').nth(1).fill(to); await o.change(() => pg.locator('#findBar button', {hasText:'全部取代'}).click()); await W(500); return (await o.text(0)).replace(/\s+/g, ' '); };
let t = await all('王小明', '李大華'); check('全部取代：王 小 明 也換掉', !/王 ?小/.test(t) && (t.match(/李 ?大 ?華/g) || []).length >= 2, t); await o.undo();
t = await all('1200', '1350'); check('數字照原本的寫法：1,200 → 1,350，1200 → 1350', /1,350 元/.test(t) && /1350 元/.test(t) && !/1,?200/.test(t), t); await o.undo();
t = await all('1,200', '9,800'); check('　反過來也是', /9,800 元/.test(t) && /9800 元/.test(t), t); await o.undo();
await done(o);
