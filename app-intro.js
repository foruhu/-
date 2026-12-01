// 紹介画像：背景と立ち絵を選び、名前・スキル・マニューバ・未練を重ねた、見せるための1枚の画像(PNG)を作る
// （外部ライブラリなし・canvasで直接描画。保存のしくみは「画像で保存」と同じ savePngCanvas を使う）
const INTRO_LAYOUTS = {
  v: { w: 1080, h: 1350, label: '縦長（1080×1350）' },
  h: { w: 1600, h: 900, label: '横長（1600×900）' },
  b: { w: 1080, h: 1620, label: '人体図（1080×1620）：頭・腕・胴・脚の札を、赤い糸で結ぶ' }
};
// 人体図で、線の先(立ち絵の上の場所)の初めの位置。画像全体に対する割合(0〜1)。立ち絵に合わせて、画面で動かせる
function introDefaultAnchors() {
  return { head: { x: 0.5, y: 0.18 }, arm: { x: 0.6, y: 0.37 }, body: { x: 0.5, y: 0.45 }, leg: { x: 0.5, y: 0.68 } };
}
// 背景の見本。stops は上から下への色、grid は格子の線を重ねる
const INTRO_BGS = [
  { id: 'necro', name: '廃墟', stops: ['#2a1a1a', '#0b0707'], necro: true },
  { id: 'grid', name: '格子', stops: ['#1b2a78', '#0d1440'], grid: true },
  { id: 'night', name: '暗夜', stops: ['#0b0b18', '#2a1a44'] },
  { id: 'blood', name: '血', stops: ['#1a0505', '#6b1414'] },
  { id: 'dusk', name: '薄暮', stops: ['#2b1b4d', '#c9603a'] },
  { id: 'ash', name: '灰', stops: ['#1c1c1f', '#5a5a62'] },
  { id: 'paper', name: '白', stops: ['#f4f1ea', '#cfc7b8'] }
];
const INTRO_SHOW_ITEMS = [['stats', '行動値・強化値'], ['skills', 'スキル'], ['parts', 'マニューバ'], ['ptags', 'マニューバの詳細(タイミング。縦長・横長のとき。人体図には載せません)'], ['miren', '未練']];
// 見本の立ち絵（samples フォルダの画像。パソコンの中のファイルとして直接開いているときは、画像を取り込めないので出さない）
const INTRO_SAMPLES = [
  { file: 'doll_blonde', name: '金髪' },
  { file: 'doll_blonde_smile', name: '金髪（笑顔）' },
  { file: 'doll_blonde_angry', name: '金髪（怒り）' },
  { file: 'doll_lavender', name: '紫髪（日傘）' }
];
const introSamplesUsable = () => /^https?:$/.test(location.protocol);
const INTRO_PREF_KEY = 'necro_intro_prefs';
const INTRO_FILE_MAX = 30 * 1024 * 1024;
const INTRO_FONT = '"Hiragino Mincho ProN","Yu Mincho","YuMincho","Noto Serif CJK JP","Noto Serif JP","MS PMincho",serif';
// タイトル(シナリオ名・名前・クラス)用の、明朝体の書体。入っていない端末では、ふつうの明朝・セリフ体になる
const INTRO_TITLE_FONT = '"Hiragino Mincho ProN","Yu Mincho","YuMincho","Noto Serif CJK JP","Noto Serif JP","MS PMincho",serif';
let introState = null;
let introFaceSeq = 0;
let introRenderQueued = false;

// ---------- 設定の記憶（開いたとき前回の選び方になる。立ち絵の位置は残さない） ----------
function introLoadPrefs() {
  let o = {};
  try { o = JSON.parse(localStorage.getItem(INTRO_PREF_KEY) || 'null') || {}; } catch (e) { o = {}; }
  if (typeof o !== 'object') o = {};
  const show = {};
  INTRO_SHOW_ITEMS.forEach(([k]) => { show[k] = k === 'ptags' ? !!(o.show && o.show[k] === true) : !(o.show && o.show[k] === false); });
  return {
    layout: INTRO_LAYOUTS[o.layout] ? o.layout : 'v',
    bg: INTRO_BGS.some(b => b.id === o.bg) ? o.bg : 'necro',
    dim: (typeof o.dim === 'number' && o.dim >= 0 && o.dim <= 0.7) ? o.dim : 0.3,
    show,
    isize: [240, 360, 480, 720].includes(o.isize) ? o.isize : 480,
    ibg: o.ibg === 'color' ? 'color' : 'none',
    ibgc: (typeof o.ibgc === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.ibgc)) ? o.ibgc : '#ffffff',
    showTitle: o.showTitle !== false,
    plName: typeof o.plName === 'string' ? o.plName.slice(0, 20) : '',
    plId: typeof o.plId === 'string' ? o.plId.slice(0, 30) : '',
    hq: false          // 高画質(2倍)は、いったんやめている(中身は残してある。使えるようにするときは、ここと、画面の部品の display:none を戻す)
  };
}
function introSavePrefs() {
  if (!introState) return;
  try { localStorage.setItem(INTRO_PREF_KEY, JSON.stringify({ layout: introState.layout, bg: introState.bg, dim: introState.dim, show: introState.show, isize: introState.isize, ibg: introState.ibg, ibgc: introState.ibgc, hq: introState.hq === true, showTitle: introState.showTitle !== false, plName: introState.plName || '', plId: introState.plId || '' })); } catch (e) { /* 残せなくても、使うには困らない */ }
}

// ---------- 画像の読み込み ----------
function introLoadImage(src) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onload = () => (im.naturalWidth > 0 && im.naturalHeight > 0 ? resolve(im) : reject(new Error('empty')));
    im.onerror = () => reject(new Error('load'));
    im.src = src;
  });
}
function introReadFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) { reject(new Error('none')); return; }
    if (file.type && !/^image\//.test(file.type)) { reject(new Error('type')); return; }
    if (file.size > INTRO_FILE_MAX) { reject(new Error('big')); return; }
    let url = '';
    try { url = URL.createObjectURL(file); } catch (e) { reject(new Error('load')); return; }
    introLoadImage(url).then(im => { URL.revokeObjectURL(url); resolve(im); }).catch(e => { URL.revokeObjectURL(url); reject(e); });
  });
}
function introImageErrorText(e) {
  const m = e && e.message;
  if (m === 'big') return '画像が大きすぎます（30MBまで）。小さい画像を選んでください';
  if (m === 'type') return '画像ファイルを選んでください';
  if (m === 'none') return '';
  return '画像を読み込めませんでした。別の画像を選んでください';
}

// ---------- シートの内容を集める ----------
function introGatherData() {
  const d = getFullData();
  const selText = id => { const e = document.getElementById(id); return e && e.selectedIndex >= 0 && e.value ? e.options[e.selectedIndex].text : ''; };
  const txt = id => (document.getElementById(id)?.textContent || '').trim();
  const parts = [];
  ['頭', '腕', '胴', '脚'].forEach(lab => {
    const list = (d.parts || []).filter(p => p.name && (p.location || '').includes(lab));
    const names = list.map(p => (p.isBroken ? '×' : '') + p.name);
    const items = list.map(p => ({ name: (p.isBroken ? '×' : '') + p.name, timing: p.timing || '', broken: !!p.isBroken }));
    if (names.length) parts.push({ label: lab, names, items });
  });
  return {
    name: (d.name || '').trim() || '(名前未入力)',
    classes: [selText('pos'), selText('mc'), selText('sc')].filter(Boolean),
    act: d.act,
    enh: [txt('total-wep') || '0', txt('total-mut') || '0', txt('total-cyb') || '0'],
    skills: (d.skills || []).filter(s => s.name).map(s => s.name),
    parts,
    miren: (d.list || []).filter(m => m.target || m.emotion)
  };
}

// ---------- 描画の部品 ----------
function introWrap(ctx, s, w, font) {
  ctx.font = font;
  const out = [];
  String(s).split('\n').forEach(par => {
    let line = '';
    for (const ch of par) {
      if (ctx.measureText(line + ch).width > w && line) { out.push(line); line = ch; } else line += ch;
    }
    out.push(line);
  });
  return out;
}
function introRoundRect(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function introDrawBackground(ctx, W, H, st) {
  if (st.bgImg) {
    const iw = st.bgImg.naturalWidth, ih = st.bgImg.naturalHeight;
    const s = Math.max(W / iw, H / ih);
    ctx.drawImage(st.bgImg, (W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s);
    if (st.dim > 0) { ctx.fillStyle = `rgba(0,0,0,${st.dim})`; ctx.fillRect(0, 0, W, H); }
    return;
  }
  const bg = INTRO_BGS.find(b => b.id === st.bg) || INTRO_BGS[0];
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, bg.stops[0]); g.addColorStop(1, bg.stops[1]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  if (bg.necro) {
    const rg = ctx.createRadialGradient(W / 2, H * 0.45, 60, W / 2, H * 0.5, Math.max(W, H) * 0.75);
    rg.addColorStop(0, '#2c1b1b'); rg.addColorStop(1, '#0a0606');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(140,30,30,.16)'; ctx.lineWidth = 1;
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 44; i++) { const y = rnd() * H; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y + (rnd() - 0.5) * 60); ctx.stroke(); }
  }
  if (bg.grid) {
    ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 40) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, H); }
    for (let y = 0; y <= H; y += 40) { ctx.moveTo(0, y + .5); ctx.lineTo(W, y + .5); }
    ctx.stroke();
  }
}
// 後ろに、薄く大きく置く立ち絵(飾り)。主な立ち絵と同じ絵・同じ向きで、位置と大きさを変えられる
// 大きな立ち絵を小さく描くと、ギザギザ(ガビガビ)になるので、半分ずつ縮めた絵を持っておき(ミップ)、描く大きさに近いものから描く。
// 縮めた絵は、元の画像に付けて持つ(元の画像が無くなれば、一緒に消える)。作れなければ、元の画像でそのまま描く
function introMipFor(im, tw) {
  try {
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
    if (!iw || !ih || !(tw > 0) || tw >= iw * 0.75) return im;
    const chain = im._mips || (im._mips = []);
    let src = im, w = iw, h = ih, best = im;
    for (let lv = 0; lv < 8; lv++) {
      const nw = Math.round(w / 2), nh = Math.round(h / 2);
      if (nw < tw || nw < 8 || nh < 8) break;
      if (!chain[lv]) {
        const cv = document.createElement('canvas'); cv.width = nw; cv.height = nh;
        const c = cv.getContext('2d'); if (!c) return best;
        c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
        c.drawImage(src, 0, 0, nw, nh);
        chain[lv] = cv;
      }
      src = chain[lv]; w = nw; h = nh; best = src;
    }
    return best;
  } catch (e) { return im; }
}
function introDrawBig(ctx, im, dx, dy, dw, dh) {
  let sc = 1;
  try { const t = ctx.getTransform(); sc = Math.hypot(t.a, t.b) || 1; } catch (e) { sc = 1; }    // 荒い調べ用の小さなcanvasでも、描く大きさに合った縮め方にする
  const src = introMipFor(im, dw * sc);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, dx, dy, dw, dh);
}

// 立ち絵の「絵のある所」(透明でない所)の四角を、画像の大きさに対する割合で返す(調べておいて、画像に付けて持つ)。調べられなければ、画像ぜんぶ
function introSubjectBox(im) {
  try {
    if (im._bb) return im._bb;
    const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
    const k = Math.min(1, 160 / Math.max(iw, ih));
    const w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const c = cv.getContext('2d'); c.drawImage(im, 0, 0, w, h);
    const d = c.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    cv.width = 0; cv.height = 0;
    const bb = (x1 < 0 || x1 - x0 < 2 || y1 - y0 < 2) ? { x0: 0, y0: 0, x1: 1, y1: 1 } : { x0: x0 / w, y0: y0 / h, x1: (x1 + 1) / w, y1: (y1 + 1) / h };
    im._bb = bb; return bb;
  } catch (e) { return { x0: 0, y0: 0, x1: 1, y1: 1 }; }
}
// 立ち絵を置く大きさ s・真ん中の位置 cx・足元 bottom を決める。
// 「自動」(st.pAuto)のとき：縦長は、上の名前の下から、情報パネルの上までに、上半身が見える大きさ・位置にする。
// 横長は、パネルを除いた左側いっぱいに、全身が入る大きさ・位置にする。そのうえで、スライダー(大きさ・左右・上下)で動かした分を足す
function introPortraitGeom(W, H, st) {
  const im = st.pImg, iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height, lay = st.layout;
  let s, cx, bottom;
  const z = st._pz;
  if (st.pAuto !== false && lay !== 'b' && z) {
    try {
      const bb = introSubjectBox(im);
      const bw = (bb.x1 - bb.x0) * iw, bh = (bb.y1 - bb.y0) * ih;
      const bcx = ((bb.x0 + bb.x1) / 2 - 0.5) * iw * (st.flip ? -1 : 1);     // 絵のある所の真ん中が、画像の真ん中から、どれだけずれているか
      let cxc, topY;
      if (lay === 'v') {
        const zt = z.top + 8, zh = Math.max(200, z.panelTop - zt);
        s = Math.min(zh / (0.62 * bh), (W * 0.96) / bw, (H * 0.98) / bh);
        cxc = W / 2; topY = zt;
      } else {
        const zx0 = 24, zx1 = z.panelX - 20;
        s = Math.min((zx1 - zx0) / bw, (H - 36) / bh);
        cxc = (zx0 + zx1) / 2; topY = (H - bh * s) / 2;
      }
      cx = cxc - bcx * s;
      bottom = topY - bb.y0 * ih * s + ih * s;
    } catch (e) { s = null; }
  }
  if (!s || !isFinite(s) || !isFinite(cx) || !isFinite(bottom)) {
    s = lay === 'v' ? Math.min(H * 0.95 / ih, W / iw) : lay === 'b' ? Math.min(H * 0.70 / ih, W * 0.62 / iw) : Math.min(H / ih, W * 0.5 / iw);
    cx = lay === 'h' ? W * 0.27 : W / 2;
    bottom = lay === 'b' ? H * 0.78 : H;
  }
  s = s * st.ps * (lay === 'b' && st._fit ? st._fit : 1);
  return { s, cx: cx + st.px * W, bottom: bottom + st.py * H, iw, ih };
}

function introDrawBackBackdrop(ctx, W, H, st) {
  const bk = st.bk, im = st.pImg;
  if (!bk || !bk.on || !im) return;
  const iw = im.naturalWidth, ih = im.naturalHeight;
  let s, cx, bottom;
  if (bk.auto !== false) {
    // 自動：画像いっぱいに広がる大きさにして、主な立ち絵の真後ろ(画像の外にはみ出さない範囲)に、上半身が見えるように置く
    s = Math.max(W * 1.1 / iw, H * 1.05 / ih);
    const pcx = W / 2 + (st.px || 0) * W, half = iw * s / 2;
    cx = Math.max(W - half, Math.min(half, pcx));
    bottom = Math.max(H * 1.02, ih * s * 0.9);
    if (bottom > ih * s) bottom = ih * s;
    if (bottom < H) bottom = H;
  } else {
    s = Math.min(H / ih, W / iw) * (bk.s || 1.6);
    cx = W / 2 + (bk.x || 0) * W; bottom = H + (bk.y || 0) * H;
  }
  ctx.save();
  ctx.globalAlpha = Math.max(0.02, Math.min(0.8, bk.a == null ? 0.18 : bk.a));
  ctx.translate(cx, bottom);
  if (st.flip) ctx.scale(-1, 1);
  introDrawBig(ctx, im, -iw * s / 2, -ih * s, iw * s, ih * s);
  ctx.restore();
}

function introDrawPortrait(ctx, W, H, st) {
  const im = st.pImg;
  if (!im) return;
  const g = introPortraitGeom(W, H, st);
  ctx.save();
  ctx.translate(g.cx, g.bottom);
  if (st.flip) ctx.scale(-1, 1);
  introDrawBig(ctx, im, -g.iw * g.s / 2, -g.ih * g.s, g.iw * g.s, g.ih * g.s);
  ctx.restore();
}

