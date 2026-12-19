// ドール設計図館 テスト一式
// 使い方: リポジトリの一番上で  node tests/run.js        （全部）
//         node tests/run.js 色                          （名前に「色」を含むテストだけ）
// 事前準備: npm i playwright && npx playwright install chromium   （初回だけ）
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
let pw;
try { pw = require('playwright'); } catch (e) {
  console.error('playwright が見つかりません。次を実行してください:\n  npm i playwright && npx playwright install chromium');
  process.exit(2);
}
const ROOT = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.md': 'text/plain; charset=utf-8' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

const PROFILES = {
  phone: { viewport: { width: 390, height: 800 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: pw.devices['iPhone 13'].userAgent },
  pc: { viewport: { width: 1200, height: 800 } },
};
let BASE = '', browser;
const results = [];

// 新しいページを開く（歓迎画面は出さない・外部通信は止める）
async function open(profile, theme, opts) {
  opts = opts || {};
  const ctx = await browser.newContext(PROFILES[profile]);
  await ctx.addInitScript(t => { try { localStorage.setItem('necro_welcome_seen', '1'); localStorage.setItem('necro_theme', t); } catch (e) {} }, theme || 'dark');
  await ctx.route(/supabase\.co|goatcounter|gc\.zgo\.at/, r => r.abort());
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', e => page.errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) page.errs.push('console: ' + m.text()); });
  page.on('dialog', d => { page.dialogs = (page.dialogs || []).concat(d.message().slice(0, 40)); d.accept(); });
  await page.goto(BASE + '/index.html'); await page.waitForTimeout(600);
  page.close2 = () => ctx.close();
  return page;
}
const toast = p => p.evaluate(() => { const t = document.getElementById('app-toast'); return t ? t.textContent : ''; });
const setVal = (p, id, v) => p.evaluate(([id, v]) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); e.dispatchEvent(new Event('input', { bubbles: true })); }, [id, v]);
const sum = p => p.evaluate(() => ['wep', 'mut', 'cyb'].map(k => +document.getElementById('total-' + k).textContent));

// 文字と背景のコントラストを、指定した要素の中すべてで調べる（見えない文字の検出）
async function contrastIssues(p, rootSel) {
  return p.evaluate(rootSel => {
    const topOv = () => [...document.body.children].reverse().find(e => { const c = getComputedStyle(e); return c.position === 'fixed' && (+c.zIndex || 0) >= 99999 && e.getBoundingClientRect().width > 50; });
    const root = rootSel === 'OVERLAY' ? topOv() : document.querySelector(rootSel); if (!root) return ['(対象が見つからない: ' + rootSel + ')'];
    const parse = s => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const a = m[1].split(',').map(x => parseFloat(x)); return { r: a[0], g: a[1], b: a[2], a: a.length > 3 ? a[3] : 1 }; };
    const lum = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c.r) + .7152 * f(c.g) + .0722 * f(c.b); };
    const bgOf = el => { // 背景色を、親をたどって重ねて求める
      const layers = []; for (let e = el; e && e.nodeType === 1; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } }
      let base = { r: 255, g: 255, b: 255 }; // 透明のままなら、白とみなす
      for (let i = layers.length - 1; i >= 0; i--) { const c = layers[i]; base = { r: c.r * c.a + base.r * (1 - c.a), g: c.g * c.a + base.g * (1 - c.a), b: c.b * c.a + base.b * (1 - c.a) }; }
      return base;
    };
    const out = [], seen = new Set();
    const els = [root, ...root.querySelectorAll('*')];
    for (const el of els) {
      const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
      const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
      let text = ''; for (const n of el.childNodes) if (n.nodeType === 3) text += n.nodeValue;
      if (/^(INPUT|TEXTAREA)$/.test(el.tagName) && el.type !== 'checkbox' && el.type !== 'radio' && el.type !== 'button') text = el.value || el.placeholder || '';
      if (el.tagName === 'SELECT') text = el.options[el.selectedIndex] ? el.options[el.selectedIndex].text : '';
      text = text.trim(); if (!text) continue;
      const fg = parse(cs.webkitTextFillColor && cs.webkitTextFillColor.startsWith('rgb') ? cs.webkitTextFillColor : cs.color); if (!fg) continue;
      const bg = bgOf(el); const fgc = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
      const L1 = lum(fgc), L2 = lum(bg); const ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
      if (ratio < 3) { const key = el.tagName + el.className + text.slice(0, 12); if (seen.has(key)) continue; seen.add(key); out.push(`${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}${el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : ''} 「${text.slice(0, 20)}」 比${ratio.toFixed(1)}`); }
    }
    return out;
  }, rootSel);
}

