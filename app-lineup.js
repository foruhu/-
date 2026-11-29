// 立ち絵並べ：自分の立ち絵を2〜8枚選んで、1枚の画像に並べて書き出す(集合絵・卓の紹介用)
// ・立ち絵は、保存してある画像・見本の立ち絵・「ファイルを選ぶ」で選んだ元の画像から選ぶ
// ・並べ方：横一列／2段／重ねる(集合絵風)。型：横長・縦長・ココフォリア用(24の倍数・1MB以内・高さ720px以下)
// ・書き出した画像はアプリには保存しない。読み込みの部品は app-intro.js のもの(introLoadImage / introReadFileShrunk / INTRO_SAMPLES / INTRO_BGS)を使う
const LU_MAX = 8;
const LU_LAYOUTS = { h: { w: 1600, h: 900, name: '横長（1600×900）' }, v: { w: 1080, h: 1350, name: '縦長（1080×1350）' }, cc: { w: 1152, h: 648, name: 'ココフォリア用（24の倍数・1MB以内）' } };
const LU_ARR = { row: '横一列', two: '2段', pile: '重ねる（集合絵風）' };
const LU_PREF_KEY = 'necro_lineup_prefs';
const LU_MAX_BYTES = 1024 * 1024;
let luState = null;
let luQueued = false;
let luSeq = 0;

