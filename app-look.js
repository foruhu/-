// 見やすさの設定：配色（暗/明）・表の余白（標準/ゆったり）・種別の色の凡例
function applyTheme(t) {
  document.documentElement.classList.toggle('theme-light', t === 'light');
  refreshLookPanel();
}
function toggleTheme() {
  let cur = 'dark';
  try { cur = localStorage.getItem('necro_theme') || 'dark'; } catch (e) {}
  const next = cur === 'light' ? 'dark' : 'light';
  applyTheme(next);
  try { localStorage.setItem('necro_theme', next); } catch (e) {}
}
function applyRoomy(on) {
  document.documentElement.classList.toggle('table-roomy', !!on);
  refreshLookPanel();
  if (typeof autoResizeAllMemoTextareas === 'function') setTimeout(autoResizeAllMemoTextareas, 50);
}
function toggleRoomy() {
  let cur = false;
  try { cur = localStorage.getItem('necro_table_roomy') === '1'; } catch (e) {}
  applyRoomy(!cur);
  try { localStorage.setItem('necro_table_roomy', !cur ? '1' : '0'); } catch (e) {}
}
// 種別（攻撃・移動など）の色が何を表すかの凡例を、スキル・マニューバの見出しの下に出す
function renderCategoryLegend() {
  ['sec-skill', 'sec-parts'].forEach(id => {
    const card = document.getElementById(id);
    if (!card || card.querySelector('.cat-legend')) return;
    const box = document.createElement('div');
    box.className = 'cat-legend';
    box.innerHTML = '<span class="cat-legend-label">色の意味：</span>' + Object.keys(MANEUVER_CATEGORY_COLORS).map(k =>
      `<span class="cat-chip"><i style="background:${MANEUVER_CATEGORY_COLORS[k]}"></i>${escapeHtml(k)}</span>`).join('');
    const title = card.querySelector('.title');
    if (title) title.after(box); else card.prepend(box);
  });
}
// スマホのパーツ表：2段に折り返す／これまで通り1行
function applyPartsOneline(on) {
  document.documentElement.classList.toggle('parts-oneline', !!on);
  refreshLookPanel();
  if (typeof autoResizeAllMemoTextareas === 'function') setTimeout(autoResizeAllMemoTextareas, 50);
}
function togglePartsOneline() {
  let cur = false;
  try { cur = localStorage.getItem('necro_parts_oneline') === '1'; } catch (e) {}
  applyPartsOneline(!cur);
  try { localStorage.setItem('necro_parts_oneline', !cur ? '1' : '0'); } catch (e) {}
}
function initLook() {
  let th = 'dark', roomy = false, oneline = false;
  try { th = localStorage.getItem('necro_theme') || 'dark'; roomy = localStorage.getItem('necro_table_roomy') === '1'; oneline = localStorage.getItem('necro_parts_oneline') === '1'; } catch (e) {}
  applyTheme(th);
  applyRoomy(roomy);
  applyPartsOneline(oneline);
  renderCategoryLegend();
  try { buildLookPanel(); } catch (e) { /* 設定パネルが作れなくても、シートの編集には影響しない */ }
}

