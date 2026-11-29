// ココフォリア用アイコン調整：全身の立ち絵から、コマのアイコン(正方形)を切り出して書き出す
// ・縦横は24の倍数(ココフォリアの1マス＝24px)、1枚1MB以内(無料版の上限)に収める
// ・同じ位置・大きさで、複数の絵(差分)をまとめて書き出せる(2枚以上はZIPにまとめる)
// ・書き出した画像はアプリの中には保存しない(保存領域を使わない)。ココフォリア側でアップロードしてもらう
// 画像の読み込みの部品は、app-intro.js のもの(introLoadImage / introReadFile / INTRO_SAMPLES など)を使う
const CCI_SIZES = [240, 360, 480, 720];            // どれも24の倍数
const CCI_MAX_ITEMS = 8;                           // まとめて選べる枚数の上限(メモリを使いすぎないため)
const CCI_MAX_BYTES = 1024 * 1024;                 // 無料版の上限：1枚1MB
const CCI_WORK_SIDE = 1000;                        // 読み込んだ大きな画像は、長い辺をここまで縮めて持つ(メモリ対策)
const CCI_PREF_KEY = 'necro_cci_prefs';
const CCI_MS = [300, 500, 1000, 2000];             // アニメWebPで、1枚を見せる時間(ミリ秒)
let cciState = null;
let cciRenderQueued = false;
let cciFileSeq = 0;

// ---------- 設定の記憶(大きさ・背景だけ。切り出し位置は絵ごとに違うので残さない) ----------
function cciLoadPrefs() {
  let o = {};
  try { o = JSON.parse(localStorage.getItem(CCI_PREF_KEY) || 'null') || {}; } catch (e) { o = {}; }
  if (typeof o !== 'object') o = {};
  return {
    size: CCI_SIZES.includes(o.size) ? o.size : 480,
    bgMode: o.bgMode === 'color' ? 'color' : 'none',
    bgColor: (typeof o.bgColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.bgColor)) ? o.bgColor : '#ffffff',
    fmt: o.fmt === 'awebp' ? 'awebp' : 'png',
    ms: CCI_MS.includes(o.ms) ? o.ms : 1000
  };
}
function cciSavePrefs() {
  if (!cciState) return;
  try { localStorage.setItem(CCI_PREF_KEY, JSON.stringify({ size: cciState.size, bgMode: cciState.bgMode, bgColor: cciState.bgColor, fmt: cciState.fmt, ms: cciState.ms })); } catch (e) { /* 残せなくても、使うには困らない */ }
}

// ---------- 画像の取り込み(大きい画像は、縮めてから持つ) ----------
// Image を、長い辺が CCI_WORK_SIDE 以下の canvas にして返す。元の大きな Image は、すぐ手放せる
function cciShrink(img) {
  const iw = img.naturalWidth, ih = img.naturalHeight;
  const k = Math.min(1, CCI_WORK_SIDE / Math.max(iw, ih));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(iw * k)); cv.height = Math.max(1, Math.round(ih * k));
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, cv.width, cv.height);
  return cv;
}
function cciSetStatus(msg, bad) {
  const el = document.getElementById('cci-status');
  if (!el) return;
  el.textContent = msg || '';
  el.style.color = bad ? '#ff9a9a' : '#9fd8ff';
  el.style.display = msg ? '' : 'none';
}
// 絵を1枚足す。src は URL か、File。失敗したら、理由を知らせて足さない
async function cciAddItem(key, label, src) {
  if (!cciState) return;
  const st0 = cciState;     // 読み込み中に閉じて開き直されても、別の画面に混ざらないよう覚えておく
  if (cciState.items.some(it => it.key === key)) return;
  if (cciState.items.length >= CCI_MAX_ITEMS) { cciSetStatus(`まとめて選べるのは${CCI_MAX_ITEMS}枚までです`, true); return; }
  try {
    const cv = (typeof src === 'string') ? cciShrink(await introLoadImage(src)) : await introReadFileShrunk(src);
    if (cciState !== st0) return;
    if (cciState.items.some(it => it.key === key)) return;     // 読み込み中に、同じ候補が先に入ったとき
    if (cciState.items.length >= CCI_MAX_ITEMS) { cciSetStatus(`まとめて選べるのは${CCI_MAX_ITEMS}枚までです`, true); return; }
    if (!cciState.items.length && typeof introFaceDefaults === 'function') {
      const d = introFaceDefaults(cv.width, cv.height);
      cciState.zoom = d.z; cciState.cx = d.x; cciState.cy = d.y;
      const set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
      set('cci-zoom', Math.round(d.z * 100)); set('cci-cx', Math.round(d.x * 100)); set('cci-cy', Math.round(d.y * 100));
    }
    cciState.items.push({ key, label, canvas: cv });
    cciState.cur = cciState.items.length - 1;
    cciSetStatus('', false);
  } catch (e) {
    if (cciState !== st0) return;
    cciSetStatus(`「${label}」：` + (introImageErrorText(e) || '画像を読み込めませんでした'), true);
  }
  cciSyncControls(); cciRender();
}
function cciRemoveItem(key) {
  if (!cciState) return;
  const i = cciState.items.findIndex(it => it.key === key);
  if (i < 0) return;
  const it = cciState.items[i];
  it.canvas.width = 0; it.canvas.height = 0;            // メモリを手放す
  cciState.items.splice(i, 1);
  cciState.cur = Math.max(0, Math.min(cciState.cur, cciState.items.length - 1));
  cciSyncControls(); cciRender();
}