// ---------- 他の人の立ち絵(相手が許可したものだけ。共有を読み込んだときに、シートとは別枠に入れる) ----------
const LU_OTHERS_KEY = 'necro_others_portraits';
const LU_OTHERS_MAX = 8;
function lineupOthersLoad() {
  let a = [];
  try { a = JSON.parse(localStorage.getItem(LU_OTHERS_KEY) || '[]'); } catch (e) { a = []; }
  if (!Array.isArray(a)) return [];
  return a.filter(x => x && typeof x.id === 'string' && typeof x.name === 'string' && typeof safeImageSrc === 'function' && safeImageSrc(x.src)).map(x => Object.assign({}, x, { pinned: x.pinned === true }));
}
function lineupOthersSave(list) {
  try { localStorage.setItem(LU_OTHERS_KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
}
function lineupOthersRemove(id) { lineupOthersSave(lineupOthersLoad().filter(x => x.id !== id)); }
// 共有で受け取ったデータに、許可つきの立ち絵があれば、別枠に入れる。知らせる文を返す(入れないときは空)
function lineupStoreOthers(data) {
  if (!data || data.lineupAllow !== true) return '';
  const src = (typeof safeImageSrc === 'function') ? safeImageSrc(data.lineupPortrait) : '';
  if (!src || src.length > 500000) return '';
  const name = String(data.name || '(無名)').slice(0, 20);
  let list = lineupOthersLoad();
  // 同じ名前でも、絵がちがうものは、黙って入れ替えず、別の人として並べる(名前だけでは、同じ人か分からないため)
  const same = list.find(x => x.name === name && x.src === src);
  const keepPinned = !!(same && same.pinned);     // 同じ共有を開き直しても、固定は外さない
  if (same) list = list.filter(x => x !== same);
  let name2 = name, k = 1;
  while (list.some(x => x.name === name2)) name2 = name.slice(0, 17) + '（' + (++k) + '）';
  const credit = typeof data.lineupCredit === 'string' ? data.lineupCredit.slice(0, 40) : '';
  list.push({ id: 'o' + Date.now().toString(36), name: name2, src, credit, pinned: keepPinned });
  // 多すぎるときは、固定していない古いものから消す(固定したものは、残す)
  while (list.length > LU_OTHERS_MAX) {
    const k = list.findIndex(x => !x.pinned);
    if (k < 0 || k === list.length - 1) return `「${name}」さんは、立ち絵を並べることを許可していますが、固定した立ち絵が${LU_OTHERS_MAX}人ぶんあるため、入れられませんでした。立ち絵並べの画面で、固定を外すか、消してから、もう一度開いてください。`;
    list.splice(k, 1);
  }
  if (!lineupOthersSave(list)) return `「${name}」さんは、立ち絵を並べることを許可していますが、このブラウザの保存容量が足りず、立ち絵を入れられませんでした。「他の人の立ち絵」を消してから、もう一度開いてください`;
  return `「${name}」さんは、立ち絵を「卓まとめ画像」「立ち絵並べ」に並べることを許可しています。「他の人の立ち絵」に入れました（このシートには入っていません）`;
}
// 共有に入れる立ち絵を作る：いまのキャラの1枚目を、長い辺640px以内の小さな画像(data URL)にする。立ち絵が無ければ null
async function lineupBuildPortrait() {
  const list = (typeof currentImageList === 'function') ? currentImageList() : [];
  if (!list.length) return null;
  const img = await introLoadImage(list[0]);
  for (const [side, q, type] of [[640, 0.82, 'image/webp'], [480, 0.75, 'image/webp'], [360, 0.7, 'image/jpeg']]) {
    const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const url = cv.toDataURL(type, q);
    cv.width = 0; cv.height = 0;
    if (safeImageSrc(url) && url.length <= 350000) return url;
  }
  throw new Error('立ち絵が大きすぎて、共有に入れられません');
}

function luLoadPrefs() {
  let o = {};
  try { o = JSON.parse(localStorage.getItem(LU_PREF_KEY) || 'null') || {}; } catch (e) { o = {}; }
  if (typeof o !== 'object') o = {};
  return {
    layout: LU_LAYOUTS[o.layout] ? o.layout : 'h',
    arr: LU_ARR[o.arr] ? o.arr : 'row',
    bg: (o.bg === 'none' || (typeof INTRO_BGS !== 'undefined' && INTRO_BGS.some(b => b.id === o.bg))) ? o.bg : 'necro',
    showCap: o.showCap !== false
  };
}
function luSavePrefs() {
  if (!luState) return;
  try { localStorage.setItem(LU_PREF_KEY, JSON.stringify({ layout: luState.layout, arr: luState.arr, bg: luState.bg, showCap: luState.showCap })); } catch (e) { /* 残せなくても使える */ }
}
function luSetStatus(msg, bad) {
  const el = document.getElementById('lu-status');
  if (!el) return;
  el.textContent = msg || '';
  el.style.color = bad ? '#ff9a9a' : '#9fd8ff';
  el.style.display = msg ? '' : 'none';
}

// ---------- 画像の取り込み ----------
function luShrink(img) {
  const k = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
  const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, cv.width, cv.height);
  return cv;
}
async function luAdd(key, label, src, credit) {
  if (!luState) return;
  const st0 = luState;     // 読み込み中に閉じて開き直されても、別の画面に混ざらないよう覚えておく
  if (luState.items.length >= LU_MAX) { luSetStatus(`並べられるのは${LU_MAX}枚までです`, true); return; }
  try {
    const cv = (typeof src === 'string') ? luShrink(await introLoadImage(src)) : await introReadFileShrunk(src);
    if (luState !== st0) { cv.width = 0; cv.height = 0; return; }
    if (luState.items.length >= LU_MAX) { cv.width = 0; cv.height = 0; luSetStatus(`並べられるのは${LU_MAX}枚までです`, true); return; }
    luPushUndo();
    luState.items.push({ id: ++luSeq, key, label, canvas: cv, cap: label, credit: credit || '', s: 1, dx: 0, dy: 0, flip: false });
    luState.sel = luState.items.length - 1;
    luSetStatus('', false);
  } catch (e) {
    if (luState !== st0) return;
    luSetStatus(`「${label}」：` + ((typeof introImageErrorText === 'function' && introImageErrorText(e)) || '画像を読み込めませんでした'), true);
  }
  luSync(); luRender();
}
function luRemove(i) {
  if (!luState || !luState.items[i]) return;
  luPushUndo();
  const it = luState.items.splice(i, 1)[0];
  luState.dead = (luState.dead || []).concat([it.canvas]);   // 元に戻せるよう、画面を閉じるまで手放さない
  luState.sel = Math.min(luState.sel, luState.items.length - 1);
  luSync(); luRender();
}

// ---------- 元に戻す ----------
const luSnap = () => luState.items.map(it => ({ id: it.id, cap: it.cap, credit: it.credit, s: it.s, dx: it.dx, dy: it.dy, flip: it.flip, z: it.z || 0 }));
function luPushUndo() {
  if (!luState) return;
  luState.undo.push({ order: luState.items.map(it => it.id), snap: luSnap(), all: luState.items.slice() });
  if (luState.undo.length > 40) luState.undo.shift();
}
function luUndo() {
  if (!luState || !luState.undo.length) return;
  const u = luState.undo.pop();
  luState.items = u.all.map(it => { const s = u.snap.find(x => x.id === it.id); return Object.assign(it, s); });
  luState.sel = Math.min(luState.sel, luState.items.length - 1);
  luSync(); luRender();
}

// ---------- 描画 ----------
// 各立ち絵を置く枠(x,y,w,h)を、並べ方ごとに決める。枠の下の線(baseline)に足元を合わせる
function luCells(n, W, H, arr, cap) {
  const m = Math.round(Math.min(W, H) * 0.045), capH = cap ? Math.round(H * 0.1) : 0, gap = Math.round(W * 0.012);
  const cells = [];
  if (arr === 'two' && n > 1) {
    const cols = Math.ceil(n / 2), rows = 2;
    const cw = (W - 2 * m - (cols - 1) * gap) / cols, ch = (H - 2 * m - (rows - 1) * gap) / rows;
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols), c = i % cols;
      const inRow = r === 0 ? Math.min(cols, n) : n - cols, off = (cols - inRow) * (cw + gap) / 2;
      cells.push({ x: m + off + c * (cw + gap), y: m + r * (ch + gap), w: cw, h: ch, capH });
    }
  } else if (arr === 'pile' && n > 1) {
    const ah = H - 2 * m, bw = ah * 0.55, step = Math.min(bw, (W - 2 * m - bw) / (n - 1));
    const total = bw + step * (n - 1), x0 = (W - total) / 2;
    for (let i = 0; i < n; i++) cells.push({ x: x0 + i * step, y: m, w: bw, h: ah, capH, pile: true });
  } else {
    const cw = (W - 2 * m - (n - 1) * gap) / n;
    for (let i = 0; i < n; i++) cells.push({ x: m + i * (cw + gap), y: m, w: cw, h: H - 2 * m, capH });
  }
  return cells;
}
function luDrawCaption(ctx, text, cx, y, maxW, fs) {
  ctx.save();
  ctx.font = `bold ${fs}px ${typeof INTRO_FONT !== 'undefined' ? INTRO_FONT : 'serif'}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let t = text;
  while (t.length > 1 && ctx.measureText(t).width > maxW - 24) t = t.slice(0, -1);
  if (t !== text) t += '…';
  const w = Math.min(maxW, ctx.measureText(t).width + 24), h = fs + 14;
  ctx.fillStyle = 'rgba(16,10,10,.88)'; ctx.fillRect(cx - w / 2, y, w, h);
  ctx.strokeStyle = '#8b1a1a'; ctx.lineWidth = 2; ctx.strokeRect(cx - w / 2, y, w, h);
  ctx.fillStyle = '#f2e8d8'; ctx.fillText(t, cx, y + h / 2 + 1);
  ctx.restore();
}
// st：luState。W,H：描く大きさ。選んでいる立ち絵の目印は、プレビューだけに出す
function luDraw(cv, st, W, H, hilite) {
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  if (st.bg !== 'none' && typeof introDrawBackground === 'function') introDrawBackground(ctx, W, H, { bg: st.bg, bgImg: st.bgImg || null, dim: st.dim || 0 });
  const n = st.items.length;
  st.rects = [];
  if (!n) return;
  const cells = luCells(n, W, H, st.arr, st.showCap);
  const fs = Math.max(16, Math.round(H * 0.032));
  // 重なり順：z の小さいものから描く(同じなら、並んでいる順)。並ぶ位置は、変わらない
  const order = st.items.map((it, i) => i).sort((a, b) => ((st.items[a].z || 0) - (st.items[b].z || 0)) || (a - b));
  order.forEach(i => {
    const it = st.items[i];
    const c = cells[i], src = it.canvas;
    if (!src || !src.width) return;
    const availH = c.h - c.capH - (st.showCap ? 8 : 0);
    const base = c.pile ? Math.min(availH / src.height, (W * 0.5) / src.width) : Math.min(c.w / src.width, availH / src.height);   // 重ねるときは、枠の幅を超えて、高さいっぱいに描く
    const k = base * it.s, dw = src.width * k, dh = src.height * k;
    const cx = c.x + c.w / 2 + it.dx * W, bottom = c.y + availH + it.dy * H;
    const x = cx - dw / 2, y = bottom - dh;
    ctx.save();
    ctx.imageSmoothingQuality = 'high';
    if (it.flip) { ctx.translate(cx, 0); ctx.scale(-1, 1); ctx.translate(-cx, 0); }
    if (typeof introDrawBig === 'function') introDrawBig(ctx, src, x, y, dw, dh); else ctx.drawImage(src, x, y, dw, dh);
    ctx.restore();
    st.rects.push({ i, x, y, w: dw, h: dh });
    if (st.showCap && it.cap) luDrawCaption(ctx, it.cap, c.x + c.w / 2, c.y + availH + 6 + Math.max(0, it.dy * H), c.w + (c.pile ? 0 : 0), fs);
    if (st.showCap && it.credit) {
      ctx.save();
      ctx.font = `${Math.max(12, Math.round(fs * 0.62))}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      ctx.fillStyle = 'rgba(240,232,216,.85)'; ctx.shadowColor = 'rgba(0,0,0,.9)'; ctx.shadowBlur = 4;
      let t = '絵：' + it.credit; while (t.length > 3 && ctx.measureText(t).width > c.w) t = t.slice(0, -1);
      ctx.fillText(t, c.x + c.w / 2, c.y + availH + 6 + Math.max(0, it.dy * H) + fs + 18);
      ctx.restore();
    }
    if (hilite && i === st.sel) {
      ctx.save();
      ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = Math.max(3, W / 300); ctx.setLineDash([12, 8]);
      ctx.strokeRect(x, y, dw, dh);
      ctx.restore();
    }
  });
}
function luRender() {
  const cv = document.getElementById('lu-canvas');
  if (!cv || !luState) return;
  try {
    const L = LU_LAYOUTS[luState.layout];
    luDraw(cv, luState, L.w, L.h, true);
    const info = document.getElementById('lu-info');
    const n = luState.items.length;
    const lim = { cc: 5, h: 6, v: 4 }[luState.layout];
    if (info) info.textContent = `${L.w}×${L.h}px` + (n ? `　立ち絵：${n}枚` : '') + ((luState.arr === 'row' && n > lim) ? `　※${L.name.replace(/（.*/, '')}の横一列は、${lim + 1}枚以上だと1枚が小さくなります。「2段」か「重ねる」がおすすめです` : '');
  } catch (e) {
    luSetStatus('プレビューを作れませんでした。（' + (e && e.message ? e.message : e) + '）', true);
  }
}
function luRenderSoon() {
  if (luQueued) return;
  luQueued = true;
  requestAnimationFrame(() => { luQueued = false; luRender(); });
}

