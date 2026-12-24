// 右鍵回到選取: a right-click on the document no longer opens the page menu; on an empty spot it goes back to the
// select tool from any tool (finishing what was being drawn); on an object it selects it; notes keep their menu.
import { launch } from './_env.mjs';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };
const { app } = await launch('rc1.pdf');
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForTimeout(3000);
const A = win.evaluate.bind(win);
const P = (i, x, y) => A(([i, x, y]) => { const r = window.__pdfapp.S.els[i].getBoundingClientRect(), s = window.__pdfapp.S.scale; return [r.left + x * s, r.top + y * s]; }, [i, x, y]);
// a point of page i scrolled into the middle of the viewer first, then its window coordinates
const see = async (i, x, y) => {
  await A(([i, x, y]) => { const S = window.__pdfapp.S, vw = document.querySelector('#viewer'), vr = vw.getBoundingClientRect(), r = S.els[i].getBoundingClientRect();
    vw.scrollTop += r.top + y * S.scale - (vr.top + vr.height / 2); vw.scrollLeft += r.left + x * S.scale - (vr.left + vr.width / 2); }, [i, x, y]);
  await win.waitForTimeout(350); return P(i, x, y);
};
const anns = (i, sub) => A(async ([i, sub]) => (await window.__pdfapp.getAnns(i)).filter(a => !sub || a.subtype === sub).map(a => ({id:a.id, sub:a.subtype, contents:a.contents, x:a.x, y:a.y, w:a.w, h:a.h})), [i, sub]);
const tool = async t => { await A(t => window.__pdfapp.setTool(t), t); await win.waitForTimeout(250); if (await A(() => document.querySelector('#mask').classList.contains('show'))) { await win.keyboard.press('Escape'); await win.waitForTimeout(250); } };
const curTool = () => A(() => window.__pdfapp.S.tool);
const objMenu = () => A(() => { const c = document.querySelector('#ctx'); return c.style.display === 'block' && c.classList.contains('fmx'); });
const menu = () => A(() => { const c = document.querySelector('#ctx'); return c.style.display === 'block' ? [...c.querySelectorAll('button[data-c]')].map(b => b.dataset.c) : null; });
const rclick = async xy => { await win.mouse.click(...xy, {button:'right'}); await win.waitForTimeout(700); };
const click = async xy => { await win.mouse.click(...xy); await win.waitForTimeout(300); };
const drag = async (a, b) => { await win.mouse.move(...a); await win.mouse.down(); await win.mouse.move(...b, {steps:6}); await win.mouse.up(); await win.waitForTimeout(700); };
const blank = () => see(0, 60, 780);   // an empty spot of page 1 (no annotation there)