// 文字の大きさの倍率 fs で、パネルの中身を並べる(座標はパネルの中身の左上が原点)
function introBuildContent(ctx, data, st, iw, fs, headerInPanel) {
  const F = INTRO_FONT;
  const ops = [];
  let y = 0;
  const u = (headerInPanel ? 30 : 36) * fs;
  const gap = u * 0.55;
  const ACC = '#c9b8a0', SUB = '#c9c9d6';
  const text = (s, x, size, color, opt = {}) => {
    const font = `${opt.bold ? 'bold ' : ''}${size}px ${F}`;
    introWrap(ctx, s, iw - x, font).forEach(l => {
      ops.push({ t: 'text', s: l, x, y: y + size, font, color });
      y += Math.round(size * 1.42);
    });
  };
  const title = s => {
    y += gap;
    const size = u * 0.78, font = `bold ${size}px ${F}`;
    ctx.font = font;
    const w = ctx.measureText(s).width;
    ops.push({ t: 'text', s, x: 0, y: y + size, font, color: ACC });
    ops.push({ t: 'rule', x1: w + 14, x2: iw, y: y + size * 0.62 });
    y += Math.round(size * 1.55);
  };
  if (headerInPanel) {
    const tb = introTitleBlock(ctx, st, data, iw, 0.62);
    ops.push({ t: 'title', y, block: tb });
    y += tb.h + gap * 0.4;
  }
  if (st.show.stats) {
    y += gap;
    const rowH = Math.round(u * 1.95);
    const chips = [['最大行動値', String(data.act || '-')], ['強化値', `武装 ${data.enh[0]}  変異 ${data.enh[1]}  改造 ${data.enh[2]}`]];
    let x = 0;
    chips.forEach(([k, v]) => {
      ctx.font = `bold ${u * 0.78}px ${F}`; const kw = ctx.measureText(k).width;
      ctx.font = `bold ${u}px ${F}`; const vw = ctx.measureText(v).width;
      const w = kw + vw + u * 1.7;
      if (x > 0 && x + w > iw) { x = 0; y += rowH + Math.round(u * 0.3); }
      ops.push({ t: 'chip', x, y, w, h: rowH, k, v, u });
      x += w + u * 0.45;
    });
    y += rowH;
  }
  if (st.show.skills && data.skills.length) {
    title('スキル');
    text(data.skills.join('　／　'), 0, u, '#fff');
  }
  if (st.show.parts && data.parts.length) {
    title('マニューバ');
    data.parts.forEach(g => {
      const y0 = y;
      const its = (g.items && g.items.length) ? g.items : g.names.map(n => ({ name: n, timing: '', broken: /^×/.test(n) }));
      const size = st.show.ptags && g.items && g.items.length ? u * 0.92 : u, x0 = u * 2.3;
      const font = `${size}px ${F}`;
      ctx.font = font;
      const clip = (str, maxW) => { let t = str; while (t.length > 1 && ctx.measureText(t).width > maxW) t = t.slice(0, -1); return t === str ? t : t.slice(0, -1) + '…'; };
      const dim = '#8f7f78';
      if (st.show.ptags && g.items && g.items.length) {
        // 1つ1行：名前＋〔タイミング〕。壊れているパーツは、名前を暗くして取り消し線を引き、「破損」を付ける
        its.forEach(it => {
          const nm = String(it.name).replace(/^×/, '');
          const tag = [it.broken ? '破損' : '', it.timing || ''].filter(Boolean).join(' / ');
          const tail = tag ? `　〔${tag}〕` : '';
          ctx.font = font;
          const tw = ctx.measureText(tail).width;
          const name = clip(nm, iw - x0 - tw);
          ops.push({ t: 'runs', x: x0, y: y + size, font, runs: [{ s: name, color: it.broken ? dim : '#fff', strike: !!it.broken }].concat(tail ? [{ s: tail, color: it.broken ? '#ff8a7a' : '#fff' }] : []) });
          y += Math.round(size * 1.42);
        });
      } else {
        // 名前を「・」でつなぎ、入りきらなければ折り返す。壊れているものは、名前ごとに取り消し線
        const pieces = its.map((it, i) => ({ s: String(it.name).replace(/^×/, ''), broken: !!it.broken, sep: i < its.length - 1 ? '・' : '' }));
        let line = [], lw = 0;
        const flush = () => { if (line.length) { ops.push({ t: 'runs', x: x0, y: y + size, font, runs: line }); y += Math.round(size * 1.42); line = []; lw = 0; } };
        pieces.forEach(pc => {
          ctx.font = font;
          const nm = clip(pc.s, iw - x0 - ctx.measureText(pc.sep).width);
          const w = ctx.measureText(nm + pc.sep).width;
          if (line.length && lw + w > iw - x0) flush();
          line.push({ s: nm, color: pc.broken ? dim : '#fff', strike: pc.broken });
          if (pc.sep) line.push({ s: pc.sep, color: '#fff' });
          lw += w;
        });
        flush();
      }
      ops.push({ t: 'badge', s: g.label, x: 0, y: y0 - u * 0.05, sz: u * 1.55 });
      if (y - y0 < u * 1.55) y = y0 + Math.round(u * 1.55);
      y += Math.round(u * 0.22);
    });
  }
  if (st.show.miren && data.miren.length) {
    title('未練');
    data.miren.slice(0, 2).forEach(m => {
      const mad = m.madness ? `（狂気点 ${parseInt(m.madness, 10) || 0}/4）` : '';
      text(`◆ ${m.target || '？'}　${m.emotion || ''}${mad}`, 0, u, '#fff');
    });
    if (data.miren.length > 2) text(`ほか${data.miren.length - 2}件`, 0, u * 0.9, SUB);
  }
  const si = String(st.selfIntro || '').trim();
  if (si) {
    title('自己紹介');
    text(si, 0, u * 0.95, '#fff');
  }
  return { ops, h: y };
}
// 角を斜めに切り落とした四角の道筋(札やバッジ用)
function introCutRect(ctx, x, y, w, h, c) {
  ctx.beginPath();
  ctx.moveTo(x + c, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + c); ctx.closePath();
}
function introDrawOps(ctx, ops, ox, oy) {
  ctx.textBaseline = 'alphabetic';
  ops.forEach(o => {
    if (o.t === 'text') { ctx.font = o.font; ctx.fillStyle = o.color; ctx.fillText(o.s, ox + o.x, oy + o.y); return; }
    if (o.t === 'runs') {
      ctx.font = o.font; let cx = ox + o.x;
      o.runs.forEach(r => {
        ctx.fillStyle = r.color; ctx.fillText(r.s, cx, oy + o.y);
        const w = ctx.measureText(r.s).width;
        if (r.strike) { ctx.strokeStyle = '#c0392b'; ctx.lineWidth = Math.max(2, parseFloat(o.font) * 0.08); ctx.beginPath(); ctx.moveTo(cx - 1, oy + o.y - parseFloat(o.font) * 0.3); ctx.lineTo(cx + w + 1, oy + o.y - parseFloat(o.font) * 0.3); ctx.stroke(); }
        cx += w;
      });
      return;
    }
    if (o.t === 'title') { o.block.draw(ctx, ox, oy + o.y); return; }
    if (o.t === 'badge') {
      ctx.fillStyle = '#8b1a1a'; ctx.fillRect(ox + o.x, oy + o.y, o.sz, o.sz);
      ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      ctx.font = `bold ${o.sz * 0.66}px ${INTRO_TITLE_FONT}`; ctx.fillStyle = '#eadfcf';
      ctx.fillText(o.s, ox + o.x + o.sz / 2, oy + o.y + o.sz / 2 + o.sz * 0.03);
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
      return;
    }
    if (o.t === 'rule') { ctx.strokeStyle = 'rgba(176,28,28,.45)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ox + o.x1, oy + o.y); ctx.lineTo(ox + o.x2, oy + o.y); ctx.stroke(); return; }
    if (o.t === 'chip') {
      introRoundRect(ctx, ox + o.x, oy + o.y, o.w, o.h, 3);
      ctx.fillStyle = 'rgba(139,26,26,.28)'; ctx.fill();
      ctx.strokeStyle = 'rgba(176,28,28,.9)'; ctx.lineWidth = 1.5; ctx.stroke();
      const mid = oy + o.y + o.h / 2;
      ctx.textBaseline = 'middle';
      ctx.font = `bold ${o.u * 0.78}px ${INTRO_FONT}`; ctx.fillStyle = '#c9b8a0';
      ctx.fillText(o.k, ox + o.x + o.u * 0.75, mid);
      const kw = ctx.measureText(o.k).width;
      ctx.font = `bold ${o.u}px ${INTRO_FONT}`; ctx.fillStyle = '#fff';
      ctx.fillText(o.v, ox + o.x + o.u * 0.75 + kw + o.u * 0.3, mid);
      ctx.textBaseline = 'alphabetic';
    }
  });
}

// 字の間をあけて書く(ブラウザによっては letterSpacing が使えないので、1文字ずつ置く)
function introSpacedWidth(ctx, str, sp) {
  let w = 0;
  for (const ch of str) w += ctx.measureText(ch).width + sp;
  return Math.max(0, w - sp);
}
function introFillSpaced(ctx, str, x, y, sp) {
  let cx = x;
  for (const ch of str) { ctx.fillText(ch, cx, y); cx += ctx.measureText(ch).width + sp; }
}
// タイトルの塊：シナリオ名(飾り線つき)・名前(明朝体・光る・下線)・クラス(◆区切り)。k は大きさの倍率。高さ h と、描く関数 draw(ctx, x, y) を返す
function introTitleBlock(ctx, st, data, maxW, k) {
  const FT = INTRO_TITLE_FONT;
  const sc = (st.scenario || '').trim();
  const scSize = Math.round(28 * k), scSp = 4 * k;
  let scLabel = '', scW = 0;
  if (sc) {
    ctx.font = `bold ${scSize}px ${FT}`;
    scLabel = sc;
    const limit = maxW * 0.8;
    if (introSpacedWidth(ctx, `『${scLabel}』`, scSp) > limit) {
      while (scLabel.length > 1 && introSpacedWidth(ctx, `『${scLabel}…』`, scSp) > limit) scLabel = scLabel.slice(0, -1);
      scLabel += '…';
    }
    scLabel = `『${scLabel}』`;
    scW = introSpacedWidth(ctx, scLabel, scSp);
  }
  let nSize = Math.round(96 * k), nSp = 6 * k;
  ctx.font = `bold ${nSize}px ${FT}`;
  while (nSize > 40 * k && introSpacedWidth(ctx, data.name, nSp) > maxW) { nSize -= 4; nSp = Math.max(0, nSp - 0.5); ctx.font = `bold ${nSize}px ${FT}`; }
  const cSize = Math.round(30 * k), cSp = 3 * k;
  const cLabel = data.classes.join(' ◆ ');
  // いちばん上に、ゲームのタイトル(小さく)。名前・クラスの下に、PLの名前とID
  const tSize = Math.round(22 * k), tSp = 4 * k;
  const gameT = st.showTitle !== false ? '永い後日談のネクロニカ' : '';
  const hT = gameT ? Math.round(tSize * 1.5) + Math.round(6 * k) : 0;
  const plN = (st.plName || '').trim(), plI = (st.plId || '').trim();
  const plLabelFull = (plN || plI) ? `PL：${plN}${plN && plI ? '　' : ''}${plI ? 'ID：' + plI : ''}` : '';
  const pSize = Math.round(26 * k), pSp = 2 * k;
  let plLabel = plLabelFull;
  if (plLabel) {
    ctx.font = `bold ${pSize}px ${FT}`;
    while (plLabel.length > 4 && introSpacedWidth(ctx, plLabel, pSp) > maxW * 0.9) plLabel = plLabel.slice(0, -2) + '…';
  }
  const hP = plLabel ? Math.round(pSize * 1.5) + Math.round(6 * k) : 0;
  const hSc = sc ? Math.round(scSize * 1.5) + Math.round(10 * k) : 0;
  const scTop = hT;
  const nameTop = hT + hSc;
  const ulY = nameTop + Math.round(nSize * 1.12);
  const cTop = ulY + Math.round(14 * k);
  const h = (cLabel ? cTop + Math.round(cSize * 1.5) : ulY + Math.round(10 * k)) + hP;
  return {
    h, extra: hT + hP,

    draw(ctx, x, y) {
      ctx.save();
      ctx.textBaseline = 'alphabetic';
      if (gameT) {
        ctx.font = `bold ${tSize}px ${FT}`;
        ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 8;
        ctx.fillStyle = '#a89890';
        introFillSpaced(ctx, gameT, x, y + tSize, tSp);
        ctx.shadowBlur = 0;
      }
      if (sc) {
        ctx.font = `bold ${scSize}px ${FT}`;
        ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 8;
        ctx.fillStyle = '#c9b8a0';
        introFillSpaced(ctx, scLabel, x, y + scTop + scSize, scSp);
        ctx.shadowBlur = 0;
        const lx = x + scW + 16 * k, ly = y + scTop + scSize * 0.62;
        if (lx < x + maxW) {
          const g = ctx.createLinearGradient(lx, 0, x + maxW, 0);
          g.addColorStop(0, 'rgba(176,28,28,.9)'); g.addColorStop(1, 'rgba(176,28,28,0)');
          ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(x + maxW, ly); ctx.stroke();
        }
      }
      // 名前：青い光とかげをつけて、明朝体で大きく
      ctx.font = `bold ${nSize}px ${FT}`;
      ctx.shadowColor = 'rgba(170,20,20,.95)'; ctx.shadowBlur = 26 * k;
      ctx.fillStyle = '#fff';
      introFillSpaced(ctx, data.name, x, y + nameTop + nSize, nSp);
      ctx.shadowColor = 'rgba(0,0,0,.85)'; ctx.shadowBlur = 12 * k;
      introFillSpaced(ctx, data.name, x, y + nameTop + nSize, nSp);
      ctx.shadowBlur = 0;
      // 名前の下の線と、始まりのひし形
      const uy = y + ulY;
      const g2 = ctx.createLinearGradient(x, 0, x + maxW, 0);
      g2.addColorStop(0, 'rgba(255,255,255,.95)'); g2.addColorStop(0.55, 'rgba(176,28,28,.7)'); g2.addColorStop(1, 'rgba(176,28,28,0)');
      ctx.strokeStyle = g2; ctx.lineWidth = Math.max(2, 3 * k);
      ctx.beginPath(); ctx.moveTo(x + 18 * k, uy); ctx.lineTo(x + maxW, uy); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath();
      const d = 9 * k; ctx.moveTo(x + d, uy - d); ctx.lineTo(x + 2 * d, uy); ctx.lineTo(x + d, uy + d); ctx.lineTo(x, uy); ctx.closePath(); ctx.fill();
      if (cLabel) {
        ctx.font = `bold ${cSize}px ${FT}`;
        ctx.shadowColor = 'rgba(0,0,0,.95)'; ctx.shadowBlur = 12;
        ctx.fillStyle = '#eadfcf';
        introFillSpaced(ctx, cLabel, x + 2, y + cTop + cSize, cSp);
        introFillSpaced(ctx, cLabel, x + 2, y + cTop + cSize, cSp);
      }
      if (plLabel) {
        const pTop = (cLabel ? cTop + Math.round(cSize * 1.5) : ulY + Math.round(10 * k)) + Math.round(6 * k);
        ctx.font = `bold ${pSize}px ${FT}`;
        ctx.shadowColor = 'rgba(0,0,0,.95)'; ctx.shadowBlur = 10;
        ctx.fillStyle = '#c9b8a0';
        introFillSpaced(ctx, plLabel, x + 2, y + pTop + pSize, pSp);
      }
      ctx.restore();
    }
  };
}
// 縦長と人体図：タイトルを、画像の上に直接書く
function introDrawHeader(ctx, W, st, data) {
  introTitleBlock(ctx, st, data, W - 112, 1).draw(ctx, 56, 34);
}

// 人体図の型：立ち絵のまわりに、頭・腕・胴・脚の札(マニューバ名)を置き、線で立ち絵につなぐ。下に、行動値・スキル・未練を載せる
// 人体図の、下のパネルと、頭・腕・胴・脚の札の大きさ・位置を求める(描かない)。widths で、札ごとの幅を指定できる(既定は380)
function introBodyGeom(ctx, st, data, W, H, widths) {
  // 下のパネル(行動値・強化値・スキル・未練。マニューバは札にあるので載せない)。札を下にはみ出させないため、大きさを先に決める
  const st2 = Object.assign({}, st, { show: Object.assign({}, st.show, { parts: false }) });
  const PAD = 30, pw = W - 80, px = 40, maxH = 340, iw = pw - PAD * 2;
  let fs = 1, built = null;
  for (; fs >= 0.549; fs -= 0.05) {
    built = introBuildContent(ctx, data, st2, iw, fs * 0.82, false);
    if (built.h + PAD * 2 <= maxH) break;
  }
  const overflow = built.h + PAD * 2 > maxH;
  const ph = Math.min(maxH, Math.round(built.h + PAD * 2));
  const py = H - 40 - ph;
  const rh = 46, hh = 64, nfz = 27, npad = 16;
  const ncards = [];
  if (st.show.parts) {
    const rowsOf = g => (g.items && g.items.length ? g.items : g.names.map(n => ({ name: n, broken: /^×/.test(n) }))).map(it => ({ name: it.name, timing: '', broken: !!it.broken }));     // パーツは、全部載せる(オート・アクションなどのタイミングは載せない)
    let tex = 0; try { tex = introTitleBlock(ctx, st, data, W - 112, 1).extra || 0; } catch (e) { tex = 0; }
    const ncw = 380, GAP = 14, TOPM = 130 + tex, BOTM = H - py + 16;     // 上は題名、下はパネルに重ならないようにする
    const sideSpecs = { L: [['頭', 'head', 0.17], ['胴', 'body', 0.43]], R: [['腕', 'arm', 0.29], ['脚', 'leg', 0.57]] };
    const cwOf = key => (widths && widths[key]) || ncw;
    ['L', 'R'].forEach(side => {
      const list = [];
      sideSpecs[side].forEach(([lab, key, ty]) => {
        const g = data.parts.find(q => q.label === lab);
        if (g) list.push({ lab, key, ty, rows: rowsOf(g) });
      });
      if (!list.length) return;
      // 多すぎて、画像に収まらないときだけ、各札の行数を揃えて減らす(「…ほか○件」を付ける)
      const avail = H - TOPM - BOTM - GAP * (list.length - 1) - (npad * 2 + hh) * list.length;
      const maxRows = Math.max(1, Math.floor(avail / rh));
      const sum = list.reduce((a, c) => a + c.rows.length, 0);
      if (sum > maxRows) {
        const per = Math.max(1, Math.floor(maxRows / list.length));
        list.forEach(c => { if (c.rows.length > per) c.rows = c.rows.slice(0, Math.max(0, per - 1)).concat([{ more: c.rows.length - Math.max(0, per - 1) }]); });
      }
      // 上から順に置く。前の札に重ならないよう、ずらす。下にはみ出すときは、全体を上へ寄せる
      let prevBottom = -Infinity;
      const placed = list.map(c => {
        const h = npad * 2 + hh + c.rows.length * rh;
        const y = Math.max(Math.round(c.ty * H), prevBottom + GAP);
        prevBottom = y + h;
        return { c, h, y };
      });
      const over = prevBottom - (H - BOTM);
      placed.forEach(p => {
        const y = Math.max(TOPM, p.y - Math.max(0, over));
        ncards.push({ lab: p.c.lab, key: p.c.key, side, rows: p.c.rows, x: side === 'L' ? 30 : W - 30 - cwOf(p.c.key), y, w: cwOf(p.c.key), h: p.h });
      });
    });
  }
  return { built, overflow, ph, py, px, pw, PAD, ncards, rh, hh, nfz, npad };
}
function introDrawBodyLayout(ctx, st, data, W, H) {
  const F = INTRO_FONT;
  // シナリオ名・名前・クラス(画像の上に直接書く)
  introDrawHeader(ctx, W, st, data);
  // 札とパネルの大きさ・位置(introDraw で、立ち絵の大きさを決めるときに求めたものがあれば、それを使う)
  const G = st._geom || introBodyGeom(ctx, st, data, W, H);
  const { built, overflow, ph, py, px, pw, PAD } = G;
  if (st.occ) st.occ.push({ x: px, y: py, w: pw, h: ph });
  if (st.show.parts) {
    const ncards = G.ncards, rh = G.rh, hh = G.hh, nfz = G.nfz, npad = G.npad;
    // 立ち絵を自動で縮めたときは、糸の先も、立ち絵の足元を中心に、同じ割合で寄せる
    const anchors0 = st.anchors || introDefaultAnchors(), fit = st._fit || 1, anchors = {};
    { const pcx = W / 2 + st.px * W, pbt = H * 0.78 + st.py * H;
      Object.keys(anchors0).forEach(k => { const a0 = anchors0[k]; anchors[k] = fit === 1 ? a0 : { x: (pcx + (a0.x * W - pcx) * fit) / W, y: (pbt + (a0.y * H - pbt) * fit) / H }; }); }
    const BONE = '#eadfcf', BONE2 = '#c9b8a0', RED = '#8b1a1a', THREAD = '#b01c1c';
    if (st.occ) ncards.forEach(c => st.occ.push({ x: c.x, y: c.y, w: c.w, h: c.h }));
    // 糸(札の端から、途中でくるんと輪を作って、立ち絵の指す場所まで。先は結び目)
    ctx.save();
    ncards.forEach(c => {
      const a = anchors[c.key] || introDefaultAnchors()[c.key];
      const sx = c.side === 'L' ? c.x + c.w : c.x, sy = c.y + 32;
      const ax = a.x * W, ay = a.y * H;
      const dx = ax - sx, dy = ay - sy, L = Math.max(1, Math.hypot(dx, dy)), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
      const R = Math.min(34, L * 0.13), sg = c.side === 'L' ? 1 : -1;
      ctx.lineCap = 'round'; ctx.strokeStyle = THREAD; ctx.lineWidth = 3;
      ctx.shadowColor = 'rgba(0,0,0,.8)'; ctx.shadowBlur = 6;
      ctx.beginPath();
      for (let i = 0; i <= 160; i++) {
        const t = i / 160, env = Math.pow(Math.sin(Math.PI * t), 0.8);
        const al = t * L - R * 1.9 * Math.sin(4 * Math.PI * t) * env;
        const pp = sg * R * (1 - Math.cos(4 * Math.PI * t)) * 0.9 * env - Math.sin(Math.PI * t) * 14 * sg;
        const X = sx + ux * al + nx * pp, Y = sy + uy * al + ny * pp;
        if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = BONE; ctx.beginPath(); ctx.arc(ax, ay, 8, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(ax, ay, 15, 0, Math.PI * 2); ctx.stroke();
    });
    ctx.restore();
    ncards.forEach(c => {
      ctx.save();
      ctx.fillStyle = 'rgba(16,10,10,.92)'; ctx.fillRect(c.x, c.y, c.w, c.h);
      ctx.strokeStyle = RED; ctx.lineWidth = 3; ctx.strokeRect(c.x, c.y, c.w, c.h);
      ctx.setLineDash([8, 6]); ctx.strokeStyle = 'rgba(201,184,160,.55)'; ctx.lineWidth = 1.5;
      ctx.strokeRect(c.x + 7, c.y + 7, c.w - 14, c.h - 14); ctx.setLineDash([]);
      ctx.fillStyle = RED; ctx.fillRect(c.x + npad, c.y + npad, 52, 52);
      ctx.fillStyle = BONE; ctx.font = `bold 36px ${INTRO_TITLE_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(c.lab, c.x + npad + 26, c.y + npad + 28); ctx.textAlign = 'left';
      ctx.strokeStyle = RED; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(c.x + npad + 64, c.y + npad + 26); ctx.lineTo(c.x + c.w - npad, c.y + npad + 26); ctx.stroke();
      c.rows.forEach((r, i) => {
        const y = c.y + npad + hh + i * rh + rh / 2;
        ctx.textBaseline = 'middle';
        if (r.more) { ctx.font = `${nfz - 3}px ${INTRO_TITLE_FONT}`; ctx.fillStyle = BONE2; ctx.fillText(`…ほか${r.more}件`, c.x + npad, y); return; }
        // 壊れているパーツ：名前に取り消し線を引いて暗くし、「破損」の札を付ける。タイミング(右端の札)と名前を、1行に並べる
        const broken = !!r.broken, shown = broken ? String(r.name).replace(/^×/, '') : r.name;
        let tw = 0, bw = 0;
        if (r.timing) { ctx.font = `bold 17px ${F}`; tw = ctx.measureText(r.timing).width + 16; }
        if (broken) { ctx.font = `bold 17px ${F}`; bw = ctx.measureText('破損').width + 14; }
        let nm = shown; ctx.font = `${nfz}px ${INTRO_TITLE_FONT}`;
        const nmax = c.w - npad * 2 - (tw ? tw + 8 : 0) - (bw ? bw + 8 : 0);
        while (nm.length > 1 && ctx.measureText(nm).width > nmax) nm = nm.slice(0, -1);
        if (nm !== shown) nm = nm.slice(0, -1) + '…';
        ctx.fillStyle = broken ? '#8f7f78' : BONE; ctx.fillText(nm, c.x + npad, y);
        if (broken) {
          const nw = ctx.measureText(nm).width;
          ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.moveTo(c.x + npad - 2, y + 1); ctx.lineTo(c.x + npad + nw + 2, y + 1); ctx.stroke();
        }
        let rx = c.x + c.w - npad;
        if (r.timing) {
          rx -= tw;
          ctx.fillStyle = broken ? '#4a2a2a' : RED; ctx.fillRect(rx, y - 13, tw, 26);
          ctx.font = `bold 17px ${F}`; ctx.fillStyle = broken ? '#a89890' : BONE; ctx.fillText(r.timing, rx + 8, y + 1);
          rx -= 8;
        }
        if (broken) {
          rx -= bw;
          ctx.strokeStyle = '#e04a3a'; ctx.lineWidth = 2; ctx.strokeRect(rx, y - 12, bw, 24);
          ctx.font = `bold 17px ${F}`; ctx.fillStyle = '#ff8a7a'; ctx.fillText('破損', rx + 7, y + 1);
        }
        if (i < c.rows.length - 1) {
          ctx.strokeStyle = 'rgba(201,184,160,.25)'; ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
          ctx.beginPath(); ctx.moveTo(c.x + npad, y + rh / 2 - 2); ctx.lineTo(c.x + c.w - npad, y + rh / 2 - 2); ctx.stroke(); ctx.setLineDash([]);
        }
      });
      ctx.restore();
    });
  }
  ctx.save();
  introRoundRect(ctx, px, py, pw, ph, 4);
  ctx.fillStyle = 'rgba(16,10,10,.9)'; ctx.fill();
  ctx.strokeStyle = '#8b1a1a'; ctx.lineWidth = 3; ctx.stroke();
  introRoundRect(ctx, px, py, pw, ph, 4); ctx.clip();
  introDrawOps(ctx, built.ops, px + PAD, py + PAD);
  ctx.restore();
  ctx.save();
  ctx.font = `16px ${F}`; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.textAlign = 'right';
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 4;
  ctx.fillText('ドール設計図館', W - 20, H - 14);
  ctx.restore();
  return { overflow };
}

// ---------- 表情差分(顔だけ切り出して、小さな札にして並べる) ----------
const INTRO_FACE_MAX = 4;
const INTRO_FACE_WORK = 1000;
// 読み込んだ大きな画像を、長い辺が INTRO_FACE_WORK 以下の canvas にして持つ(メモリ対策)
function introShrink(img) {
  const iw = img.naturalWidth, ih = img.naturalHeight, k = Math.min(1, INTRO_FACE_WORK / Math.max(iw, ih));
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(iw * k)); cv.height = Math.max(1, Math.round(ih * k));
  const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, cv.width, cv.height);
  return cv;
}
// 立ち絵・背景は、大きすぎる写真だと、スライダーを動かすたびに重くなるので、長い辺を INTRO_BIG_SIDE 以内にして持つ。
// 小さければ、そのまま使う。縮めたcanvasにも naturalWidth / naturalHeight を付けて、画像と同じように扱えるようにする
const INTRO_BIG_SIDE = 2400;
function introLimitSize(img) {
  try {
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (!iw || !ih || Math.max(iw, ih) <= INTRO_BIG_SIDE) return img;
    const k = INTRO_BIG_SIDE / Math.max(iw, ih);
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(iw * k)); cv.height = Math.max(1, Math.round(ih * k));
    const c = cv.getContext('2d'); if (!c) return img;
    c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, cv.width, cv.height);
    cv.naturalWidth = cv.width; cv.naturalHeight = cv.height;
    return cv;
  } catch (e) { return img; }       // 縮められなければ、元のまま使う
}
function introDrawFaceTile(ctx, src, x, y, sz, st) {   // st には、その札の切り出し {z, x, y} を渡す
  ctx.save();
  ctx.fillStyle = 'rgba(16,10,10,.92)'; ctx.fillRect(x, y, sz, sz);
  ctx.beginPath(); ctx.rect(x, y, sz, sz); ctx.clip();
  const w = src.width, h = src.height, side = Math.min(w, h) / st.z;
  const sx = st.x * w - side / 2, sy = st.y * h - side / 2;
  const x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(w, sx + side), y1 = Math.min(h, sy + side);
  if (x1 > x0 && y1 > y0) {
    const k = sz / side;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, x0, y0, x1 - x0, y1 - y0, x + (x0 - sx) * k, y + (y0 - sy) * k, (x1 - x0) * k, (y1 - y0) * k);
  }
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = '#8b1a1a'; ctx.lineWidth = 3; ctx.strokeRect(x, y, sz, sz);
  ctx.setLineDash([6, 5]); ctx.strokeStyle = 'rgba(201,184,160,.6)'; ctx.lineWidth = 1.5; ctx.strokeRect(x + 5, y + 5, sz - 10, sz - 10);
  ctx.setLineDash([]);
  // 四すみの飾り(紙の角止めのような、L字の金具)
  const cl = Math.max(8, Math.round(sz * 0.13));
  ctx.strokeStyle = '#eadfcf'; ctx.lineWidth = 2.5; ctx.lineCap = 'square';
  [[x - 2, y - 2, 1, 1], [x + sz + 2, y - 2, -1, 1], [x - 2, y + sz + 2, 1, -1], [x + sz + 2, y + sz + 2, -1, -1]].forEach(([cx, cy, dx, dy]) => {
    ctx.beginPath(); ctx.moveTo(cx + dx * cl, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * cl); ctx.stroke();
  });
  ctx.restore();
}
// 札の下の帯に、名前を載せる
function introDrawFaceCaption(ctx, x, y, sz, text) {
  if (!text) return;
  const bh = Math.round(sz * 0.2);
  ctx.save();
  ctx.fillStyle = 'rgba(16,10,10,.82)'; ctx.fillRect(x + 3, y + sz - bh - 3, sz - 6, bh);
  let fz = Math.round(sz * 0.125), t = text;
  ctx.font = `bold ${fz}px ${INTRO_TITLE_FONT}`;
  while (t.length > 1 && ctx.measureText(t).width > sz - 18) t = t.slice(0, -1);
  if (t !== text) t = t.slice(0, -1) + '…';
  ctx.fillStyle = '#eadfcf'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(t, x + sz / 2, y + sz - bh / 2 - 3);
  ctx.restore();
}
function introDrawFaces(ctx, W, H, st, limit) {
  const fl = (st.faces || []).slice(0, INTRO_FACE_MAX);
  st.faceRects = [];
  if (!fl.length) return;
  const gap = 12, sc = st.fscale || 1;
  let sz = 130, pos;
  if (st.layout === 'b') {
    sz = Math.round(130 * sc);
    const total = fl.length * sz + (fl.length - 1) * gap;
    pos = i => [Math.round((W - total) / 2) + i * (sz + gap), 1292];
  } else if (st.layout === 'h') {
    sz = Math.round(130 * sc);
    pos = i => [670, 60 + i * (sz + gap)];
  } else {
    sz = 120;
    if (limit) sz = Math.max(70, Math.min(120, Math.floor((limit - 236 - (fl.length - 1) * 10) / fl.length)));
    sz = Math.round(sz * sc);
    pos = i => [W - 56 - sz, 236 + i * (sz + 10)];
  }
  fl.forEach((f, i) => {
    let [x, y] = pos(i);
    if (f.pos) { x = Math.round(f.pos.x * W); y = Math.round(f.pos.y * H); }
    x = Math.max(0, Math.min(W - sz, x)); y = Math.max(0, Math.min(H - sz, y));
    st.faceRects.push({ key: f.key, x, y, sz });
    introDrawFaceTile(ctx, f.canvas, x, y, sz, f.crop || { z: 1.6, x: 0.5, y: 0.2 });
    if (st.showCap) introDrawFaceCaption(ctx, x, y, sz, f.cap);
    if (st.hilite && introActiveKeys(false).includes(f.key)) {   // プレビューだけに出す「触っている札」の目印(保存する画像には出さない)
      ctx.save();
      ctx.strokeStyle = '#ffd54a'; ctx.lineWidth = 6; ctx.shadowColor = 'rgba(255,213,74,.9)'; ctx.shadowBlur = 16;
      ctx.strokeRect(x - 5, y - 5, sz + 10, sz + 10);
      ctx.restore();
    }
  });
}
// 顔を切り出す初めの位置。縦に長い全身の絵なら上のほうを大きめに、バストアップなど縦が短い絵なら、上を合わせてそのまま正方形に
function introFaceDefaults(w, h) {
  const ar = h / w;
  if (ar >= 1.8) return { z: 1.6, x: 0.5, y: 0.2 };
  if (ar >= 1.2) return { z: 1.0, x: 0.5, y: Math.min(0.5, (w / 2) / h) };
  return { z: 1.0, x: 0.5, y: 0.5 };
}
// 表情差分の顔の切り出し(札ごと)。全身の絵の頭のあたり(上の3分の1ほど)を、正方形に切る
// 表情差分の顔だけを、正方形のアイコンにして保存する(1枚ならPNG、2枚以上はZIP)。切り出し・書き出しは、アイコン調整と同じ
async function introSaveFaceIcons() {
  const msg = document.getElementById('intro-f-iconmsg');
  const say = (t, bad) => { if (msg && msg.isConnected) { msg.textContent = t; msg.style.color = bad ? '#ff9a9a' : '#9fd8ff'; msg.style.display = t ? '' : 'none'; } };
  const btn = document.getElementById('intro-f-icons');
  if (introState.iconBusy) return;
  const st = introState;
  if (!introState.faces.length) { say('先に、表情差分の画像を選んでください', true); return; }
  if (typeof cciBuildOne !== 'function' || typeof cciMakeZip !== 'function') { say('アイコンの書き出し機能を読み込めていません。ページを開き直してください', true); return; }
  st.iconBusy = true; if (btn) btn.disabled = true;
  try {
    const size = introState.isize || 480;
    const base = cciSafeName((document.getElementById('name')?.value || '').trim() || 'icon');
    const done = [], failed = [];
    const faces = introState.faces.slice();     // 書き出し中に札を外されても、対象がずれないよう、始めた時点の一覧で行う
    for (let i = 0; i < faces.length; i++) {
      const f = faces[i];
      say(`書き出し中… ${i + 1}/${faces.length}枚目`, false);
      await new Promise(r => setTimeout(r, 0));
      if (introState !== st) return;     // 書き出し中に閉じられたら、やめる
      try {
        const r = await cciBuildOne({ canvas: f.canvas }, { size, bgMode: introState.ibg, bgColor: introState.ibgc, zoom: f.crop.z, cx: f.crop.x, cy: f.crop.y });
        done.push({ f, blob: r.blob, size: r.size });
      } catch (e) { failed.push(f.label); }
    }
    if (introState !== st) return;
    if (!done.length) { say('どの画像も1MB以内に収められませんでした', true); return; }
    const names = done.map(d => `${base}_表情アイコン_${cciSafeName((d.f.cap || '').trim() || d.f.label)}_${d.size}.png`);
    const used = {};
    names.forEach((n, i) => { used[n] = (used[n] || 0) + 1; if (used[n] > 1) names[i] = n.replace(/\.png$/, `_${used[n]}.png`); });
    if (done.length === 1) cciDownloadBlob(done[0].blob, names[0]);
    else {
      const files = [];
      for (let i = 0; i < done.length; i++) files.push({ name: names[i], data: new Uint8Array(await done[i].blob.arrayBuffer()) });
      if (introState !== st) return;
      cciDownloadBlob(cciMakeZip(files), `${base}_表情アイコン.zip`);
    }
    const dup = Object.values(used).some(v => v > 1);
    const ios = /iP(hone|ad|od)/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    say(`✔ ${done.length}枚のアイコンを書き出しました${done.length > 1 ? '（ZIP）' : ''}` + (dup ? '　※同じ名前の札があったので、名前の後ろに番号を付けました' : '') + (failed.length ? `　※収められなかった画像：${failed.join('、')}` : '') + (ios ? '　※iPhoneは、「ダウンロード」の確認が出たら押してください。「ファイル」アプリに入ります。何も出ないときは、Safariでこのサイトのダウンロードを許可して、もう一度お試しください' : ''), failed.length > 0);
  } catch (e) {
    say('書き出せませんでした。（' + (e && e.message ? e.message : e) + '）', true);
  } finally {
    st.iconBusy = false; const b2 = document.getElementById('intro-f-icons'); if (b2 && introState === st) b2.disabled = false;
  }
}
function introFaceCrop(w, h) {
  const m = Math.min(w, h), ar = h / w;
  const side = Math.min(m, h * (ar >= 1.45 ? 0.25 : 0.28));
  return { z: Math.min(6, m / side), x: 0.5, y: Math.min(1 - side / (2 * h), 0.05 + side / (2 * h)) };
}
// ファイルを読み、縮めた canvas にして返す。大きな写真を何枚も続けて読むと、スマホ(特にiPhone)はメモリが足りなくなるので、
// 読み込みの時点で小さくする(createImageBitmap)。使えない端末では、ふつうに読んでから縮める
async function introReadFileShrunk(file) {
  if (!file) throw new Error('none');
  if (file.type && !/^image\//.test(file.type)) throw new Error('type');
  if (file.size > INTRO_FILE_MAX) throw new Error('big');
  // まず、ふつうの方法(確実)で読んで縮める。メモリ不足などで読めなかったときだけ、読み込みの時点で縮める方法を試す
  let firstErr = null;
  try {
    const img = await introReadFile(file);
    const cv = introShrink(img);
    img.src = '';
    return cv;
  } catch (e) { firstErr = e; }
  if (typeof createImageBitmap === 'function') {
    let bm = null;
    try {
      bm = await createImageBitmap(file, { resizeWidth: INTRO_FACE_WORK, resizeQuality: 'high' });
      const k = Math.min(1, INTRO_FACE_WORK / Math.max(bm.width, bm.height));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(bm.width * k)); cv.height = Math.max(1, Math.round(bm.height * k));
      const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(bm, 0, 0, cv.width, cv.height);
      return cv;
    } catch (e) { /* どちらもだめ */ }
    finally { if (bm && bm.close) bm.close(); }
  }
  throw firstErr;
}
async function introAddFace(key, label, src) {
  if (!introState) return;
  const st = introState;     // 読み込み中に閉じて開き直されても、別のキャラに混ざらないよう、開いた時の状態を覚えておく
  if (introState.faces.some(f => f.key === key)) return;
  if (introState.faces.length >= INTRO_FACE_MAX) { introState.fileError = `表情差分は${INTRO_FACE_MAX}枚までです`; introRender(); return; }
  try {
    const sq = ++introState.seq;   // 選んだ順を覚えておく(読み込みが終わる順は、バラバラになるため)
    const cvf = (typeof src === 'string') ? introShrink(await introLoadImage(src)) : await introReadFileShrunk(src);
    if (introState !== st) return;
    if (introState.faces.length >= INTRO_FACE_MAX || introState.faces.some(f => f.key === key)) return;
    const tc = document.createElement('canvas'), tk = Math.min(1, 108 / Math.max(cvf.width, cvf.height));
    tc.width = Math.max(1, Math.round(cvf.width * tk)); tc.height = Math.max(1, Math.round(cvf.height * tk));
    tc.getContext('2d').drawImage(cvf, 0, 0, tc.width, tc.height);
    let thumb = ''; try { thumb = tc.toDataURL('image/png'); } catch (e2) { thumb = ''; }
    introState.faces.push({ key, label, canvas: cvf, thumb, crop: introFaceCrop(cvf.width, cvf.height), cap: key[1] === 's' ? label : '', seq: sq });
    introState.faces.sort((a, b) => a.seq - b.seq);
    const sec = document.getElementById('intro-fsec'); if (sec) sec.open = true;
    introState.sel = key;
    if (introMultiOn()) { introState.group = (introState.group || []).concat([key]); } else introState.group = [key];
    introState.fileError = '';
  } catch (e) {
    if (introState !== st) return;
    introState.fileError = `表情差分「${label}」：` + (introImageErrorText(e) || '画像を読み込めませんでした');
  }
  introSyncControls(); introRender();
}
// ---------- 表情差分の設定を、キャラごとに覚える(画像そのものは保存しない。保存してある画像と見本の札の、位置・切り出し・名前だけ) ----------
function introFaceStoreKey() {
  let id = '_';
  try { if (typeof workingId !== 'undefined' && workingId) id = String(workingId); } catch (e) { /* 未保存のキャラは共通の枠 */ }
  return 'necro_intro_faces_' + id;
}
let introFaceSaveTimer = null;
function introSaveFaceSettingsSoon() {
  clearTimeout(introFaceSaveTimer);
  introFaceSaveTimer = setTimeout(introSaveFaceSettings, 500);
}
function introSaveFaceSettings() {
  if (!introState || introState.restoring) return;
  introSaveCharSettings();
  try {
    const items = introState.faces.filter(f => f.key[1] !== 'f').map(f => ({ key: f.key, pos: f.pos || null, crop: f.crop, cap: f.cap || '' }));
    const k = introFaceStoreKey();
    if (!items.length) { localStorage.removeItem(k); return; }
    localStorage.setItem(k, JSON.stringify({ items, fscale: introState.fscale, showCap: !!introState.showCap }));
  } catch (e) { /* 残せなくても、使うには困らない */ }
}
// ---------- 立ち絵の位置・大きさ・向き・人体図の糸の先・シナリオ名・立ち絵の選び方を、キャラごとに覚える(画像そのものは保存しない) ----------
function introCharStoreKey() { return introFaceStoreKey().replace('necro_intro_faces_', 'necro_intro_char_'); }
function introSaveCharSettings() {
  if (!introState || introState.restoring) return;
  try {
    const pk = /^[us]\d+$/.test(introState.pKey || '') ? introState.pKey : (introState.pKey === 'n' ? 'n' : '');
    localStorage.setItem(introCharStoreKey(), JSON.stringify({ pKey: pk, ps: introState.ps, px: introState.px, py: introState.py, bFit: introState.bFit !== false, pAuto: introState.pAuto !== false, bk: introState.bk, txts: introState.txts || [], selfIntro: introState.selfIntro || '', flip: !!introState.flip, anchors: introState.anchors, scenario: introState.scenario || '' }));
  } catch (e) { /* 残せなくても、使うには困らない */ }
}
function introLoadCharSettings() {
  let o = null;
  try { o = JSON.parse(localStorage.getItem(introCharStoreKey()) || 'null'); } catch (e) { o = null; }
  if (!o || typeof o !== 'object') return null;
  const num = (v, lo, hi, d) => (typeof v === 'number' && isFinite(v)) ? Math.max(lo, Math.min(hi, v)) : d;
  const out = { pKey: /^([us]\d+|n)$/.test(o.pKey || '') ? o.pKey : '', ps: num(o.ps, 0.5, 2, 1), px: num(o.px, -0.5, 0.5, 0), py: num(o.py, -0.5, 0.5, 0), flip: o.flip === true, txts: introTxtClean(o.txts), selfIntro: typeof o.selfIntro === 'string' ? o.selfIntro.slice(0, 300) : '', bFit: o.bFit !== false, pAuto: (typeof o.pAuto === 'boolean') ? o.pAuto : (num(o.ps, 0.5, 2, 1) === 1 && num(o.px, -0.5, 0.5, 0) === 0 && num(o.py, -0.5, 0.5, 0) === 0), bk: (o.bk && typeof o.bk === 'object') ? { on: o.bk.on === true, auto: o.bk.auto !== false, a: num(o.bk.a, 0.05, 0.6, 0.18), s: num(o.bk.s, 1, 4, 1.6), x: num(o.bk.x, -1, 1, 0), y: num(o.bk.y, -1, 1, 0) } : null, scenario: typeof o.scenario === 'string' ? o.scenario.slice(0, 40) : '', anchors: introDefaultAnchors() };
  if (o.anchors && typeof o.anchors === 'object') ['head', 'arm', 'body', 'leg'].forEach(k => { const a = o.anchors[k]; if (a && typeof a === 'object') out.anchors[k] = { x: num(a.x, 0, 1, out.anchors[k].x), y: num(a.y, 0, 1, out.anchors[k].y) }; });
  return out;
}
// いまの状態を、画面の部品(スライダー・入力欄など)にも反映する
function introApplyToControls() {
  const ov = document.getElementById('intro-overlay');
  if (!ov || !introState) return;
  const set = (id, v) => { const e = ov.querySelector(id); if (e) e.value = v; };
  set('#intro-ps', Math.round(introState.ps * 100)); set('#intro-px', Math.round(introState.px * 100)); set('#intro-py', Math.round(introState.py * 100));
  set('#intro-scenario', introState.scenario || ''); set('#intro-self', introState.selfIntro || '');
  { const bk = introState.bk || (introState.bk = { on: false, auto: true, a: 0.18, s: 1.6, x: 0, y: 0 });
    const c = ov.querySelector('#intro-bk-on'); if (c) c.checked = !!bk.on;
    const au = ov.querySelector('#intro-bk-auto'); if (au) au.checked = bk.auto !== false;
    const mb = ov.querySelector('#intro-bk-manual'); if (mb) mb.style.display = bk.auto !== false ? 'none' : '';
    const f = ov.querySelector('#intro-bfit'); if (f) f.checked = introState.bFit !== false;
    const pa = ov.querySelector('#intro-pauto'); if (pa) pa.checked = introState.pAuto !== false;
    set('#intro-bk-a', Math.round(bk.a * 100)); set('#intro-bk-s', Math.round(bk.s * 100)); set('#intro-bk-x', Math.round(bk.x * 100)); set('#intro-bk-y', Math.round(bk.y * 100)); }
  const fl = ov.querySelector('#intro-flip'); if (fl) fl.checked = !!introState.flip;
  ov.querySelectorAll('input[name="intro-layout"]').forEach(r => { r.checked = r.value === introState.layout; });
  ov.querySelectorAll('.intro-show').forEach(c => { c.checked = !!introState.show[c.dataset.k]; });
  ov.querySelectorAll('.intro-anc').forEach(r => { const a = introState.anchors[r.dataset.k]; if (a) r.value = Math.round(a[r.dataset.ax] * 100); });
  const cap = ov.querySelector('#intro-fcapon'); if (cap) cap.checked = !!introState.showCap;
  set('#intro-fs', Math.round(introState.fscale * 100));
  set('#intro-dim', Math.round(introState.dim * 100));
}

// ---------- テンプレ(型・背景の見本・載せる項目・札の名前と大きさ をまとめて、名前を付けて保存) ----------
const INTRO_TPL_KEY = 'necro_intro_templates';
const INTRO_TPL_MAX = 8;
function introTplLoad() {
  let a = [];
  try { a = JSON.parse(localStorage.getItem(INTRO_TPL_KEY) || '[]'); } catch (e) { a = []; }
  if (!Array.isArray(a)) return [];
  return a.filter(t => t && typeof t === 'object' && typeof t.name === 'string' && t.name).slice(0, INTRO_TPL_MAX).map(t => {
    const show = {};
    INTRO_SHOW_ITEMS.forEach(([k]) => { show[k] = !!(t.show && t.show[k] === true); });
    return { name: t.name.slice(0, 20), layout: INTRO_LAYOUTS[t.layout] ? t.layout : 'v', bg: INTRO_BGS.some(b => b.id === t.bg) ? t.bg : 'necro', dim: (typeof t.dim === 'number' && t.dim >= 0 && t.dim <= 0.7) ? t.dim : 0.3, show, showCap: t.showCap === true, fscale: (typeof t.fscale === 'number' && t.fscale >= 0.5 && t.fscale <= 2) ? t.fscale : 1 };
  });
}
function introTplStore(list) {
  try { localStorage.setItem(INTRO_TPL_KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
}
function introTplRefresh(selName) {
  const sel = document.getElementById('intro-tpl');
  if (!sel) return;
  const list = introTplLoad();
  sel.innerHTML = list.length ? list.map(t => `<option value="${escapeHtml(t.name)}">${escapeHtml(t.name)}</option>`).join('') : '<option value="">（保存したテンプレはありません）</option>';
  if (selName && list.some(t => t.name === selName)) sel.value = selName;
}
function introTplUse() {
  const sel = document.getElementById('intro-tpl');
  const t = sel && introTplLoad().find(x => x.name === sel.value);
  if (!t || !introState) { introSetStatus('使うテンプレを選んでください', true); return; }
  introPushUndo(true);
  introState.layout = t.layout; introState.bg = t.bg; introState.bgImg = null; introState.dim = t.dim;
  introState.show = Object.assign({}, introState.show, t.show); introState.showCap = t.showCap; introState.fscale = t.fscale;
  introApplyToControls(); introSavePrefs(); introSyncControls(); introRender();
  introSetStatus(`テンプレ「${t.name}」を使いました（自分で選んだ背景の画像は外れます）`, false);
}
function introTplSaveCurrent() {
  if (!introState) return;
  const raw = prompt('テンプレの名前を入力してください（型・背景の見本・載せる項目をまとめて保存します。自分で選んだ背景の画像は保存されません）', '');
  if (raw === null) return;
  const name = raw.trim().slice(0, 20);
  if (!name) { introSetStatus('名前が空です。保存しませんでした', true); return; }
  const list = introTplLoad();
  const i = list.findIndex(t => t.name === name);
  if (i >= 0 && !confirm(`「${name}」は、すでにあります。上書きしますか？`)) return;
  if (i < 0 && list.length >= INTRO_TPL_MAX) { introSetStatus(`テンプレは${INTRO_TPL_MAX}個までです。使わないものを「消す」で消してください`, true); return; }
  const t = { name, layout: introState.layout, bg: introState.bg, dim: introState.dim, show: Object.assign({}, introState.show), showCap: !!introState.showCap, fscale: introState.fscale };
  if (i >= 0) list[i] = t; else list.push(t);
  if (!introTplStore(list)) { introSetStatus('保存できませんでした。このブラウザの保存容量がいっぱいかもしれません', true); return; }
  introTplRefresh(name);
  introSetStatus(`テンプレ「${name}」を保存しました`, false);
}
function introTplDelete() {
  const sel = document.getElementById('intro-tpl');
  const name = sel && sel.value;
  if (!name) { introSetStatus('消すテンプレを選んでください', true); return; }
  if (!confirm(`テンプレ「${name}」を消しますか？`)) return;
  const list = introTplLoad().filter(t => t.name !== name);
  if (!introTplStore(list)) { introSetStatus('消せませんでした', true); return; }
  introTplRefresh();
  introSetStatus(`テンプレ「${name}」を消しました`, false);
}

// ---------- 3つの型を、まとめて書き出す(ZIP) ----------
const INTRO_LAYOUT_SHORT = { v: '縦長', h: '横長', b: '人体図' };
async function introSaveAllLayouts() {
  const st = introState;
  if (!st || st.zipBusy) return;
  const btn = document.getElementById('intro-zip');
  if (typeof cciMakeZip !== 'function' || typeof cciDownloadBlob !== 'function') { introSetStatus('まとめ書き出しの機能を読み込めていません。ページを開き直してください', true); return; }
  st.zipBusy = true; if (btn) btn.disabled = true;
  const files = [], failed = [];
  try {
    const data = introGatherData();
    const nm = cciSafeName((data.name || 'character'));
    for (const k of ['v', 'h', 'b']) {
      if (introState !== st) return;                      // 途中で閉じられた
      introSetStatus(`書き出し中… ${INTRO_LAYOUT_SHORT[k]}`, false);
      await new Promise(r => setTimeout(r, 0));
      const cv = document.createElement('canvas');
      try {
        introDraw(cv, Object.assign({}, st, { layout: k, hilite: false, faceRects: [], _k: st.hq === true ? 2 : 1 }), data);
        const blob = await new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('blob')), 'image/png'));
        files.push({ name: `${nm}_紹介_${INTRO_LAYOUT_SHORT[k]}.png`, data: new Uint8Array(await blob.arrayBuffer()) });
      } catch (e) { failed.push(INTRO_LAYOUT_SHORT[k]); }
      cv.width = 0; cv.height = 0;
    }
    if (introState !== st) return;
    if (!files.length) { introSetStatus('どの型も書き出せませんでした', true); return; }
    cciDownloadBlob(cciMakeZip(files), `${nm}_紹介_全型.zip`);
    introSetStatus(`✔ ${files.length}枚をZIPにして書き出しました` + (failed.length ? `　※書き出せなかった型：${failed.join('、')}` : ''), failed.length > 0);
  } catch (e) {
    introSetStatus('書き出せませんでした。（' + (e && e.message ? e.message : e) + '）', true);
  } finally {
    st.zipBusy = false; const b2 = document.getElementById('intro-zip'); if (b2 && introState === st) b2.disabled = false;
  }
}
async function introRestoreFaces(saved) {
  let o = null;
  try { o = JSON.parse(localStorage.getItem(introFaceStoreKey()) || 'null'); } catch (e) { o = null; }
  if (!o || !Array.isArray(o.items) || !o.items.length || !introState) return;
  const st = introState;
  st.restoring = true;
  try {
    for (const it of o.items.slice(0, INTRO_FACE_MAX)) {
      if (introState !== st) return;
      const m = /^f([us])(\d+)$/.exec(it.key || '');
      if (!m) continue;
      const i = Number(m[2]);
      if (m[1] === 'u' && saved[i]) await introAddFace(it.key, '保存画像' + (i + 1), saved[i]);
      else if (m[1] === 's' && introSamplesUsable() && INTRO_SAMPLES[i]) await introAddFace(it.key, INTRO_SAMPLES[i].name, 'samples/' + INTRO_SAMPLES[i].file + '.webp');
      else continue;
      if (introState !== st) return;
      const f = introState.faces.find(q => q.key === it.key);
      if (!f) continue;
      const num = v => typeof v === 'number' && isFinite(v);
      if (it.crop && num(it.crop.z) && num(it.crop.x) && num(it.crop.y)) f.crop = { z: Math.max(1, Math.min(6, it.crop.z)), x: Math.max(0, Math.min(1, it.crop.x)), y: Math.max(0, Math.min(1, it.crop.y)) };
      if (it.pos && num(it.pos.x) && num(it.pos.y)) f.pos = { x: Math.max(0, Math.min(1, it.pos.x)), y: Math.max(0, Math.min(1, it.pos.y)) };
      if (typeof it.cap === 'string') f.cap = it.cap.slice(0, 12);
    }
    if (introState !== st) return;
    if (num2(o.fscale)) introState.fscale = Math.max(0.5, Math.min(2, o.fscale));
    introState.showCap = !!o.showCap;
    const cb = document.getElementById('intro-fcapon'); if (cb) cb.checked = introState.showCap;
    const fs = document.getElementById('intro-fs'); if (fs) fs.value = Math.round(introState.fscale * 100);
    introState.undo = [];
  } finally { st.restoring = false; }
  if (introState !== st) return;
  introUpdateUndoBtn(); introSyncControls(); introRenderSoon();
}
const num2 = v => typeof v === 'number' && isFinite(v);
// ---------- 元に戻す(札の位置・大きさ・顔の切り出し・名前) ----------
function introSnapshot(withTpl) {
  // withTpl：テンプレを使う前の状態(型・背景・載せる項目など)も、いっしょに残す。背景の画像は、番号を付けて、手元に取っておく
  let tpl = null;
  if (withTpl) {
    let tok = '';
    if (introState.bgImg) { introState._bgKeep = introState._bgKeep || {}; if (!introState.bgImg._tok) introState.bgImg._tok = 'b' + (++introState.seq) + '_' + Date.now(); tok = introState.bgImg._tok; introState._bgKeep[tok] = introState.bgImg; }
    tpl = { layout: introState.layout, bg: introState.bg, dim: introState.dim, show: Object.assign({}, introState.show), showCap: !!introState.showCap, bgTok: tok };
  }
  const I = introState;
  const g = { layout: I.layout, bg: I.bg, dim: I.dim, show: Object.assign({}, I.show), showCap: !!I.showCap, ps: I.ps, px: I.px, py: I.py, flip: !!I.flip, pAuto: I.pAuto, bFit: I.bFit,
    bk: I.bk ? Object.assign({}, I.bk) : null, txts: JSON.parse(JSON.stringify(I.txts || [])), anchors: JSON.parse(JSON.stringify(I.anchors || {})),
    plName: I.plName || '', plId: I.plId || '', scenario: I.scenario || '', selfIntro: I.selfIntro || '', showTitle: I.showTitle };
  return JSON.stringify({ tpl, g, fscale: introState.fscale, faces: introState.faces.map(f => ({ key: f.key, pos: f.pos || null, crop: f.crop, cap: f.cap || '' })) });
}
function introPushUndo(withTpl) {
  if (!introState) return;
  const sn = introSnapshot(withTpl);
  const u = introState.undo;
  if (u.length && u[u.length - 1] === sn) return;
  u.push(sn); if (u.length > 40) u.shift();
  introUpdateUndoBtn();
}
// 1回の操作(スライダーを動かし続ける、ドラッグし続ける)は、ひとまとめで1回分にする
function introUndoGesture() {
  if (!introState || introState.gesture) return;
  introPushUndo(); introState.gesture = true;
}
function introUpdateUndoBtn() {
  const b = document.getElementById('intro-f-undo');
  if (b && introState) b.disabled = !introState.undo.length;
  const t = document.getElementById('intro-undo-top');
  if (t && introState) t.disabled = !introState.undo.length;
}
function introUndo() {
  if (!introState || !introState.undo.length) return;
  let o;
  const strip = j => { try { const x = JSON.parse(j); delete x.tpl; return JSON.stringify(x); } catch (e) { return j; } };
  const curSn = strip(introSnapshot(false));
  // いまと同じ内容の記録は飛ばして、実際に変わる所まで戻す
  while (introState.undo.length) {
    const raw = introState.undo.pop();
    try { o = JSON.parse(raw); } catch (e) { o = null; continue; }
    if (strip(raw) !== curSn || !introState.undo.length) break;
  }
  if (!o) { introUpdateUndoBtn(); return; }
  if (o.g && typeof o.g === 'object') {           // 立ち絵の大きさ・位置、文字、型、背景、名前などを戻す
    const g = o.g, I = introState;
    if (INTRO_LAYOUTS[g.layout]) I.layout = g.layout;
    if (INTRO_BGS.some(b => b.id === g.bg)) I.bg = g.bg;
    if (typeof g.dim === 'number') I.dim = g.dim;
    if (g.show && typeof g.show === 'object') I.show = Object.assign({}, I.show, g.show);
    I.showCap = !!g.showCap;
    ['ps', 'px', 'py'].forEach(k => { if (typeof g[k] === 'number') I[k] = g[k]; });
    I.flip = !!g.flip; I.pAuto = g.pAuto; I.bFit = g.bFit;
    if (g.bk) I.bk = Object.assign({}, g.bk);
    if (Array.isArray(g.txts)) I.txts = introTxtClean(g.txts);
    if (g.anchors && typeof g.anchors === 'object') I.anchors = g.anchors;
    ['plName', 'plId', 'scenario', 'selfIntro'].forEach(k => { if (typeof g[k] === 'string') I[k] = g[k]; });
    if (g.showTitle !== undefined) I.showTitle = g.showTitle;
    try { introTxtRefresh(); introApplyToControls(); introSavePrefs(); introSaveCharSettings(); } catch (e) { /* 画面の部品が戻せなくても、描き直しは続ける */ }
    const ov = document.getElementById('intro-overlay');
    if (ov) { ['#intro-plname:plName', '#intro-plid:plId', '#intro-scenario:scenario', '#intro-self:selfIntro'].forEach(p => { const [sel, k] = p.split(':'); const e = ov.querySelector(sel); if (e) e.value = I[k] || ''; });
      const tc = ov.querySelector('#intro-title'); if (tc) tc.checked = I.showTitle !== false; }
  }
  introState.fscale = o.fscale || 1;
  if (o.tpl && typeof o.tpl === 'object') {       // テンプレを使う前の状態に戻す
    const t = o.tpl;
    if (INTRO_LAYOUTS[t.layout]) introState.layout = t.layout;
    if (INTRO_BGS.some(b => b.id === t.bg)) introState.bg = t.bg;
    if (typeof t.dim === 'number') introState.dim = t.dim;
    if (t.show && typeof t.show === 'object') introState.show = Object.assign({}, introState.show, t.show);
    introState.showCap = !!t.showCap;
    introState.bgImg = (t.bgTok && introState._bgKeep && introState._bgKeep[t.bgTok]) || null;
    introApplyToControls(); introSavePrefs();
  }
  o.faces.forEach(sv => { const f = introState.faces.find(q => q.key === sv.key); if (f) { f.pos = sv.pos; f.crop = sv.crop; f.cap = sv.cap; } });
  const fs = document.getElementById('intro-fs'); if (fs) fs.value = Math.round(introState.fscale * 100);
  introUpdateUndoBtn(); introSyncControls(); introRenderSoon();
}
// 札の並び順を、1つずつずらす
function introMoveOrder(dir) {
  if (!introState || !introState.sel) return;
  const fl = introState.faces, i = fl.findIndex(f => f.key === introState.sel), j = i + dir;
  if (i < 0 || j < 0 || j >= fl.length) return;
  introPushUndo();
  const t = fl[i].seq; fl[i].seq = fl[j].seq; fl[j].seq = t;
  [fl[i], fl[j]] = [fl[j], fl[i]];
  introState.faces.forEach(f => { if (f.pos) f.pos = null; });   // 並びが変わるので、自動の並びにもどす
  introSyncControls(); introRenderSoon();
}
// いま動かす対象の札。all が true なら全部。「いくつか選ぶ」で選んだ札があれば、その札たち。なければ、触っている1枚
function introActiveKeys(all) {
  if (!introState) return [];
  const has = k => introState.faces.some(f => f.key === k);
  if (all) return introState.faces.map(f => f.key);
  const g = (introState.group || []).filter(has);
  if (g.length && g.includes(introState.sel)) return g;
  return introState.sel && has(introState.sel) ? [introState.sel] : [];
}
const introMultiOn = () => { const c = document.getElementById('intro-fmulti'); return !!(c && c.checked); };
// 札をタップ(またはプレビューで触った)ときの選び方。「いくつか選ぶ」がオンなら、選んだ札に足す／外す。オフなら、その1枚だけ
function introTouchFace(key, fromPreview) {
  if (!introState) return;
  if (introMultiOn()) {
    const g = introState.group || (introState.group = []);
    const i = g.indexOf(key);
    if (i >= 0 && !fromPreview) { g.splice(i, 1); introState.sel = g.length ? g[g.length - 1] : key; if (!g.length) g.push(key); }
    else { if (i < 0) g.push(key); introState.sel = key; }
  } else {
    introState.group = [key]; introState.sel = key;
  }
  introSyncControls(); introRenderSoon();
}
function introSelectFace(key) { introTouchFace(key, false); }
// 選んでいる札の位置を、スライダーに映す
function introSyncFaceSliders() {
  const ov = document.getElementById('intro-overlay');
  if (!ov || !introState) return;
  const L = INTRO_LAYOUTS[introState.layout] || INTRO_LAYOUTS.v;
  const r = (introState.faceRects || []).find(q => q.key === introState.sel);
  const box = ov.querySelector('#intro-fsel');
  if (!box) return;
  box.style.display = r ? '' : 'none';
  if (!r) return;
  const set = (id, v) => { const e = ov.querySelector(id); if (e) e.value = v; };
  set('#intro-fpx', Math.round(r.x / Math.max(1, L.w - r.sz) * 100));
  set('#intro-fpy', Math.round(r.y / Math.max(1, L.h - r.sz) * 100));
  const fp = ov.querySelector('#intro-fprev'), sfc = introState.faces.find(q => q.key === introState.sel);
  if (fp && sfc) { try { introDrawFaceTile(fp.getContext('2d'), sfc.canvas, 0, 0, 240, sfc.crop); } catch (e) { /* 見えなくても作業はできる */ } }
  const cap = ov.querySelector('#intro-fcap');
  if (cap && sfc && document.activeElement !== cap) cap.value = sfc.cap || '';
  const nm = ov.querySelector('#intro-fsel-name');
  const f = introState.faces.find(q => q.key === introState.sel);
  if (nm && f) nm.textContent = f.label;
}
// 札 key を (x, y) へ動かす(画像の座標)。「位置も全部いっしょに」がオンなら、ほかの札も同じだけ動かす
// 立ち絵が画像のどこにあるか(四角)。立ち絵の描き方(introDrawPortrait)と同じ計算
function introPortraitRect(W, H, st) {
  if (!st.pImg) return null;
  const g = introPortraitGeom(W, H, st);
  return { x: g.cx - g.iw * g.s / 2, y: g.bottom - g.ih * g.s, w: g.iw * g.s, h: g.ih * g.s };
}
// 表情差分の札を、文字・パネル・立ち絵(絵のある所だけ)・ほかの札を避けて、空いている所に自動で並べる。
// 置けないときは、札を小さくして試す。それでも置けなければ、動かさずに知らせる
function introAutoPlaceFaces() {
  const st = introState;
  if (!st) return;
  try {
    if (!st.faces.length) { st.fileError = '先に、表情差分の画像を選んでください'; introRender(); return; }
    introRender();
    const L = INTRO_LAYOUTS[st.layout] || INTRO_LAYOUTS.v, W = L.w, H = L.h;
    const C = 10, GW = Math.ceil(W / C), GH = Math.ceil(H / C), MARGIN = 2;
    const base = new Uint8Array(GW * GH);
    const mark = (arr, x, y, w, h, m) => {
      const x0 = Math.max(0, Math.floor((x - m) / C)), y0 = Math.max(0, Math.floor((y - m) / C));
      const x1 = Math.min(GW - 1, Math.floor((x + w + m) / C)), y1 = Math.min(GH - 1, Math.floor((y + h + m) / C));
      for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) arr[gy * GW + gx] = 1;
    };
    (st.occ || []).forEach(r => mark(base, r.x, r.y, r.w, r.h, 6));
    // 立ち絵：絵のある所(透明でない所)だけを避ける。調べられなければ、立ち絵の四角ぜんぶを避ける
    const pr = introPortraitRect(W, H, st);
    if (pr) {
      let done = false;
      try {
        const cv = document.createElement('canvas'); cv.width = GW; cv.height = GH;
        const c = cv.getContext('2d'); c.scale(GW / W, GH / H);
        introDrawPortrait(c, W, H, Object.assign({}, st, { flip: st.flip }));
        const d = c.getImageData(0, 0, GW, GH).data;
        for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
          if (d[(gy * GW + gx) * 4 + 3] > 0) {
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
              const ax = gx + dx, ay = gy + dy;
              if (ax >= 0 && ay >= 0 && ax < GW && ay < GH) base[ay * GW + ax] = 1;
            }
          }
        }
        cv.width = 0; cv.height = 0; done = true;
      } catch (e) { done = false; }
      if (!done) mark(base, pr.x, pr.y, pr.w, pr.h, 10);
    }
    const n = Math.min(st.faces.length, INTRO_FACE_MAX);
    const sz0 = (st.faceRects && st.faceRects[0]) ? st.faceRects[0].sz : 120;
    const tryPlace = f => {
      const s = Math.max(40, Math.round(sz0 * f)), gw = Math.ceil(s / C) + 1;
      const occ = base.slice(), out = [];
      for (let i = 0; i < n; i++) {
        // 合計の表(その中の空きを、すぐ数えられるようにする)
        const sat = new Int32Array((GW + 1) * (GH + 1));
        for (let gy = 0; gy < GH; gy++) { let row = 0; for (let gx = 0; gx < GW; gx++) { row += occ[gy * GW + gx]; sat[(gy + 1) * (GW + 1) + gx + 1] = sat[gy * (GW + 1) + gx + 1] + row; } }
        const sum = (gx, gy) => sat[(gy + gw) * (GW + 1) + gx + gw] - sat[gy * (GW + 1) + gx + gw] - sat[(gy + gw) * (GW + 1) + gx] + sat[gy * (GW + 1) + gx];
        let best = null;
        for (let gy = MARGIN; gy + gw <= GH - MARGIN; gy++) for (let gx = MARGIN; gx + gw <= GW - MARGIN; gx++) {
          if (sum(gx, gy)) continue;
          const x = gx * C, y = gy * C;
          let score = Math.min(x, W - x - s) + Math.min(y, H - y - s);        // 画像の隅・端に近いほど良い
          if (out.length) { const p = out[out.length - 1]; score += 0.8 * Math.hypot(x - p.x, y - p.y); }   // 前の札の近くが良い
          if (!best || score < best.score) best = { score, x, y, gx, gy };
        }
        if (!best) return null;
        out.push({ x: best.x, y: best.y });
        mark(occ, best.x, best.y, s, s, 8);
      }
      return { s, out };
    };
    let res = null, used = 1;
    for (const f of [1, 0.85, 0.7, 0.6, 0.5]) {
      if (st.fscale * f < 0.5 - 1e-9 && f !== 1) break;
      res = tryPlace(f); if (res) { used = f; break; }
    }
    if (!res) { st.fileError = '空いている場所が足りません。札を小さくするか、立ち絵の大きさ・位置を変えてください'; introRender(); return; }
    introPushUndo();
    if (used !== 1) st.fscale = Math.max(0.5, Math.round(st.fscale * used * 20) / 20);
    st.faces.slice(0, n).forEach((f, i) => { f.pos = { x: res.out[i].x / W, y: res.out[i].y / H }; });
    st.fileError = '';
    introSyncControls(); introRender();
    introSetStatus(used !== 1 ? '空いている所に並べました（入りきるよう、札を小さくしました）' : '空いている所に並べました。気に入らなければ、「元に戻す」か、ドラッグで動かせます', false);
  } catch (e) {
    st.fileError = '自動で並べられませんでした。（' + (e && e.message ? e.message : e) + '）';
    try { introRender(); } catch (e2) { /* 表示できなくても、続けて使える */ }
  }
}
function introSetFacePos(key, x, y) {
  if (!introState) return;
  const L = INTRO_LAYOUTS[introState.layout] || INTRO_LAYOUTS.v;
  const rs = introState.faceRects || [];
  const r = rs.find(q => q.key === key);
  if (!r) return;
  const chk = document.getElementById('intro-fpall');
  let keys = introActiveKeys(!!(chk && chk.checked));
  if (!keys.includes(key)) keys = [key];
  const together = keys.length > 1;
  let nx = Math.max(0, Math.min(L.w - r.sz, x)), ny = Math.max(0, Math.min(L.h - r.sz, y));
  if (together) {
    // いっしょに動かすときは、いちばん端の札が画像の外に出ない範囲で動かす(札どうしの並びを崩さない)
    let dx = nx - r.x, dy = ny - r.y;
    let minDx = -Infinity, maxDx = Infinity, minDy = -Infinity, maxDy = Infinity;
    rs.filter(o => keys.includes(o.key)).forEach(o => { minDx = Math.max(minDx, -o.x); maxDx = Math.min(maxDx, L.w - o.sz - o.x); minDy = Math.max(minDy, -o.y); maxDy = Math.min(maxDy, L.h - o.sz - o.y); });
    dx = Math.max(minDx, Math.min(maxDx, dx)); dy = Math.max(minDy, Math.min(maxDy, dy));
    rs.filter(o => keys.includes(o.key)).forEach(o => { const f = introState.faces.find(q => q.key === o.key); if (f) f.pos = { x: (o.x + dx) / L.w, y: (o.y + dy) / L.h }; });
    return;
  }
  const f0 = introState.faces.find(q => q.key === key);
  if (f0) f0.pos = { x: nx / L.w, y: ny / L.h };
}
function introMoveSelFace(ax, v) {
  if (!introState) return;
  introUndoGesture();
  const L = INTRO_LAYOUTS[introState.layout] || INTRO_LAYOUTS.v;
  const r = (introState.faceRects || []).find(q => q.key === introState.sel);
  if (!r) return;
  introSetFacePos(r.key, ax === 'x' ? v / 100 * (L.w - r.sz) : r.x, ax === 'y' ? v / 100 * (L.h - r.sz) : r.y);
  introRenderSoon();
}
function introRemoveFace(key) {
  if (!introState) return;
  const i = introState.faces.findIndex(f => f.key === key);
  if (i < 0) return;
  introState.faces[i].canvas.width = 0; introState.faces[i].canvas.height = 0;
  introState.faces.splice(i, 1);
  introState.group = (introState.group || []).filter(k => k !== key);
  if (introState.sel === key) introState.sel = introState.group.length ? introState.group[introState.group.length - 1] : null;
  introState.fileError = '';
  introSyncControls(); introRender();
}

// 人体図：立ち絵が札に隠れないよう、札の幅と立ち絵の大きさを、順に小さくして、重ならない組み合わせを探す。
// 立ち絵は、絵のある所(透明でない所)だけで調べる。見つからなければ、重なりが一番少ないものにする
let introFitLast = null, introFitSettle = 0;
function introBodyFit(ctx, st, data, W, H) {
  // スライダーを動かしている間(st._quick)は、直前の結果を使い回して軽くする。手を止めたら、改めて正しく調べ直す
  if (st._quick && introFitLast && introFitLast.W === W && introFitLast.H === H && introFitLast.layout === st.layout) {
    try { clearTimeout(introFitSettle); introFitSettle = setTimeout(() => { try { if (introState) introRender(); } catch (e) { /* 描き直せなくても、直前の絵は残る */ } }, 300); } catch (e) { /* 調べ直しの予約ができなくても、直前の結果で描く */ }
    return { fit: introFitLast.fit, geom: introFitLast.geom };
  }
  try { clearTimeout(introFitSettle); } catch (e) { /* 予約を消せなくても、描き直すだけ */ }
  st._fit = 1; st._geom = null;
  const res = { fit: 1, geom: null };
  try {
    res.geom = introBodyGeom(ctx, st, data, W, H);
    if (!st.pImg || st.bFit === false || !st.show.parts || !res.geom.ncards.length) return res;
    const C = 8, GW = Math.ceil(W / C), GH = Math.ceil(H / C);
    const cv = document.createElement('canvas'); cv.width = GW; cv.height = GH;
    const c = cv.getContext('2d'); c.scale(GW / W, GH / H);
    const cands = [];
    [1, 0.92, 0.84, 0.76, 0.68, 0.6, 0.52].forEach(f => [380, 340, 300, 260, 230].forEach(w => cands.push([f, w])));
    // 札の文字が切れないよう、札を狭くするより、立ち絵を小さくするほうを先に試す(重ならない組み合わせのうち、ずれが一番少ないもの)
    const pen = (f, w) => (1 - f) * 100 + (380 - w) * 0.6;
    cands.sort((p, q) => pen(p[0], p[1]) - pen(q[0], q[1]));
    let best = null;
    for (const [f, w] of cands) {
      const widths = { head: w, body: w, arm: w, leg: w };
      const g = w === 380 ? res.geom : introBodyGeom(ctx, st, data, W, H, widths);
      c.clearRect(0, 0, W, H);
      introDrawPortrait(c, W, H, Object.assign({}, st, { _fit: f }));
      const d = c.getImageData(0, 0, GW, GH).data;
      let hit = 0;
      g.ncards.forEach(r => {
        const x0 = Math.max(0, Math.floor((r.x - 6) / C)), x1 = Math.min(GW - 1, Math.floor((r.x + r.w + 6) / C));
        const y0 = Math.max(0, Math.floor((r.y - 6) / C)), y1 = Math.min(GH - 1, Math.floor((r.y + r.h + 6) / C));
        for (let gy = y0; gy <= y1; gy++) for (let gx = x0; gx <= x1; gx++) if (d[(gy * GW + gx) * 4 + 3] > 0) hit++;
      });
      // 札の幅を狭くするより、立ち絵を小さくするほうを、少しだけ嫌う(札は読めなくなるため)
      const cost = hit * 1000 + pen(f, w);
      if (!best || cost < best.cost) best = { cost, f, g };
      if (hit === 0) break;
    }
    cv.width = 0; cv.height = 0;
    if (best) { res.fit = best.f; res.geom = best.g; }
  } catch (e) { res.fit = 1; res.geom = null; }
  introFitLast = res.geom ? { W, H, layout: st.layout, fit: res.fit, geom: res.geom } : null;
  return res;
}

// 文字の入力は、短い別の画面で行う(長い画面・大きなプレビューの下にある入力欄は、キーボードに隠れて見えなくなるため)
function introEditText(title, value, max, multiline, onDone) {
  if (document.getElementById('intro-edit-ov')) return;
  const pov = document.createElement('div');
  pov.id = 'intro-edit-ov';
  pov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:10003;padding:12px 16px;overflow-y:auto;';
  const field = multiline
    ? `<textarea id="intro-edit-f" rows="5" maxlength="${max}" style="width:100%;box-sizing:border-box;font-size:16px;"></textarea>`
    : `<input type="text" id="intro-edit-f" maxlength="${max}" style="width:100%;box-sizing:border-box;font-size:16px;">`;
  pov.innerHTML = `<div style="max-width:420px;margin:0 auto;background:#18181c;border:1.5px solid #8b0000;border-radius:10px;padding:12px;color:#eee;">
    <div style="color:#f0a0a0;font-weight:bold;margin-bottom:6px;">${escapeHtml(title)}</div>
    ${field}
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;gap:8px;">
      <span id="intro-edit-n" style="font-size:.76rem;color:#aaa;"></span>
      <span><button type="button" class="sec" id="intro-edit-cancel" style="white-space:nowrap;">やめる</button>
      <button type="button" id="intro-edit-ok" style="white-space:nowrap;min-width:5em;">決定</button></span>
    </div></div>`;
  document.body.appendChild(pov);
  try { lockOverlayForKeyboard(pov); } catch (e) { /* 画面の固定ができなくても、入力はできる */ }
  const f = pov.querySelector('#intro-edit-f'), n = pov.querySelector('#intro-edit-n');
  f.value = String(value || '');
  const cnt = () => { n.textContent = `${f.value.length}/${max}字`; };
  cnt(); f.addEventListener('input', cnt);
  const close = () => { pov.remove(); };
  pov._close = close;
  pov.querySelector('#intro-edit-cancel').onclick = close;
  pov.querySelector('#intro-edit-ok').onclick = () => {
    try { onDone(f.value.slice(0, max)); } catch (e) { /* 反映できなくても、画面は閉じる */ }
    close();
  };
  setTimeout(() => { try { f.focus(); f.setSelectionRange(f.value.length, f.value.length); } catch (e) { /* フォーカスできなくても入力はできる */ } }, 50);
}
// 文字・セリフの入力欄を、いまの状態から作り直す
function introTxtRefresh() {
  const box = document.getElementById('intro-txt-list');
  if (!box || !introState) return;
  const list = introState.txts || (introState.txts = []);
  const sel = (o, k, opts) => `<select data-k="${k}">${opts.map(([v, n]) => `<option value="${v}"${o[k] === v ? ' selected' : ''}>${n}</option>`).join('')}</select>`;
  box.innerHTML = list.map((o, i) => `<div class="intro-txt-row" data-i="${i}" style="border:1px solid #444;border-radius:6px;padding:6px;margin-top:6px;">
    <textarea data-k="t" rows="2" readonly placeholder="ここを押して、セリフや文字を入れる" style="width:100%;box-sizing:border-box;cursor:pointer;">${escapeHtml(o.t)}</textarea>
    <div>左右 <input type="range" data-k="x" min="0" max="100" value="${Math.round(o.x * 100)}" style="vertical-align:middle;width:60%;"></div>
    <div>上下 <input type="range" data-k="y" min="0" max="100" value="${Math.round(o.y * 100)}" style="vertical-align:middle;width:60%;"></div>
    <div>大きさ <input type="range" data-k="size" min="16" max="140" value="${o.size}" style="vertical-align:middle;width:55%;"></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:4px;">
      ${sel(o, 'style', [['bubble', '吹き出し'], ['box', '帯'], ['plain', '文字だけ']])}
      ${sel(o, 'color', [['white', '白'], ['bone', '骨色'], ['red', '赤'], ['black', '黒']])}
      <label><input type="checkbox" data-k="vert"${o.vert ? ' checked' : ''}> たて書き</label>
      <button type="button" class="sec intro-txt-del">消す</button>
    </div></div>`).join('');
  const add = document.getElementById('intro-txt-add');
  if (add) add.disabled = list.length >= INTRO_TXT_MAX;
}
function introTxtWire(ov) {
  const box = ov.querySelector('#intro-txt-list'), add = ov.querySelector('#intro-txt-add');
  if (!box || !add) return;
  add.addEventListener('click', () => {
    if (!introState) return;
    if (!introState.txts) introState.txts = [];
    if (introState.txts.length >= INTRO_TXT_MAX) { introSetStatus(`文字は最大${INTRO_TXT_MAX}つまでです`, true); return; }
    introState.txts.push(introTxtNew()); introTxtRefresh(); introSaveCharSettings(); introRenderSoon();
    const ta = box.querySelector('.intro-txt-row:last-child textarea'); if (ta) ta.focus();
  });
  const upd = e => {
    const row = e.target.closest('.intro-txt-row'); if (!row || !introState) return;
    const o = introState.txts[Number(row.dataset.i)], k = e.target.dataset.k; if (!o || !k) return;
    if (k === 't') o.t = e.target.value.slice(0, 200);
    else if (k === 'x' || k === 'y') o[k] = Number(e.target.value) / 100;
    else if (k === 'size') o.size = Number(e.target.value);
    else if (k === 'vert') o.vert = !!e.target.checked;
    else o[k] = e.target.value;
    introSaveCharSettings(); introRenderSoon();
  };
  box.addEventListener('input', upd); box.addEventListener('change', upd);
  box.addEventListener('click', e => {
    if (!(e.target.tagName === 'TEXTAREA' && e.target.dataset.k === 't')) return;
    const row = e.target.closest('.intro-txt-row'); if (!row || !introState) return;
    const st = introState, o = st.txts[Number(row.dataset.i)], ta = e.target; if (!o) return;
    introEditText('文字・セリフ', o.t, 200, true, v => { if (introState !== st) return; o.t = v; ta.value = v; introSaveCharSettings(); introRenderSoon(); });
  });
  box.addEventListener('click', e => {
    if (!e.target.classList.contains('intro-txt-del')) return;
    const row = e.target.closest('.intro-txt-row'); if (!row || !introState) return;
    introState.txts.splice(Number(row.dataset.i), 1); introTxtRefresh(); introSaveCharSettings(); introRenderSoon();
  });
}
// 画像に、自由に入れる文字・セリフ(最大6つ)。形：吹き出し／帯／文字だけ。位置は、中心を画像の割合で指す
const INTRO_TXT_MAX = 6;
const INTRO_TXT_COLORS = { white: '#ffffff', bone: '#eadfcf', red: '#d23a3a', black: '#111111' };
function introTxtNew() { return { t: '', x: 0.5, y: 0.5, size: 48, color: 'white', style: 'bubble', vert: false }; }
function introTxtClean(list) {
  const num = (v, lo, hi, d) => (typeof v === 'number' && isFinite(v)) ? Math.max(lo, Math.min(hi, v)) : d;
  if (!Array.isArray(list)) return [];
  return list.slice(0, INTRO_TXT_MAX).filter(o => o && typeof o === 'object').map(o => ({
    t: typeof o.t === 'string' ? o.t.slice(0, 200) : '', x: num(o.x, 0, 1, 0.5), y: num(o.y, 0, 1, 0.5), size: num(o.size, 16, 140, 48),
    color: INTRO_TXT_COLORS[o.color] ? o.color : 'white', style: ['bubble', 'box', 'plain'].includes(o.style) ? o.style : 'bubble', vert: o.vert === true
  }));
}
function introDrawTexts(ctx, W, H, st) {
  const F = INTRO_FONT;
  (st.txts || []).forEach(o => {
    try {
      if (!o || !String(o.t || '').trim()) return;
      const size = o.size, font = `bold ${size}px ${F}`;
      let lines, bw, bh, lh = Math.round(size * 1.35);
      const padX = o.style === 'plain' ? 0 : size * 0.6, padY = o.style === 'plain' ? 0 : size * 0.45;
      let cols = null;
      if (o.vert) {
        // たて書き：改行ごとに1列。右から左へ。1列は、画像の高さの8割まで
        const maxLen = Math.max(1, Math.floor(H * 0.8 / size));
        cols = [];
        String(o.t).split('\n').forEach(par => { const a = Array.from(par); if (!a.length) cols.push([]); for (let i = 0; i < a.length; i += maxLen) cols.push(a.slice(i, i + maxLen)); });
        cols = cols.slice(0, 12);
        bw = cols.length * size * 1.25 + padX * 2; bh = Math.max(1, ...cols.map(c => c.length)) * size + padY * 2;
      } else {
        lines = introWrap(ctx, o.t, W * 0.8 - padX * 2, font).slice(0, 12);
        ctx.font = font;
        bw = Math.max(...lines.map(l => ctx.measureText(l).width)) + padX * 2; bh = lines.length * lh + padY * 2 - (lh - size) * 0.6;
      }
      const x = Math.max(bw / 2, Math.min(W - bw / 2, o.x * W)), y = Math.max(bh / 2, Math.min(H - bh / 2, o.y * H));
      const bx = x - bw / 2, by = y - bh / 2;
      ctx.save();
      const dark = o.color === 'black';
      if (o.style === 'bubble') {
        ctx.fillStyle = 'rgba(255,255,255,.94)'; ctx.strokeStyle = '#222'; ctx.lineWidth = 3;
        introRoundRect(ctx, bx, by, bw, bh, Math.min(28, size * 0.6)); ctx.fill(); ctx.stroke();
      } else if (o.style === 'box') {
        ctx.fillStyle = 'rgba(20,10,12,.82)'; ctx.strokeStyle = '#8b1a1a'; ctx.lineWidth = 3;
        introRoundRect(ctx, bx, by, bw, bh, 6); ctx.fill(); ctx.stroke();
      }
      const tc = o.style === 'bubble' ? (o.color === 'white' ? '#111' : INTRO_TXT_COLORS[o.color]) : INTRO_TXT_COLORS[o.color];
      ctx.font = font; ctx.fillStyle = tc; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
      if (o.style === 'plain') { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(4, size * 0.16); ctx.strokeStyle = dark ? 'rgba(255,255,255,.9)' : 'rgba(0,0,0,.85)'; }
      const put = (ch, tx, ty) => { if (o.style === 'plain') ctx.strokeText(ch, tx, ty); ctx.fillText(ch, tx, ty); };
      if (cols) {
        ctx.textAlign = 'center';
        cols.forEach((c, ci) => { const cx = bx + bw - padX - size * 0.625 - ci * size * 1.25; c.forEach((ch, i) => put(ch, cx, by + padY + size * 0.85 + i * size)); });
      } else {
        lines.forEach((l, i) => put(l, bx + padX, by + padY + size * 0.95 + i * lh));
      }
      ctx.restore();
      if (st.occ) st.occ.push({ x: bx, y: by, w: bw, h: bh });
    } catch (e) { /* この文字だけ描けなかった。ほかは描く */ }
  });
}
// 紹介画像を描く(本体のあとに、文字・セリフを重ねる)
function introDraw(cv, st, data) {
  const r = introDrawMain(cv, st, data);
  const K = (st._k === 2) ? 2 : 1;
  try { introDrawTexts(cv.getContext('2d'), Math.round(cv.width / K), Math.round(cv.height / K), st); } catch (e) { /* 文字が描けなくても、画像は出す */ }
  return r;
}
// 紹介画像の本体を cv に描く。入りきらない項目があれば、overflow: true を返す
function introDrawMain(cv, st, data) {
  const L = INTRO_LAYOUTS[st.layout] || INTRO_LAYOUTS.v;
  const W = L.w, H = L.h;
  // 保存・ZIP・大きく確認のときは、2倍の大きさで描く(st._k)。座標は、いつもの大きさ(W×H)のまま描ける
  const K = (st._k === 2) ? 2 : 1;
  cv.width = W * K; cv.height = H * K;
  const ctx = cv.getContext('2d');
  if (K !== 1) ctx.scale(K, K);
  ctx.textBaseline = 'alphabetic';
  st.occ = [{ x: W - 260, y: H - 34, w: 260, h: 34 }];     // 札を自動で置くときに避ける場所(文字・パネルなど)。描くたびに作り直す
  if (st.layout !== 'h') { try { st.occ.push({ x: 0, y: 0, w: W, h: 34 + introTitleBlock(ctx, st, data, W - 112, 1).h + 14 }); } catch (e) { st.occ.push({ x: 0, y: 0, w: W, h: 230 }); } }
  introDrawBackground(ctx, W, H, st);
  st._fit = 1; st._geom = null;
  if (st.layout === 'b') { const bf = introBodyFit(ctx, st, data, W, H); st._fit = bf.fit; st._geom = bf.geom; }
  // 情報パネルの大きさ・位置を先に決める(立ち絵を自動で合わせるのに使う)
  let PL = null;
  if (st.layout !== 'b') {
    const vertical = st.layout === 'v';
    const PAD = vertical ? 34 : 36;
    let pw, px, maxH;
    if (vertical) { pw = W - 80; px = 40; maxH = 740; } else { pw = 740; px = W - 40 - pw; maxH = H - 80; }
    const iw = pw - PAD * 2;
    // 中身の大きさを、入りきるまで縮めて決める
    let fs = 1, built = null;
    for (; fs >= 0.549; fs -= 0.05) {
      built = introBuildContent(ctx, data, st, iw, fs, !vertical);
      if (built.h + PAD * 2 <= maxH) break;
    }
    const overflow = built.h + PAD * 2 > maxH;
    const ph = Math.min(maxH, Math.round(built.h + PAD * 2));
    const py = vertical ? H - 40 - ph : Math.round((H - ph) / 2);
    PL = { vertical, PAD, pw, px, iw, fs, built, overflow, ph, py };
    st._pz = { top: vertical ? (st.occ[1] ? st.occ[1].h : 230) : 24, panelTop: py - 14, panelX: px };
  }
  introDrawBackBackdrop(ctx, W, H, st);
  introDrawPortrait(ctx, W, H, st);
  if (st.layout !== 'v') introDrawFaces(ctx, W, H, st);
  if (st.layout === 'b') return introDrawBodyLayout(ctx, st, data, W, H);
  const { vertical, PAD, pw, px, iw, fs, built, overflow, ph, py } = PL;
  // 名前と、ポジション・クラス(縦長は、画像の上に直接書く)
  if (vertical) introDrawHeader(ctx, W, st, data);
  st.occ.push({ x: px, y: py, w: pw, h: ph });
  ctx.save();
  introRoundRect(ctx, px, py, pw, ph, 4);
  ctx.fillStyle = 'rgba(16,10,10,.88)'; ctx.fill();
  ctx.strokeStyle = '#8b1a1a'; ctx.lineWidth = 3; ctx.stroke();
  introRoundRect(ctx, px, py, pw, ph, 4); ctx.clip();
  introDrawOps(ctx, built.ops, px + PAD, py + PAD);
  ctx.restore();
  if (vertical) introDrawFaces(ctx, W, H, st, py - 14);
  ctx.save();
  ctx.font = `16px ${INTRO_FONT}`; ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.textAlign = 'right';
  ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 4;
  ctx.fillText('ドール設計図館', W - 20, H - 14);
  ctx.restore();
  return { overflow };
}

// ---------- 設定の画面 ----------
function introSetStatus(msg, bad) {
  const el = document.getElementById('intro-status');
  if (!el) return;
  el.textContent = msg || '';
  el.style.color = bad ? '#ff9a9a' : '#c9b8a0';
  el.style.display = msg ? '' : 'none';
}
function introRender() {
  const cv = document.getElementById('intro-canvas');
  if (!cv || !introState) return;
  try {
    // スライダーやドラッグで続けて描き直すとき(introRenderSoon)は、直前に集めたシートの内容を使い回して、計算を減らす。それ以外の描き直しと、保存のときは、集め直す
    const reuse = introState._useCache && introState._dc;
    introState._useCache = false;
    if (!reuse) introState._dc = introGatherData();
    introState._quick = !!reuse;
    let r;
    try { r = introDraw(cv, introState, introState._dc); } finally { introState._quick = false; }
    introSaveFaceSettingsSoon();
    if (!window._introDrag) introSyncFaceSliders();
    if (introState.fileError) introSetStatus(introState.fileError, true);
    else if (r.overflow) introSetStatus('項目が多いため、一部が入りきりません。「載せる項目」を減らしてください', true);
    else introSetStatus('', false);
  } catch (e) {
    introSetStatus('プレビューを作れませんでした。（' + (e && e.message ? e.message : e) + '）', true);
  }
}
function introRenderSoon() {
  if (introState) introState._useCache = true;
  if (introRenderQueued) return;
  introRenderQueued = true;
  requestAnimationFrame(() => { introRenderQueued = false; introRender(); });
}
function introCloseDialog() {
  const big = document.getElementById('intro-bigov'); if (big) big.remove();
  const ov = document.getElementById('intro-overlay');
  if (ov) ov.remove();
  if (introState && introState.faces) introState.faces.forEach(f => { f.canvas.width = 0; f.canvas.height = 0; });
  introState = null;
}

function openIntroImage() {
  if (document.getElementById('intro-overlay')) return;
  const prefs = introLoadPrefs();
  introState = { layout: prefs.layout, bg: prefs.bg, dim: prefs.dim, show: prefs.show, isize: prefs.isize, ibg: prefs.ibg, ibgc: prefs.ibgc, hq: prefs.hq, showTitle: prefs.showTitle, plName: prefs.plName, plId: prefs.plId, bgImg: null, pImg: null, ps: 1, px: 0, py: 0, pAuto: true, bFit: true, txts: [], selfIntro: '', bk: { on: false, auto: true, a: 0.18, s: 1.6, x: 0, y: 0 }, flip: false, fileError: '', anchors: introDefaultAnchors(), scenario: '', faces: [], sel: null, group: [], hilite: true, undo: [], gesture: false, seq: 0, showCap: false, fscale: 1, faceRects: [] };
  const saved = (typeof currentImageList === 'function') ? currentImageList() : [];
  const ov = document.createElement('div');
  ov.id = 'intro-overlay';
  ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:10001;overflow-y:auto;';
  const lab = 'display:block;margin:3px 0;';
  const h = 'font-size:.8rem;color:#aaa;margin:12px 0 4px;';
  const sw = INTRO_BGS.map(b => `<button type="button" class="intro-sw" data-bg="${b.id}" title="${b.name}" style="width:46px;height:46px;border-radius:8px;border:2px solid #555;background:linear-gradient(${b.stops[0]},${b.stops[1]});color:#fff;font-size:.62rem;padding:0;cursor:pointer;text-shadow:0 0 3px #000;">${b.name}</button>`).join('');
  const thBtn = (key, title, url) => `<button type="button" class="intro-th" data-key="${key}" title="${title}" style="width:54px;height:54px;border-radius:8px;border:2px solid #555;padding:0;background:#000 center top/cover no-repeat url('${url}');cursor:pointer;"></button>`;
  const th = saved.map((src, i) => thBtn('u' + i, '保存してある画像' + (i + 1), src)).join('');
  const smp = introSamplesUsable() ? INTRO_SAMPLES.map((m, i) => thBtn('s' + i, '見本：' + m.name, 'samples/' + m.file + '_s.webp')).join('') : '';
  const fBtn = (key, title, url) => thBtn(key, title, url).replace('class="intro-th"', 'class="intro-fc"');
  const thf = saved.map((src, i) => fBtn('fu' + i, '保存してある画像' + (i + 1), src)).join('');
  const smpf = introSamplesUsable() ? INTRO_SAMPLES.map((m, i) => fBtn('fs' + i, '見本：' + m.name, 'samples/' + m.file + '_s.webp')).join('') : '';
  ov.innerHTML = `<div style="max-width:560px;margin:0 auto;background:#18181c;border:1.5px solid #8b0000;border-radius:10px;color:#eee;min-height:100%;box-sizing:border-box;">
    <div style="position:sticky;top:0;z-index:2;background:#18181c;padding:10px 12px 6px;border-radius:10px 10px 0 0;">
      <div style="color:#f0a0a0;font-weight:bold;margin-bottom:6px;display:flex;align-items:center;gap:8px;">🌟 紹介画像 <button type="button" class="sec" id="intro-undo-top" disabled title="ひとつ前に戻す" style="margin-left:auto;padding:3px 8px;font-size:.8rem;">↶ 戻す</button><button type="button" class="sec" id="intro-big" style="padding:3px 8px;font-size:.8rem;">🔍 拡大</button><button type="button" id="intro-save-top" style="padding:3px 10px;font-size:.8rem;">💾 保存</button></div>
      <canvas id="intro-canvas" width="1080" height="1350" style="max-width:100%;max-height:40vh;display:block;margin:0 auto;border:1px solid #444;border-radius:6px;background:#000;"></canvas>
      <div style="font-size:.68rem;color:#999;text-align:center;margin-top:3px;">プレビューをタップすると、大きく確認できます</div>
      <div id="intro-status" style="display:none;font-size:.78rem;margin-top:6px;line-height:1.5;"></div>
      <div id="intro-tabs" role="tablist" style="display:none;gap:4px;margin-top:6px;flex-wrap:wrap;"></div>
    </div>
    <div style="padding:0 12px 14px;">
      <div style="${h}">型</div>
      ${Object.keys(INTRO_LAYOUTS).map(k => `<label style="${lab}"><input type="radio" name="intro-layout" value="${k}" ${k === introState.layout ? 'checked' : ''}> ${INTRO_LAYOUTS[k].label}</label>`).join('')}
      <div style="${h}">テンプレ（型・背景の見本・載せる項目を、名前を付けて保存）</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
        <select id="intro-tpl" aria-label="テンプレ" style="max-width:100%;"></select>
        <button type="button" class="sec" id="intro-tpl-use" style="white-space:nowrap;">使う</button>
        <button type="button" class="sec" id="intro-tpl-save" style="white-space:nowrap;">今の設定を保存</button>
        <button type="button" class="sec" id="intro-tpl-del" style="white-space:nowrap;">消す</button>
        <button type="button" class="sec" id="intro-tpl-undo" style="white-space:nowrap;">↶ 使う前に戻す</button>
      </div>
      <label style="${lab}margin-top:10px;"><input type="checkbox" id="intro-title" ${introState.showTitle !== false ? 'checked' : ''}> いちばん上に、ゲームのタイトル「永い後日談のネクロニカ」を入れる</label>
      <div style="${h}">PLの名前・ID（空なら載せません）</div>
      <input type="text" id="intro-plname" maxlength="20" readonly placeholder="ここを押して、PLの名前を入れる（20字まで）" style="width:100%;box-sizing:border-box;cursor:pointer;">
      <input type="text" id="intro-plid" maxlength="30" readonly placeholder="ここを押して、PLのIDを入れる（例：@xxxx。30字まで）" style="width:100%;box-sizing:border-box;cursor:pointer;margin-top:4px;">
      <div style="${h}">シナリオ名（空なら載せません）</div>
      <input type="text" id="intro-scenario" maxlength="40" readonly placeholder="ここを押して、シナリオ名を入れる（例：深潮のハロウポート）" style="width:100%;box-sizing:border-box;cursor:pointer;">
      <div style="${h}">自己紹介（空なら載せません。300字まで。パネルの下に出ます）</div>
      <textarea id="intro-self" rows="3" readonly placeholder="ここを押して、自己紹介を入れる（例：深潮の港で目を覚ました人形。口数は少ないが、仲間のことをよく見ている。）" style="width:100%;box-sizing:border-box;cursor:pointer;"></textarea>
      <div style="${h}">背景</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">${sw}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px;">
        <button type="button" class="sec" id="intro-bg-file">自分の画像を選ぶ</button>
        <button type="button" class="sec" id="intro-bg-clear" style="display:none;">見本に戻す</button>
        <input type="file" id="intro-bg-input" accept="image/*" style="display:none;">
      </div>
      <div id="intro-dim-row" style="display:none;margin-top:6px;font-size:.82rem;">背景の暗さ <input type="range" id="intro-dim" min="0" max="70" step="5" value="${Math.round(introState.dim * 100)}" style="vertical-align:middle;width:55%;"> <span id="intro-dim-v"></span></div>
      <div style="${h}">立ち絵</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">${th}
        <button type="button" class="sec" id="intro-p-file">ファイルを選ぶ</button>
        <button type="button" class="sec" id="intro-p-none">なし</button>
        <input type="file" id="intro-p-input" accept="image/*" style="display:none;">
      </div>
      ${smp ? `<div style="font-size:.78rem;color:#aaa;margin:8px 0 4px;">見本の立ち絵</div><div style="display:flex;gap:6px;flex-wrap:wrap;">${smp}</div>` : ''}
      <div style="font-size:.72rem;color:#888;margin-top:4px;line-height:1.5;">保存してある画像は小さめなので、くっきり出したいときは「ファイルを選ぶ」から元の画像を選んでください(選んだ画像はこの画面だけで使い、保存はされません)。</div>
      <div id="intro-pos" style="margin-top:8px;font-size:.82rem;">
        <div>大きさ <input type="range" id="intro-ps" min="50" max="200" step="5" value="100" style="vertical-align:middle;width:60%;"> <span id="intro-ps-v">100%</span></div>
        <div>左右 <input type="range" id="intro-px" min="-50" max="50" step="1" value="0" style="vertical-align:middle;width:60%;"></div>
        <div>上下 <input type="range" id="intro-py" min="-50" max="50" step="1" value="0" style="vertical-align:middle;width:60%;"></div>
        <label style="${lab}"><input type="checkbox" id="intro-flip"> 左右を反転する</label>
        <button type="button" class="sec" id="intro-pos-reset">位置をもどす</button>
        <label id="intro-pauto-box" style="${lab}"><input type="checkbox" id="intro-pauto" checked> 縦長・横長：立ち絵の大きさと位置を、自動で合わせる（下のスライダーで、さらに動かせます）</label>
        <label id="intro-bfit-box" style="${lab}display:none;"><input type="checkbox" id="intro-bfit" checked> 人体図：札に重ならないよう、立ち絵と札の大きさを自動で合わせる</label>
        <details id="intro-txt-box" style="margin-top:8px;"><summary style="cursor:pointer;color:#9fd8ff;">文字・セリフを入れる（最大6つ）</summary>
          <div id="intro-txt-list"></div>
          <button type="button" class="sec" id="intro-txt-add" style="margin-top:6px;">＋ 文字を足す</button>
        </details>
        <details id="intro-bk-box" style="margin-top:8px;"><summary style="cursor:pointer;color:#9fd8ff;">後ろに、薄く大きな立ち絵を置く（飾り）</summary>
          <label style="${lab}"><input type="checkbox" id="intro-bk-on"> 後ろに置く</label>
          <label style="${lab}"><input type="checkbox" id="intro-bk-auto" checked> 大きさと位置を、自動で合わせる</label>
          <div>濃さ <input type="range" id="intro-bk-a" min="5" max="60" step="1" value="18" style="vertical-align:middle;width:60%;"></div>
          <div id="intro-bk-manual" style="display:none;">
          <div>大きさ <input type="range" id="intro-bk-s" min="100" max="400" step="5" value="160" style="vertical-align:middle;width:60%;"></div>
          <div>左右 <input type="range" id="intro-bk-x" min="-100" max="100" step="1" value="0" style="vertical-align:middle;width:60%;"></div>
          <div>上下 <input type="range" id="intro-bk-y" min="-100" max="100" step="1" value="0" style="vertical-align:middle;width:60%;"></div>
          </div>
        </details>
      </div>
      <details id="intro-anchor-box" style="display:none;margin-top:8px;font-size:.82rem;"><summary style="cursor:pointer;color:#9fd8ff;">人体図の線の先を動かす（立ち絵に合わせる）</summary>
        ${[['head', '頭'], ['arm', '腕'], ['body', '胴'], ['leg', '脚']].map(([k, n]) => `<div style="margin-top:6px;"><b style="color:#9fd8ff;">${n}</b> 左右 <input type="range" class="intro-anc" data-k="${k}" data-ax="x" min="0" max="100" step="1" value="${Math.round(introState.anchors[k].x * 100)}" style="vertical-align:middle;width:30%;"> 上下 <input type="range" class="intro-anc" data-k="${k}" data-ax="y" min="0" max="100" step="1" value="${Math.round(introState.anchors[k].y * 100)}" style="vertical-align:middle;width:30%;"></div>`).join('')}
        <button type="button" class="sec" id="intro-anc-reset" style="margin-top:8px;">線の先をもどす</button>
      </details>
      <details id="intro-fsec" style="margin-top:12px;"><summary style="cursor:pointer;color:#ffd54a;font-size:.9rem;padding:4px 0;">表情差分（顔だけ切り出して、小さく並べます。最大${INTRO_FACE_MAX}枚）　▼開く</summary>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">${thf}
        <span id="intro-f-files" style="display:contents;"></span>
        <button type="button" class="sec" id="intro-f-file">ファイルを選ぶ</button>
        <button type="button" class="sec" id="intro-f-none">全部外す</button>
        <input type="file" id="intro-f-input" accept="image/*" multiple style="display:none;">
      </div>
      ${smpf ? `<div style="font-size:.78rem;color:#aaa;margin:8px 0 4px;">見本の立ち絵</div><div style="display:flex;gap:6px;flex-wrap:wrap;">${smpf}</div>` : ''}
      <div style="margin-top:8px;font-size:.82rem;">
        <label style="display:block;margin:3px 0;"><input type="checkbox" id="intro-fmulti"> いくつか選んで、まとめて動かす（オンにして、動かしたい札を何枚かタップ）</label>
        <button type="button" class="sec" id="intro-f-selall" style="margin-right:6px;">全部選ぶ</button>
        <button type="button" class="sec" id="intro-f-selone">1枚だけにもどす</button>
      </div>
      <div id="intro-fpos" style="margin-top:8px;font-size:.82rem;">
        <div>差分の札の大きさ <input type="range" id="intro-fs" min="50" max="200" step="5" value="100" style="vertical-align:middle;width:45%;"> <span id="intro-fs-v">100%</span></div>
        <div style="margin:6px 0;"><button type="button" class="sec" id="intro-f-auto">🧩 空いている所に、自動で並べる</button></div>
        <div style="font-size:.74rem;color:#aaa;margin:4px 0;">下の画像をタップして札を選ぶと(黄色い枠)、プレビューでドラッグするか、下のスライダーで動かせます。</div>
        <div id="intro-fsel" style="display:none;border:1px solid #555;border-radius:8px;padding:6px 8px;margin:6px 0;">
          <div style="font-size:.78rem;color:#ffd54a;">選んでいる札：<span id="intro-fsel-name"></span></div>
          <canvas id="intro-fprev" width="240" height="240" style="display:block;width:min(240px,60vw);height:auto;margin:6px auto;border:1px solid #666;border-radius:4px;background:#000;"></canvas>
        <div style="font-size:.78rem;color:#ffd54a;margin-top:4px;">顔の切り出し（上の拡大を見ながら）</div>
        <label style="display:block;margin:3px 0;font-size:.82rem;"><input type="checkbox" id="intro-fall" checked> 全部の札を、いっしょに調整する（外すと、黄色い枠で選んだ札だけ動きます）</label>
        <div>顔の大きさ <input type="range" id="intro-fz" min="100" max="600" step="5" value="160" style="vertical-align:middle;width:55%;"> <span id="intro-fz-v">160%</span></div>
        <div>左右 <input type="range" id="intro-fx" min="0" max="100" step="1" value="50" style="vertical-align:middle;width:60%;"></div>
        <div>上下 <input type="range" id="intro-fy" min="0" max="100" step="1" value="20" style="vertical-align:middle;width:60%;"></div>
        <button type="button" class="sec" id="intro-f-same" style="margin:4px 0;">この切り出しを、全部の札にそろえる</button>
          <div style="font-size:.78rem;color:#ffd54a;margin-top:8px;">札を置く場所</div>
          <label style="display:block;margin:3px 0;font-size:.82rem;"><input type="checkbox" id="intro-fpall"> 札の位置も、全部いっしょに動かす</label>
          <div>左右 <input type="range" id="intro-fpx" min="0" max="100" step="1" value="50" style="vertical-align:middle;width:60%;"></div>
          <div>上下 <input type="range" id="intro-fpy" min="0" max="100" step="1" value="50" style="vertical-align:middle;width:60%;"></div>
          <div style="font-size:.78rem;color:#ffd54a;margin-top:8px;">札の名前（札の下に載せるとき）と、並び順</div>
          <input type="text" id="intro-fcap" maxlength="12" readonly placeholder="ここを押して、名前を入れる（例：笑顔）" style="width:60%;box-sizing:border-box;">
          <div style="margin-top:6px;"><button type="button" class="sec" id="intro-f-left">← 前へ</button> <button type="button" class="sec" id="intro-f-right">後ろへ →</button></div>
          <button type="button" class="sec" id="intro-f-del" style="margin-top:8px;">この札を外す</button>
        </div>
        <label style="display:block;margin:6px 0 3px;"><input type="checkbox" id="intro-fcapon"> 札の下に、名前を載せる</label>
        <button type="button" class="sec" id="intro-f-undo" disabled style="margin-right:6px;">↶ 元に戻す</button>
        <button type="button" class="sec" id="intro-f-reset">札の位置をもどす</button>
        <div style="margin-top:10px;font-size:.8rem;color:#aaa;">顔のアイコンだけ保存</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:4px;">
          <select id="intro-f-isize" aria-label="アイコンの大きさ"><option value="240">240px</option><option value="360">360px</option><option value="480">480px</option><option value="720">720px</option></select>
          <select id="intro-f-ibg" aria-label="アイコンの背景"><option value="none">背景は透過</option><option value="color">背景に色を付ける</option></select>
          <input type="color" id="intro-f-ibgc" aria-label="背景の色" style="width:38px;height:30px;padding:0;">
        </div>
        <div style="margin-top:6px;"><button type="button" class="sec" id="intro-f-same2" style="margin-right:6px;">顔の切り出しを、全部そろえる</button><button type="button" class="sec" id="intro-f-icons">顔のアイコンだけ保存（ココフォリア用）</button></div>
        <div id="intro-f-iconmsg" style="display:none;font-size:.78rem;margin-top:4px;line-height:1.5;"></div>
      </div>
      </details>
      <div style="${h}">載せる項目（名前とクラスは、いつも載ります）</div>
      ${INTRO_SHOW_ITEMS.map(([k, n]) => `<label style="${lab}"><input type="checkbox" class="intro-show" data-k="${k}" ${introState.show[k] ? 'checked' : ''}> ${n}</label>`).join('')}
      <label style="${lab}margin-top:12px;display:none;"><input type="checkbox" id="intro-hq" ${introState.hq === true ? 'checked' : ''}> 高画質で保存（2倍の大きさ。ファイルは大きくなります）</label>
      <div style="display:flex;gap:8px;margin-top:8px;justify-content:flex-end;">
        <button type="button" class="sec" id="intro-bigview">大きく確認</button>
        <button type="button" class="sec" id="intro-cancel">やめる</button>
        <button type="button" id="intro-save">画像を保存する</button>
      </div>
      <div style="margin-top:8px;text-align:right;"><button type="button" class="sec" id="intro-zip">縦長・横長・人体図を、まとめて保存（ZIP）</button></div>
    </div></div>`;
  document.body.appendChild(ov); lockOverlayForKeyboard(ov);
  try { introBuildLayoutPicker(ov); } catch (e) { /* 絵のボタンが作れなくても、ラジオボタンで選べる */ }
  try { introBuildTabs(ov); } catch (e) { introUnTab(ov); /* タブに分けられなくても、これまで通り1枚の画面で使える */ }
  introWire(ov, saved);
  introSyncControls();
  introRestoreFaces(saved);
  // 前回、このキャラで使った立ち絵の位置・大きさなどを、もどす
  const ch = introLoadCharSettings();
  let pk = '';
  if (ch) {
    Object.assign(introState, { ps: ch.ps, px: ch.px, py: ch.py, flip: ch.flip, anchors: ch.anchors, scenario: ch.scenario, bFit: ch.bFit, pAuto: ch.pAuto, txts: ch.txts || [], selfIntro: ch.selfIntro || '', bk: ch.bk || introState.bk });
    introTxtRefresh();
    introApplyToControls();
    pk = ch.pKey;
  }
  introTplRefresh();
  const pm = /^([us])(\d+)$/.exec(pk || '');
  if (pk === 'n') { introState.pKey = 'n'; introSyncControls(); introRender(); }
  else if (pm && pm[1] === 'u' && saved[Number(pm[2])]) introUsePortraitSrc(saved[Number(pm[2])], pk);
  else if (pm && pm[1] === 's' && introSamplesUsable() && INTRO_SAMPLES[Number(pm[2])]) introUsePortraitSrc('samples/' + INTRO_SAMPLES[Number(pm[2])].file + '.webp', pk);
  else if (saved.length) introUsePortraitSrc(saved[0], 'u0');
  else if (introSamplesUsable()) introUsePortraitSrc('samples/' + INTRO_SAMPLES[0].file + '.webp', 's0');
  else introRender();
}


// ---------- 型を、形の分かる絵のボタンで選ぶ ----------
function introBuildLayoutPicker(ov) {
  const first = ov.querySelector('input[name="intro-layout"]');
  if (!first) return;
  const radios = Array.from(ov.querySelectorAll('input[name="intro-layout"]'));
  const svg = {
    v: '<svg viewBox="0 0 40 50" width="40" height="50"><rect x="1" y="1" width="38" height="48" rx="3" fill="#2a2a33" stroke="#888"/><circle cx="20" cy="12" r="4" fill="#bbb"/><rect x="14" y="17" width="12" height="14" fill="#bbb"/><rect x="5" y="34" width="30" height="12" rx="2" fill="#8b2a35"/></svg>',
    h: '<svg viewBox="0 0 60 34" width="60" height="34"><rect x="1" y="1" width="58" height="32" rx="3" fill="#2a2a33" stroke="#888"/><circle cx="16" cy="10" r="4" fill="#bbb"/><rect x="10" y="15" width="12" height="14" fill="#bbb"/><rect x="30" y="6" width="26" height="22" rx="2" fill="#8b2a35"/></svg>',
    b: '<svg viewBox="0 0 40 56" width="40" height="56"><rect x="1" y="1" width="38" height="54" rx="3" fill="#2a2a33" stroke="#888"/><circle cx="20" cy="15" r="4" fill="#bbb"/><rect x="15" y="20" width="10" height="16" fill="#bbb"/><rect x="3" y="6" width="9" height="7" fill="#8b2a35"/><rect x="28" y="20" width="9" height="7" fill="#8b2a35"/><rect x="3" y="30" width="9" height="7" fill="#8b2a35"/><rect x="28" y="42" width="9" height="7" fill="#8b2a35"/><path d="M12 9L17 13M28 23L25 25M12 33L15 30M28 45L23 38" stroke="#d23a3a" fill="none"/></svg>'
  };
  const nm = { v: '縦長', h: '横長', b: '人体図' }, sz = { v: '1080×1350', h: '1600×900', b: '1080×1620' };
  const row = document.createElement('div');
  row.id = 'intro-lay-picker'; row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;';
  Object.keys(INTRO_LAYOUTS).forEach(k => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'intro-lay-btn'; b.dataset.v = k;
    b.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:3px;min-width:104px;padding:8px 6px;border:2px solid #555;border-radius:10px;background:#22222a;color:#ddd;font-size:.78rem;cursor:pointer;';
    b.innerHTML = (svg[k] || '') + `<b>${nm[k] || k}</b><small style="color:#999;font-size:.62rem;">${sz[k] || ''}</small>`;
    b.onclick = () => { const r = radios.find(x => x.value === k); if (!r) return; r.checked = true; r.dispatchEvent(new Event('change', { bubbles: true })); };
    row.appendChild(b);
  });
  const lab0 = first.closest('label');
  lab0.parentNode.insertBefore(row, lab0);
  radios.forEach(r => { const l = r.closest('label'); if (l) l.style.display = 'none'; });
  const note = document.createElement('div');
  note.style.cssText = 'font-size:.72rem;color:#999;margin-top:4px;line-height:1.5;';
  note.textContent = '人体図：頭・腕・胴・脚の札を、赤い糸で結んで並べます';
  row.after(note);
}

// ---------- 項目を、タブに分ける(型と背景／立ち絵／文字／表情差分／載せる項目) ----------
function introUnTab(ov) {
  const bar = ov.querySelector('#intro-tabs'); if (bar) bar.style.display = 'none';
  ov.querySelectorAll('.intro-pane').forEach(p => { p.style.display = ''; });
}
function introBuildTabs(ov) {
  const body = ov.querySelector('#intro-pos') && ov.querySelector('#intro-pos').closest('div[style*="padding:0 12px 14px"]');
  const bar = ov.querySelector('#intro-tabs');
  if (!body || !bar) throw new Error('no body');
  const kids = Array.from(body.children);
  const byText = (pre, from) => { for (let i = from || 0; i < kids.length; i++) if (kids[i].textContent.trim().startsWith(pre) && kids[i].children.length === 0) return i; return -1; };
  const iPL = byText('PLの名前・ID'), iBg = byText('背景', 0), iPort = byText('立ち絵', 0), iShow = byText('載せる項目');
  const iF = kids.findIndex(k => k.id === 'intro-fsec');
  const iHq = kids.findIndex(k => k.querySelector && k.querySelector('#intro-hq'));
  const iFoot = kids.findIndex(k => k.querySelector && k.querySelector('#intro-save'));
  const iSelf = kids.findIndex(k => k.id === 'intro-self');
  if ([iPL, iBg, iPort, iShow, iF, iHq, iFoot, iSelf].some(i => i < 0) || !(iPL < iSelf && iSelf < iBg && iBg < iPort && iPort < iF && iF < iShow && iShow < iHq && iHq < iFoot)) throw new Error('layout changed');
  const mk = id => { const d = document.createElement('div'); d.className = 'intro-pane'; d.id = 'intro-pane-' + id; return d; };
  const panes = { base: mk('base'), port: mk('port'), text: mk('text'), face: mk('face'), show: mk('show') };
  const slice = (a, b) => kids.slice(a, b);
  slice(0, iPL).concat(slice(iBg, iPort)).forEach(k => panes.base.appendChild(k));
  slice(iPort, iF).forEach(k => panes.port.appendChild(k));
  slice(iPL, iSelf + 1).forEach(k => panes.text.appendChild(k));
  const txtBox = panes.port.querySelector('#intro-txt-box'); if (txtBox) panes.text.appendChild(txtBox);
  panes.face.appendChild(kids[iF]); kids[iF].open = true;
  slice(iShow, iHq + 1).forEach(k => panes.show.appendChild(k));
  const foot = kids[iFoot], foot2 = kids[iFoot + 1] || null;
  const anchor = foot;
  [panes.base, panes.port, panes.text, panes.face, panes.show].forEach(p => body.insertBefore(p, anchor));
  const tabs = [['base', '型・背景'], ['port', '立ち絵'], ['text', '文字'], ['face', '表情差分'], ['show', '載せる項目']];
  let cur = 'base';
  try { const sv = localStorage.getItem('necro_intro_tab'); if (sv && panes[sv]) cur = sv; } catch (e) {}
  const show = id => {
    cur = id;
    Object.keys(panes).forEach(k => { panes[k].style.display = k === id ? '' : 'none'; });
    bar.querySelectorAll('button').forEach(b => { const on = b.dataset.t === id; b.style.background = on ? '#7a2b35' : '#2a2a33'; b.style.color = on ? '#fff' : '#ccc'; b.style.borderColor = on ? '#ff6b6b' : '#555'; b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    try { localStorage.setItem('necro_intro_tab', id); } catch (e) {}
  };
  bar.innerHTML = '';
  tabs.forEach(([id, label]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.dataset.t = id; b.setAttribute('role', 'tab'); b.textContent = label;
    b.style.cssText = 'flex:1 1 auto;padding:7px 8px;border:1px solid #555;border-radius:8px;font-size:.76rem;white-space:nowrap;cursor:pointer;';
    b.onclick = () => { show(id); const sc = ov; if (sc) sc.scrollTop = 0; };
    bar.appendChild(b);
  });
  bar.style.display = 'flex';
  show(cur);
  window.introShowTab = show;
}

function introSyncControls() {
  const ov = document.getElementById('intro-overlay');
  if (!ov || !introState) return;
  ov.querySelectorAll('.intro-sw').forEach(b => { b.style.borderColor = (!introState.bgImg && b.dataset.bg === introState.bg) ? '#fff' : '#555'; });
  ov.querySelector('#intro-bg-clear').style.display = introState.bgImg ? '' : 'none';
  ov.querySelector('#intro-dim-row').style.display = introState.bgImg ? '' : 'none';
  ov.querySelector('#intro-dim-v').textContent = Math.round(introState.dim * 100) + '%';
  ov.querySelector('#intro-ps-v').textContent = Math.round(introState.ps * 100) + '%';
  ov.querySelectorAll('.intro-th').forEach(b => { b.style.borderColor = (introState.pKey === b.dataset.key) ? '#fff' : '#555'; });
  ov.querySelector('#intro-anchor-box').style.display = (introState.layout === 'b' && introState.show.parts) ? '' : 'none';
  { const pb = ov.querySelector('#intro-pauto-box'); if (pb) pb.style.display = introState.layout !== 'b' ? '' : 'none'; }
  { const bb = ov.querySelector('#intro-bfit-box'); if (bb) bb.style.display = (introState.layout === 'b' && introState.show.parts) ? '' : 'none'; }
  const fbox = ov.querySelector('#intro-f-files');
  if (fbox) {
    fbox.innerHTML = '';
    introState.faces.filter(f => f.key[1] === 'f').forEach(f => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'intro-fc'; b.dataset.key = f.key; b.title = f.label + '（タップで選ぶ）';
      b.style.cssText = `width:54px;height:54px;border-radius:8px;border:2px solid #fff;padding:0;background:#000 center top/contain no-repeat url('${f.thumb}');cursor:pointer;`;
      b.onclick = () => introSelectFace(f.key);
      fbox.appendChild(b);
    });
  }
  ov.querySelectorAll('.intro-fc').forEach(b => { b.style.borderColor = introActiveKeys(false).includes(b.dataset.key) ? '#ffd54a' : (introState.faces.some(f => f.key === b.dataset.key) ? '#fff' : '#555'); });
  ov.querySelectorAll('.intro-lay-btn').forEach(b => { const on = b.dataset.v === introState.layout; b.style.borderColor = on ? '#ff6b6b' : '#555'; b.style.background = on ? '#3a2328' : '#22222a'; b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  introSyncFaceSliders();
  ov.querySelector('#intro-fs-v').textContent = Math.round(introState.fscale * 100) + '%';
  const sf = introState.faces.find(q => q.key === introState.sel);
  if (sf) {
    const cs = (id, v) => { const e = ov.querySelector(id); if (e) e.value = v; };
    cs('#intro-fz', Math.round(sf.crop.z * 100)); cs('#intro-fx', Math.round(sf.crop.x * 100)); cs('#intro-fy', Math.round(sf.crop.y * 100));
  }
  ov.querySelector('#intro-fz-v').textContent = sf ? Math.round(sf.crop.z * 100) + '%' : '-';
  ov.querySelector('#intro-fpos').style.opacity = introState.faces.length ? '1' : '.45';
  ov.querySelector('#intro-pos').style.opacity = introState.pImg ? '1' : '.45';
}

function introUsePortraitSrc(src, key) {
  const st = introState, seq = st ? (st.pSeq = (st.pSeq || 0) + 1) : 0;     // 続けて選んだとき、最後に選んだものだけを使う
  introLoadImage(src).then(im0 => {
    if (!introState || introState !== st || st.pSeq !== seq) return;
    const im = introLimitSize(im0);
    introState.pImg = im; introState.pKey = key; introState.fileError = '';
    introSyncControls(); introRender();
  }).catch(e => {
    if (!introState || introState !== st || st.pSeq !== seq) return;
    introState.fileError = introImageErrorText(e);
    introRender();
  });
}

function introWire(ov, saved) {
  const q = s => ov.querySelector(s);
  ov.addEventListener('click', e => { if (e.target === ov) introCloseDialog(); });
  q('#intro-cancel').onclick = introCloseDialog;
  { const st1 = q('#intro-save-top'); if (st1) st1.onclick = () => q('#intro-save').click();
    const ut = q('#intro-undo-top'); if (ut) ut.onclick = () => { if (!introState || !introState.undo.length) { introSetStatus('戻せる操作がありません', true); return; } introUndo(); };
    // どこかを動かす前に、いまの状態を覚えておく(スライダーを動かし続ける間は1回分にまとめる)
    const UNDO_SKIP = '#intro-save,#intro-save-top,#intro-zip,#intro-cancel,#intro-bigview,#intro-big,#intro-undo-top,#intro-f-undo,#intro-tpl-undo,#intro-tpl-use,#intro-tabs button,.intro-th,.intro-fc,#intro-p-file,#intro-bg-file,#intro-f-file';
    const UNDO_ON = 'input,select,textarea,.intro-sw,#intro-p-none,#intro-pos-reset,#intro-bg-clear,#intro-txt-add,.intro-txt-del,#intro-anc-reset,.intro-lay-btn';
    const pre = e => { try { const t = e.target; if (!introState || !t.closest || t.closest(UNDO_SKIP) || !t.closest(UNDO_ON)) return; if (t.type === 'file' || t.id === 'intro-fmulti') return; introUndoGesture(); } catch (er) { /* 記録できなくても、操作は続ける */ } };
    ov.addEventListener('pointerdown', pre, true); ov.addEventListener('input', pre, true); ov.addEventListener('change', pre, true); }
  q('#intro-self').addEventListener('click', e => { const st = introState, ta = e.currentTarget; introEditText('自己紹介（300字まで）', st.selfIntro, 300, true, v => { if (introState !== st) return; st.selfIntro = v; ta.value = v; introSaveCharSettings(); introRenderSoon(); }); });
  q('#intro-title').addEventListener('change', e => { introState.showTitle = !!e.target.checked; introSavePrefs(); introRenderSoon(); });
  [['#intro-plname', 'plName', 'PLの名前（20字まで。空なら載せません）', 20], ['#intro-plid', 'plId', 'PLのID（30字まで。空なら載せません）', 30]].forEach(([sel, key, ttl, max]) => {
    const el = q(sel); el.value = introState[key] || '';
    el.addEventListener('click', () => { const st = introState; introEditText(ttl, st[key], max, false, v => { if (introState !== st) return; st[key] = v; el.value = v; introSavePrefs(); introRenderSoon(); }); });
  });
  q('#intro-scenario').addEventListener('click', e => { const st = introState, el = e.currentTarget; introEditText('シナリオ名（40字まで。空なら載せません）', st.scenario, 40, false, v => { if (introState !== st) return; st.scenario = v; el.value = v; introSaveCharSettings(); introRenderSoon(); }); });
  ov.querySelectorAll('input[name="intro-layout"]').forEach(r => r.addEventListener('change', () => { introState.layout = r.value; introState.faces.forEach(f => { f.pos = null; }); introSavePrefs(); introSyncControls(); introRenderSoon(); }));
  ov.querySelectorAll('.intro-sw').forEach(b => b.addEventListener('click', () => { introState.bg = b.dataset.bg; introState.bgImg = null; introState.fileError = ''; introSavePrefs(); introSyncControls(); introRenderSoon(); }));
  q('#intro-bg-file').onclick = () => q('#intro-bg-input').click();
  q('#intro-bg-input').addEventListener('change', ev => {
    const f = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    const st = introState, seq = (st.bSeq = (st.bSeq || 0) + 1);
    introReadFile(f).then(im => { if (introState !== st || st.bSeq !== seq) return; introState.bgImg = introLimitSize(im); introState.fileError = ''; introSyncControls(); introRender(); })
      .catch(e => { if (introState !== st || st.bSeq !== seq) return; introState.fileError = introImageErrorText(e); introRender(); });
  });
  q('#intro-bg-clear').onclick = () => { introState.bSeq = (introState.bSeq || 0) + 1; introState.bgImg = null; introState.fileError = ''; introSyncControls(); introRenderSoon(); };
  q('#intro-dim').addEventListener('input', e => { introState.dim = Number(e.target.value) / 100; introSavePrefs(); introSyncControls(); introRenderSoon(); });
  ov.querySelectorAll('.intro-th').forEach(b => b.addEventListener('click', () => {
    const key = b.dataset.key, i = Number(key.slice(1));
    const src = key[0] === 's' ? 'samples/' + INTRO_SAMPLES[i].file + '.webp' : saved[i];
    introUsePortraitSrc(src, key);
  }));
  q('#intro-p-file').onclick = () => q('#intro-p-input').click();
  q('#intro-p-input').addEventListener('change', ev => {
    const f = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    const st = introState, seq = (st.pSeq = (st.pSeq || 0) + 1);
    introReadFile(f).then(im => { if (introState !== st || st.pSeq !== seq) return; introState.pImg = introLimitSize(im); introState.pKey = 'f'; introState.fileError = ''; introSyncControls(); introRender(); })
      .catch(e => { if (introState !== st || st.pSeq !== seq) return; introState.fileError = introImageErrorText(e); introRender(); });
  });
  q('#intro-p-none').onclick = () => { introState.pSeq = (introState.pSeq || 0) + 1; introState.pImg = null; introState.pKey = 'n'; introState.fileError = ''; introSyncControls(); introRenderSoon(); };
  q('#intro-ps').addEventListener('input', e => { introState.ps = Number(e.target.value) / 100; introSyncControls(); introRenderSoon(); });
  q('#intro-px').addEventListener('input', e => { introState.px = Number(e.target.value) / 100; introRenderSoon(); });
  q('#intro-py').addEventListener('input', e => { introState.py = Number(e.target.value) / 100; introRenderSoon(); });
  ov.querySelectorAll('.intro-anc').forEach(r => r.addEventListener('input', () => { introState.anchors[r.dataset.k][r.dataset.ax] = Number(r.value) / 100; introRenderSoon(); }));
  q('#intro-anc-reset').onclick = () => {
    introState.anchors = introDefaultAnchors();
    ov.querySelectorAll('.intro-anc').forEach(r => { r.value = Math.round(introState.anchors[r.dataset.k][r.dataset.ax] * 100); });
    introRenderSoon();
  };
  q('#intro-pauto').addEventListener('change', e => { introState.pAuto = !!e.target.checked; introRenderSoon(); });
  q('#intro-bfit').addEventListener('change', e => { introState.bFit = !!e.target.checked; introRenderSoon(); });
  [['a', 'a', 100], ['s', 's', 100], ['x', 'x', 100], ['y', 'y', 100]].forEach(([id, k, d]) => q('#intro-bk-' + id).addEventListener('input', e => { introState.bk[k] = Number(e.target.value) / d; introRenderSoon(); }));
  introTxtWire(ov);
  q('#intro-bk-auto').addEventListener('change', e => { introState.bk.auto = !!e.target.checked; q('#intro-bk-manual').style.display = introState.bk.auto ? 'none' : ''; introRenderSoon(); });
  q('#intro-bk-on').addEventListener('change', e => { introState.bk.on = !!e.target.checked; introRenderSoon(); });
  q('#intro-flip').addEventListener('change', e => { introState.flip = !!e.target.checked; introRenderSoon(); });
  q('#intro-pos-reset').onclick = () => {
    introState.ps = 1; introState.px = 0; introState.py = 0; introState.flip = false; introState.bk = { on: false, auto: true, a: 0.18, s: 1.6, x: 0, y: 0 }; introApplyToControls();
    q('#intro-ps').value = 100; q('#intro-px').value = 0; q('#intro-py').value = 0; q('#intro-flip').checked = false;
    introSyncControls(); introRenderSoon();
  };
  ov.querySelectorAll('.intro-fc').forEach(b => b.addEventListener('click', () => {
    const key = b.dataset.key;
    if (introState.faces.some(f => f.key === key)) { introSelectFace(key); return; }
    const i = Number(key.slice(2));
    if (key[1] === 's') introAddFace(key, INTRO_SAMPLES[i].name, 'samples/' + INTRO_SAMPLES[i].file + '.webp');
    else introAddFace(key, '保存画像' + (i + 1), saved[i]);
  }));
  q('#intro-f-file').onclick = () => q('#intro-f-input').click();
  q('#intro-f-input').addEventListener('change', async ev => {
    const files = Array.from(ev.target.files || []);
    ev.target.value = '';
    for (const f of files) { if (!introState) return; await introAddFace('ff' + (++introFaceSeq), (f.name || '画像').replace(/\.[^.]+$/, '').slice(0, 20), f); }
  });
  q('#intro-f-none').onclick = () => { [...introState.faces].forEach(f => introRemoveFace(f.key)); };
  const selCrop = () => (introState.faces.find(q2 => q2.key === introState.sel) || {}).crop;
  const allMode = () => !!(q('#intro-fall') && q('#intro-fall').checked);
  // スライダーを動かした分を、選んでいる札(「いっしょに」のときは全部の札)に反映する。札ごとの違いは保つ
  const applyCrop = (key, fn) => {
    const c = selCrop();
    if (!c) return;
    introUndoGesture();
    const ks = introActiveKeys(allMode());
    const targets = ks.map(k => (introState.faces.find(f => f.key === k) || {}).crop).filter(Boolean);
    if (!targets.includes(c)) targets.push(c);
    fn(c, targets);
    introRenderSoon();
  };
  q('#intro-fz').addEventListener('input', e => {
    const nv = Math.max(1, Number(e.target.value) / 100);
    applyCrop('z', (c, ts) => { const k = nv / c.z; ts.forEach(t => { t.z = Math.max(1, Math.min(6, t.z * k)); }); });
    ov.querySelector('#intro-fz-v').textContent = Math.round(nv * 100) + '%';
  });
  q('#intro-fx').addEventListener('input', e => {
    const nv = Number(e.target.value) / 100;
    applyCrop('x', (c, ts) => { const d = nv - c.x; ts.forEach(t => { t.x = Math.max(0, Math.min(1, t.x + d)); }); });
  });
  q('#intro-fy').addEventListener('input', e => {
    const nv = Number(e.target.value) / 100;
    applyCrop('y', (c, ts) => { const d = nv - c.y; ts.forEach(t => { t.y = Math.max(0, Math.min(1, t.y + d)); }); });
  });
  q('#intro-f-same').onclick = () => { const c = selCrop(); if (c) { introPushUndo(); introState.faces.forEach(f => { f.crop = Object.assign({}, c); }); introRenderSoon(); } };
  q('#intro-fpx').addEventListener('input', e => introMoveSelFace('x', Number(e.target.value)));
  q('#intro-fpy').addEventListener('input', e => introMoveSelFace('y', Number(e.target.value)));
  q('#intro-fmulti').addEventListener('change', () => {
    if (!introMultiOn() && introState.sel) introState.group = [introState.sel];
    introSyncControls(); introRenderSoon();
  });
  q('#intro-f-selall').onclick = () => {
    q('#intro-fmulti').checked = true;
    introState.group = introState.faces.map(f => f.key);
    if (!introState.sel && introState.group.length) introState.sel = introState.group[0];
    introSyncControls(); introRenderSoon();
  };
  q('#intro-f-selone').onclick = () => { if (introState.sel) introState.group = [introState.sel]; introSyncControls(); introRenderSoon(); };
  ov.addEventListener('change', () => { introState.gesture = false; });
  ov.addEventListener('pointerup', () => { introState.gesture = false; });
  ov.addEventListener('pointercancel', () => { introState.gesture = false; });
  q('#intro-f-undo').onclick = introUndo;
  q('#intro-f-left').onclick = () => introMoveOrder(-1);
  q('#intro-f-right').onclick = () => introMoveOrder(1);
  q('#intro-fcapon').addEventListener('change', e => { introState.showCap = !!e.target.checked; introRenderSoon(); });
  q('#intro-fcap').addEventListener('click', e => {
    const st = introState, el = e.currentTarget, key = st.sel, f0 = st.faces.find(q2 => q2.key === key);
    if (!f0) { introSetStatus('先に、名前を付ける札を選んでください', true); return; }
    introEditText('札の名前（12字まで）', f0.cap || '', 12, false, v => { if (introState !== st) return; const f = st.faces.find(q2 => q2.key === key); if (!f) return; introUndoGesture(); f.cap = v.slice(0, 12); el.value = f.cap; introRenderSoon(); });
  });
  q('#intro-f-del').onclick = () => { if (introState.sel) introRemoveFace(introState.sel); };
  q('#intro-big').onclick = () => {
    const cv = q('#intro-canvas'), big = cv.dataset.big !== '1';
    cv.dataset.big = big ? '1' : '0';
    cv.style.maxHeight = big ? '68vh' : '40vh';
    q('#intro-big').textContent = big ? '🔍 縮小' : '🔍 拡大';
  };
  q('#intro-fs').addEventListener('input', e => { introUndoGesture(); introState.fscale = Number(e.target.value) / 100; introSyncControls(); introRenderSoon(); });
  q('#intro-f-icons').onclick = () => introSaveFaceIcons();
  q('#intro-f-auto').onclick = () => introAutoPlaceFaces();
  q('#intro-tpl-use').onclick = () => introTplUse();
  q('#intro-tpl-save').onclick = () => introTplSaveCurrent();
  q('#intro-tpl-del').onclick = () => introTplDelete();
  q('#intro-tpl-undo').onclick = () => { if (!introState || !introState.undo.length) { introSetStatus('戻せる操作がありません', true); return; } introUndo(); };
  q('#intro-zip').onclick = () => introSaveAllLayouts();
  q('#intro-f-same2').onclick = () => q('#intro-f-same').click();
  q('#intro-f-isize').value = String(introState.isize);
  q('#intro-f-ibg').value = introState.ibg;
  q('#intro-f-ibgc').value = introState.ibgc;
  q('#intro-f-ibgc').style.display = introState.ibg === 'color' ? '' : 'none';
  q('#intro-f-isize').onchange = e => { introState.isize = Number(e.target.value) || 480; introSavePrefs(); };
  q('#intro-f-ibg').onchange = e => { introState.ibg = e.target.value === 'color' ? 'color' : 'none'; q('#intro-f-ibgc').style.display = introState.ibg === 'color' ? '' : 'none'; introSavePrefs(); };
  q('#intro-f-ibgc').oninput = e => { if (/^#[0-9a-fA-F]{6}$/.test(e.target.value)) { introState.ibgc = e.target.value; introSavePrefs(); } };
  q('#intro-bigview').onclick = () => introBigView();
  q('#intro-f-reset').onclick = () => { introPushUndo(); introState.faces.forEach(f => { f.pos = null; }); introState.fscale = 1; q('#intro-fs').value = 100; introSyncControls(); introRenderSoon(); };
  // プレビューの上で、差分の札をドラッグして動かす(マウスも指も同じ)
  (() => {
    const cv = q('#intro-canvas');
    cv.style.touchAction = 'none';
    let drag = null, tapStart = null;
    const pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    const hit = (x, y) => { const rs = (introState.faceRects || []); for (let i = rs.length - 1; i >= 0; i--) { const r = rs[i]; if (x >= r.x && x <= r.x + r.sz && y >= r.y && y <= r.y + r.sz) return r; } return null; };
    cv.addEventListener('pointerdown', e => {
      if (!introState) return;
      const [x, y] = pt(e), r = hit(x, y);
      if (!r) { tapStart = { x: e.clientX, y: e.clientY }; return; }
      drag = { key: r.key, dx: x - r.x, dy: y - r.y };
      introUndoGesture();
      introTouchFace(r.key, true);
      try { cv.setPointerCapture(e.pointerId); } catch (er) { /* なくても動く */ }
      e.preventDefault();
    });
    cv.addEventListener('pointermove', e => {
      if (!introState) return;
      const [x, y] = pt(e);
      if (!drag) { cv.style.cursor = hit(x, y) ? 'grab' : ''; return; }
      introSetFacePos(drag.key, x - drag.dx, y - drag.dy);
      cv.style.cursor = 'grabbing';
      introRenderSoon();
    });
    const end = () => { drag = null; cv.style.cursor = ''; };
    cv.addEventListener('pointerup', e => {
      const t0 = tapStart; tapStart = null;
      // 札ではない所をタップしたら、大きく確認する(指でなぞっただけのときは開かない)
      if (t0 && !drag && Math.hypot(e.clientX - t0.x, e.clientY - t0.y) < 8) { try { introBigView(); } catch (er) { introSetStatus('大きく表示できませんでした', true); } }
      end();
    });
    cv.addEventListener('pointercancel', () => { tapStart = null; end(); });
  })();
  ov.querySelectorAll('.intro-show').forEach(c => c.addEventListener('change', () => { introState.show[c.dataset.k] = !!c.checked; introSavePrefs(); introSyncControls(); introRenderSoon(); }));
  q('#intro-hq').addEventListener('change', e => { introState.hq = !!e.target.checked; introSavePrefs(); });
  q('#intro-save').onclick = () => {
    const st = introState;
    let data, cv = null;
    try { data = introGatherData(); } catch (e) { introSetStatus('画像を作れませんでした。（' + (e && e.message ? e.message : e) + '）', true); return; }
    // 高画質(2倍)で描く。描けなかったとき(メモリ不足など)は、ふつうの大きさで描き直す
    for (const k of (st.hq === true ? [2, 1] : [1])) {
      const c = document.createElement('canvas');
      try { introDraw(c, Object.assign({}, st, { _k: k, hilite: false, faceRects: [] }), data); cv = c; break; }
      catch (e) { c.width = 0; c.height = 0; }
    }
    if (!cv) { introSetStatus('画像を作れませんでした。「高画質」のチェックを外して、もう一度お試しください', true); return; }
    const nm = (data.name || 'character').replace(/[\\/:*?"<>|]/g, '_');
    const done = () => { cv.width = 0; cv.height = 0; };
    Promise.resolve(exportIntroImage(cv, nm + '_紹介_' + (INTRO_LAYOUT_SHORT[st.layout] || '') + '.png')).then(done, done);
  };
}

// 出来上がりを、画面いっぱいに大きく見る(タップで、等倍と全体表示を切り替え)。保存する画像と同じ絵で、触っている札の目印は出さない
function introBigView() {
  if (!introState || document.getElementById('intro-bigov')) return;
  const hl = introState.hilite;
  let url = null;
  const fail = m => introSetStatus(m, true);
  const cv = document.createElement('canvas');
  try {
    introState.hilite = false;
    introDraw(cv, Object.assign({}, introState, { _k: introState.hq === true ? 2 : 1, faceRects: [] }), introGatherData());
  } catch (e) { introState.hilite = hl; fail('大きく表示できませんでした。（' + (e && e.message ? e.message : e) + '）'); return; }
  introState.hilite = hl;
  cv.toBlob(b => {
    const done = () => { cv.width = 0; cv.height = 0; };
    if (!b || !introState) { done(); if (introState) fail('大きく表示できませんでした'); return; }
    url = URL.createObjectURL(b); done();
    const ov = document.createElement('div');
    ov.id = 'intro-bigov';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.95);z-index:10003;overflow:auto;-webkit-overflow-scrolling:touch;';
    ov.innerHTML = `<div style="position:sticky;top:0;z-index:2;display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:rgba(0,0,0,.8);color:#ddd;font-size:.8rem;"><span>タップで、等倍と全体を切り替え。2本指で拡大・縮小</span><button type="button" class="sec" id="intro-big-x">閉じる</button></div><img id="intro-big-img" alt="紹介画像の確認" style="display:block;max-width:100%;margin:0 auto;">`;
    document.body.appendChild(ov);
    const img = ov.querySelector('#intro-big-img');
    img.src = url;
    let full = false;
    let scale = 1, p0 = 0, s0 = 1, pinched = false;
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const apply = () => { img.style.maxWidth = 'none'; img.style.width = Math.round(scale * 100) + '%'; };
    img.onclick = () => { if (pinched) { pinched = false; return; } full = !full; scale = full ? Math.max(1, (img.naturalWidth || 1080) / Math.max(1, ov.clientWidth)) : 1; if (full) apply(); else { img.style.maxWidth = '100%'; img.style.width = ''; } };
    ov.addEventListener('touchstart', e => { if (e.touches.length === 2) { p0 = dist(e.touches); s0 = scale; pinched = true; } }, { passive: true });
    ov.addEventListener('touchmove', e => {
      if (e.touches.length !== 2 || !p0) return;
      e.preventDefault();
      scale = Math.max(1, Math.min(5, s0 * dist(e.touches) / p0));
      full = scale > 1; apply();
    }, { passive: false });
    ov.addEventListener('touchend', e => { if (e.touches.length < 2) p0 = 0; }, { passive: true });
    const close = () => { ov.remove(); if (url) URL.revokeObjectURL(url); url = null; };
    ov.querySelector('#intro-big-x').onclick = close;
    img.onerror = () => { close(); if (introState) fail('大きく表示できませんでした'); };
  }, 'image/png');
}

// 作った紹介画像を保存する（利用回数の集計は、この名前で数える）
function exportIntroImage(cv, fname) {
  return savePngCanvas(cv, fname).then(ok => {
    if (!ok) introSetStatus('保存できませんでした。もう一度お試しください', true);
    return ok;
  });
}

document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  const ed = document.getElementById('intro-edit-ov');
  if (ed) { try { ed.remove(); } catch (er) { /* 閉じられなくても、親画面は閉じない */ } return; }   // 入力の小画面が開いているときは、それだけを閉じる
  if (document.getElementById('intro-overlay')) introCloseDialog();
});