// ===== 表示設定パネル =====
// 設定は、選んだ瞬間に画面へ反映され、この端末のブラウザに覚えられる
let _lookSaveFailed = false;
function lookSave(key, val) {
  try { localStorage.setItem(key, val); } catch (e) { _lookSaveFailed = true; }
  refreshLookPanel();
}
function lookRead(key, def) {
  try { const v = localStorage.getItem(key); return v === null ? def : v; } catch (e) { return def; }
}
function lookCurrent() {
  const r = document.documentElement.classList;
  return {
    fs: r.contains('fs-small') ? 'small' : r.contains('fs-large') ? 'large' : 'medium',
    theme: r.contains('theme-light') ? 'light' : 'dark',
    roomy: r.contains('table-roomy'),
    oneline: r.contains('parts-oneline')
  };
}
function setLook(kind, val) {
  try {
    if (kind === 'fs') { applyFontSize(val); lookSave('necro_font_size', val); }
    else if (kind === 'theme') { applyTheme(val); lookSave('necro_theme', val); }
    else if (kind === 'roomy') { applyRoomy(val === '1'); lookSave('necro_table_roomy', val); }
    else if (kind === 'oneline') { applyPartsOneline(val === '1'); lookSave('necro_parts_oneline', val); }
    lookSave('necro_look_preset', '');
  } catch (e) { /* 変えられなくても、他の操作には影響しない */ }
  refreshLookPanel();
}
const LOOK_PRESETS = {
  play:  { label: '🎲 卓で遊ぶ', note: '大きめ', fs: 'large',  theme: 'dark',  roomy: '1', oneline: '0' },
  make:  { label: '✏️ 作る',     note: '1行表',   fs: 'medium', theme: 'dark',  roomy: '0', oneline: '1' },
  show:  { label: '🖼 見せる',   note: '明るく', fs: 'medium', theme: 'light', roomy: '1', oneline: '0' }
};
function applyLookPreset(key) {
  const p = LOOK_PRESETS[key]; if (!p) return;
  try {
    applyFontSize(p.fs); lookSave('necro_font_size', p.fs);
    applyTheme(p.theme); lookSave('necro_theme', p.theme);
    applyRoomy(p.roomy === '1'); lookSave('necro_table_roomy', p.roomy);
    applyPartsOneline(p.oneline === '1'); lookSave('necro_parts_oneline', p.oneline);
    lookSave('necro_look_preset', key);
  } catch (e) {}
  refreshLookPanel();
}
function resetLook() {
  try {
    applyFontSize('medium'); lookSave('necro_font_size', 'medium');
    applyTheme('dark'); lookSave('necro_theme', 'dark');
    applyRoomy(false); lookSave('necro_table_roomy', '0');
    applyPartsOneline(false); lookSave('necro_parts_oneline', '0');
    lookSave('necro_look_preset', '');
  } catch (e) {}
  refreshLookPanel();
}
const LOOK_ROWS = [
  { kind: 'fs', label: '文字', opts: [['small', '小'], ['medium', '中'], ['large', '大']], cur: c => c.fs },
  { kind: 'roomy', label: '表', opts: [['0', '標準'], ['1', 'ゆったり']], cur: c => c.roomy ? '1' : '0' },
  { kind: 'theme', label: '配色', opts: [['dark', '暗'], ['light', '明']], cur: c => c.theme },
  { kind: 'oneline', label: 'パーツ', opts: [['0', '2段'], ['1', '1行']], cur: c => c.oneline ? '1' : '0', phoneOnly: true, hint: 'スマホのパーツ表を、2段に折り返すか、1行で並べるか' }
];
function buildLookPanel() {
  if (document.getElementById('look-panel')) return;
  const p = document.createElement('div');
  p.id = 'look-panel'; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', '表示設定'); p.hidden = true;
  let html = '<div class="lp-head"><b>表示設定</b><button type="button" class="lp-close" aria-label="閉じる" onclick="closeLookPanel()">✕</button></div>';
  html += '<div class="lp-sec">用途から選ぶ</div><div class="lp-presets">' + Object.keys(LOOK_PRESETS).map(k =>
    `<button type="button" class="lp-preset" data-preset="${k}" onclick="applyLookPreset('${k}')">${LOOK_PRESETS[k].label}<small>${LOOK_PRESETS[k].note}</small></button>`).join('') + '</div>';
  html += '<div class="lp-sec">ひとつずつ選ぶ</div>';
  LOOK_ROWS.forEach(r => {
    html += `<div class="lp-row${r.phoneOnly ? ' lp-phone-only' : ''}"><span class="lp-label">${r.label}</span><span class="lp-seg">` +
      r.opts.map(o => `<button type="button" data-kind="${r.kind}" data-val="${o[0]}" onclick="setLook('${r.kind}','${o[0]}')">${o[1]}</button>`).join('') +
      '</span></div>' + (r.hint ? `<div class="lp-hint lp-phone-only">${r.hint}</div>` : '');
  });
  html += '<div class="lp-foot"><button type="button" class="lp-reset" onclick="resetLook()">標準にもどす</button><span class="lp-note" id="lp-note">選ぶとすぐ反映され、この端末に覚えられます</span></div>';
  p.innerHTML = html;
  document.body.appendChild(p);
  document.addEventListener('pointerdown', e => {
    const panel = document.getElementById('look-panel');
    if (!panel || panel.hidden) return;
    if (panel.contains(e.target) || (e.target.closest && e.target.closest('#look-toggle'))) return;
    closeLookPanel();
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeLookPanel(); });
  window.addEventListener('resize', positionLookPanel);
  refreshLookPanel();
}
function refreshLookPanel() {
  const p = document.getElementById('look-panel'); if (!p) return;
  const c = lookCurrent();
  LOOK_ROWS.forEach(r => {
    const cur = r.cur(c);
    p.querySelectorAll(`button[data-kind="${r.kind}"]`).forEach(b => {
      const on = b.dataset.val === cur;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  });
  const preset = lookRead('necro_look_preset', '');
  p.querySelectorAll('.lp-preset').forEach(b => b.classList.toggle('on', b.dataset.preset === preset));
  const n = document.getElementById('lp-note');
  if (n) n.textContent = _lookSaveFailed ? 'このブラウザでは設定を覚えられません（今回の間だけ有効）' : '選ぶとすぐ反映され、この端末に覚えられます';
}
function positionLookPanel() {
  const p = document.getElementById('look-panel'); if (!p || p.hidden) return;
  const bar = document.querySelector('.sticky-top-bar');
  const top = bar ? Math.max(0, bar.getBoundingClientRect().bottom) + 4 : 48;
  p.style.top = Math.min(top, window.innerHeight * 0.5) + 'px';
}
function closeLookPanel() {
  const p = document.getElementById('look-panel'); if (p) p.hidden = true;
  const btn = document.getElementById('look-toggle'); if (btn) btn.setAttribute('aria-expanded', 'false');
}