// ---- part 1: an empty spot goes back to the select tool -------------------------------------------------------------
await tool('rect'); await drag(await see(0, 200, 300), await P(0, 300, 360));
const rect = (await anns(0, 'Square'))[0];
await tool('select'); await click(await see(0, rect.x + 4, rect.y + rect.h / 2));
const sel0 = await A(() => window.__pdfapp.sel());
await rclick(await blank());
check('選取: a right-click on an empty spot opens the menu of the page and drops the selection', !!sel0 && /加便利貼/.test(await A(() => document.querySelector('#ctx').innerText)) && (await curTool()) === 'select' && (await A(() => window.__pdfapp.sel())) === null, {sel0, menu:await menu(), tool:await curTool()});
await win.keyboard.press('Escape'); await win.waitForTimeout(200);
const back = [];
for (const t of ['textbox', 'note', 'rect', 'pen', 'eraser', 'highlight', 'extract', 'ocr', 'stamp', 'hand', 'fill']) {
  await tool(t); const was = await curTool();
  await rclick(await blank());
  back.push({t, was, now:await curTool(), menu:await menu()});
  if (await menu()) { await win.keyboard.press('Escape'); await win.waitForTimeout(200); }
}
check('every tool: a right-click on an empty spot goes back to 選取, no menu', back.every(r => r.was === r.t && r.now === 'select' && r.menu === null), back.filter(r => !(r.was === r.t && r.now === 'select' && r.menu === null)));
let ft0 = (await anns(0, 'FreeText')).length;
await tool('textbox'); await rclick(await blank());
check('文字方塊: a right-click no longer starts a text box', (await anns(0, 'FreeText')).length === ft0 && (await A(() => window.__pdfapp.TBE())) === null);
// what was being made is kept
await tool('textbox'); await click(await see(0, 100, 620)); await win.keyboard.type('右鍵前的字'); await win.waitForTimeout(200);
await rclick(await blank()); await win.waitForTimeout(800);
const fts = await anns(0, 'FreeText');
check('文字方塊 being typed in, then a right-click: the text is kept, back to 選取', fts.length === ft0 + 1 && fts.some(a => (a.contents || '').includes('右鍵前的字')) && (await curTool()) === 'select', {fts, tool:await curTool()});
await tool('note'); await click(await see(0, 420, 560)); await win.keyboard.type('右鍵前的便利貼'); await win.waitForTimeout(200);
await rclick(await blank()); await win.waitForTimeout(800);
check('a new 便利貼 being typed in, then a right-click: the note is kept, back to 選取', (await anns(0, 'Text')).some(a => a.contents === '右鍵前的便利貼') && (await curTool()) === 'select', {notes:await anns(0, 'Text'), tool:await curTool()});
const ink0 = (await anns(0, 'Ink')).length;
await tool('pen'); await drag(await see(0, 100, 100), await P(0, 160, 140));
await rclick(await blank()); await win.waitForTimeout(800);
check('畫筆: the stroke is kept', (await anns(0, 'Ink')).length === ink0 + 1 && (await curTool()) === 'select', (await anns(0, 'Ink')).length);
const pg0 = (await anns(0, 'Polygon')).length;
await tool('polygon'); for (const [x, y] of [[100, 200], [170, 200], [135, 260]]) await click(await see(0, x, y));
await rclick(await blank()); await win.waitForTimeout(800);
check('多邊形 with 3 points, then a right-click: drawn, back to 選取', (await anns(0, 'Polygon')).length === pg0 + 1 && (await curTool()) === 'select', (await anns(0, 'Polygon')).length);
await tool('polygon'); await click(await see(0, 300, 500));
await rclick(await blank()); await win.waitForTimeout(500);
check('多邊形 with 1 point, then a right-click: nothing drawn, no error message', (await anns(0, 'Polygon')).length === pg0 + 1 && !(await A(() => !!document.querySelector('#toasts .toast.err'))) && (await curTool()) === 'select');
const all0 = (await anns(0)).length;
await tool('fill'); await win.click('#hint [data-s="mode"][data-v="nodes"]'); await win.waitForTimeout(300);
for (const [x, y] of [[400, 100], [480, 100], [440, 160]]) await click(await see(0, x, y));
await rclick(await blank()); await win.waitForTimeout(1000);
check('填色 by nodes with 3 nodes, then a right-click: filled, back to 選取', (await anns(0)).length === all0 + 1 && (await curTool()) === 'select', {before:all0, after:(await anns(0)).length});
await tool('ocr'); await drag(await see(0, 60, 60), await P(0, 420, 130)); await win.waitForTimeout(1500);
const ocrOpen = await A(() => !!document.querySelector('#ocrPanel'));
await rclick(await blank());
check('文字辨識 with its results open, then a right-click: the results close, back to 選取', ocrOpen && !(await A(() => !!document.querySelector('#ocrPanel'))) && (await curTool()) === 'select', {ocrOpen, tool:await curTool()});
// between the pages, the thumbnails, a note
const gap = await A(() => { const S = window.__pdfapp.S, a = S.els[0].getBoundingClientRect(), b = S.els[1].getBoundingClientRect(); return [a.left + a.width / 2, (a.bottom + b.top) / 2]; });
await A(() => { const vw = document.querySelector('#viewer'), S = window.__pdfapp.S, a = S.els[0].getBoundingClientRect(), vr = vw.getBoundingClientRect(); vw.scrollTop += a.bottom - (vr.top + vr.height / 2); });
await win.waitForTimeout(300);
const gap2 = await A(() => { const S = window.__pdfapp.S, a = S.els[0].getBoundingClientRect(), b = S.els[1].getBoundingClientRect(); return [a.left + a.width / 2, (a.bottom + b.top) / 2]; });
const onGap = await A(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && !e.closest('.page') && !!e.closest('#viewer'); }, gap2);
await tool('pen'); await rclick(gap2);
check('between two pages: a right-click goes back to 選取', onGap && (await curTool()) === 'select', {onGap, gap, gap2, tool:await curTool()});
await win.click('.thumb[data-i="0"]', {button:'right'}); await win.waitForTimeout(400);
check('the thumbnails keep the page menu', ((await menu()) || []).includes('del'), await menu());
await win.keyboard.press('Escape'); await win.waitForTimeout(200);
const note = (await anns(0, 'Text')).find(a => a.contents === '右鍵前的便利貼');
await tool('pen'); await rclick(await see(0, note.x + note.w / 2, note.y + note.h / 2));
check('a note keeps its own menu', ((await menu()) || []).includes('edit'), await menu());
await win.keyboard.press('Escape'); await win.waitForTimeout(200);


