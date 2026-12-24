// 修改原文: pages made at random (one or two columns, paragraphs with the first line set in, a title, a signature block at the right):
// every line is opened, and must be taken as what it is (running text left, the title in the middle, the signature right).
// node edit-side-random.mjs [seed …]
import { start, lib, fontkit, TTF, check, done } from './_files.mjs';
const o = await start(), {pg, Ev, W} = o, seeds = process.argv.slice(2).map(Number); if (!seeds.length) seeds.push(3, 7);
for (const seed0 of seeds) {
let sd = seed0 * 7919 + 13; const rnd = (a, b) => { sd = (sd * 1103515245 + 12345) % 2147483648; return a + Math.floor(sd / 2147483648 * (b - a + 1)); };
const ZH = '保養合約內容應依照雙方約定辦理並於期限內完成各項工作不得無故拖延或變更其中任何條款內容若有異議得以書面提出由雙方協商解決之';
let n = 0; const bad = [];
const d = await lib.PDFDocument.create(); d.registerFontkit(fontkit); const f = await d.embedFont(TTF(), {subset:true}), plan = [];
for (let k = 0; k < 4; k++) { const p = d.addPage([595, 842]), l = []; plan.push(l); const T = (s, x, y, z, want) => { p.drawText(s, {x, y:842 - y, size:z, font:f}); const w = f.widthOfTextAtSize(s, z); l.push([x + w / 2, y - z * .35, want, s, x, x + w]); }, wd = (s, z) => f.widthOfTextAtSize(s, z);
  const z = rnd(20, 28) / 2, cols = rnd(1, 2), W0 = cols === 1 ? rnd(26, 36) : rnd(13, 17), left = cols === 1 ? (595 - W0 * z) / 2 : 50, title = ZH.slice(0, rnd(4, 14)); T(title, 297.5 - wd(title, z * 1.6) / 2, 60, z * 1.6, 'center');
  for (let c = 0; c < cols; c++) { let y = 110; const x = left + c * (W0 * z + 30); for (let q = 0; q < rnd(2, 4); q++) { const ind = rnd(0, 3) ? 2 : 0, len = rnd(1, 4); let s0 = rnd(0, 10); for (let r = 0; r < len; r++) { const last = r === len - 1, m = W0 - (r ? 0 : ind), t = (ZH + ZH).slice(s0, s0 + (last && len > 1 ? rnd(3, m) : last ? rnd(Math.max(3, m - 6), m) : m)); T(t, x + (r ? 0 : ind * z), y, z, ''); y += z * 1.5; } y += z * rnd(0, 1); } }
  if (cols === 1) for (const [s, y] of [['立合約書人：範例股份有限公司', 700], ['代表人：王小明', 722], ['中華民國一一五年一月一日', 744]]) T(s, left + W0 * z - wd(s, z), y, z, 'right'); }
await o.open(`隨機${seed0}.pdf`, Buffer.from(await d.save())); await o.tool('textbox');
for (let i = 0; i < plan.length; i++) for (const [x, y, want, s, a, b] of plan[i]) { await pg.mouse.click(...await o.at(i, x, y)); try { await pg.waitForFunction(() => !!window.__pdfapp.TBE(), null, {timeout:3000}); } catch { bad.push([i, 'no editor', s]); continue; } const al = await Ev(() => document.querySelector('.tbed').dataset.align || ''); n++; if (al !== want) bad.push([`種子${seed0}第${i + 1}頁`, want || 'left', '→', al || 'left', s.length + '字', a.toFixed(0), b.toFixed(0), y.toFixed(0), s.slice(0, 8)]); await pg.keyboard.press('Escape'); await pg.waitForFunction(() => !window.__pdfapp.TBE()); }
check(`種子 ${seed0}：${n} 行都判斷正確`, n > 30 && !bad.length, bad.map(b => b.join(' ')));
}
await done(o);
