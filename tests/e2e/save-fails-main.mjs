// A save that cannot be done, the main process's side (main.js itself, with a stand-in for Electron): the reason is said in
// words, another place can be chosen at once, and a file already there keeps what it had.
import fs from 'fs';
import path from 'path';
import { TMP, dialogs, asked, handlers, call, check, done } from './_main.mjs';
const D = path.join(TMP, 'out'); fs.mkdirSync(D); const at = n => path.join(D, n), bytes = s => new TextEncoder().encode(s);
// a full disk: the file written beside the target is /dev/full (every write to it says ENOSPC)
const full = p => fs.symlinkSync('/dev/full', p + '.pdfeditor-tmp');
const run = async (ch, ...a) => { asked.length = 0; try { return {v:await call(ch, ...a)}; } catch (e) { return {thrown:String(e.message || e)}; } };

fs.writeFileSync(at('舊檔.pdf'), 'OLD OLD OLD OLD'); full(at('舊檔.pdf'));
dialogs.save = {filePath:at('舊檔.pdf')}; dialogs.box = {response:1};
let r = await run('file:save-as', '舊檔.pdf', bytes('NEW'), {});
let q = asked.find(x => x.kind === 'box');
check('磁碟滿了：說明原因，不會沒有反應', !!r.v && /沒有存成功/.test(r.v.error || '') && /空間不足/.test(r.v.error || ''), r);
check('原本在那裡的檔案沒有受損', fs.readFileSync(at('舊檔.pdf'), 'utf8') === 'OLD OLD OLD OLD', fs.readFileSync(at('舊檔.pdf'), 'utf8'));
check('沒有留下暫存檔', !fs.readdirSync(D).some(n => /tmp$/.test(n)), fs.readdirSync(D));
check('當場可以換一個位置', !!q && /換個位置/.test((q.buttons || []).join()) && /空間不足/.test(q.detail || ''), q && {b:q.buttons, d:q.detail});

dialogs.save = [{filePath:path.join(TMP, '沒有這個資料夾', 'a.pdf')}, {filePath:at('第二次.pdf')}]; dialogs.box = {response:0};
r = await run('file:save-as', 'a.pdf', bytes('NEW'), {}); q = asked.find(x => x.kind === 'box');
check('資料夾不見了：說明原因，換個位置就存好', r.v === at('第二次.pdf') && fs.readFileSync(at('第二次.pdf'), 'utf8') === 'NEW' && /連不到|找不到/.test(q && q.detail || ''), {v:r, d:q && q.detail});

dialogs.save = {filePath:at('舊檔.pdf')}; r = await run('file:save-as', '舊檔.pdf', bytes('NEWER'), {});
check('可以存時照常存（蓋過同名的檔案）', r.v === at('舊檔.pdf') && fs.readFileSync(at('舊檔.pdf'), 'utf8') === 'NEWER' && !asked.some(x => x.kind === 'box'), r);
dialogs.save = {canceled:true}; r = await run('file:save-as', 'a.pdf', bytes('NEW'), {});
check('按取消：什麼都沒有', r.v === null && asked.length === 1, r);

const ex = path.join(TMP, 'pics'); fs.mkdirSync(ex); dialogs.open = {canceled:false, filePaths:[ex]}; await call('export:choose-dir', ex, '');
fs.symlinkSync('/dev/full', path.join(ex, '圖.png'));
r = await run('export:write', ex, '', '圖.png', bytes('PNG')); check('轉存圖片寫不進去：說明原因', /空間不足/.test(r.thrown || ''), r);
full(at('b.docx')); r = await run('file:write', at('b.docx'), bytes('DOCX')); check('轉存 Word 寫不進去：說明原因', /空間不足/.test(r.thrown || ''), r);
// 直接儲存 over a file, the disk full
fs.writeFileSync(at('原檔.pdf'), 'ORIGINAL'); const st = fs.statSync(at('原檔.pdf')); full(at('原檔.pdf'));
r = await run('file:save-over', at('原檔.pdf'), bytes('NEW'), {expect:{mtimeMs:st.mtimeMs, size:st.size}});
check('直接儲存寫不進去：說明原因，原檔沒有受損', /空間不足/.test(r.v && r.v.error || '') && fs.readFileSync(at('原檔.pdf'), 'utf8') === 'ORIGINAL', r);
done();