// ---- part 2: a right-click on an object selects it -----------------------------------------------------------------------
const sq = (await anns(0, 'Square'))[0], onSq = () => see(0, sq.x + 4, sq.y + sq.h / 2);
await tool('pen'); await rclick(await onSq());
const s1 = await A(() => window.__pdfapp.sel());
check('畫筆: a right-click on a rectangle goes back to 選取, selects it and opens its menu (v4.7.0)', (await curTool()) === 'select' && s1?.id === sq.id && await objMenu(), {tool:await curTool(), s1});
const poly = (await anns(0, 'Polygon'))[0];
await click(await see(0, poly.x + poly.w / 2, poly.y + poly.h * 0.6));
const s2a = await A(() => window.__pdfapp.sel());
await rclick(await onSq());
const s2 = await A(() => window.__pdfapp.sel());
check('選取 with another object selected: a right-click on the rectangle selects it', s2a?.id === poly.id && s2?.id === sq.id, {s2a, s2});
await win.keyboard.press('Escape'); await win.waitForTimeout(300);   // (v4.7.0: the object's menu from the right-click above closed first; the object stays selected)
const barXY = await A(() => { const b = document.querySelector('.abar'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.left + 6, r.top + r.height / 2]; });
if (barXY) await rclick(barXY);
check('a right-click on the bar beside the selection: still selected, no menu', !!barXY && (await A(() => window.__pdfapp.sel()))?.id === sq.id && (await menu()) === null, {barXY, sel:await A(() => window.__pdfapp.sel())});

// a stroke still being written when an object is right-clicked: the object stays selected after the save
await tool('pen'); await drag(await see(0, 330, 430), await P(0, 380, 460));
await rclick(await onSq()); await win.waitForTimeout(1500);
const s3 = await A(() => window.__pdfapp.sel());
check('畫筆 stroke still being written, then a right-click on the rectangle: it stays selected', (await curTool()) === 'select' && s3?.id === sq.id, {tool:await curTool(), s3});
// Windows: the menu event comes when the right button is released (a person holds it about 0.1 s)
const ft1 = (await anns(0, 'FreeText')).length;
await tool('textbox'); await click(await see(0, 100, 700)); await win.keyboard.type('視窗順序'); await win.waitForTimeout(200);
const wxy = await blank();
await A(([x, y]) => { const t = document.elementFromPoint(x, y); t.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, cancelable:true, composed:true, button:2, buttons:2, clientX:x, clientY:y, pointerType:'mouse', isPrimary:true})); }, wxy);
await win.waitForTimeout(80);
await A(([x, y]) => { const t = document.elementFromPoint(x, y); t.dispatchEvent(new PointerEvent('pointerup', {bubbles:true, cancelable:true, composed:true, button:2, buttons:0, clientX:x, clientY:y, pointerType:'mouse', isPrimary:true})); t.dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, composed:true, button:2, clientX:x, clientY:y})); }, wxy);
await win.waitForTimeout(1500);
const fts2 = await anns(0, 'FreeText');
check('Windows order: typing in a text box, then a right-click (menu event on release) → the text is kept, back to 選取', fts2.length === ft1 + 1 && fts2.some(a => (a.contents || '').includes('視窗順序')) && (await curTool()) === 'select', {n:fts2.length, ft1, tool:await curTool()});