// ---------- 切り出し ----------
// 元の絵 src(canvas)から、正方形の枠を切り出して、一辺 N の canvas ctx に描く
function cciDrawCrop(ctx, N, src, st) {
  ctx.clearRect(0, 0, N, N);
  if (st.bgMode === 'color') { ctx.fillStyle = st.bgColor; ctx.fillRect(0, 0, N, N); }
  if (!src || !src.width) return;
  const w = src.width, h = src.height;
  const side = Math.min(w, h) / st.zoom;                 // 切り出す正方形の一辺(元の絵の画素)
  const sx = st.cx * w - side / 2, sy = st.cy * h - side / 2;
  // 元の絵の外にはみ出す部分は描かない(はみ出した分は透明か背景色のまま)
  const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(w, sx + side), y1 = Math.min(h, sy + side);
  if (x1 <= x0 || y1 <= y0) return;
  const k = N / side;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, x0, y0, x1 - x0, y1 - y0, (x0 - sx) * k, (y0 - sy) * k, (x1 - x0) * k, (y1 - y0) * k);
}
function cciRender() {
  const cv = document.getElementById('cci-canvas');
  if (!cv || !cciState) return;
  try {
    const N = cciState.size;
    if (cv.width !== N) { cv.width = N; cv.height = N; }
    const it = cciState.items[cciState.cur];
    cciDrawCrop(cv.getContext('2d'), N, it ? it.canvas : null, cciState);
    const info = document.getElementById('cci-info');
    if (info) info.textContent = `${N}×${N}px（24の倍数）` + (cciState.items.length ? `　選んだ画像：${cciState.items.length}枚` : '');
  } catch (e) {
    cciSetStatus('プレビューを作れませんでした。（' + (e && e.message ? e.message : e) + '）', true);
  }
}
function cciRenderSoon() {
  if (cciRenderQueued) return;
  cciRenderQueued = true;
  requestAnimationFrame(() => { cciRenderQueued = false; cciRender(); });
}

