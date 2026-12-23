/* v4.37.9: what gets in the way while working — notices over an open menu, a split that does nothing, file fields that look
   like the system's, ▾ menus without keys, windows without the focus, 轉存成圖片 cut off in a small window, the old red */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openBrowser } from './_browser.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PDF = 'C:\\docs\\範例.pdf', {browser, page:pg} = await openBrowser([PDF]);
const Ev = pg.evaluate.bind(pg), W = ms => pg.waitForTimeout(ms); let bad = 0; const errors = []; pg.on('pageerror', e => errors.push(e.message));
const check = (n, ok, x = '') => { if (!ok) bad++; console.log(ok ? '✔' : '✘', n, typeof x === 'string' ? x : JSON.stringify(x)); };
pg.setDefaultTimeout(6000);
const act = a => Ev(a => { window.__pdfapp.actions[a](); }, a);
const shown = s => Ev(s => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; }, s);
const toasts = () => Ev(() => [...document.querySelectorAll('.toast')].map(x => x.textContent));
const clear = () => Ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
const open = async a => { await act(a); await pg.waitForSelector('#mask.show'); await W(250); };
const close = async () => { if (await Ev(() => document.querySelector('#mask').classList.contains('show'))) await pg.locator('#modal .mf button', {hasText:/^(取消|關閉)$/}).first().click(); await W(120); };
const png = fs.readFileSync(path.join(ROOT, 'app', 'img', 'logo.png'));
try {
  await pg.setViewportSize({width:1366, height:768});
  await Ev(f => { window.__pick = [f]; window.__pdfapp.actions.open(); }, PDF);
  await pg.waitForFunction(() => window.__pdfapp.S.pages.length > 0, null, {timeout:30000}); await W(1200);

  // 1. notices and menus
  const z = s => Ev(s => +getComputedStyle(document.querySelector(s)).zIndex || 0, s);
  await pg.click('.dtab', {button:'right'}); await W(250);
  check('an open right-click menu is above the notices', await shown('#ctx') && await z('#ctx') > await z('#toasts'), [await z('#ctx'), await z('#toasts')]); await pg.keyboard.press('Escape'); await W(100);
  await pg.click('[data-amenu="openm"] .sp-arr'); await W(150);
  check('… and a ▾ menu', await shown('#toolMenu') && await z('#toolMenu') > await z('#toasts'));

  // 4. keys in the ▾ menus
  const inMenu = () => Ev(() => { const a = document.activeElement; return a && a.closest('#toolMenu') ? [...document.querySelectorAll('#toolMenu button')].indexOf(a) : -1; });
  await pg.keyboard.press('ArrowDown'); check('↓: the first item', await inMenu() === 0, await inMenu());
  await pg.keyboard.press('ArrowDown'); check('↓ again: the second', await inMenu() === 1);
  await pg.keyboard.press('ArrowUp'); await pg.keyboard.press('ArrowUp'); check('↑ from the first: the last', await inMenu() === await Ev(() => document.querySelectorAll('#toolMenu button').length) - 1);
  const top0 = await Ev(() => document.querySelector('#viewer').scrollTop); await pg.keyboard.press('Home'); check('Home: the first, the page not moved', await inMenu() === 0 && await Ev(() => document.querySelector('#viewer').scrollTop) === top0);
  await pg.keyboard.press('Escape'); await W(80); check('Esc closes it, back on its button', !(await shown('#toolMenu')) && await Ev(() => !!document.activeElement.closest('[data-amenu="openm"]')));
  await pg.keyboard.press('ArrowDown'); await W(80); check('↓ on the button opens it', await shown('#toolMenu') && await inMenu() === 0);
  await pg.keyboard.press('Escape'); await pg.click('[data-menu="drawMenu"] .sp-arr'); await W(100); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('Enter'); await W(250);
  check('Enter takes the item (繪圖 ▾, the third: 矩形)', !(await shown('#toolMenu')) && await Ev(() => window.__pdfapp.S.tool) === 'rect', await Ev(() => window.__pdfapp.S.tool));
  await Ev(() => window.__pdfapp.setTool('select')); await pg.click('#bAids'); await W(120); const aid = await shown('#aidMenu'); await pg.keyboard.press('Escape'); await W(80); check('輔助工具 ▾: Esc too', aid && !(await shown('#aidMenu')));
  await pg.click('[data-amenu="openm"] .sp-arr'); await pg.keyboard.press('Control+f'); await W(300); check('another key closes the menu and does what it does', !(await shown('#toolMenu')) && await shown('#findBar')); await pg.keyboard.press('Escape'); await W(100);

  // 8. icons, one hint at a time
  await pg.click('[data-amenu="openm"] .sp-arr'); await W(100);
  const ic = await Ev(() => [...document.querySelectorAll('#toolMenu button svg')].map(s => s.innerHTML)); check('開啟 ▾: every item its own icon', ic.length > 10 && new Set(ic).size === ic.length, [ic.length, new Set(ic).size]);
  await pg.keyboard.press('Escape'); await clear(); await Ev(() => { window.__pdfapp.S.lastHintTool = null; });
  for (const t of ['pen', 'textbox', 'ocr', 'stamp']) { await Ev(t => window.__pdfapp.setTool(t), t); await W(100); }
  check('tools changed quickly: one hint, the last one', (await toasts()).length === 1 && /戳記/.test((await toasts())[0]), await toasts()); await Ev(() => window.__pdfapp.setTool('select')); await clear();

  // 2. 分割
  await open('splitPdf'); check('分割, 4 pages: 2 at a time (4 would give the same file)', await pg.inputValue('#spN') === '2', await pg.inputValue('#spN')); await close();

  // 3. file fields
  const one = {name:'測試圖.png', mimeType:'image/png', buffer:png};
  for (const [a, n, required, files] of [['idCopy', 2, 1, one], ['signatureImage', 1, 1, one], ['textPdf', 1, 1, {name:'a.txt', mimeType:'text/plain', buffer:Buffer.from('hi')}], ['letterhead', 1, 0, one], ['repair', 1, 1, {name:'b.pdf', mimeType:'application/pdf', buffer:Buffer.from('%PDF-')}], ['bates', 1, 1, [{name:'b.pdf', mimeType:'application/pdf', buffer:Buffer.from('%PDF-')}, {name:'c.pdf', mimeType:'application/pdf', buffer:Buffer.from('%PDF-')}]]]) {
    await open(a); const btn = pg.locator('#modal .file-pick');
    const native = await Ev(() => [...document.querySelectorAll('#modal input[type=file]')].filter(i => i.getClientRects().length).length);
    if (native || await btn.count() !== n) { check(`${a}: 選擇檔案… buttons, not the system's`, false, [native, await btn.count()]); await close(); continue; }
    let said = true; if (required) { await clear(); await pg.click('#modal .mf .pri'); await W(150); said = await shown('#mask') && (await toasts()).some(t => /請先選擇/.test(t)); }
    let asked = 0; const count = () => asked++; pg.on('filechooser', count);
    const [fc] = await Promise.all([pg.waitForEvent('filechooser'), btn.first().click()]); await fc.setFiles(files); await W(200); pg.off('filechooser', count);
    const name = await pg.locator('#modal .file-name').first().textContent();
    check(`${a}: a button in the app's look, asks once, shows the file${required ? '; without one it says so' : ''}`, said && asked === 1 && (Array.isArray(files) ? /2 個檔案/.test(name) : name === files.name), [said, asked, name]); await close();
  }

  await Ev(() => window.__pdfapp.setTool('digisign')); await W(200); const b = await pg.locator('.page').first().boundingBox(); await pg.mouse.move(b.x + 100, b.y + 100); await pg.mouse.down(); await pg.mouse.move(b.x + 350, b.y + 200, {steps:4}); await pg.mouse.up(); await W(500);
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#modal .file-pick')]); await fc.setFiles({name:'憑證.pfx', mimeType:'application/x-pkcs12', buffer:Buffer.from('x')}); await W(150);
  check('數位簽章: the certificate file too', await pg.textContent('#modal .file-name') === '憑證.pfx' && !(await shown('#p12f'))); await close(); await Ev(() => window.__pdfapp.setTool('select'));

  // 6. the focus goes to the window, and stays there
  const out = [], loose = [], typing = [];
  for (const a of ['compressPdf', 'pageMarks', 'splitPdf', 'mergePdf', 'batch', 'ocrPdf', 'resizePages', 'letterhead', 'exportImages', 'exportText', 'readAloud', 'idCopy', 'properties', 'scanPdf', 'settings', 'findTools', 'openUrl']) {
    await act(a); await W(350); if (!(await Ev(() => document.querySelector('#mask').classList.contains('show')))) continue;
    const inside = () => Ev(() => document.querySelector('#modal').contains(document.activeElement)); if (!(await inside())) out.push(a);
    if (await Ev(() => { const e = document.activeElement; return e.matches('input[type=text],input[type=number],input[type=url],input[type=search],input:not([type]),textarea'); })) typing.push(a);
    for (const k of ['Shift+Tab', 'Tab', 'Tab']) { await pg.keyboard.press(k); if (!(await inside())) { loose.push(a + ' ' + k); break; } }
    await pg.keyboard.press('Escape'); await W(200); if (await Ev(() => document.querySelector('#mask').classList.contains('show'))) { out.push(a + ' (Esc)'); await close(); }
  }
  check('every window opens with the focus in it', !out.length, out); check('… Tab stays in it', !loose.length, loose);
  check('… ready to type where the first field is a text one', ['exportText', 'properties', 'openUrl', 'findTools'].every(a => typing.includes(a)), typing);
  check('… and it is a dialog with a name', await Ev(() => { const m = document.querySelector('#modal'); return m.getAttribute('role') === 'dialog' && m.getAttribute('aria-modal') === 'true' && !!document.getElementById(m.getAttribute('aria-labelledby') || '-'); }));

  await Ev(() => document.querySelector('#viewer').focus()); await open('splitPdf'); await pg.keyboard.press('Escape'); await W(150); check('… closed: the focus is back where it was', await Ev(() => document.activeElement.id) === 'viewer');

  // 7. the old red
  await open('openUrl'); const ring = await Ev(() => { const i = document.querySelector('#modal input'); i.focus(); return getComputedStyle(i).outlineColor; }); check('a field in use: no red ring', !/200, 55, 29/.test(ring), ring); await close();
  const css = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8').split('</style>')[0].split('\n').filter(l => /rgba\(200,55,29|#c8371d/i.test(l) && !/--seal:|\.pp-del|\.guide-ghost\.del/.test(l)); check('… nor elsewhere (deleting aside)', !css.length, css.map(l => l.slice(0, 40)));

  // 5. 轉存成圖片 in small windows
  for (const [w, h] of [[600, 480], [760, 600], [1000, 700]]) { await pg.setViewportSize({width:w, height:h}); await W(300); await open('exportImages'); await W(300);
    const r = await Ev(() => { const mb = document.querySelector('#modal .mb'), m = document.querySelector('#modal').getBoundingClientRect(); return [mb.scrollWidth - mb.clientWidth, m.left >= 0 && m.right <= innerWidth && m.bottom <= innerHeight && mb.scrollTop === 0, [...document.querySelectorAll('.ex-fmt')].every(b => b.getBoundingClientRect().right <= m.right)]; });
    check(`轉存成圖片 at ${w}×${h}: nothing cut off at the side`, r[0] <= 1 && r[1] && r[2], r); await close(); }
  check('no page errors', !errors.length, errors);
} catch (e) { bad++; console.log('✘ stopped:', e.message.slice(0, 400)); }
await browser.close(); console.log(bad ? bad + ' failed' : 'all checks passed'); process.exit(bad ? 1 : 0);
