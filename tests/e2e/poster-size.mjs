// 海報（放大分割列印）: besides 放大（%）, 印成 A3 / A2 / A1 / A0 works out the enlargement for the first page printed (an
// A4 page as A1: 283 %), the sheets it takes shown in the preview.
import { launch } from './_env.mjs';

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✔' : '✘'} ${name}${detail !== '' ? '  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`); if (!ok) { failed++; process.exitCode = 1; } };

const { app } = await launch('first.pdf');
const win = await app.firstWindow(); win.on('pageerror', e => console.log('PAGEERR', e.message)); win.on('console', m => { if (m.type() === 'error') console.log('C', m.text().slice(0, 300)); });
await win.waitForFunction(() => !!(window.__pdfapp && window.__pdfapp.S.pages.length), null, {timeout:30000});
await win.waitForTimeout(1200);
const Ev = win.evaluate.bind(win);
const pageMm = await Ev(() => { const pg = window.__pdfapp.S.pages[0]; return [pg.w / 72 * 25.4, pg.h / 72 * 25.4]; });
await Ev(() => { window.__pdfapp.actions.print(); }); await win.waitForTimeout(2500);
const set = (sel, v) => Ev(([sel, v]) => { const el = document.querySelector(sel); el.value = v; el.dispatchEvent(new Event('change', {bubbles:true})); }, [sel, v]);
await set('[data-p="layout"]', 'poster'); await win.waitForTimeout(800);
check('海報 has 印成 (A3 … A0)', await Ev(() => { const s = document.querySelector('[data-psize]'); return !!s && ['A3', 'A2', 'A1', 'A0'].every(v => [...s.options].some(o => o.value === v)); }));
await set('[data-psize]', 'A1'); await win.waitForTimeout(1200);
{ const pct = await Ev(() => +document.querySelector('[data-p="ppct"]').value), want = Math.min(594 / Math.min(...pageMm), 841 / Math.max(...pageMm)) * 100;
  check('印成 A1: the enlargement worked out for the page (about 283 % for A4)', Math.abs(pct - Math.round(want)) <= 1, {pct, want}); }
{ const lab = await Ev(() => document.querySelector('#prModal, #modal') && (document.querySelector('#modal') || document).textContent.match(/共 \d+ 列 \d+ 欄/));
  check('…the sheets it takes shown (rows × columns)', !!lab, lab); }

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
await app.evaluate(({app}) => app.exit(0)).catch(() => {});