// ---------- 書き出し ----------
function cciToBlob(cv) {
  return new Promise((resolve, reject) => {
    try { cv.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob'))), 'image/png'); } catch (e) { reject(e); }
  });
}
// 1枚を書き出す。1MBを超えたら、24の倍数のまま少しずつ小さくして収める。{ blob, size } を返す(収まらなければ例外)
async function cciBuildOne(item, st) {
  const cv = document.createElement('canvas');
  let N = st.size;
  try {
    for (; N >= 48; N -= 24) {
      cv.width = N; cv.height = N;
      cciDrawCrop(cv.getContext('2d'), N, item.canvas, st);
      const blob = await cciToBlob(cv);
      if (blob.size <= CCI_MAX_BYTES) return { blob, size: N };
    }
    throw new Error('over');
  } finally { cv.width = 0; cv.height = 0; }
}

// ZIP(圧縮なし)を作る。日本語のファイル名にも対応(UTF-8)
function cciCrc32(u8) {
  if (!cciCrc32.t) { cciCrc32.t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); cciCrc32.t[n] = c >>> 0; } }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) c = cciCrc32.t[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function cciMakeZip(files) {
  const enc = new TextEncoder();
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [], central = [];
  let offset = 0;
  files.forEach(f => {
    const name = enc.encode(f.name), crc = cciCrc32(f.data), size = f.data.length;
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, size, true); lh.setUint32(22, size, true); lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(lh.buffer, name, f.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true);
    ch.setUint16(12, dosTime, true); ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, size, true); ch.setUint32(24, size, true); ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(ch.buffer, name);
    offset += 30 + name.length + size;
  });
  const cdSize = central.reduce((a, b) => a + (b.byteLength !== undefined ? b.byteLength : b.length), 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
}
// ファイルとして保存する(ZIPなど)。iPhoneでも、ダウンロードの操作で保存される
function cciDownloadBlob(blob, fname) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fname;
  document.body.appendChild(a); a.click(); a.remove();
  if (typeof showToast === 'function') showToast('✔ 保存しました：' + fname);
  setTimeout(() => URL.revokeObjectURL(url), 8000);
}
const cciSafeName = s => String(s || '').replace(/[\\/:*?"<>|\r\n]/g, '_').trim() || 'icon';

// ---------- アニメWebP(選んだ画像を、順に切り替えて見せる1枚) ----------
// 1コマ分のWebP(canvas.toBlob の出力)から、画像の中身のチャンク(ALPH / VP8 / VP8L)だけを取り出す。読めなければ例外
function cciWebpChunks(u8) {
  const t = (o, s) => { for (let i = 0; i < s.length; i++) if (u8[o + i] !== s.charCodeAt(i)) return false; return true; };
  if (u8.length < 20 || !t(0, 'RIFF') || !t(8, 'WEBP')) throw new Error('webp');
  const out = []; let hasAlpha = false, o = 12;
  while (o + 8 <= u8.length) {
    const sz = (u8[o + 4] | (u8[o + 5] << 8) | (u8[o + 6] << 16) | (u8[o + 7] << 24)) >>> 0;
    const end = o + 8 + sz + (sz & 1);
    if (end > u8.length + 1) throw new Error('webp');
    const id = String.fromCharCode(u8[o], u8[o + 1], u8[o + 2], u8[o + 3]);
    if (id === 'ALPH') { hasAlpha = true; out.push(u8.subarray(o, Math.min(end, u8.length))); }
    else if (id === 'VP8 ' || id === 'VP8L') out.push(u8.subarray(o, Math.min(end, u8.length)));
    else if (id === 'VP8X') hasAlpha = hasAlpha || !!(u8[o + 8] & 0x10);
    o = end;
  }
  if (!out.length) throw new Error('webp');
  return { chunks: out, hasAlpha };
}
// コマ(cciWebpChunks の結果)を並べて、アニメWebPのバイト列を作る。N=縦横(正方形)、ms=1コマの時間、ずっとくり返す
function cciMakeAnimWebp(frames, N, ms) {
  const u32 = v => [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255];
  const u24 = v => [v & 255, (v >> 8) & 255, (v >> 16) & 255];
  const tag = s => Array.from(s).map(c => c.charCodeAt(0));
  const parts = [];
  const push = a => parts.push(a instanceof Uint8Array ? a : Uint8Array.from(a));
  const alpha = frames.some(f => f.hasAlpha);
  push([...tag('VP8X'), ...u32(10), (alpha ? 0x10 : 0) | 0x02, 0, 0, 0, ...u24(N - 1), ...u24(N - 1)]);
  push([...tag('ANIM'), ...u32(6), 0, 0, 0, 0, 0, 0]);       // 背景色(透明)、くり返し0＝ずっと
  frames.forEach(f => {
    const inner = f.chunks.reduce((a, c) => a + c.length + (c.length & 1), 0);
    push([...tag('ANMF'), ...u32(16 + inner), ...u24(0), ...u24(0), ...u24(N - 1), ...u24(N - 1), ...u24(ms), 3]);   // 3＝前の絵を消して、重ねず上書き
    f.chunks.forEach(c => { push(c); if (c.length & 1) push([0]); });
  });
  const body = parts.reduce((a, c) => a + c.length, 0);
  const head = Uint8Array.from([...tag('RIFF'), ...u32(4 + body), ...tag('WEBP')]);
  return new Blob([head, ...parts], { type: 'image/webp' });
}
// 選んだ画像を並べたアニメWebPを作る。1MBを超えたら、24の倍数のまま少しずつ小さくして収める。{ blob, size } を返す
async function cciBuildAnim(items, st) {
  const cv = document.createElement('canvas');
  try {
    for (let N = st.size; N >= 48; N -= 24) {
      cv.width = N; cv.height = N;
      const frames = [];
      for (const it of items) {
        cciDrawCrop(cv.getContext('2d'), N, it.canvas, st);
        const b = await new Promise((res, rej) => { try { cv.toBlob(x => (x ? res(x) : rej(new Error('toBlob'))), 'image/webp', 0.9); } catch (e) { rej(e); } });
        if (b.type !== 'image/webp') throw new Error('nowebp');       // この端末は、WebPを作れない(iPhoneなど)
        frames.push(cciWebpChunks(new Uint8Array(await b.arrayBuffer())));
      }
      const blob = cciMakeAnimWebp(frames, N, st.ms);
      if (blob.size <= CCI_MAX_BYTES) return { blob, size: N };
    }
    throw new Error('over');
  } finally { cv.width = 0; cv.height = 0; }
}
async function exportCcfAnim() {
  const st = cciState;
  const items = st.items.slice();
  if (items.length < 2) { cciSetStatus('アニメにするには、立ち絵を2枚以上選んでください', true); return; }
  st.busy = true;
  const btn = document.getElementById('cci-save');
  if (btn) btn.disabled = true;
  try {
    cciSetStatus('アニメWebPを作っています…', false);
    await new Promise(r => setTimeout(r, 0));
    const r = await cciBuildAnim(items, st);
    if (cciState !== st) return;
    const base = cciSafeName((document.getElementById('name')?.value || '').trim() || 'icon');
    cciDownloadBlob(r.blob, `${base}_アイコン_アニメ_${r.size}.webp`);
    let msg = `✔ アニメWebPを書き出しました（${items.length}コマ・${r.size}×${r.size}・${Math.round(r.blob.size / 1024)}KB）`;
    if (r.size !== st.size) msg += '　※1MBに収めるため、小さくしました';
    cciSetStatus(msg, false);
  } catch (e) {
    const m = e && e.message;
    cciSetStatus(m === 'nowebp' ? 'この端末では、WebPを作れません。パソコンのChromeなどで作ってください'
      : m === 'over' ? '1MB以内に収められませんでした。コマ数を減らすか、大きさを小さくして、もう一度お試しください'
      : '書き出せませんでした。（' + (m || e) + '）', true);
  } finally {
    st.busy = false;
    const b2 = document.getElementById('cci-save');
    if (b2 && cciState === st) b2.disabled = false;
  }
}

// 「書き出す」：1枚ならPNG、2枚以上ならZIPにまとめて保存する
async function exportCcfIcons() {
  if (!cciState || cciState.busy) return;
  const st = cciState;
  if (!st.items.length) { cciSetStatus('先に、立ち絵を選んでください', true); return; }
  if (st.fmt === 'awebp') { await exportCcfAnim(); return; }
  st.busy = true;
  const btn = document.getElementById('cci-save');
  if (btn) btn.disabled = true;
  const base = cciSafeName((document.getElementById('name')?.value || '').trim() || 'icon');
  const done = [];
  const failed = [];
  try {
    const items = st.items.slice();     // 書き出し中に札を外されても、枚数がずれないよう、始めた時点の一覧で行う
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      cciSetStatus(`書き出し中… ${i + 1}/${items.length}枚目`, false);
      await new Promise(r => setTimeout(r, 0));          // 画面を更新させる
      if (cciState !== st) return;                        // 途中で閉じられた(開き直された)
      try {
        const r = await cciBuildOne(it, st);
        done.push({ item: it, blob: r.blob, size: r.size });
      } catch (e) {
        failed.push(it.label);
      }
    }
    if (cciState !== st) return;
    if (!done.length) { cciSetStatus('どの画像も1MB以内に収められませんでした。大きさを小さくして、もう一度お試しください', true); return; }
    const names = done.map(d => `${base}_アイコン_${cciSafeName(d.item.label)}_${d.size}.png`);
    // 同じ名前が重なったら、番号を付ける
    const used = {};
    names.forEach((n, i) => { used[n] = (used[n] || 0) + 1; if (used[n] > 1) names[i] = n.replace(/\.png$/, `_${used[n]}.png`); });
    if (done.length === 1) {
      cciDownloadBlob(done[0].blob, names[0]);
    } else {
      const files = [];
      for (let i = 0; i < done.length; i++) files.push({ name: names[i], data: new Uint8Array(await done[i].blob.arrayBuffer()) });
      if (cciState !== st) return;
      cciDownloadBlob(cciMakeZip(files), `${base}_ココフォリア用アイコン.zip`);
    }
    const kb = Math.round(done.reduce((a, d) => a + d.blob.size, 0) / 1024);
    const shrunk = done.filter(d => d.size !== st.size).length;
    let msg = `✔ ${done.length}枚を書き出しました（${done.length > 1 ? 'ZIP・' : ''}合計${kb}KB）`;
    if (shrunk) msg += `　※1MBに収めるため、${shrunk}枚は小さくしました`;
    if (failed.length) msg += `　※収められなかった画像：${failed.join('、')}`;
    cciSetStatus(msg, failed.length > 0);
  } catch (e) {
    cciSetStatus('書き出せませんでした。（' + (e && e.message ? e.message : e) + '）', true);
  } finally {
    st.busy = false;
    const b2 = document.getElementById('cci-save');
    if (b2 && cciState === st) b2.disabled = false;
  }
}

// ---------- 設定の画面 ----------
function cciCloseDialog() {
  const ov = document.getElementById('cci-overlay');
  if (ov) ov.remove();
  if (cciState) cciState.items.forEach(it => { it.canvas.width = 0; it.canvas.height = 0; });   // メモリを手放す
  cciState = null;
}
function openCcfIconMaker() {
  if (document.getElementById('cci-overlay')) return;
  const p = cciLoadPrefs();
  cciState = { items: [], cur: 0, zoom: 1.6, cx: 0.5, cy: 0.2, size: p.size, bgMode: p.bgMode, bgColor: p.bgColor, fmt: p.fmt, ms: p.ms, busy: false };
  const saved = (typeof currentImageList === 'function') ? currentImageList() : [];
  const samples = (typeof introSamplesUsable === 'function' && introSamplesUsable() && typeof INTRO_SAMPLES !== 'undefined') ? INTRO_SAMPLES : [];
  const ov = document.createElement('div');
  ov.id = 'cci-overlay';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:10001;overflow-y:auto;';
  const h = 'font-size:.8rem;color:#aaa;margin:12px 0 4px;';
  const lab = 'display:block;margin:3px 0;';
  const thBtn = (key, title, url) => `<button type="button" class="cci-cand" data-key="${key}" title="${title}" style="width:54px;height:54px;border-radius:8px;border:2px solid #555;padding:0;background:#000 center top/cover no-repeat url('${url}');cursor:pointer;"></button>`;
  const savedHtml = saved.map((src, i) => thBtn('u' + i, '保存してある画像' + (i + 1), src)).join('');
  const sampleHtml = samples.map((m, i) => thBtn('s' + i, '見本：' + m.name, 'samples/' + m.file + '_s.webp')).join('');
  ov.innerHTML = `<div style="max-width:560px;margin:0 auto;background:#18181c;border:1.5px solid #8b0000;border-radius:10px;color:#eee;min-height:100%;box-sizing:border-box;">
    <div style="position:sticky;top:0;z-index:2;background:#18181c;padding:10px 12px 6px;border-radius:10px 10px 0 0;">
      <div style="color:#f0a0a0;font-weight:bold;margin-bottom:6px;">🎲 ココフォリア用アイコン</div>
      <canvas id="cci-canvas" width="480" height="480" style="max-width:100%;max-height:34vh;display:block;margin:0 auto;border:1px solid #444;border-radius:6px;background:#fff repeating-conic-gradient(#ccc 0% 25%, #fff 0% 50%) 50% / 20px 20px;"></canvas>
      <div id="cci-info" style="font-size:.74rem;color:#888;text-align:center;margin-top:3px;"></div>
      <div id="cci-status" style="display:none;font-size:.78rem;margin-top:4px;line-height:1.5;"></div>
    </div>
    <div style="padding:0 12px 14px;">
      <div style="${h}">選んだ画像（タップで、プレビューに出す。同じ位置・大きさで、まとめて書き出します）</div>
      <div id="cci-items" style="display:flex;gap:6px;flex-wrap:wrap;min-height:30px;"></div>
      <div style="${h}">画像を足す（最大${CCI_MAX_ITEMS}枚）</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">${savedHtml}
        <button type="button" class="sec" id="cci-file">ファイルを選ぶ</button>
        <input type="file" id="cci-input" accept="image/*" multiple style="display:none;">
      </div>
      ${sampleHtml ? `<div style="font-size:.78rem;color:#aaa;margin:8px 0 4px;">見本の立ち絵</div><div style="display:flex;gap:6px;flex-wrap:wrap;">${sampleHtml}</div>` : ''}
      <div style="${h}">切り出し（顔が入るように合わせます）</div>
      <div style="font-size:.82rem;">
        <div>大きさ <input type="range" id="cci-zoom" min="100" max="600" step="5" value="160" style="vertical-align:middle;width:60%;"> <span id="cci-zoom-v">160%</span></div>
        <div>左右 <input type="range" id="cci-cx" min="0" max="100" step="1" value="50" style="vertical-align:middle;width:60%;"></div>
        <div>上下 <input type="range" id="cci-cy" min="0" max="100" step="1" value="20" style="vertical-align:middle;width:60%;"></div>
        <button type="button" class="sec" id="cci-reset" style="margin-top:6px;">顔の位置にもどす</button>
      </div>
      <div style="${h}">大きさ（24の倍数。1枚1MB以内に収めます）</div>
      <select id="cci-size">${CCI_SIZES.map(n => `<option value="${n}" ${n === cciState.size ? 'selected' : ''}>${n}×${n}</option>`).join('')}</select>
      <div style="${h}">書き出す形式</div>
      <label style="${lab}"><input type="radio" name="cci-fmt" value="png" ${cciState.fmt === 'png' ? 'checked' : ''}> PNG（1枚ずつ。2枚以上はZIP）</label>
      <label style="${lab}"><input type="radio" name="cci-fmt" value="awebp" ${cciState.fmt === 'awebp' ? 'checked' : ''}> アニメWebP（選んだ画像を、順に切り替える1枚）</label>
      <div id="cci-ms-box" style="${lab}font-size:.82rem;margin-left:1.4em;">1枚を見せる時間 <select id="cci-ms">${CCI_MS.map(n => `<option value="${n}" ${n === cciState.ms ? 'selected' : ''}>${n / 1000}秒</option>`).join('')}</select></div>
      <div style="${h}">背景</div>
      <label style="${lab}"><input type="radio" name="cci-bg" value="none" ${cciState.bgMode === 'none' ? 'checked' : ''}> 透過のまま</label>
      <label style="${lab}"><input type="radio" name="cci-bg" value="color" ${cciState.bgMode === 'color' ? 'checked' : ''}> 色を付ける <input type="color" id="cci-bgcolor" value="${cciState.bgColor}" style="vertical-align:middle;"></label>
      <div style="font-size:.72rem;color:#888;margin-top:10px;line-height:1.5;">書き出した画像は、ココフォリア側でアップロードしてください(この画面からは取り込めません)。2枚以上のときは、ZIPにまとめて保存されます。</div>
      <div style="display:flex;gap:8px;margin-top:14px;justify-content:flex-end;">
        <button type="button" class="sec" id="cci-cancel">やめる</button>
        <button type="button" id="cci-save">書き出す</button>
      </div>
    </div></div>`;
  document.body.appendChild(ov); lockOverlayForKeyboard(ov);
  cciWire(ov, saved, samples);
  cciSyncControls();
  cciRender();
  if (saved.length) cciAddItem('u0', '保存画像1', saved[0]);
  else if (samples.length) cciAddItem('s0', samples[0].name, 'samples/' + samples[0].file + '.webp');
}
function cciSyncControls() {
  const ov = document.getElementById('cci-overlay');
  if (!ov || !cciState) return;
  const box = ov.querySelector('#cci-items');
  box.innerHTML = '';
  cciState.items.forEach((it, i) => {
    const w = document.createElement('span');
    w.style.cssText = 'display:inline-flex;align-items:center;gap:2px;border:2px solid ' + (i === cciState.cur ? '#fff' : '#555') + ';border-radius:8px;padding:2px 4px;font-size:.78rem;';
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'sec'; b.textContent = it.label; b.style.cssText = 'padding:2px 6px;font-size:.78rem;';
    b.onclick = () => { cciState.cur = i; cciSyncControls(); cciRender(); };
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'sec'; x.textContent = '✕'; x.title = 'この画像を外す'; x.style.cssText = 'padding:2px 6px;font-size:.78rem;';
    x.onclick = () => cciRemoveItem(it.key);
    w.appendChild(b); w.appendChild(x); box.appendChild(w);
  });
  if (!cciState.items.length) box.innerHTML = '<span style="font-size:.78rem;color:#888;">まだ選んでいません</span>';
  ov.querySelectorAll('.cci-cand').forEach(b => { b.style.borderColor = cciState.items.some(it => it.key === b.dataset.key) ? '#fff' : '#555'; });
  ov.querySelector('#cci-zoom-v').textContent = Math.round(cciState.zoom * 100) + '%';
}
function cciWire(ov, saved, samples) {
  const q = s => ov.querySelector(s);
  ov.addEventListener('click', e => { if (e.target === ov) cciCloseDialog(); });
  q('#cci-cancel').onclick = cciCloseDialog;
  ov.querySelectorAll('.cci-cand').forEach(b => b.addEventListener('click', () => {
    const key = b.dataset.key, i = Number(key.slice(1));
    if (cciState.items.some(it => it.key === key)) { cciRemoveItem(key); return; }
    if (key[0] === 's') cciAddItem(key, samples[i].name, 'samples/' + samples[i].file + '.webp');
    else cciAddItem(key, '保存画像' + (i + 1), saved[i]);
  }));
  q('#cci-file').onclick = () => q('#cci-input').click();
  q('#cci-input').addEventListener('change', async ev => {
    const files = Array.from(ev.target.files || []);
    ev.target.value = '';
    for (const f of files) {
      if (!cciState) return;
      await cciAddItem('f' + (++cciFileSeq), (f.name || '画像').replace(/\.[^.]+$/, '').slice(0, 20), f);
    }
  });
  q('#cci-zoom').addEventListener('input', e => { cciState.zoom = Number(e.target.value) / 100; cciSyncControls(); cciRenderSoon(); });
  q('#cci-cx').addEventListener('input', e => { cciState.cx = Number(e.target.value) / 100; cciRenderSoon(); });
  q('#cci-cy').addEventListener('input', e => { cciState.cy = Number(e.target.value) / 100; cciRenderSoon(); });
  q('#cci-reset').onclick = () => {
    cciState.zoom = 1.6; cciState.cx = 0.5; cciState.cy = 0.2;
    q('#cci-zoom').value = 160; q('#cci-cx').value = 50; q("#cci-cy").value = 20;
    cciSyncControls(); cciRenderSoon();
  };
  q('#cci-size').addEventListener('change', e => { const n = Number(e.target.value); if (CCI_SIZES.includes(n)) { cciState.size = n; cciSavePrefs(); cciRenderSoon(); } });
  ov.querySelectorAll('input[name="cci-bg"]').forEach(r => r.addEventListener('change', () => { cciState.bgMode = r.value; cciSavePrefs(); cciRenderSoon(); }));
  q('#cci-bgcolor').addEventListener('input', e => { cciState.bgColor = e.target.value; cciState.bgMode = 'color'; const r = ov.querySelector('input[name="cci-bg"][value="color"]'); if (r) r.checked = true; cciSavePrefs(); cciRenderSoon(); });
  const fmtSync = () => { const b = q('#cci-ms-box'); if (b) b.style.display = cciState.fmt === 'awebp' ? '' : 'none'; };
  ov.querySelectorAll('input[name="cci-fmt"]').forEach(r => r.addEventListener('change', () => { cciState.fmt = r.value; cciSavePrefs(); fmtSync(); }));
  q('#cci-ms').addEventListener('change', e => { const n = Number(e.target.value); if (CCI_MS.includes(n)) { cciState.ms = n; cciSavePrefs(); } });
  fmtSync();
  q('#cci-save').onclick = () => { exportCcfIcons(); };
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.getElementById('cci-overlay')) cciCloseDialog(); });