function test(name, fn) { results.push({ name, fn }); }

// ---------- テスト本体 ----------
for (const prof of ['phone', 'pc']) for (const th of ['dark', 'light']) {
  test(`読み込み: エラーなし (${prof}/${th})`, async () => {
    const p = await open(prof, th);
    const bad = p.errs.slice(); await p.close2();
    if (bad.length) throw new Error(bad.join(' | '));
  });
}

for (const prof of ['phone', 'pc']) {
  test(`計算: クラスを選ぶと強化値が出て、ボーナスで+1される (${prof})`, async () => {
    const p = await open(prof);
    for (const id of ['pos', 'mc', 'sc']) {
      const v = await p.evaluate(id => { const o = [...document.getElementById(id).options].find(o => o.value); return o ? o.value : ''; }, id);
      if (!v) throw new Error(id + ' の選択肢が空');
      await setVal(p, id, v);
    }
    const base = await sum(p);
    const radios = await p.$$('input[name="bonus"]');
    if (radios.length !== 3) throw new Error('ボーナスの選択が3つない');
    await radios[0].check(); const a = await sum(p);
    await radios[1].check(); const b = await sum(p);
    const total = x => x.reduce((s, v) => s + v, 0);
    if (total(a) !== total(b)) throw new Error('ボーナスを変えると合計が変わってしまう ' + a + ' / ' + b);
    if (a[0] - b[0] !== 1 || b[1] - a[1] !== 1) throw new Error('ボーナスの列が移っていない ' + a + ' → ' + b);
    const bad = p.errs.slice(); await p.close2(); if (bad.length) throw new Error(bad.join(' | '));
    void base;
  });

  test(`保存と削除: 知らせが出る (${prof})`, async () => {
    const p = await open(prof);
    await setVal(p, 'name', 'テスト太郎');
    await p.evaluate(() => saveData()); await p.waitForTimeout(400);
    let t = await toast(p); if (!/保存しました/.test(t) && !(p.dialogs || []).some(d => /保存/.test(d))) throw new Error('保存の知らせが出ない: ' + t);
    const has = await p.evaluate(() => [...document.getElementById('save-slot').options].some(o => /テスト太郎/.test(o.text)));
    if (!has) throw new Error('保存した名前が一覧にない');
    await p.evaluate(() => { const s = document.getElementById('save-slot'); const o = [...s.options].find(o => /テスト太郎/.test(o.text)); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); deleteSelectedSave(); });
    await p.waitForTimeout(400); t = await toast(p);
    if (!/削除しました/.test(t)) throw new Error('削除の知らせが出ない: ' + t);
    const bad = p.errs.slice(); await p.close2(); if (bad.length) throw new Error(bad.join(' | '));
  });

  test(`新規: 上のボタンで白紙になり、知らせが出て、元に戻せる (${prof})`, async () => {
    const p = await open(prof);
    await setVal(p, 'name', 'もとの名前');
    await p.waitForTimeout(300);
    await p.evaluate(() => window.scrollTo(0, 800));
    await p.click('#new-top-btn'); await p.waitForTimeout(600);
    if ((await p.evaluate(() => document.getElementById('name').value)) !== '') throw new Error('白紙になっていない');
    if (!/白紙/.test(await toast(p))) throw new Error('白紙の知らせが出ない');
    await p.click('#undo-btn'); await p.waitForTimeout(400);
    if ((await p.evaluate(() => document.getElementById('name').value)) !== 'もとの名前') throw new Error('元に戻せない');
    const bad = p.errs.slice(); await p.close2(); if (bad.length) throw new Error(bad.join(' | '));
  });

  test(`表示設定: パネルが開き、「見せる」で明るい画面になる (${prof})`, async () => {
    const p = await open(prof, 'dark');
    await p.click('#look-toggle'); await p.waitForSelector('#look-panel', { state: 'visible' });
    await p.evaluate(() => { const b = [...document.querySelectorAll('#look-panel button')].find(b => /見せる/.test(b.textContent)); if (!b) throw new Error('「見せる」のボタンがない'); b.click(); });
    await p.waitForTimeout(300);
    const light = await p.evaluate(() => document.documentElement.classList.contains('theme-light'));
    if (!light) throw new Error('明るい画面にならない');
    const bad = p.errs.slice(); await p.close2(); if (bad.length) throw new Error(bad.join(' | '));
  });

  test(`紹介画像: 開いてタブが並ぶ (${prof})`, async () => {
    const p = await open(prof);
    await p.evaluate(() => openIntroImage()); await p.waitForSelector('#intro-tabs', { timeout: 5000 });
    const n = await p.evaluate(() => document.querySelectorAll('#intro-tabs button').length);
    if (n < 3) throw new Error('タブが少ない: ' + n);
    const bad = p.errs.slice(); await p.close2(); if (bad.length) throw new Error(bad.join(' | '));
  });

  test(`共有URL: 作った直後にURLが文字で見える (${prof})`, async () => {
    const p = await open(prof);
    await setVal(p, 'name', '共有テスト');
    p.evaluate(() => exportViewURL()).catch(() => {});
    await p.waitForSelector('button[data-k="inline"]', { timeout: 5000 });
    await p.click('button[data-k="inline"]');
    await p.waitForSelector('#copy-dialog-ta', { timeout: 8000 });
    const v = await p.evaluate(() => document.getElementById('copy-dialog-ta').value);
    if (!/^https?:\/\//.test(v)) throw new Error('URLが入っていない: ' + v.slice(0, 40));
    const issues = await contrastIssues(p, '#copy-dialog-ta');
    if (issues.length) throw new Error('URL欄が見えにくい: ' + issues.join(', '));
    const bad = p.errs.slice(); await p.close2(); if (bad.length) throw new Error(bad.join(' | '));
  });

  test(`共有URL: 編集できる方の画面から、閲覧用に切り替えられる (${prof})`, async () => {
    const p = await open(prof);
    p.evaluate(() => exportShareURL()).catch(() => {});
    await p.waitForSelector('button[data-k="toview"]', { timeout: 5000 });
    await p.click('button[data-k="toview"]'); await p.waitForTimeout(500);
    const t = await p.evaluate(() => document.body.innerText);
    if (!/閲覧用URLの作り方/.test(t)) throw new Error('閲覧用の作成画面に切り替わらない');
    const bad = p.errs.slice(); await p.close2(); if (bad.length) throw new Error(bad.join(' | '));
  });
}

