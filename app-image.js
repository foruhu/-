// 画像で保存：キャラクターシートを1枚のPNG画像として書き出す（外部ライブラリなし・canvasで直接描画）
function exportSheetImage(opts) {
  opts = opts || {};
  const light = opts.theme === 'light', battle = !!opts.battle;
  // 載せる項目(卓まとめ画像から指定できる)。指定が無い項目は、「戦闘用」かどうかで決まる
  const trim = !!opts.trim;   // 長い文章を途中で省く(卓まとめ画像から指定できる)
  const sh = Object.assign({ appearance: !battle, ps: !battle, hint: true, miren: true, memory: !battle, skills: true, parts: true, memo: !battle }, opts.show || {});
  const d = getFullData();
  const W = 900, PAD = 28, SC = opts.scale || 2, IW = W - PAD * 2;
  const F = 'sans-serif';
  const C = light
    ? { bg: '#ffffff', card: '#ffffff', line: '#b04040', title: '#a02020', text: '#111', sub: '#555', broken: '#999', accent: '#0a6a8a' }
    : { bg: '#161212', card: '#231a1a', line: '#7a2a2a', title: '#f0a0a0', text: '#eee', sub: '#aaa', broken: '#777', accent: '#8ff' };
  const selText = id => { const e = document.getElementById(id); return e && e.selectedIndex >= 0 && e.value ? e.options[e.selectedIndex].text : ''; };
  const txt = id => (document.getElementById(id)?.textContent || '').trim();
  const mc = selText('mc'), sc = selText('sc'), pos = selText('pos');

  const mctx = document.createElement('canvas').getContext('2d');
  const ops = [];
  let y = PAD;
  function wrap(s, w, font) {
    mctx.font = font;
    const out = [];
    String(s).split('\n').forEach(par => {
      let line = '';
      for (const ch of par) {
        if (mctx.measureText(line + ch).width > w && line) { out.push(line); line = ch; } else line += ch;
      }
      out.push(line);
    });
    return out;
  }
  function text(s, x, size, color, opt = {}) {
    if (s === '' || s == null) return;
    const font = `${opt.bold ? 'bold ' : ''}${size}px ${F}`;
    const wd = opt.w || IW - (x - PAD);
    let lines = wrap(s, wd, font);
    // 長い文章を省く：指定の行数を超えたら、最後の行を「…」で終わらせる
    if (opt.maxLines && opt.maxLines > 0 && lines.length > opt.maxLines) {
      lines = lines.slice(0, opt.maxLines);
      mctx.font = font;
      let last = lines[lines.length - 1];
      while (last.length > 0 && mctx.measureText(last + '…').width > wd) last = last.slice(0, -1);
      lines[lines.length - 1] = last + '…';
    }
    lines.forEach(l => {
      ops.push({ t: 'text', s: l, x, y: y + size, font, color, strike: opt.strike });
      y += Math.round(size * 1.45);
    });
  }
  function heading(s) {
    y += 10;
    ops.push({ t: 'line', x1: PAD, x2: W - PAD, y: y + 22, color: C.line });
    text(s, PAD, 17, C.title, { bold: true });
    y += 6;
  }
  const nonEmpty = a => a.filter(v => String(v || '').trim() !== '');

  // ヘッダ
  text(d.name || '(名前未入力)', PAD, 30, C.text, { bold: true });
  text([d.pl ? 'PL: ' + d.pl : '', pos ? '配置: ' + pos : '', mc || sc ? 'クラス: ' + [mc, sc].filter(Boolean).join(' / ') : ''].filter(Boolean).join('    '), PAD, 15, C.sub);
  const body = [d.age && '年齢 ' + d.age, d.height && '身長 ' + d.height, d.weight && '体重 ' + d.weight, d.hair && '髪 ' + d.hair, d.eye && '瞳 ' + d.eye, d.skin && '肌 ' + d.skin].filter(Boolean).join('   ');
  if (body && sh.appearance) text(body, PAD, 14, C.sub);
  y += 6;
  text(`最大行動値 ${d.act}    損傷  基本 ${txt('bar-broken-base')}/${txt('bar-parts-base')}  強化 ${txt('bar-broken-ext')}/${txt('bar-parts-ext')}  宝 ${txt('bar-broken-tre')}/${txt('bar-parts-tre')}`, PAD, 16, C.title, { bold: true });
  text(`強化値(武装/変異/改造)  ${txt('total-wep')} / ${txt('total-mut')} / ${txt('total-cyb')}`, PAD, 14, C.text);
  if (d.ps && sh.ps) text('寵愛/PS: ' + selText('ps'), PAD, 13, C.sub);
  if (d.hint && sh.hint) text('暗示: ' + d.hint, PAD, 14, C.text);

  // 未練
  const miren = d.list.filter(m => m.target || m.emotion || m.madness || m.madName || m.madEffect);
  const tres = d.treasures.filter(t => t.name || t.content);
  if (sh.miren && (tres.length || miren.length)) {
    heading('たからもの・未練');
    tres.forEach(t => text(`【${t.location}】${t.name}${t.content ? '：' + t.content : ''}`, PAD + 6, 14, C.text));
    miren.forEach(m => {
      text(`${m.target}  ${m.emotion}${m.madness ? '  (狂気点 ' + m.madness + ')' : ''}`, PAD + 6, 14, C.text);
      if (m.madName || m.madEffect) text(`発狂時 ${m.madName}${m.madEffect ? '：' + m.madEffect : ''}`, PAD + 22, 13, C.sub);
    });
  }
  const mem = !sh.memory ? [] : nonEmpty(d.memories.map(memoryToText));
  if (mem.length) { heading('記憶のカケラ'); mem.forEach(m => text('・' + m, PAD + 6, 14, C.text, { maxLines: trim ? 6 : 0 })); }

  // スキル
  const sk = d.skills.filter(s => s.name);
  if (sh.skills && sk.length) {
    heading('スキル');
    sk.forEach(s => {
      text(`${s.name}${s.tag ? ' [' + s.tag + ']' : ''}   ${[s.timing, s.cost && 'コスト' + s.cost, s.range && '射程' + s.range].filter(Boolean).join(' / ')}`, PAD + 6, 14, s.isUsed ? C.broken : C.text, { bold: true });
      if (s.memo) text(s.memo, PAD + 22, 12, C.sub, { maxLines: trim ? 3 : 0 });
    });
  }

  // パーツ（部位ごと）
  const locs = ['頭', '腕', '胴', '脚'];
  const parts = d.parts;
  if (sh.parts && parts.length) {
    heading('マニューバ(パーツ)');
    const groups = {};
    parts.forEach(p => { const k = p.location || 'その他'; (groups[k] = groups[k] || []).push(p); });
    Object.keys(groups).sort((a, b) => { const ia = locs.findIndex(l => a.includes(l)), ib = locs.findIndex(l => b.includes(l)); return (ia < 0 ? 9 : ia) - (ib < 0 ? 9 : ib); }).forEach(k => {
      text('◆ ' + k, PAD + 4, 14, C.accent, { bold: true });
      groups[k].forEach(p => {
        const col = p.isBroken ? C.broken : C.text;
        text(`${p.isBroken ? '【損】' : ''}${p.name}${p.type && p.type !== '基本' ? ' (' + p.type + ')' : ''}${p.level && p.level !== '1' ? ' Lv' + p.level : ''}   ${[p.timing, p.cost && 'コスト' + p.cost, p.range && '射程' + p.range].filter(Boolean).join(' / ')}`, PAD + 14, 14, col, { strike: p.isBroken });
        if (p.memo) text(p.memo, PAD + 30, 12, p.isBroken ? C.broken : C.sub, { maxLines: trim ? 3 : 0 });
      });
    });
  }
  if (sh.memo && d.freeMemo && d.freeMemo.trim()) { heading('メモ'); text(d.freeMemo, PAD + 6, 13, C.sub, { maxLines: trim ? 6 : 0 }); }
  y += 14;
  text('ドール設計図館', PAD, 11, C.broken);
  const H = y + PAD - 10;

  const cv = document.createElement('canvas');
  // 縦に長いシートでも、ブラウザのキャンバスの上限（面積約1600万px・1辺16384px）を超えないよう、倍率を下げる
  const SCe = Math.max(0.5, Math.min(SC, 16000 / H, Math.sqrt(16000000 / (W * H))));
  cv.width = Math.floor(W * SCe); cv.height = Math.floor(H * SCe);
  const ctx = cv.getContext('2d');
  ctx.scale(SCe, SCe);
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.card; ctx.fillRect(10, 10, W - 20, H - 20);
  ctx.textBaseline = 'alphabetic';
  ops.forEach(o => {
    if (o.t === 'line') { ctx.strokeStyle = o.color; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(o.x1, o.y); ctx.lineTo(o.x2, o.y); ctx.stroke(); return; }
    ctx.font = o.font; ctx.fillStyle = o.color; ctx.fillText(o.s, o.x, o.y);
    if (o.strike) { const w = ctx.measureText(o.s).width; ctx.strokeStyle = o.color; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(o.x, o.y - 5); ctx.lineTo(o.x + w, o.y - 5); ctx.stroke(); }
  });

  if (opts.returnCanvas) return { cv, bg: C.bg };
  const fname = ((d.name || 'character') + '_シート' + (battle ? '_戦闘用' : '')).replace(/[\\/:*?"<>|]/g, '_') + '.png';
  savePngCanvas(cv, fname);
}

// 作った画像（canvas）をPNGとして保存する（iPhoneは画像を開いて長押しで保存）
// 画像を保存する。保存の操作を始められたら true、失敗したら false になる Promise を返す(呼び出し側は、待たなくてもよい)
function showPngSaveOverlay(url) {
  const old = document.getElementById('png-save-ov');
  if (old) { const ou = old.dataset.url; old.remove(); if (ou) setTimeout(() => URL.revokeObjectURL(ou), 1000); }
  const ov = document.createElement('div');
  ov.id = 'png-save-ov'; ov.dataset.url = url;
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.92);z-index:10050;padding:12px;overflow-y:auto;-webkit-overflow-scrolling:touch;';
  ov.innerHTML = `<div style="max-width:560px;margin:0 auto;color:#eee;">
    <div style="color:#f0a0a0;font-weight:bold;margin-bottom:6px;">画像ができました</div>
    <div style="font-size:.85rem;color:#ddd;margin-bottom:8px;">下の画像を<b>長押し</b>して、「写真に追加」を選ぶと保存できます</div>
    <img id="png-save-img" alt="できた画像" style="width:100%;height:auto;display:block;background:#222;border-radius:6px;-webkit-touch-callout:default;-webkit-user-select:auto;user-select:auto;">
    <div id="png-save-err" style="color:#ffcf70;font-size:.8rem;margin-top:6px;"></div>
    <div style="text-align:right;margin:10px 0 20px;"><button type="button" id="png-save-close">閉じる</button></div></div>`;
  document.body.appendChild(ov); lockOverlayForKeyboard(ov);
  const img = ov.querySelector('#png-save-img');
  img.onerror = () => { ov.querySelector('#png-save-err').textContent = '画像を表示できませんでした。もう一度「画像にする」を試してください'; };
  img.src = url;
  ov.querySelector('#png-save-close').onclick = () => { ov.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
}

function savePngCanvas(cv, fname) {
  return new Promise(resolve => {
    try {
      cv.toBlob(blob => {
        try {
          if (!blob) { alert('画像を作れませんでした'); resolve(false); return; }
          const url = URL.createObjectURL(blob);
          const ua = navigator.userAgent || '';
          const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
          if (isIOS) {
            // iOSは直接ダウンロードできないので、この画面の中に画像を出して、長押しで保存してもらう
            // (別の窓を開くと、iPhoneが「ポップアップをブロック」と聞いてくるため、使わない)
            showPngSaveOverlay(url);
          } else {
            const a = document.createElement('a');
            a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            if (typeof showToast === 'function') showToast('✔ 保存しました：' + fname);
          }
          resolve(true);
        } catch (err) { alert('画像を保存できませんでした。\n（' + (err && err.message ? err.message : err) + '）'); resolve(false); }
      }, 'image/png');
    } catch (err) { alert('画像を作れませんでした。\n（' + (err && err.message ? err.message : err) + '）'); resolve(false); }
  });
}

// 画像の書き出し方（配色・内容）を選ぶ小さなダイアログ
function openImageOptions() {
  if (document.getElementById('img-opt-overlay')) return;
  const ov = document.createElement('div');
  ov.id = 'img-opt-overlay';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:10001;padding:16px;overflow-y:auto;';
  const battleOn = document.body.classList.contains('battle-view');
  ov.innerHTML = `<div style="max-width:380px;margin:60px auto;background:#18181c;border:1.5px solid #8b0000;border-radius:10px;padding:14px;color:#eee;">
    <div style="color:#f0a0a0;font-weight:bold;margin-bottom:10px;">🖼 画像で保存</div>
    <div style="font-size:.8rem;color:#aaa;margin-bottom:4px;">配色</div>
    <label style="display:block;margin:2px 0;"><input type="radio" name="img-theme" value="dark" checked> 暗い背景（画面と同じ）</label>
    <label style="display:block;margin:2px 0;"><input type="radio" name="img-theme" value="light"> 白い背景（印刷・資料向け）</label>
    <div style="font-size:.8rem;color:#aaa;margin:10px 0 4px;">内容</div>
    <label style="display:block;margin:2px 0;"><input type="radio" name="img-content" value="all" ${battleOn ? '' : 'checked'}> すべて</label>
    <label style="display:block;margin:2px 0;"><input type="radio" name="img-content" value="battle" ${battleOn ? 'checked' : ''}> 戦闘用（記憶のカケラ・メモなどを除く）</label>
    <div style="display:flex;gap:8px;margin-top:14px;justify-content:flex-end;">
      <button type="button" class="sec" id="img-opt-cancel">やめる</button>
      <button type="button" id="img-opt-ok">保存する</button>
    </div></div>`;
  document.body.appendChild(ov); lockOverlayForKeyboard(ov);
  const close = () => ov.remove();
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  document.getElementById('img-opt-cancel').onclick = close;
  document.getElementById('img-opt-ok').onclick = () => {
    const theme = ov.querySelector('input[name="img-theme"]:checked').value;
    const battle = ov.querySelector('input[name="img-content"]:checked').value === 'battle';
    close();
    exportSheetImage({ theme, battle });
  };
}

// ==========================================================
// 卓まとめ画像：保存済みの複数のキャラクターを、1枚の画像に並べて書き出す
// ==========================================================
const GROUP_IMG_MAX = 8;
// 卓まとめ画像に載せる項目(名前・行動値・強化値は、いつも載る)
const GROUP_SHOW_ITEMS = [['appearance', '外見(年齢・身長など)'], ['ps', '寵愛/PS'], ['hint', '暗示'], ['miren', 'たからもの・未練'], ['memory', '記憶のカケラ'], ['skills', 'スキル'], ['parts', 'マニューバ'], ['memo', 'メモ']];
const GROUP_PRESET_BATTLE = { appearance: false, ps: false, hint: true, miren: true, memory: false, skills: true, parts: true, memo: false };
const GROUP_PRESET_ALL = { appearance: true, ps: true, hint: true, miren: true, memory: true, skills: true, parts: true, memo: true };
const GROUP_PREF_KEY = 'necro_group_show';
const GROUP_COLS_KEY = 'necro_group_cols';
const GROUP_TRIM_KEY = 'necro_group_trim';
function openGroupImageOptions() {
  if (document.getElementById('grp-opt-overlay')) return;
  const sheets = getSavedSheets();
  const ids = Object.keys(sheets).filter(i => i !== 'autosave_draft' && sheets[i] && sheets[i].data)
    .sort((a, b) => String(sheets[a].name || '').localeCompare(String(sheets[b].name || ''), 'ja'));
  // 保存済みのキャラが少なくても、他の人の共有を足せるので、ここでは止めない
  const others = (typeof lineupOthersLoad === 'function') ? lineupOthersLoad() : [];
  const ov = document.createElement('div');
  ov.id = 'grp-opt-overlay';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:10001;padding:16px;overflow-y:auto;';
  const list = ids.map(id => `<label style="display:block;margin:3px 0;"><input type="checkbox" class="grp-chk" value="${escapeHtml(id)}"> ${escapeHtml(sheets[id].name || '(無名)')}${sheets[id].pl ? `<span style="color:#999;font-size:.75rem;">（PL：${escapeHtml(sheets[id].pl)}）</span>` : ''}<span class="grp-mv" style="white-space:nowrap;"> <button type="button" class="sec grp-mvb" data-d="-1" aria-label="上へ" style="padding:0 6px;font-size:.72rem;">▲</button><button type="button" class="sec grp-mvb" data-d="1" aria-label="下へ" style="padding:0 6px;font-size:.72rem;">▼</button></span></label>`).join('');
  ov.innerHTML = `<div style="max-width:380px;margin:40px auto;background:#18181c;border:1.5px solid #8b0000;border-radius:10px;padding:14px;color:#eee;">
    <div style="color:#f0a0a0;font-weight:bold;margin-bottom:8px;">📚 卓まとめ画像</div>
    <div style="font-size:.78rem;color:#aaa;margin-bottom:6px;">1枚に並べるキャラクターを選んでください（2〜${GROUP_IMG_MAX}人）。▲▼で、並ぶ順番を変えられます。<span id="grp-count"></span></div>
    <div id="grp-list" style="max-height:36vh;overflow-y:auto;border:1px solid #333;border-radius:6px;padding:6px;">${list || '<div style="color:#888;font-size:.78rem;">保存済みのキャラクターはありません。下の欄で、他の人の共有を足せます</div>'}</div>
    <div style="font-size:.8rem;color:#aaa;margin:10px 0 4px;">他の人のシートを足す（共有URL・閲覧用URL・共有コード）</div>
    <div><button type="button" class="sec" id="grp-pastebtn" style="white-space:nowrap;">＋ 他の人のシートを足す…</button></div>
    <div style="font-size:.74rem;color:#888;margin-top:4px;">足したシートは、保存せず、この画面を閉じると消えます。相手の了解を取ってから使ってください</div>
    ${others.length ? `<div style="font-size:.8rem;color:#aaa;margin:10px 0 4px;">他の人の立ち絵（相手が許可したもの）を、上に並べる</div><div style="max-height:18vh;overflow-y:auto;border:1px solid #333;border-radius:6px;padding:6px;">${others.map(o => `<label style="display:block;margin:3px 0;"><input type="checkbox" class="grp-oth" value="${escapeHtml(o.id)}"> ${escapeHtml(o.name)}</label>`).join('')}</div>` : ''}
    <div style="font-size:.8rem;color:#aaa;margin:10px 0 4px;">配色</div>
    <label style="display:block;margin:2px 0;"><input type="radio" name="grp-theme" value="dark" checked> 暗い背景</label>
    <label style="display:block;margin:2px 0;"><input type="radio" name="grp-theme" value="light"> 白い背景（印刷・資料向け）</label>
    <div style="font-size:.8rem;color:#aaa;margin:10px 0 4px;">列の数（高さがちがうシートは、すき間があかないように並べます）</div>
    <select id="grp-cols" aria-label="列の数"><option value="0">おまかせ（1人：1列／2〜4人：2列／5人以上：3列）</option><option value="1">1列（縦に長く並べる。スマホで文字が読みやすい）</option><option value="2">2列</option><option value="3">3列</option></select>
    <div style="font-size:.8rem;color:#aaa;margin:10px 0 4px;">内容（載せる項目を選べます。名前・行動値・強化値はいつも載ります）</div>
    <div style="margin:2px 0 4px;"><button type="button" class="sec" id="grp-preset-battle">戦闘用にする</button> <button type="button" class="sec" id="grp-preset-all">すべてにする</button></div>
    <label style="display:block;margin:6px 0 2px;"><input type="checkbox" id="grp-trim" checked> 長い文章は、途中で省く（記憶のカケラ・メモ・説明文）</label>
    ${GROUP_SHOW_ITEMS.map(([k, n]) => `<label style="display:inline-block;margin:2px 10px 2px 0;"><input type="checkbox" class="grp-show" data-k="${k}"> ${n}</label>`).join('')}
    <div id="grp-msg" style="color:#ffcf70;font-size:.78rem;min-height:1.2em;margin-top:8px;"></div>
    <div style="display:flex;gap:8px;margin-top:8px;justify-content:flex-end;">
      <button type="button" class="sec" id="grp-cancel">やめる</button>
      <button type="button" id="grp-ok">画像にする</button>
    </div></div>`;
  document.body.appendChild(ov); lockOverlayForKeyboard(ov);
  const close = () => { const p = document.getElementById('grp-paste-ov'); if (p) p.remove(); ov.remove(); };
  // 載せる項目：前回の選び方を覚えておく(無ければ戦闘用)
  // 他の人のシート(共有から読み込んだもの)：この画面の中だけで持つ。保存はしない
  const extras = {};
  let extraSeq = 0;
  const parseShareInput = txt => String(txt || '').split(/\s+/).filter(Boolean).map(t => {
    let m = t.match(/#tok=([A-Za-z0-9]+)/);
    if (m) return { raw: t, tok: m[1] };
    m = t.match(/#(?:share|view)=(.+)$/);
    if (m) { try { return { raw: t, enc: decodeURIComponent(m[1]) }; } catch (e) { return { raw: t, bad: true }; } }
    if (/^(gz|raw):[A-Za-z0-9+\/=_\-]+$/.test(t)) return { raw: t, enc: t };
    return { raw: t, bad: true };
  });
  const addExtraRow = (id, data) => {
    const on = ov.querySelectorAll('.grp-chk:checked').length < GROUP_IMG_MAX;     // 8人を超える分は、選ばずに足す
    const row = document.createElement('label');
    row.style.cssText = 'display:block;margin:3px 0;';
    const nm = String(data.name || '(無名)').slice(0, 30);
    row.innerHTML = `<input type="checkbox" class="grp-chk" value="${escapeHtml(id)}" ${on ? 'checked' : ''}> ${escapeHtml(nm)}<span style="color:#9fd8ff;font-size:.75rem;">（他の人）</span> <button type="button" class="sec grp-xdel" data-id="${escapeHtml(id)}" style="padding:0 6px;font-size:.72rem;">外す</button><span class="grp-mv" style="white-space:nowrap;"> <button type="button" class="sec grp-mvb" data-d="-1" aria-label="上へ" style="padding:0 6px;font-size:.72rem;">▲</button><button type="button" class="sec grp-mvb" data-d="1" aria-label="下へ" style="padding:0 6px;font-size:.72rem;">▼</button></span>`;
    const list = ov.querySelector('#grp-list');
    const hint = list.querySelector('div'); if (hint && !list.querySelector('label')) hint.remove();
    list.appendChild(row);
  };
  const addFromPaste = async () => {
    const pov = document.getElementById('grp-paste-ov');
    if (!pov) return;
    const msg = pov.querySelector('#grp-pmsg'), ta = pov.querySelector('#grp-paste'), btn = pov.querySelector('#grp-addbtn');
    const items = parseShareInput(ta.value);
    if (!items.length) { msg.textContent = '共有URL・閲覧用URL・共有コードを貼ってください'; return; }
    btn.disabled = true;
    const failed = [];
    let added = 0;
    try {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (ov.querySelectorAll('.grp-chk').length >= 30) { failed.push('これ以上は足せません（30人まで）'); break; }
        msg.textContent = `読み込み中… ${i + 1}/${items.length}`;
        try {
          if (it.bad) throw new Error('形式が違います');
          if (Object.values(extras).some(x => x.raw === (it.tok || it.enc))) continue;     // 同じものは、足さない
          let enc = it.enc;
          if (it.tok) enc = (await loadCharacterFromSupabase(it.tok)).payload;
          const data = JSON.parse(await decodeShareString(enc));
          if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('キャラクターのデータではありません');
          const id = 'ext:' + (++extraSeq);
          extras[id] = { data, raw: it.tok || it.enc };
          addExtraRow(id, data);
          added++;
        } catch (e) {
          failed.push(`${String(it.raw).slice(0, 24)}…（${e && e.message ? e.message : '読み込めません'}）`);
        }
      }
    } finally { btn.disabled = false; }
    ta.value = failed.length ? items.filter(it => failed.some(f => f.startsWith(String(it.raw).slice(0, 24)))).map(it => it.raw).join('\n') : '';
    msg.textContent = (added ? `${added}人を足しました。` : '') + (failed.length ? `読み込めなかったもの：${failed.join(' / ')}` : '');
    const mainMsg = ov.querySelector('#grp-msg'); if (mainMsg && added) mainMsg.textContent = `${added}人を足しました（一覧の下の方に出ます）`;
    if (added && !failed.length) pov.remove();     // 全部読めたら、小さい画面は閉じる
    upd();
  };
  // 貼り付けは、短い別の画面で行う(長い画面の中で入力欄を出すと、iPhoneで画面が勝手に動くため)
  ov.querySelector('#grp-pastebtn').onclick = () => {
    if (document.getElementById('grp-paste-ov')) return;
    const pov = document.createElement('div');
    pov.id = 'grp-paste-ov';
    pov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:10002;padding:12px 16px;overflow-y:auto;';
    pov.innerHTML = `<div style="max-width:380px;margin:0 auto;background:#18181c;border:1.5px solid #8b0000;border-radius:10px;padding:12px;color:#eee;">
      <div style="color:#f0a0a0;font-weight:bold;margin-bottom:6px;">他の人のシートを足す</div>
      <div style="font-size:.76rem;color:#aaa;margin-bottom:6px;">共有URL・閲覧用URL・共有コードを貼ってください。何人ぶんでも、1行ずつ貼れます</div>
      <textarea id="grp-paste" rows="3" enterkeyhint="enter" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://…#tok=…" style="width:100%;box-sizing:border-box;font-size:16px;"></textarea>
      <div id="grp-pmsg" style="color:#ffcf70;font-size:.78rem;min-height:1.2em;margin-top:6px;"></div>
      <div style="display:flex;gap:8px;margin-top:6px;justify-content:flex-end;">
        <button type="button" class="sec" id="grp-pclose" style="white-space:nowrap;">閉じる</button>
        <button type="button" id="grp-addbtn" style="white-space:nowrap;min-width:5.5em;">足す</button>
      </div></div>`;
    document.body.appendChild(pov); lockOverlayForKeyboard(pov);
    pov.querySelector('#grp-pclose').onclick = () => pov.remove();
    pov.querySelector('#grp-addbtn').onclick = addFromPaste;
  };
  // 並び順：▲▼で、1つずつ動かす(画像には、ここに並んでいる順で載ります)
  ov.addEventListener('click', e => {
    const m = e.target.closest && e.target.closest('.grp-mvb'); if (!m) return;
    e.preventDefault();
    const lab = m.closest('label'), box = ov.querySelector('#grp-list');
    if (!lab || !box) return;
    try {
      if (Number(m.dataset.d) < 0) { const p = lab.previousElementSibling; if (p && p.tagName === 'LABEL') box.insertBefore(lab, p); }
      else { const n = lab.nextElementSibling; if (n && n.tagName === 'LABEL') box.insertBefore(n, lab); }
    } catch (err) { /* 動かせなくても、そのまま使える */ }
  });
  ov.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('.grp-xdel'); if (!b) return;
    e.preventDefault();
    delete extras[b.dataset.id];
    const lab = b.closest('label'); if (lab) lab.remove();
    upd();
  });
  const showSet = m => ov.querySelectorAll('.grp-show').forEach(c => { c.checked = !!m[c.dataset.k]; });
  let lastShow = null;
  try { lastShow = JSON.parse(localStorage.getItem(GROUP_PREF_KEY) || 'null'); } catch (e) { lastShow = null; }
  showSet(lastShow && typeof lastShow === 'object' ? lastShow : GROUP_PRESET_BATTLE);
  try { const sc = ov.querySelector('#grp-cols'); const v = localStorage.getItem(GROUP_COLS_KEY); if (['0', '1', '2', '3'].includes(v)) sc.value = v; } catch (e) { /* なくても使える */ }
  try { if (localStorage.getItem(GROUP_TRIM_KEY) === '0') ov.querySelector('#grp-trim').checked = false; } catch (e) { /* なくても使える */ }
  ov.querySelector('#grp-preset-battle').onclick = () => showSet(GROUP_PRESET_BATTLE);
  ov.querySelector('#grp-preset-all').onclick = () => showSet(GROUP_PRESET_ALL);
  const upd = () => { const n = ov.querySelectorAll('.grp-chk:checked').length; ov.querySelector('#grp-count').textContent = `（${n}人 選択中）`; };
  ov.addEventListener('change', e => {
    if (e.target.classList && e.target.classList.contains('grp-chk') && ov.querySelectorAll('.grp-chk:checked').length > GROUP_IMG_MAX) {
      e.target.checked = false;
      ov.querySelector('#grp-msg').textContent = `一度に選べるのは${GROUP_IMG_MAX}人までです`;
    }
    upd();
  });
  upd();
  ov.addEventListener('click', e => { if (e.target === ov) close(); });
  ov.querySelector('#grp-cancel').onclick = close;
  ov.querySelector('#grp-ok').onclick = () => {
    const sel = Array.from(ov.querySelectorAll('.grp-chk:checked')).map(c => c.value);
    if (sel.length < 2) { ov.querySelector('#grp-msg').textContent = '2人以上選んでください'; return; }
    if (sel.length > GROUP_IMG_MAX) { ov.querySelector('#grp-msg').textContent = `一度に選べるのは${GROUP_IMG_MAX}人までです`; return; }
    const theme = ov.querySelector('input[name="grp-theme"]:checked').value;
    const show = {};
    ov.querySelectorAll('.grp-show').forEach(c => { show[c.dataset.k] = c.checked; });
    try { localStorage.setItem(GROUP_PREF_KEY, JSON.stringify(show)); } catch (e) { /* 覚えられなくても使える */ }
    const trim = ov.querySelector('#grp-trim').checked;
    try { localStorage.setItem(GROUP_TRIM_KEY, trim ? '1' : '0'); } catch (e) { /* 覚えられなくても使える */ }
    const cols = Number(ov.querySelector('#grp-cols').value) || 0;
    try { localStorage.setItem(GROUP_COLS_KEY, String(cols)); } catch (e) { /* 覚えられなくても使える */ }
    const battle = GROUP_SHOW_ITEMS.every(([k]) => !!show[k] === !!GROUP_PRESET_BATTLE[k]);   // 「戦闘用」と同じ選び方なら、ファイル名に「戦闘用」を付ける
    const extraMap = {};
    sel.forEach(id => { if (extras[id]) extraMap[id] = extras[id].data; });
    ov.querySelector('#grp-msg').textContent = '画像を作っています…';
    // 「画像を作っています」を先に描画してから、重い処理を始める
    setTimeout(async () => {
      let okDone = false;
      try {
        // 並べる他の人の立ち絵を、先に読み込む(読み込めなかった立ち絵は、飛ばして知らせる)
        const oth = [], skipped = [];
        for (const c of Array.from(ov.querySelectorAll('.grp-oth:checked'))) {
          const o = others.find(x => x.id === c.value);
          if (!o) continue;
          try { oth.push({ name: o.name, credit: o.credit || '', img: await introLoadImage(o.src) }); } catch (e3) { skipped.push(o.name); }
        }
        if (skipped.length) ov.querySelector('#grp-msg').textContent = `立ち絵を読み込めなかったので、飛ばしました：${skipped.join('、')}`;
        // 足した他の人のシートに、許可つきの立ち絵があれば、上の帯にも並べる(画面の中だけで使う)
        sel.forEach(id => {
          const d = extras[id] && extras[id].data;
          const src = d && d.lineupAllow === true && typeof safeImageSrc === 'function' ? safeImageSrc(d.lineupPortrait) : '';
          if (src) oth.push({ name: String(d.name || '(無名)').slice(0, 20), credit: typeof d.lineupCredit === 'string' ? d.lineupCredit.slice(0, 40) : '', src });
        });
        for (const o of oth) { if (!o.img) { try { o.img = await introLoadImage(o.src); } catch (e4) { skipped.push(o.name); o.bad = true; } } }
        const oth2 = oth.filter(o => !o.bad);
        if (skipped.length) ov.querySelector('#grp-msg').textContent = `立ち絵を読み込めなかったので、飛ばしました：${skipped.join('、')}`;
        okDone = await exportGroupImage(sel, { theme, battle, show, cols, trim, others: oth2, extra: extraMap });
      } catch (e) { okDone = false; }
      // 保存の操作まで済んだときだけ閉じる(失敗したときは、画面を残して理由を出す)
      if (okDone) close(); else { const m = ov.querySelector('#grp-msg'); if (m) m.textContent = '画像を作れませんでした。人数を減らして、もう一度お試しください'; }
    }, 30);
  };
}

// 選んだキャラクターを1人ずつシートに読み込んで描き、最後に元の編集内容へ戻す。成功したら true
function freeGroupParts(parts) {
  try { (parts || []).forEach(p => { if (p && p.cv) { p.cv.width = 0; p.cv.height = 0; } }); } catch (e) { /* 手放せなくても、動作には困らない */ }
}
function exportGroupImage(ids, opts) {
  const sheets = getSavedSheets();
  const backup = getFullData();
  const wasDirty = isDirty;
  const parts = [];
  try {
    for (const id of ids) {
      const e = (opts.extra && opts.extra[id]) ? { data: opts.extra[id] } : sheets[id];
      if (!e || !e.data) throw new Error('「' + id + '」のデータが見つかりません');
      applyData(JSON.parse(JSON.stringify(e.data)));
      const r = exportSheetImage({ theme: opts.theme, battle: opts.battle, show: opts.show, trim: opts.trim, scale: 1, returnCanvas: true });
      if (!r || !r.cv) throw new Error('シートを描けませんでした');
      parts.push(r);
    }
  } catch (err) {
    freeGroupParts(parts);
    alert('卓まとめ画像を作れませんでした。\n（' + (err && err.message ? err.message : err) + '）');
    return false;
  } finally {
    // 途中で失敗しても、今編集していた内容を必ず元に戻す
    try { applyData(backup); } catch (e2) { alert('元の編集内容の復元に失敗しました。「↩️ 元に戻す」を押してください'); }
    isDirty = wasDirty;
  }
  try {
    const n = parts.length;
    const auto = n <= 1 ? 1 : (n <= 4 ? 2 : 3);
    const cols = Math.max(1, Math.min(n, [1, 2, 3].includes(opts.cols) ? opts.cols : auto));
    const gap = 16;
    const cw = parts[0].cv.width;
    // 高さがちがうシートの間に、すき間があかないよう、いちばん低い列に順番に積んでいく
    const colH = new Array(cols).fill(0), place = [];
    parts.forEach(p => {
      let c = 0;
      for (let i = 1; i < cols; i++) if (colH[i] < colH[c]) c = i;
      place.push({ c, y: colH[c] });
      colH[c] += p.cv.height + gap;
    });
    const bodyH = Math.max(...colH);
    const TW = cols * cw + (cols + 1) * gap;
    const oth = Array.isArray(opts.others) ? opts.others.slice(0, 8) : [];
    const SH = oth.length ? (oth.some(o => o.credit) ? 446 : 420) : 0;                      // 他の人の立ち絵を並べる帯の高さ
    const TH = bodyH + gap + (SH ? SH + gap : 0);
    // ブラウザのキャンバスの上限を超えないよう、大きすぎるときは縮める
    const k = Math.min(1, 16000 / TH, 16000 / TW, Math.sqrt(16000000 / (TW * TH)));
    if (k < 0.3) throw new Error('画像が大きすぎます。人数を減らしてください');
    const cv = document.createElement('canvas');
    cv.width = Math.floor(TW * k); cv.height = Math.floor(TH * k);
    const ctx = cv.getContext('2d');
    if (!ctx) throw new Error('画像を描く領域を用意できませんでした');
    ctx.fillStyle = parts[0].bg; ctx.fillRect(0, 0, cv.width, cv.height);
    let y = gap;
    if (SH) {
      // 他の人の立ち絵の帯：足元をそろえて横に並べ、下に名前を付ける
      const cellW = (TW - (oth.length + 1) * gap) / oth.length, capH = 34, areaH = 386;
      oth.forEach((o, i) => {
        const im = o.img, sc = Math.min(cellW / im.naturalWidth, areaH / im.naturalHeight);
        const dw = im.naturalWidth * sc, dh = im.naturalHeight * sc, cx = gap + i * (cellW + gap) + cellW / 2;
        ctx.drawImage(im, (cx - dw / 2) * k, (y + areaH - dh) * k, dw * k, dh * k);
        ctx.fillStyle = parts[0].bg === '#ffffff' ? '#222' : '#eee';
        ctx.font = `bold ${Math.round(22 * k)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        let t = String(o.name || ''); while (t.length > 1 && ctx.measureText(t).width > cellW * k) t = t.slice(0, -1);
        ctx.fillText(t, cx * k, (y + areaH + capH / 2) * k);
        if (o.credit) {
          ctx.font = `${Math.round(15 * k)}px sans-serif`; ctx.globalAlpha = 0.8;
          let t2 = '絵：' + o.credit; while (t2.length > 3 && ctx.measureText(t2).width > cellW * k) t2 = t2.slice(0, -1);
          ctx.fillText(t2, cx * k, (y + areaH + capH + 12) * k); ctx.globalAlpha = 1;
        }
      });
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
      y += SH + gap;
    }
    parts.forEach((p, i) => {
      ctx.drawImage(p.cv, Math.floor((gap + place[i].c * (cw + gap)) * k), Math.floor((y + place[i].y) * k), Math.floor(p.cv.width * k), Math.floor(p.cv.height * k));
    });
    freeGroupParts(parts);     // 1人ぶんずつの大きな絵は、貼り終えたら手放す(iPhoneのメモリ対策)
    // 保存の操作が済んでから、呼び出し側が画面を閉じる。書き出しが済んだら、まとめた絵も手放す
    return savePngCanvas(cv, '卓まとめ_' + n + '人' + (opts.battle ? '_戦闘用' : '') + '.png').then(r => { cv.width = 0; cv.height = 0; return r; }, e => { cv.width = 0; cv.height = 0; throw e; });
  } catch (err) {
    freeGroupParts(parts);
    alert('卓まとめ画像を作れませんでした。\n（' + (err && err.message ? err.message : err) + '）');
    return false;
  }
}