// ---- part 3 (v1.0.51) -------------------------------------------------------------------------------------------------
const errs = []; win.on('pageerror', e => errs.push(e.message));
await win.keyboard.press('Escape'); await tool('select');
const selNow = () => A(() => window.__pdfapp.sel());
// more tools: 簽名 (its pad closed), 數位簽章, 直線, 箭頭, 橢圓, 雲狀 — a right-click on an empty spot goes back to 選取
const back2 = [];
await A(() => { const c = document.createElement('canvas'); c.width = 30; c.height = 10; window.__pdfapp.S.sigImg = c.toDataURL('image/png'); window.__pdfapp.S.sigAspect = 3; });   // (a signature drawn already: no pad)
for (const t of ['signature', 'digisign', 'line', 'arrow', 'ellipse', 'cloud']) {
  await tool(t); const was = await curTool();
  await rclick(await blank());
  back2.push({t, was, now:await curTool(), menu:await menu()});
  if (await menu()) { await win.keyboard.press('Escape'); await win.waitForTimeout(200); }
}
check('more tools (簽名, 數位簽章, 直線, 箭頭, 橢圓, 雲狀): a right-click on an empty spot goes back to 選取', back2.every(r => r.was === r.t && r.now === 'select' && r.menu === null), back2);
// 多邊形線條 with 2 points, then a right-click: drawn
const pl0 = (await anns(0, 'PolyLine')).length;
await tool('polyline'); await click(await see(0, 300, 640)); await click(await P(0, 380, 690));
await rclick(await blank());
check('多邊形線條 with 2 points, then a right-click: drawn, back to 選取', (await anns(0, 'PolyLine')).length === pl0 + 1 && (await curTool()) === 'select', {n:(await anns(0, 'PolyLine')).length, pl0});
// a polygon finished by a right-click inside it: drawn, and not selected (the right-click was to finish it)
const pg1 = (await anns(0, 'Polygon')).length;
await tool('polygon'); await see(0, 470, 600);
for (const [x, y] of [[420, 560], [520, 560], [470, 640]]) await click(await P(0, x, y));
await rclick(await P(0, 470, 585));
const selPoly = await selNow();
check('多邊形 finished by a right-click inside it: drawn, back to 選取, nothing selected', (await anns(0, 'Polygon')).length === pg1 + 1 && (await curTool()) === 'select' && !selPoly, {selPoly});
// a right-click on the selected object itself: still selected
await tool('select'); await click(await onSq());
await rclick(await onSq());
check('a right-click on the selected object itself: it stays selected, its menu opens (v4.7.0)', (await selNow())?.id === sq.id && await objMenu(), {sel:await selNow()});
// a right-click while a selected object is being dragged (left button held): the drag ends, nothing moves, no error
const sqB = (await anns(0, 'Square')).find(a => a.id === sq.id), e0 = errs.length;
const o0 = await onSq();
await win.mouse.move(...o0); await win.mouse.down();
await win.mouse.move(o0[0] + 30, o0[1] + 20, {steps:4}); await win.waitForTimeout(150);
await win.mouse.down({button:'right'}); await win.mouse.up({button:'right'}); await win.waitForTimeout(600);
for (let k = 1; k <= 5; k++) { await win.mouse.move(o0[0] + 30 + k * 10, o0[1] + 20 + k * 5); await win.waitForTimeout(40); }
await win.mouse.up(); await win.waitForTimeout(1500);
const sqA = (await anns(0, 'Square')).find(a => a.id === sq.id);
check('a right-click while dragging a selected object: the drag ends there, nothing moves, no error', Math.abs(sqA.x - sqB.x) < .5 && Math.abs(sqA.y - sqB.y) < .5 && errs.length === e0, {sqB, sqA, errs:errs.slice(e0)});
// Esc while dragging a selected object: the same
await click(await onSq());
const e1 = errs.length, o1 = await onSq();
await win.mouse.move(...o1); await win.mouse.down();
await win.mouse.move(o1[0] + 30, o1[1] + 20, {steps:4}); await win.waitForTimeout(150);
await win.keyboard.press('Escape'); await win.waitForTimeout(300);
for (let k = 1; k <= 5; k++) { await win.mouse.move(o1[0] + 30 + k * 10, o1[1] + 20 + k * 5); await win.waitForTimeout(40); }
await win.mouse.up(); await win.waitForTimeout(1500);
const sqC = (await anns(0, 'Square')).find(a => a.id === sq.id);
check('Esc while dragging a selected object: the drag ends there, nothing moves, no error', Math.abs(sqC.x - sqB.x) < .5 && Math.abs(sqC.y - sqB.y) < .5 && errs.length === e1, {sqB, sqC, errs:errs.slice(e1)});
// (final review) a right-click while a line's end is dragged (the click on the line itself): the drag ends there, the line unchanged
const ln0r = (await anns(0, 'Line')).map(a => a.id);
await tool('line'); await win.mouse.move(...await see(0, 150, 610)); await win.mouse.down(); await win.mouse.move(...await P(0, 260, 610), {steps:5}); await win.mouse.up(); await win.waitForTimeout(1200);
const lnR = (await anns(0, 'Line')).find(a => !ln0r.includes(a.id));
await tool('select'); await click(await P(0, lnR.x + lnR.w / 2, lnR.y + lnR.h / 2)); await win.waitForTimeout(600);
const L0 = (await anns(0, 'Line')).find(a => a.id === lnR.id), e2 = errs.length;
const ehs = await win.locator('.asel .eh').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }));
const eh = ehs.sort((p, q) => q[0] - p[0])[0];   // the right end
await win.mouse.move(...eh); await win.mouse.down();
await win.mouse.move(eh[0] - 20, eh[1] + 2, {steps:4}); await win.waitForTimeout(150);
await win.mouse.down({button:'right'}); await win.mouse.up({button:'right'}); await win.waitForTimeout(500);
await win.mouse.move(eh[0] - 40, eh[1] + 30, {steps:4});
await win.mouse.up(); await win.waitForTimeout(1800);
const L1 = (await anns(0, 'Line')).find(a => a.id === lnR.id);
check('a right-click while a line\'s end is dragged: the drag ends there, the line unchanged, no error', !!L0 && !!L1 && Math.abs(L1.x - L0.x) < .5 && Math.abs(L1.w - L0.w) < .5 && Math.abs(L1.h - L0.h) < .5 && errs.length === e2, {L0, L1, errs:errs.slice(e2)});
await win.keyboard.press('Escape'); await win.waitForTimeout(300);
// (final review) a polygon of one point, then a right-click on an object: the drawing is dropped and the object selected
await tool('polygon'); await click(await see(0, 470, 700));
await rclick(await onSq());
check('多邊形 with one point, then a right-click on an object: dropped, and the object is selected', (await curTool()) === 'select' && (await selNow())?.id === sq.id, {tool:await curTool(), sel:await selNow()});
await win.keyboard.press('Escape'); await win.waitForTimeout(300);
// note A open for writing, then a right-click on note B: A is written and closed before B's menu
await tool('note'); await click(await see(0, 480, 250)); await win.keyboard.type('便利貼乙'); await rclick(await blank());
const nA = (await anns(0, 'Text')).find(a => a.contents === '右鍵前的便利貼'), nB = (await anns(0, 'Text')).find(a => a.contents === '便利貼乙');
await rclick(await see(0, nA.x + 6, nA.y + 6));
if (await menu()) { await win.click('#ctx button[data-c="edit"]'); await win.waitForTimeout(700); }
await win.keyboard.press('End'); await win.keyboard.type('改'); await win.waitForTimeout(200);
await rclick(await see(0, nB.x + 6, nB.y + 6));
const menuB = await menu(), openA = await A(() => !!document.querySelector('.npop'));
await win.keyboard.press('Escape'); await win.waitForTimeout(900);
check('note A open for writing, then a right-click on note B: A is written and closed, B\'s menu shows', !!nA && !!nB && !!menuB && !openA && (await anns(0, 'Text')).some(a => a.contents === '右鍵前的便利貼改'), {menuB, openA, texts:(await anns(0, 'Text')).map(a => a.contents)});

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});   // unsaved changes: no asking
