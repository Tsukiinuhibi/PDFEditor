// A file changed on the disk while its tab is open, and opened again: asked whether to load the new version; changes made
// here and not saved are never dropped without a word.
import { start, makePdf, check, done } from './_files.mjs';
const o = await start(), {pg, Ev, W} = o; pg.setDefaultTimeout(3000);
const mk = t => makePdf([[[t + '-1', 60, 100, 20]], [[t + '-2', 60, 100, 20]], [[t + '-3', 60, 100, 20]]]);
let clock = 1700000000000;
const disk = async (n, b, {touch = true} = {}) => { await o.put(n, b); if (touch) clock += 60000; await Ev(([n, m, s]) => { window.__stat = window.__stat || {}; window.__stat['C:\\docs\\' + n] = {mtimeMs:m, size:s}; window.desktop.statFile = async p => window.__stat[p] || null; }, [n, clock, b.length]); };
const again = async n => { await o.clear(); await Ev(p => { window.__pick = [p]; window.__pdfapp.actions.open(); }, 'C:\\docs\\' + n); await W(900); };
const over = () => Ev(() => { const x = document.querySelector('.ask-over'); return x ? x.innerText.replace(/\s+/g, ' ').trim() : ''; });
const pick = async t => { const b = pg.locator('.ask-over .mf button', {hasText:t}); if (await b.count()) { await b.first().click(); await W(1000); } };
const tabs = () => Ev(() => [...document.querySelectorAll('.dtab .nm')].map(t => t.textContent));
await disk('別的.pdf', await mk('別的')); await disk('合約.pdf', await mk('舊的')); await disk('後面.pdf', await mk('後面'));
for (const n of ['別的.pdf', '合約.pdf', '後面.pdf']) await o.open(n);
await pg.locator('.dtab', {hasText:'合約'}).click(); await W(400); await Ev(() => window.__pdfapp.scrollToPage(2)); await W(400);

await again('合約.pdf'); check('沒有改過：只切到那個分頁，不多問', !(await over()) && (await tabs()).length === 3 && (await o.toasts()).some(t => /已經開啟/.test(t)), await o.toasts());
await disk('合約.pdf', await mk('舊的')); { const b = await o.bytes(); await disk('合約.pdf', b); }
await again('合約.pdf'); check('只有時間變了、內容一樣：不問', !(await over()) && (await tabs()).length === 3, await over());

await disk('合約.pdf', await mk('新的')); await again('合約.pdf');
check('外面改過了：問要不要載入新的', /合約\.pdf/.test(await over()) && /載入新的/.test(await over()), await over());
await pick('留著'); check('　〔留著目前的〕：內容和分頁都不變', (await o.text(0)).includes('舊的-1') && (await tabs()).length === 3, [await o.text(0), await tabs()]);
await again('合約.pdf'); await pick('載入新的');
check('　〔載入新的內容〕：看到新的內容', (await o.text(0)).includes('新的-1'), await o.text(0));
check('　還是同一個位置的分頁，不會多一個', (await tabs()).join() === '別的.pdf,合約.pdf,後面.pdf', await tabs());
check('　停在原本看的那一頁', await o.S('current') === 2, await o.S('current'));
check('　不算有修改', await o.S('dirty') === false); await again('合約.pdf'); check('　再開一次：已經是新的，不問', !(await over()));

// changes made here, not saved
await o.change(() => Ev(() => { window.__pdfapp.mutate('測試', d => { d.setTitle('改過'); }); }));
await disk('合約.pdf', await mk('更新')); await again('合約.pdf');
check('這裡有沒存的修改：說清楚', /沒有?儲存|還沒存|未儲存/.test(await over()), await over());
check('　預設不是放棄修改', !/放棄/.test(await Ev(() => (document.querySelector('.ask-over .mf .pri') || {}).textContent || '放棄')));
await pick('另開分頁'); check('　〔另開分頁〕：兩份都在', (await o.text(0)).includes('更新-1') && (await tabs()).filter(t => t === '合約.pdf').length === 2, [await o.text(0), await tabs()]);
await again('合約.pdf'); check('　再開一次：切到新的那一份，不問', !(await over()) && (await o.text(0)).includes('更新-1'), [await over(), await o.text(0)]);
await pg.locator('.dtab', {hasText:'合約'}).first().click(); await W(500);
await disk('合約.pdf', await mk('最後')); await again('合約.pdf'); await pg.keyboard.press('Escape'); await W(300);
check('　按 Esc：什麼都不變', await Ev(() => window.__pdfapp.S.pages.length) === 3 && (await tabs()).length === 4, await tabs());

// Word: the file changed since it was turned into a PDF
await Ev(() => { window.__word = 0; }); const W1 = [...await mk('表格一')], W2 = [...await mk('表格二')];
await Ev(([a, b]) => { window.desktop.word = {zone:async () => 0, cancel:async () => {}, detect:async () => ({ok:false}), open:async () => ({ok:true, data:new Uint8Array(window.__word++ ? b : a)})}; }, [W1, W2]);
await disk('表.docx', Buffer.from('PK1')); await again('表.docx'); await W(800); check('Word 檔開好了', (await o.text(0)).includes('表格一-1'), await o.text(0));
await again('表.docx'); check('　沒改過：不重新轉', !(await over()) && await Ev(() => window.__word) === 1);
await disk('表.docx', Buffer.from('PK22')); await again('表.docx'); check('　Word 檔改過：也會問', /表\.docx/.test(await over()), await over()); await pick('載入新的'); await W(800);
check('　重新轉成 PDF，換成新的內容', (await o.text(0)).includes('表格二-1') && (await tabs()).filter(t => /^表/.test(t)).length === 1, [await o.text(0), await tabs()]);
await done(o);