// 文字の見えやすさ（色）の点検: 開ける画面を順に開いて、見えない文字がないか調べる
const OVERLAYS = [
  ['URL表示', 'showCopyDialog("見出し","https://example.com/#abc",{openUrl:"#"})', 'OVERLAY'],
  ['編集できる共有URLの作成', 'exportShareURL()', 'OVERLAY'],
  ['閲覧用URLの作成', 'exportViewURL()', 'OVERLAY'],
  ['ココフォリアコマ', 'exportCcfolia()', 'OVERLAY'],
  ['チャットパレット', 'exportChatPalette()', 'OVERLAY'],
  ['紹介画像', 'openIntroImage()', '#intro-overlay'],
  ['画像の操作', "pendingImages.push('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');pendingImages.push('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');openImageActions(1)", 'OVERLAY'],
  ['表示設定', 'toggleLookTools()', '#look-panel'],
];
for (const [label, call, sel] of OVERLAYS) {
  test(`色: ${label}の文字が見える (暗い画面)`, async () => {
    const p = await open('phone', 'dark');
    p.evaluate(call).catch(() => {}); await p.waitForTimeout(900);
    const issues = await contrastIssues(p, sel === 'OVERLAY' ? 'OVERLAY' : sel.split(',')[0].trim());
    await p.close2();
    if (issues.length) throw new Error(issues.slice(0, 8).join(' / '));
  });
}