// ---------- 書き出し ----------
const luToBlob = cv => new Promise((res, rej) => { try { cv.toBlob(b => (b ? res(b) : rej(new Error('toBlob'))), 'image/png'); } catch (e) { rej(e); } });
// ココフォリア用は、24の倍数のまま、1MBに収まるまで少しずつ小さくする
async function luBuild(st) {
  const L = LU_LAYOUTS[st.layout];
  const cv = document.createElement('canvas');
  try {
    if (st.layout !== 'cc') { luDraw(cv, st, L.w, L.h, false); return { blob: await luToBlob(cv), w: L.w, h: L.h }; }
    for (let k = 1; k >= 0.2; k -= 0.04) {
      const W = Math.round(L.w * k / 24) * 24, H = Math.round(L.h * k / 24) * 24;
      luDraw(cv, st, W, H, false);
      const blob = await luToBlob(cv);
      if (blob.size <= LU_MAX_BYTES) return { blob, w: W, h: H };
    }
    throw new Error('over');
  } finally { cv.width = 0; cv.height = 0; }
}
async function exportLineup() {
  if (!luState || luState.busy) return;
  const st = luState;
  if (st.items.length < 2) { luSetStatus('立ち絵を2枚以上選んでください', true); return; }
  st.busy = true;
  const btn = document.getElementById('lu-save');
  if (btn) btn.disabled = true;
  try {
    luSetStatus('書き出し中…', false);
    await new Promise(r => setTimeout(r, 0));
    const r = await luBuild(st);
    if (!luState) return;
    const url = URL.createObjectURL(r.blob);
    const ua = navigator.userAgent || '';
    const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const fname = `立ち絵並べ_${st.items.length}人_${({ h: '横長', v: '縦長', cc: 'ココフォリア' })[st.layout] || st.layout}.png`;
    if (isIOS) {
      showPngSaveOverlay(url);
    } else {
      const a = document.createElement('a');
      a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 8000);
    }
    luSetStatus(`✔ 保存しました（${r.w}×${r.h}px・${Math.round(r.blob.size / 1024)}KB）` + (st.layout === 'cc' && r.w !== LU_LAYOUTS.cc.w ? '　※1MBに収めるため、小さくしました' : ''), false);
    if (!isIOS && typeof showToast === 'function') showToast('✔ 保存しました：' + fname);
  } catch (e) {
    luSetStatus(e && e.message === 'over' ? '1MB以内に収められませんでした。立ち絵の枚数を減らしてください' : '書き出せませんでした。（' + (e && e.message ? e.message : e) + '）', true);
  } finally {
    st.busy = false;
    const b2 = document.getElementById('lu-save');
    if (b2) b2.disabled = false;
  }
}

