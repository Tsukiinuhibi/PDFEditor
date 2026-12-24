// A save that cannot be done, the window's side: said in the program, the document still marked as not saved.
import { start, makePdf, check, done } from './_files.mjs';
const o = await start(), {Ev, W} = o;
await o.open('報告.pdf', await makePdf([[['第一頁', 60, 100, 20]]]));
await o.change(() => o.act('rotR', 100).catch(() => {}));
const fail = how => Ev(how => { window.desktop.saveAs = how === 'throw' ? async () => { throw new Error('ENOSPC: no space left on device, write'); } : async () => ({error:'沒有存成功：磁碟空間不足，放不下「報告.pdf」'}); window.desktop.encryptPdf = async b => ({bytes:b}); }, how);
let rejected = 0; o.pg.on('pageerror', () => { rejected++; });
for (const how of ['throw', 'error']) {
  await fail(how); await o.clear(); await o.act('saveAsNew', 900);
  check(`另存新檔失敗（${how === 'throw' ? '意外錯誤' : '主程式說明的'}）：有說沒有存成功`, (await o.toasts()).some(t => /沒有存成功/.test(t)), await o.toasts());
  check('　文件仍然算是還沒存', await o.S('dirty') === true && await o.S('name') === '報告.pdf', [await o.S('dirty'), await o.S('name')]);
  await o.clear(); await Ev(() => window.__pdfapp.saveFile && window.__pdfapp.saveFile('圖.png', new Blob(['x']))); await W(300);
  check('　下載圖片、摘要等也有說', (await o.toasts()).some(t => /沒有存成功/.test(t)), await o.toasts());
}
check('沒有未處理的錯誤', rejected === 0, rejected);
await done(o);