test('色の点検が働く: 白地に白文字を見つける', async () => {
  const p = await open('phone', 'dark');
  await p.evaluate(() => { showCopyDialog('x', 'https://example.com/', {}); const t = document.getElementById('copy-dialog-ta'); t.style.background = '#fff'; t.style.color = '#fff'; t.style.webkitTextFillColor = '#fff'; });
  const issues = await contrastIssues(p, '#copy-dialog'); await p.close2();
  if (!issues.length) throw new Error('白地に白文字を見つけられない（点検が壊れている）');
});

for (const prof of ['phone', 'pc']) test(`共有URLの控え: 削除申請の文が作れる (${prof})`, async () => {
  const p = await open(prof);
  await p.evaluate(() => { recordShare('tokABC123', 'ヴィオラ', true, false); requestShareDeletion('tokABC123'); });
  await p.waitForSelector('#copy-dialog-ta', { timeout: 3000 });
  const v = await p.evaluate(() => document.getElementById('copy-dialog-ta').value);
  if (!/削除申請/.test(v) || !/tokABC123/.test(v) || !/ヴィオラ/.test(v) || !/閲覧用/.test(v)) throw new Error('申請文の中身が足りない: ' + v.slice(0, 80));
  const issues = await contrastIssues(p, '#copy-dialog'); if (issues.length) throw new Error('見えにくい: ' + issues.join(', '));
  const has = await p.evaluate(() => [...document.querySelectorAll('#share-list button')].some(b => /URLを削除/.test(b.textContent)));
  await p.evaluate(() => document.getElementById('copy-dialog').remove());
  await p.evaluate(() => { const s = document.getElementById('export-share-section'); if (s && s.style.display === 'none') toggleExportShareSection(); });
  const has2 = await p.evaluate(() => [...document.querySelectorAll('#share-list button')].some(b => /URLを削除/.test(b.textContent)));
  const bad = p.errs.slice(); await p.close2(); if (bad.length) throw new Error(bad.join(' | '));
  if (!has2 && !has) throw new Error('控え一覧に「URLを削除」ボタンがない');
});

for (const prof of ['phone', 'pc']) test(`共有URLの削除: 成功・未対応・失敗 (${prof})`, async () => {
  const p = await open(prof);
  await p.evaluate(() => { window.confirm = () => true; window.__al = []; window.alert = m => window.__al.push(m); });
  const run = async (mode) => {
    await p.evaluate((mode) => {
      recordShare('tokDEL' + mode, 'キャラ' + mode, true, false);
      window.fetch = async (u) => {
        if (mode === 'ok') return new Response('true', { status: 200 });
        if (mode === 'gone') return new Response('false', { status: 200 });
        if (mode === 'nofn') return new Response('{}', { status: 404 });
        if (mode === 'net') throw new TypeError('fail');
        return new Response('x', { status: 500 });
      };
    }, mode);
    await p.evaluate((mode) => deleteShareOnServer('tokDEL' + mode), mode);
    return p.evaluate((mode) => ({ rec: getShares().some(x => x.token === 'tokDEL' + mode), dlg: !!document.getElementById('copy-dialog'), al: window.__al.length }), mode);
  };
  const ok = await run('ok'); if (ok.rec || ok.dlg) throw new Error('成功時: 控えが残る/申請画面が出た');
  const gone = await run('gone'); if (gone.rec) throw new Error('すでに無い時: 控えが残る');
  const nofn = await run('nofn'); if (!nofn.rec || !nofn.dlg) throw new Error('未対応時: 申請画面に切り替わらない');
  await p.evaluate(() => document.getElementById('copy-dialog').remove());
  const net = await run('net'); if (!net.rec || !net.dlg) throw new Error('通信失敗時: 申請画面に切り替わらない');
  await p.evaluate(() => document.getElementById('copy-dialog').remove());
  const err = await run('err'); if (!err.rec || err.al < 1) throw new Error('サーバーエラー時: 控えが残り、案内が出るべき');
  const bad = p.errs.slice(); await p.close2(); if (bad.length) throw new Error(bad.join(' | '));
});