// ---------- 画面 ----------
function luClose() {
  const ov = document.getElementById('lu-overlay');
  if (ov) ov.remove();
  if (luState) {
    luState.items.forEach(it => { it.canvas.width = 0; it.canvas.height = 0; });
    (luState.dead || []).forEach(c => { c.width = 0; c.height = 0; });
    (luState.undo || []).forEach(u => u.all.forEach(it => { it.canvas.width = 0; it.canvas.height = 0; }));
  }
  luState = null;
}
function luSync() {
  const ov = document.getElementById('lu-overlay');
  if (!ov || !luState) return;
  const st = luState;
  const box = ov.querySelector('#lu-items');
  box.innerHTML = '';
  st.items.forEach((it, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'lu-item'; b.dataset.i = i;
    b.title = it.cap || it.label;
    const th = document.createElement('canvas'); th.width = 48; th.height = 64;
    const c = th.getContext('2d'), k = Math.min(48 / it.canvas.width, 64 / it.canvas.height);
    c.drawImage(it.canvas, (48 - it.canvas.width * k) / 2, 64 - it.canvas.height * k, it.canvas.width * k, it.canvas.height * k);
    b.appendChild(th);
    b.style.cssText = `padding:2px;border-radius:8px;border:2px solid ${i === st.sel ? '#ffd54a' : '#555'};background:#000;cursor:pointer;`;
    b.onclick = () => { st.sel = i; luSync(); luRender(); };
    box.appendChild(b);
  });
  const it = st.items[st.sel];
  const set = (id, v) => { const e = ov.querySelector(id); if (e) e.value = v; };
  ov.querySelector('#lu-ctl').style.display = it ? '' : 'none';
  if (it) {
    set('#lu-s', Math.round(it.s * 100)); set('#lu-dx', Math.round(it.dx * 100)); set('#lu-dy', Math.round(it.dy * 100));
    ov.querySelector('#lu-flip').checked = !!it.flip;
    const cap = ov.querySelector('#lu-cap'); if (document.activeElement !== cap) cap.value = it.cap || '';
    const cr = ov.querySelector('#lu-credit'); if (document.activeElement !== cr) cr.value = it.credit || '';
    ov.querySelector('#lu-sv').textContent = Math.round(it.s * 100) + '%';
  }
  ov.querySelector('#lu-undo').disabled = !st.undo.length;
  ov.querySelectorAll('.lu-sw').forEach(b => { b.style.borderColor = b.dataset.bg === st.bg && !st.bgImg ? '#fff' : '#555'; });
  ov.querySelector('#lu-bgclear').style.display = st.bgImg ? '' : 'none';
  ov.querySelectorAll('input[name="lu-layout"]').forEach(r => { r.checked = r.value === st.layout; });
  ov.querySelectorAll('input[name="lu-arr"]').forEach(r => { r.checked = r.value === st.arr; });
  ov.querySelector('#lu-showcap').checked = st.showCap;
  ov.querySelectorAll('.lu-cand').forEach(b => { b.style.opacity = st.items.some(x => x.key === b.dataset.key) ? '.4' : '1'; });
}
function openLineupMaker() {
  if (document.getElementById('lu-overlay')) return;
  const p = luLoadPrefs();
  luState = { items: [], sel: 0, layout: p.layout, arr: p.arr, bg: p.bg, bgImg: null, dim: 0.3, showCap: p.showCap, undo: [], dead: [], rects: [], busy: false };
  const saved = (typeof currentImageList === 'function') ? currentImageList() : [];
  const samples = (typeof introSamplesUsable === 'function' && introSamplesUsable() && typeof INTRO_SAMPLES !== 'undefined') ? INTRO_SAMPLES : [];
  const others = lineupOthersLoad();
  const ov = document.createElement('div');
  ov.id = 'lu-overlay';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:10001;overflow-y:auto;';
  const h = 'font-size:.8rem;color:#aaa;margin:12px 0 4px;', lab = 'display:inline-block;margin:3px 10px 3px 0;';
  const th = (key, title, url) => `<button type="button" class="lu-cand" data-key="${key}" title="${escapeHtml(String(title))}" style="width:54px;height:54px;border-radius:8px;border:2px solid #555;padding:0;background:#000 center top/cover no-repeat url('${url}');cursor:pointer;"></button>`;
  const sw = (typeof INTRO_BGS !== 'undefined' ? INTRO_BGS : []).map(b => `<button type="button" class="lu-sw" data-bg="${b.id}" title="${b.name}" style="width:46px;height:46px;border-radius:8px;border:2px solid #555;background:linear-gradient(${b.stops[0]},${b.stops[1]});color:#fff;font-size:.62rem;padding:0;cursor:pointer;text-shadow:0 0 3px #000;">${b.name}</button>`).join('');
  ov.innerHTML = `<div style="max-width:560px;margin:0 auto;background:#18181c;border:1.5px solid #8b0000;border-radius:10px;color:#eee;min-height:100%;box-sizing:border-box;">
    <div style="position:sticky;top:0;z-index:2;background:#18181c;padding:10px 12px 6px;border-radius:10px 10px 0 0;">
      <div style="color:#f0a0a0;font-weight:bold;margin-bottom:6px;">🧍 立ち絵並べ</div>
      <canvas id="lu-canvas" width="1600" height="900" style="max-width:100%;max-height:34vh;display:block;margin:0 auto;border:1px solid #444;border-radius:6px;background:#000;touch-action:none;"></canvas>
      <div id="lu-info" style="font-size:.74rem;color:#888;text-align:center;margin-top:3px;"></div>
      <div id="lu-status" style="display:none;font-size:.78rem;margin-top:4px;line-height:1.5;"></div>
    </div>
    <div style="padding:0 12px 14px;">
      <div style="${h}">並べる立ち絵（タップで選ぶ。プレビューの絵をドラッグしても動かせます）</div>
      <div id="lu-items" style="display:flex;gap:6px;flex-wrap:wrap;min-height:30px;"></div>
      <div id="lu-ctl" style="display:none;">
        <div style="${h}">選んでいる立ち絵：大きさ <span id="lu-sv"></span></div>
        <input type="range" id="lu-s" min="30" max="200" value="100" style="width:100%;">
        <div style="${h}">左右</div><input type="range" id="lu-dx" min="-50" max="50" value="0" style="width:100%;">
        <div style="${h}">上下</div><input type="range" id="lu-dy" min="-50" max="50" value="0" style="width:100%;">
        <label style="display:block;margin:6px 0;"><input type="checkbox" id="lu-flip"> 左右反転</label>
        <input type="text" id="lu-cap" maxlength="20" placeholder="札に載せる名前（20字まで）" style="width:100%;box-sizing:border-box;margin-bottom:6px;">
        <input type="text" id="lu-credit" maxlength="40" placeholder="絵の作者名（任意・名前の下に「絵：○○」と載ります）" style="width:100%;box-sizing:border-box;margin-bottom:6px;">
        <button type="button" class="sec" id="lu-prev">◀ 前へ</button> <button type="button" class="sec" id="lu-next">後ろへ ▶</button> <button type="button" class="sec" id="lu-del">この立ち絵を外す</button>
        <div style="margin-top:6px;"><button type="button" class="sec" id="lu-front">🔼 いちばん手前に出す</button> <button type="button" class="sec" id="lu-back">🔽 いちばん奥へ回す</button> <span style="font-size:.72rem;color:#888;">（重なったときの前後だけが変わります）</span></div>
      </div>
      <div style="${h}">立ち絵を足す（最大${LU_MAX}枚）</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">${saved.map((s, i) => th('u' + i, '保存してある画像' + (i + 1), s)).join('')}
        <button type="button" class="sec" id="lu-file">ファイルを選ぶ</button>
        <input type="file" id="lu-input" accept="image/*" multiple style="display:none;">
      </div>
      ${samples.length ? `<div style="font-size:.78rem;color:#aaa;margin:8px 0 4px;">見本の立ち絵</div><div style="display:flex;gap:6px;flex-wrap:wrap;">${samples.map((m, i) => th('s' + i, '見本：' + m.name, 'samples/' + m.file + '_s.webp')).join('')}</div>` : ''}
      ${others.length ? `<div style="font-size:.78rem;color:#aaa;margin:8px 0 4px;">他の人の立ち絵（相手が許可したもの）　<span id="lu-ousage">使用量：約${Math.round(others.reduce((a, o) => a + o.src.length, 0) / 1024)}KB（このブラウザの保存容量の一部です）</span></div><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">${others.map(o => th('o' + o.id, '他の人：' + o.name, o.src)).join('')}<select id="lu-odel" aria-label="消す立ち絵"><option value="">消す立ち絵…</option>${others.map(o => `<option value="${escapeHtml(o.id)}">${escapeHtml(o.name)}</option>`).join('')}</select><button type="button" class="sec" id="lu-odelbtn">消す</button></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px;"><select id="lu-opin" aria-label="固定する立ち絵">${others.map(o => `<option value="${escapeHtml(o.id)}">${o.pinned ? '📌 ' : ''}${escapeHtml(o.name)}</option>`).join('')}</select><button type="button" class="sec" id="lu-opinbtn" style="white-space:nowrap;">固定する／外す</button><button type="button" class="sec" id="lu-oclear" style="white-space:nowrap;">固定していないものを、全部消す</button></div>
      <div style="font-size:.72rem;color:#888;margin-top:2px;">📌 固定した立ち絵は、他の人の立ち絵が増えても、自動では消えません（8人まで残ります）</div>` : ''}
      <div style="${h}">型</div>
      ${Object.entries(LU_LAYOUTS).map(([k, v]) => `<label style="${lab}"><input type="radio" name="lu-layout" value="${k}"> ${v.name}</label>`).join('')}
      <div style="${h}">並べ方</div>
      ${Object.entries(LU_ARR).map(([k, v]) => `<label style="${lab}"><input type="radio" name="lu-arr" value="${k}"> ${v}</label>`).join('')}
      <label style="display:block;margin:6px 0;"><input type="checkbox" id="lu-showcap"> 立ち絵の下に、名前を載せる</label>
      <div style="${h}">背景</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">${sw}
        <button type="button" class="lu-sw" data-bg="none" title="透過" style="width:46px;height:46px;border-radius:8px;border:2px solid #555;background:repeating-conic-gradient(#888 0% 25%, #ddd 0% 50%) 50% / 12px 12px;color:#000;font-size:.62rem;padding:0;cursor:pointer;">透過</button>
        <button type="button" class="sec" id="lu-bgfile">自分の画像</button><button type="button" class="sec" id="lu-bgclear" style="display:none;">画像をやめる</button>
        <input type="file" id="lu-bginput" accept="image/*" style="display:none;">
      </div>
      <div style="display:flex;gap:8px;margin-top:14px;justify-content:flex-end;flex-wrap:wrap;">
        <button type="button" class="sec" id="lu-undo" disabled>↶ 元に戻す</button>
        <button type="button" class="sec" id="lu-cancel">やめる</button>
        <button type="button" id="lu-save">画像を保存する</button>
      </div>
    </div></div>`;
  document.body.appendChild(ov); lockOverlayForKeyboard(ov);
  luWire(ov, saved, samples, others);
  luSync(); luRender();
}
function luWire(ov, saved, samples, others) {
  const q = s => ov.querySelector(s), st = luState;
  const cur = () => st.items[st.sel];
  q('#lu-cancel').onclick = luClose;
  q('#lu-undo').onclick = luUndo;
  q('#lu-save').onclick = exportLineup;
  q('#lu-file').onclick = () => q('#lu-input').click();
  q('#lu-input').onchange = async e => {
    const files = Array.from(e.target.files || []); e.target.value = '';
    for (const f of files) await luAdd('f' + (++luSeq), (f.name || '立ち絵').replace(/\.[^.]+$/, '').slice(0, 20), f);
  };
  ov.querySelectorAll('.lu-cand').forEach(b => b.onclick = () => {
    const key = b.dataset.key;
    if (st.items.some(x => x.key === key)) { luSetStatus('その立ち絵は、もう並べています。外すときは「この立ち絵を外す」を押してください', true); return; }
    if (key[0] === 'o') { const o = others.find(x => 'o' + x.id === key); if (o) luAdd(key, o.name, o.src, o.credit); else luSetStatus('その立ち絵は見つかりませんでした', true); return; }
    if (key[0] === 'u') luAdd(key, '立ち絵' + (Number(key.slice(1)) + 1), saved[Number(key.slice(1))]);
    else luAdd(key, samples[Number(key.slice(1))].name, 'samples/' + samples[Number(key.slice(1))].file + '.webp');
  });
  const odb = q('#lu-odelbtn');
  if (odb) odb.onclick = () => {
    const id = q('#lu-odel').value;
    if (!id) { luSetStatus('消す立ち絵を選んでください', true); return; }
    const o = others.find(x => x.id === id);
    if (!o || !confirm(`「${o.name}」の立ち絵を、このブラウザから消します。\n（相手の共有URLをもう一度開けば、また入ります）`)) return;
    lineupOthersRemove(id);
    ov.querySelectorAll('.lu-cand').forEach(b => { if (b.dataset.key === 'o' + id) b.remove(); });
    const opt = q('#lu-odel').querySelector(`option[value="${id}"]`); if (opt) opt.remove();
    const us = q('#lu-ousage'); if (us) us.textContent = `使用量：約${Math.round(lineupOthersLoad().reduce((a, x) => a + x.src.length, 0) / 1024)}KB（このブラウザの保存容量の一部です）`;
    luSetStatus(`「${o.name}」の立ち絵を消しました`, false);
  };
  const opb = q('#lu-opinbtn');
  if (opb) opb.onclick = () => {
    const id = q('#lu-opin').value, list = lineupOthersLoad(), o = list.find(x => x.id === id);
    if (!o) { luSetStatus('固定する立ち絵を選んでください', true); return; }
    o.pinned = !o.pinned;
    if (!lineupOthersSave(list)) { luSetStatus('保存できませんでした。このブラウザの保存容量がいっぱいかもしれません', true); return; }
    const opt = q('#lu-opin').querySelector(`option[value="${id}"]`); if (opt) opt.textContent = (o.pinned ? '📌 ' : '') + o.name;
    luSetStatus(o.pinned ? `「${o.name}」を固定しました` : `「${o.name}」の固定を外しました`, false);
  };
  const ocl = q('#lu-oclear');
  if (ocl) ocl.onclick = () => {
    const list = lineupOthersLoad(), rm = list.filter(x => !x.pinned);
    if (!rm.length) { luSetStatus('消せるもの（固定していないもの）は、ありません', true); return; }
    if (!confirm(`固定していない他の人の立ち絵${rm.length}人ぶんを、このブラウザから消します。\n（相手の共有URLをもう一度開けば、また入ります）`)) return;
    if (!lineupOthersSave(list.filter(x => x.pinned))) { luSetStatus('消せませんでした', true); return; }
    rm.forEach(o => {
      ov.querySelectorAll('.lu-cand').forEach(b => { if (b.dataset.key === 'o' + o.id) b.remove(); });
      ['#lu-odel', '#lu-opin'].forEach(sel => { const op = q(sel) && q(sel).querySelector(`option[value="${o.id}"]`); if (op) op.remove(); });
    });
    const us = q('#lu-ousage'); if (us) us.textContent = `使用量：約${Math.round(lineupOthersLoad().reduce((a, x) => a + x.src.length, 0) / 1024)}KB（このブラウザの保存容量の一部です）`;
    luSetStatus(`${rm.length}人ぶんの立ち絵を消しました`, false);
  };
  // スライダーは、1回の操作ごとに「元に戻す」に積む
  let gesture = false;
  const slider = (sel, apply) => {
    q(sel).addEventListener('input', e => { const it = cur(); if (!it) return; if (!gesture) { luPushUndo(); gesture = true; } apply(it, Number(e.target.value)); luSync(); luRenderSoon(); });
    q(sel).addEventListener('change', () => { gesture = false; });
  };
  slider('#lu-s', (it, v) => { it.s = v / 100; });
  slider('#lu-dx', (it, v) => { it.dx = v / 100; });
  slider('#lu-dy', (it, v) => { it.dy = v / 100; });
  q('#lu-flip').onchange = e => { const it = cur(); if (!it) return; luPushUndo(); it.flip = e.target.checked; luSync(); luRender(); };
  q('#lu-cap').addEventListener('input', e => { const it = cur(); if (!it) return; if (!gesture) { luPushUndo(); gesture = true; } it.cap = e.target.value.slice(0, 20); luRenderSoon(); luSync(); });
  q('#lu-cap').addEventListener('change', () => { gesture = false; });
  q('#lu-credit').addEventListener('input', e => { const it = cur(); if (!it) return; if (!gesture) { luPushUndo(); gesture = true; } it.credit = e.target.value.slice(0, 40); luRenderSoon(); });
  q('#lu-credit').addEventListener('change', () => { gesture = false; });
  const move = d => { const i = st.sel, j = i + d; if (!st.items[i] || j < 0 || j >= st.items.length) return; luPushUndo(); [st.items[i], st.items[j]] = [st.items[j], st.items[i]]; st.sel = j; luSync(); luRender(); };
  q('#lu-prev').onclick = () => move(-1);
  q('#lu-next').onclick = () => move(1);
  q('#lu-del').onclick = () => luRemove(st.sel);
  const zmove = dir => {
    const it = st.items[st.sel]; if (!it) return;
    luPushUndo();
    const zs = st.items.map(x => x.z || 0);
    it.z = dir > 0 ? Math.max(...zs) + 1 : Math.min(...zs) - 1;
    luSync(); luRender();
  };
  q('#lu-front').onclick = () => zmove(1);
  q('#lu-back').onclick = () => zmove(-1);
  ov.querySelectorAll('input[name="lu-layout"]').forEach(r => r.onchange = () => { st.layout = r.value; luSavePrefs(); luSync(); luRender(); });
  ov.querySelectorAll('input[name="lu-arr"]').forEach(r => r.onchange = () => { st.arr = r.value; luSavePrefs(); luSync(); luRender(); });
  q('#lu-showcap').onchange = e => { st.showCap = e.target.checked; luSavePrefs(); luRender(); };
  ov.querySelectorAll('.lu-sw').forEach(b => b.onclick = () => { st.bg = b.dataset.bg; st.bgImg = null; luSavePrefs(); luSync(); luRender(); });
  q('#lu-bgfile').onclick = () => q('#lu-bginput').click();
  q('#lu-bginput').onchange = async e => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { st.bgImg = await introReadFile(f); luSetStatus('', false); } catch (err) { luSetStatus((typeof introImageErrorText === 'function' && introImageErrorText(err)) || '画像を読み込めませんでした', true); }
    luSync(); luRender();
  };
  q('#lu-bgclear').onclick = () => { st.bgImg = null; luSync(); luRender(); };
  // プレビューの上で、立ち絵をドラッグして動かす
  const cv = q('#lu-canvas');
  let drag = null;
  const pt = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
  cv.addEventListener('pointerdown', e => {
    const p = pt(e);
    for (let k = st.rects.length - 1; k >= 0; k--) {
      const r = st.rects[k];
      if (p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) {
        st.sel = r.i; luPushUndo();
        drag = { p0: p, dx: st.items[r.i].dx, dy: st.items[r.i].dy, i: r.i };
        try { cv.setPointerCapture(e.pointerId); } catch (_) { /* なくても動く */ }
        luSync(); luRender(); e.preventDefault(); return;
      }
    }
  });
  cv.addEventListener('pointermove', e => {
    if (!drag) return;
    const p = pt(e), it = st.items[drag.i];
    if (!it) return;
    it.dx = Math.max(-0.5, Math.min(0.5, drag.dx + (p.x - drag.p0.x) / cv.width));
    it.dy = Math.max(-0.5, Math.min(0.5, drag.dy + (p.y - drag.p0.y) / cv.height));
    luRenderSoon();
  });
  const end = () => { if (drag) { drag = null; luSync(); } };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.getElementById('lu-overlay')) luClose(); });