for (const [w, h] of [[320, 568], [375, 667], [390, 844], [667, 375]]) test(`スマホ: 下の固定ボタンが最後の文章に重ならない (${w}x${h})`, async () => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
  await ctx.addInitScript(() => localStorage.setItem('necro_welcome_seen', '1'));
  const p = await ctx.newPage(); await p.goto(BASE + '/index.html'); await p.waitForTimeout(500);
  const r = await p.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    const fixed = [...document.querySelectorAll('body *')].filter(e => { const s = getComputedStyle(e); const b = e.getBoundingClientRect(); return s.position === 'fixed' && s.display !== 'none' && b.width > 0 && parseInt(s.zIndex || 0) >= 9000 && b.top > innerHeight * 0.4; });
    const last = [...document.querySelectorAll('body > *:not(script)')].filter(e => getComputedStyle(e).position !== 'fixed' && e.getBoundingClientRect().height > 0).pop();
    return { top: Math.min(...fixed.map(e => e.getBoundingClientRect().top)), bottom: last.getBoundingClientRect().bottom, n: fixed.length };
  });
  await ctx.close();
  if (!r.n) throw new Error('固定ボタンが見つからない');
  if (r.bottom > r.top) throw new Error(`最後の文章の下端(${Math.round(r.bottom)})が固定ボタンの上端(${Math.round(r.top)})より下 = ${Math.round(r.bottom - r.top)}px 隠れる`);
});

test('削除の確認文と控えの案内に、必要な文がある', async () => {
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), js = fs.readFileSync(path.join(ROOT, 'app-share.js'), 'utf8');
  if (!/控えが消えたとき[^<]*URLを貼って加える/.test(idx)) throw new Error('控えが消えたときの案内がない');
  if (/自分では取り消せない/.test(idx)) throw new Error('「自分では取り消せない」が残っている(削除できるのと矛盾)');
  if (!/別のURLになります/.test(js)) throw new Error('削除の確認に「別のURLになります」がない');
});

test('更新履歴: サイトとREADMEで同じ文面', async () => {
  const idx = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), rd = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const a = [...idx.matchAll(/<li>(\d{4}\/\d\d\/\d\d [^<]*)<\/li>/g)].map(m => m[1].trim());
  const b = [...rd.matchAll(/^- (\d{4}\/\d\d\/\d\d .*)$/gm)].map(m => m[1].trim());
  const miss = a.filter(x => !b.includes(x)); const miss2 = b.filter(x => !a.includes(x));
  if (miss.length || miss2.length) throw new Error(`食い違い: サイトだけ${miss.length}件 / READMEだけ${miss2.length}件`);
});

test('JS: 構文エラーなし', async () => {
  const { execFileSync } = require('child_process');
  for (const f of fs.readdirSync(ROOT).filter(f => f.endsWith('.js'))) execFileSync(process.execPath, ['--check', path.join(ROOT, f)]);
});

// ---------- 実行 ----------
(async () => {
  const filter = process.argv[2] || '';
  await new Promise(r => server.listen(0, '127.0.0.1', r)); BASE = 'http://127.0.0.1:' + server.address().port;
  browser = await pw.chromium.launch();
  let ok = 0, ng = 0; const failed = [];
  for (const t of results) {
    if (filter && !t.name.includes(filter)) continue;
    try { await t.fn(); ok++; console.log('OK  ' + t.name); }
    catch (e) { ng++; failed.push(t.name); console.log('NG  ' + t.name + '\n      → ' + (e.message || e).slice(0, 400)); }
  }
  await browser.close(); server.close();
  console.log(`\n合計: OK ${ok} / NG ${ng}`); if (ng) console.log('失敗:\n  ' + failed.join('\n  '));
  process.exit(ng ? 1 : 0);
})();
