// ==========================================================
// マニューバ／スキルの「カテゴリ」による行の色分け
// ==========================================================
const MANEUVER_CATEGORIES = ['', '必殺技', '補助', '妨害', '行動値増加', '攻撃', '移動', '防御', '支援'];
const MANEUVER_CATEGORY_COLORS = {
  '必殺技': '#5a1414',
  '補助': '#242a5a',
  '妨害': '#5a2440',
  '行動値増加': '#5a4014',
  '攻撃': '#155230',
  '移動': '#4a4a14',
  '防御': '#3a2450',
  '支援': '#155a5a'
};

// 効果メモの文言から、カテゴリを自動判定するためのキーワード対応表（上から順に判定）
const CATEGORY_AUTO_KEYWORDS = [
  { keywords: ['最大行動値'], category: '行動値増加' },
  { keywords: ['妨害'], category: '妨害' },
  { keywords: ['支援'], category: '支援' },
  { keywords: ['移動'], category: '移動' },
  { keywords: ['防御'], category: '防御' },
  { keywords: ['必殺'], category: '必殺技' },
  { keywords: ['肉弾', '白兵', '射撃', '砲撃'], category: '攻撃' }
];

function detectCategoryFromMemo(memoText) {
  const text = memoText || '';
  for (const rule of CATEGORY_AUTO_KEYWORDS) {
    if (rule.keywords.some(k => text.includes(k))) return rule.category;
  }
  return '';
}

function buildCategoryOptions(selected) {
  return MANEUVER_CATEGORIES.map(c =>
    // 選択肢の一覧でも、行に付くのと同じ色で見えるようにする（色が無い「未選択」は、既定の白）
    `<option value="${c}" ${c === selected ? 'selected' : ''}${MANEUVER_CATEGORY_COLORS[c] ? ` style="background:${MANEUVER_CATEGORY_COLORS[c]};color:#fff;"` : ''}>${c || '（未選択）'}</option>`
  ).join('');
}

// 行(tr)にカテゴリ色を反映する。selectElemを渡した場合はその場で選択値から、
// tag文字列を渡した場合は復元時などにその値で色付けする
function applyCategoryColorToRow(tr, tag) {
  if (!tr) return;
  tr.style.backgroundColor = MANEUVER_CATEGORY_COLORS[tag] || '';
}

function onManeuverCategoryChange(selectElem) {
  const tr = selectElem.closest('tr');
  applyCategoryColorToRow(tr, selectElem.value);
  // パーツ・スキルとも2段構成（1段目にカテゴリ選択、2段目に効果メモ）なので、2段目にも同じ色を反映する
  const nextTr = tr.nextElementSibling;
  if (nextTr && (nextTr.classList.contains('part-memo-row') || nextTr.classList.contains('skill-memo-row'))) {
    applyCategoryColorToRow(nextTr, selectElem.value);
  }
  markDirty();
}

// メモ欄を入力/編集した時、カテゴリが未選択（空欄）なら文言から自動再判定して色を付ける
// （すでに手動でカテゴリを選んでいる行は上書きしない）
// メモ欄の高さを内容に合わせて自動調整する（余分な空白を残さず、行が増えたら伸ばす）
function autoResizeTextarea(el) {
  if (!el) return;
  el.style.height = 'auto';
  // box-sizing:border-box のため、scrollHeight（内容+パディング分）にボーダー分を足さないと
  // 実際の枠がわずかに足りず、文字が枠からはみ出したり下端が切れたりする
  const cs = getComputedStyle(el);
  const borderExtra = (parseFloat(cs.borderTopWidth) || 0) + (parseFloat(cs.borderBottomWidth) || 0);
  el.style.height = (el.scrollHeight + borderExtra) + 'px';
}

// 画面の回転や横幅変更で列幅が変わると、必要な高さも変わるため全てのメモ欄を再計算する
function autoResizeAllMemoTextareas() {
  document.querySelectorAll('#parts-container .p-memo, #skill-tbody .skill-memo, #free-memo, #list .miren-madeffect, #memory-list .memory-detail').forEach(autoResizeTextarea);
}
window.addEventListener('resize', () => {
  clearTimeout(window.__memoResizeTimer);
  window.__memoResizeTimer = setTimeout(autoResizeAllMemoTextareas, 150);
});

// 「+ 効果メモを追加」ボタンを押した時、畳んでいたメモ欄を実際に表示して入力できるようにする
function revealPartMemo(button) {
  const td = button.closest('td');
  const textarea = td.querySelector('.p-memo');
  const tr = button.closest('tr');
  const partRow = tr.previousElementSibling;

  button.remove(); // DOMから完全に取り除く（表示モードでの空欄自動非表示の判定に使うため）
  textarea.style.display = '';
  if (partRow && partRow.classList.contains('part-row')) {
    partRow.classList.remove('standalone-row');
  }
  autoResizeTextarea(textarea);
  textarea.focus();
  markDirty();
}

function onManeuverMemoInput(textarea, tagSelectorClass) {
  calcActionValue();
  autoResizeTextarea(textarea);
  const tr = textarea.closest('tr');
  if (!tr) return;
  // 効果メモは2段目にあるため、カテゴリ選択がある1段目（直前の行）を別途探す
  const tagRow = tr.querySelector(tagSelectorClass) ? tr : tr.previousElementSibling;
  if (!tagRow) return;
  const tagSelect = tagRow.querySelector(tagSelectorClass);
  if (tagSelect && !tagSelect.value) {
    const detected = detectCategoryFromMemo(textarea.value);
    if (detected) {
      tagSelect.value = detected;
      applyCategoryColorToRow(tagRow, detected);
      if (tagRow !== tr) applyCategoryColorToRow(tr, detected);
    }
  }
}

function getLimitByVal(val) {
  if (val < 1) return { lv1: 0, lv2: 0, lv3: 0 };
  return LIMIT_TABLE_DATA[Math.min(val, 9) - 1];
}

// オプションのHTML生成用ヘルパー関数（重複防止・共通化）
function generateOptionGroup(list, remainingMap, prefix, label) {
  let groupHtml = '';
  let memos = [];
  try { memos = (typeof chouaiMemoList === 'function') ? chouaiMemoList() : []; } catch (e) { memos = []; }
  list.forEach((p, idx) => {
    const remaining = remainingMap[p.type]?.[p.level] ?? 0;
    const isExists = isPartAlreadyExists(p.name);
    // 「寵愛点の使い道」に名前が書いてあるパーツは、そのレベルの枠がいっぱいでも出す(寵で取るので、上限を超えて足せる)
    let inUses = false;
    try { inUses = !isExists && memos.length > 0 && typeof chouaiNameHit === 'function' && chouaiNameHit(p.name, memos); } catch (e) { inUses = false; }

    // 種別・レベルの上限に達している（かつ未配置の）パーツは一覧に出さない(使い道に書いてあるものは除く)
    if (remaining <= 0 && !isExists && !inUses) return;

    const disabledAttr = isExists ? 'disabled' : '';
    const nameText = isExists ? `${p.name} (選択済み)` : (remaining <= 0 && inUses ? `${p.name} (使い道に記載)` : p.name);
    groupHtml += `<option value="${prefix}_${idx}" ${disabledAttr}>[${p.type} Lv${p.level}] ${nameText}</option>`;
  });
  return groupHtml ? `<optgroup label="${label}">${groupHtml}</optgroup>` : '';
}

function updateExtraPartOptions() {
  const totalWep = parseInt(document.getElementById('total-wep').textContent, 10) || 0;
  const totalMut = parseInt(document.getElementById('total-mut').textContent, 10) || 0;
  const totalCyb = parseInt(document.getElementById('total-cyb').textContent, 10) || 0;

  const hasClockwork = Array.from(document.querySelectorAll('#skill-tbody select')).some(s => s.value === '時計仕掛け');
  const hasGouku = Array.from(document.querySelectorAll('#skill-tbody select')).some(s => s.value === '業躯');

  const limitWep = getLimitByVal(totalWep);
  const limitMut = getLimitByVal(totalMut);
  const limitCyb = getLimitByVal(totalCyb);

  const maxAllowedMap = {
    '武装': { 1: limitWep.lv1, 2: limitWep.lv2, 3: limitWep.lv3 },
    '変異': { 1: limitMut.lv1, 2: limitMut.lv2, 3: limitMut.lv3 },
    '改造': { 1: limitCyb.lv1, 2: limitCyb.lv2, 3: limitCyb.lv3 }
  };

  if (hasClockwork) maxAllowedMap['改造'][3] += 1;
  if (hasGouku) maxAllowedMap['変異'][3] += 1;

  // 種別・レベルごとの現在の配置数を集計
  const currentCounts = { '武装': {1:0,2:0,3:0}, '変異': {1:0,2:0,3:0}, '改造': {1:0,2:0,3:0} };
  document.querySelectorAll('#parts-container tr.part-row').forEach(tr => {
    const type = tr.querySelector('.p-type')?.value;
    const lv = parseInt(tr.querySelector('.p-level')?.value, 10);
    if (currentCounts[type] && currentCounts[type][lv] !== undefined) {
      currentCounts[type][lv]++;
    }
  });

  // 残り枠数（＝実際に選択できる数）を算出
  const remainingMap = { '武装': {}, '変異': {}, '改造': {} };
  ['武装', '変異', '改造'].forEach(type => {
    [1, 2, 3].forEach(lv => {
      remainingMap[type][lv] = (maxAllowedMap[type][lv] || 0) - (currentCounts[type][lv] || 0);
    });
  });

  const sections = [
    { id: 'head', title: '頭部' }, { id: 'arm', title: '腕部' },
    { id: 'body', title: '胴部' }, { id: 'leg', title: '脚部' }
  ];

  sections.forEach(sec => {
    const secDiv = document.getElementById(`parts-tbody-${sec.id}`)?.closest('div.table-scroll')?.nextElementSibling;
    const selectElem = secDiv ? secDiv.querySelector('.add-part-select') : null;
    if (!selectElem) return;

    let optionsHtml = `<option value="">+ 【${sec.title}】にパーツを選択して追加...</option>`;

    if (EXTRA_PARTS_DB[sec.id]) {
      optionsHtml += generateOptionGroup(EXTRA_PARTS_DB[sec.id], remainingMap, sec.id, `【${sec.title}専用パーツ】`);
    }
    if (COMMON_EXTRA_PARTS.length > 0) {
      optionsHtml += generateOptionGroup(COMMON_EXTRA_PARTS, remainingMap, 'common', '【共通・汎用パーツ】');
    }

    optionsHtml += `<option value="custom">-- 自由入力枠を追加 --</option>`;
    selectElem.innerHTML = optionsHtml;
    // 「シナリオ中に獲得」用の選択欄：同じ中身。獲得したものは上限を超えて足せるので、残り枠による選べない表示はしない
    try {
      const acqSel = secDiv.querySelector('.acq-select');
      if (acqSel) {
        const freeMap = { '武装': { 1: 99, 2: 99, 3: 99 }, '変異': { 1: 99, 2: 99, 3: 99 }, '改造': { 1: 99, 2: 99, 3: 99 } };
        let o2 = `<option value="">+ 【${sec.title}】にシナリオ獲得を追加...</option><option value="custom">-- 自由枠を追加(自分で書く) --</option>`;
        if (EXTRA_PARTS_DB[sec.id]) o2 += generateOptionGroup(EXTRA_PARTS_DB[sec.id], freeMap, sec.id, `【${sec.title}専用パーツ】`);
        if (COMMON_EXTRA_PARTS.length > 0) o2 += generateOptionGroup(COMMON_EXTRA_PARTS, freeMap, 'common', '【共通・汎用パーツ】');
        acqSel.innerHTML = o2;
      }
    } catch (e) { /* 獲得用の選択欄を作れなくても、ふつうの追加欄は使える */ }
  });
}

// --- パーツエリアの動的生成 ---
function renderPartsContainer() {
  const container = document.getElementById('parts-container');
  if (!container) return;
  container.innerHTML = '';

  const locMap = { head: '頭部', arm: '腕部', body: '胴部', leg: '脚部' };
  const sections = [
    { id: 'head', title: '頭部' }, { id: 'arm', title: '腕部' },
    { id: 'body', title: '胴部' }, { id: 'leg', title: '脚部' }
  ];

  sections.forEach(sec => {
    const secDiv = document.createElement('div');
    secDiv.innerHTML = `
      <div class="part-header">
        <span>【${sec.title}】<span class="part-count" id="part-count-${sec.id}"></span></span>
        <span class="val">基本パーツ / 追加パーツ</span>
      </div>
      <div class="table-scroll">
        <table class="maneuver-table parts-table">
          <thead>
            <tr>
              <th style="width:5%;">損</th><th style="width:5%;">使</th><th style="width:6%;" class="color-col">色</th><th style="width:11%;">配置部位</th>
              <th style="width:18%;">パーツ名</th><th style="width:9%;">分類</th>
              <th style="width:6%;">Lv</th><th style="width:15%;">タイミング</th>
              <th style="width:8%;">コスト</th><th style="width:7%;">射程</th>
              <th style="width:9%;" class="col-op">操作</th>
            </tr>
          </thead>
          <tbody id="parts-tbody-${sec.id}"></tbody>
        </table>
      </div>
      <div style="margin-top:6px;">
        <select class="add-part-select edit-only" onchange="onExtraPartSelect('${sec.id}', this)">
          <option value="">+ 【${sec.title}】にパーツを選択して追加...</option>
        </select>
        <select class="add-part-select acq-select edit-only" onchange="onExtraPartSelect('${sec.id}', this, true)" title="シナリオ中に獲得したパーツを足します。最初から「獲得」の印が付き、上限が1増えます">
          <option value="">+ 【${sec.title}】にシナリオ獲得を追加...</option>
        </select>
      </div>
    `;
    container.appendChild(secDiv);

    const tbody = secDiv.querySelector(`#parts-tbody-${sec.id}`);
    const currentLocName = locMap[sec.id] || '頭部';

    if (typeof DEFAULT_PARTS !== 'undefined' && DEFAULT_PARTS[sec.id]) {
      DEFAULT_PARTS[sec.id].forEach(p => {
        addPartRow(tbody, p.name, p.type, p.level, p.timing, p.cost, p.range, p.memo || '', false, currentLocName, detectCategoryFromMemo(p.memo));
      });
    }
  });

  updateExtraPartOptions();
}

// 自由枠の初期の名前「新規パーツ」は、欄を押したときに全部選ばれた状態にする(消さずに、そのまま書き始められる)
function selectDefaultPartName(inp) {
  try {
    if (!inp || inp.readOnly || inp.value !== '新規パーツ') return;
    setTimeout(() => { try { inp.select(); inp.setSelectionRange(0, inp.value.length); } catch (e) {} }, 0);
  } catch (e) { /* 選べなくても、入力はできる */ }
}
function isPartAlreadyExists(partName) {
  if (!partName || partName === '新規パーツ') return false;
  return Array.from(document.querySelectorAll('#parts-container .p-name')).some(input => input.value.trim() === partName.trim());
}

// 記憶のカケラ1件を {num, name, detail} にそろえる（旧形式の文字列「名前：詳細」も読める）
function normalizeMemory(m) {
  if (m && typeof m === 'object') return { num: String(m.num ?? ''), name: String(m.name ?? ''), detail: String(m.detail ?? '') };
  const s = String(m ?? '');
  const i = s.search(/[：:]/);
  if (i > 0 && i <= 20) return { num: '', name: s.slice(0, i).trim(), detail: s.slice(i + 1).trim() };
  return { num: '', name: s, detail: '' };
}
// 記憶のカケラ1件を、読みやすい1行の文字列にする（画像・ココフォリア用）
function memoryToText(m) {
  const x = normalizeMemory(m);
  const head = (x.num ? x.num + ' ' : '') + x.name;
  return x.detail ? `${head}：${x.detail}` : head;
}

// 折りたたんでいる間、詳細の書き出し(1行目)を薄く見せる
function updateMemoryPreview(row) {
  const pv = row.querySelector('.memory-preview');
  if (!pv) return;
  const t = (row.querySelector('.memory-detail')?.value || '').trim();
  pv.textContent = t;
  pv.title = t;
}
// 記憶のカケラの詳細を折りたたむ/開く（1件ずつ。force=true/falseで指定）
function toggleMemoryDetail(btn, force) {
  const row = btn.closest('.memory-entry');
  if (!row) return;
  const collapsed = force === undefined ? !row.classList.contains('collapsed') : !!force;
  row.classList.toggle('collapsed', collapsed);
  updateMemoryPreview(row);
  if (!collapsed) autoResizeTextarea(row.querySelector('.memory-detail'));
  syncMemoryAllToggle();
}
// 「詳細をすべて折りたたむ／開く」ボタンの文言を、いまの開閉の状態に合わせる
function syncMemoryAllToggle() {
  const b = document.getElementById('memory-all-toggle');
  if (!b) return;
  const rows = Array.from(document.querySelectorAll('#memory-list .memory-entry'));
  b.textContent = (rows.length && rows.every(r => r.classList.contains('collapsed'))) ? '詳細をすべて開く' : '詳細をすべて折りたたむ';
}
// すべて折りたたむ／すべて開く（1つでも開いていれば、すべて折りたたむ）
function toggleAllMemoryDetails() {
  const rows = Array.from(document.querySelectorAll('#memory-list .memory-entry'));
  const anyOpen = rows.some(r => !r.classList.contains('collapsed'));
  rows.forEach(r => toggleMemoryDetail(r.querySelector('.memory-toggle'), anyOpen));
  syncMemoryAllToggle();
}

// 「記憶のカケラ」の1枠（数字・名前・詳細＋削除）を作成する
// 記憶のカケラは、最大6個まで。「枠を追加」ボタンからの追加だけを止める（保存済みデータ・読み込み・取り込みでは、すでに6個を超えていても、削らずにそのまま読み込む）
const MEMORY_MAX = 6;
function addMemoryEntry(value = '', force = false) {
  const container = document.getElementById('memory-list');
  if (!container) return;
  if (!force && container.querySelectorAll('.memory-entry').length >= MEMORY_MAX) {
    if (typeof showToast === 'function') showToast('⚠ 記憶のカケラは最大' + MEMORY_MAX + '個までです');
    else alert('記憶のカケラは最大' + MEMORY_MAX + '個までです');
    return;
  }
  const m = normalizeMemory(value);

  const row = document.createElement('div');
  row.className = 'memory-entry';
  row.innerHTML = `
    <div class="memory-head">
      <input type="text" class="memory-num" value="${escapeHtml(m.num)}" placeholder="数字" inputmode="numeric" aria-label="数字">
      <button type="button" class="memory-toggle" onclick="toggleMemoryDetail(this)" title="詳細を折りたたむ/開く" aria-label="詳細を折りたたむ/開く"></button>
      <input type="text" class="memory-name" value="${escapeHtml(m.name)}" placeholder="名前" aria-label="名前">
      <button type="button" class="del edit-only" onclick="removeRowWithUndo(this)" style="padding:6px 10px;">X</button>
    </div>
    <div class="memory-preview" onclick="toggleMemoryDetail(this.closest('.memory-entry').querySelector('.memory-toggle'), false)"></div>
    <textarea class="memory-detail" rows="1" placeholder="詳細" aria-label="詳細" oninput="autoResizeTextarea(this);updateMemoryPreview(this.closest('.memory-entry'))">${escapeHtml(m.detail)}</textarea>
  `;
  container.appendChild(row);
  updateMemoryPreview(row);
  const ta = row.querySelector('.memory-detail');
  if (ta && typeof autoResizeTextarea === 'function') autoResizeTextarea(ta);
  markDirty();
}

// 「たからもの」の1エントリ（名前・内容・配置部位・操作）を作成する
function addTreasureEntry(name = '', content = '', location = '頭部') {
  const container = document.getElementById('treasure-list');
  if (!container) return;

  const locations = ['頭部', '腕部', '胴部', '脚部'];
  const locOptions = locations.map(loc => `<option value="${loc}" ${loc === location ? 'selected' : ''}>${loc}</option>`).join('');

  const div = document.createElement('div');
  div.className = 'treasure-entry';
  div.innerHTML = `
    <div class="g2">
      <div><label>たからもの名</label><input type="text" class="treasure-name" value="${escapeHtml(name)}"></div>
      <div><label>配置部位</label><select class="treasure-location">${locOptions}</select></div>
    </div>
    <label>内容（どんなものか）</label>
    <textarea class="treasure-content" rows="2">${escapeHtml(content)}</textarea>
    <div class="edit-only" style="display:flex; gap:6px; margin-top:6px;">
      <button type="button" class="sec" onclick="placeTreasureEntry(this)" style="flex:1;padding:6px;">パーツとして配置</button>
      <button type="button" class="del" onclick="removeRowWithUndo(this)" style="padding:6px 10px;">削除</button>
    </div>
  `;
  container.appendChild(div);
  markDirty();
}

// 指定した「たからもの」エントリを、選んだ部位にマニューバとして配置する（複数個配置可）
function placeTreasureEntry(button) {
  const entry = button.closest('.treasure-entry');
  if (!entry) return;

  const name = (entry.querySelector('.treasure-name')?.value || '').trim();
  const content = (entry.querySelector('.treasure-content')?.value || '').trim();
  const location = entry.querySelector('.treasure-location')?.value || '頭部';

  if (!name) {
    alert('先に「たからもの名」を入力してください');
    return;
  }

  if (isPartAlreadyExists(name)) {
    alert(`「${name}」は既に同じ名前のパーツとして配置されています。`);
    return;
  }

  const locToSection = { '頭部': 'head', '腕部': 'arm', '胴部': 'body', '脚部': 'leg' };
  const secId = locToSection[location] || 'body';
  const tbody = document.getElementById(`parts-tbody-${secId}`);
  if (!tbody) return;

  const baseMemo = 'バトルパート終了時、狂気点を1点回復。損傷時に所持パーツから取り除く';
  const memo = content ? `${content}\n${baseMemo}` : baseMemo;

  addPartRow(tbody, name, 'たからもの', '', 'オート', 'なし', '自身', memo, false, location, detectCategoryFromMemo(memo));

  alert(`「${name}」を${location}のパーツとして配置しました`);
}

function onExtraPartSelect(secId, selectElem, acquired) {
  const val = selectElem.value;
  if (!val) return;

  const tbody = document.getElementById(`parts-tbody-${secId}`);
  const locMap = { head: '頭部', arm: '腕部', body: '胴部', leg: '脚部' };
  const currentLocName = locMap[secId] || '頭部';

  let partData = null;

  if (val === 'custom') {
    partData = { name: '新規パーツ', type: '武装', level: 1, timing: '', cost: '', range: '', memo: '', isEditable: true }; // 自由枠は、分類は武装・Lv1(元の値)、タイミング・射程は未選択、コストは空にする
  } else if (val.startsWith('common_')) {
    const p = COMMON_EXTRA_PARTS[parseInt(val.split('_')[1], 10)];
    if (p) partData = { ...p, memo: p.memo || '', isEditable: false };
  } else if (val.startsWith(secId + '_')) {
    const p = EXTRA_PARTS_DB[secId][parseInt(val.split('_')[1], 10)];
    if (p) partData = { ...p, memo: p.memo || '', isEditable: false };
  }

  if (partData) {
    // データ未登録のパーツは、前に自分で書いた効果があれば入れる
    if (!partData.memo && partData.name !== '新規パーツ' && typeof getEffectDict === 'function') {
      const mine = getEffectDict()[effectKeyPart(partData.name)];
      if (mine && mine.memo) partData = { ...partData, memo: mine.memo, timing: partData.timing || mine.timing, cost: partData.cost || mine.cost, range: partData.range || mine.range };
    }
    if (partData.name !== '新規パーツ' && isPartAlreadyExists(partData.name)) {
      alert(`「${partData.name}」はすでに配置されています。重複して取得することはできません。`);
      selectElem.value = '';
      return;
    }
    addPartRow(tbody, partData.name, partData.type, partData.level, partData.timing, partData.cost, partData.range, partData.memo, partData.isEditable, currentLocName, detectCategoryFromMemo(partData.memo));
    if (val === 'custom') { // 自由枠は、足したらすぐ名前の欄に入って、そのまま書けるようにする
      try {
        const rows0 = tbody.querySelectorAll('tr.part-row');
        const nameInp = rows0.length ? rows0[rows0.length - 1].querySelector('.p-name') : null;
        if (nameInp) { nameInp.focus({ preventScroll: true }); nameInp.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      } catch (e) { /* 入れなくても、名前の欄を押せば書ける */ }
    }
    if (acquired) { // 「シナリオ中に獲得」の選択欄から足したときは、足したパーツに「獲得」の印を付ける(基本・たからものは対象外)
      try {
        const rows = tbody.querySelectorAll('tr.part-row');
        const last = rows[rows.length - 1];
        if (last && last.querySelector('.other-btn') && !last.classList.contains('no-chouai')) { last.classList.add('other-acq'); last.classList.remove('chouai-acq'); calcTotals(); }
      } catch (e) { /* 印が付けられなくても、パーツは足されている(あとから「獲得」ボタンで付けられる) */ }
    }
  }
  selectElem.value = '';
}

// 射程は「0・なし・自身・効果参照」から選ぶ。それ以外(「0〜1」など)は「自由枠」を選んで、自分で書く。
// 値は、(見えない時もある)文字欄に入れておき、保存や読み込みは今までどおり、その文字欄を見る
const RANGE_PRESETS = ['0', 'なし', '自身', '効果参照'];
// コストは「なし・0・1・2・3」から選ぶ。それ以外(「2+」「X」など)は「自由枠」を選んで、自分で書く
const COST_PRESETS = ['なし', '0', '1', '2', '3'];
function presetsForInput(inp) {
  return inp && inp.classList && (inp.classList.contains('p-cost') || inp.classList.contains('skill-cost')) ? COST_PRESETS : RANGE_PRESETS;
}
// 枠は1つだけ見せる：ふだんは選択欄、「自由枠」を選ぶ(または「0〜1」など自由な値が入っている)と、文字欄に切り替わる。
// 文字欄を空にして、枠の外を押すと、選択欄に戻る
function buildRangeCellHtml(inputClass, value, locked = false) {
  const isCost = /(^|\s)(p-cost|skill-cost)(\s|$)/.test(inputClass);
  const presets = isCost ? COST_PRESETS : RANGE_PRESETS;
  const v = (value === undefined || value === null) ? '' : String(value);
  const free = v !== '' && !presets.includes(v);
  const opt = (val, label, sel) => `<option value="${escapeHtml(val)}" ${sel ? 'selected' : ''}>${escapeHtml(label)}</option>`;
  const options = opt('', '－', v === '') + presets.map(p => opt(p, p, v === p)).join('') + opt('自由枠', '自由枠', free);
  return `<select class="range-sel${isCost ? ' cost-sel' : ''}" ${locked ? 'disabled' : ''} style="${free ? 'display:none;' : ''}" onchange="onRangeSelChange(this)">${options}</select><input type="text" class="${inputClass}" value="${escapeHtml(v)}" placeholder="${isCost ? 'コスト' : '射程'}" ${locked ? 'readonly' : ''} onblur="onRangeFreeBlur(this)" style="${free ? '' : 'display:none;'}">`;
}
function onRangeSelChange(sel) {
  const inp = sel.parentElement && sel.parentElement.querySelector('input[type="text"]');
  if (!inp) return;
  if (sel.value === '自由枠') {
    inp.value = '';
    sel.style.display = 'none';
    inp.style.display = '';
    try { inp.focus(); } catch (e) {}
  } else {
    inp.value = sel.value;
  }
  inp.dispatchEvent(new Event('change', { bubbles: true })); // 効果の記憶・編集の記録などに、変更を伝える
}
// 自由枠の文字欄が空のまま枠の外を押したら、選択欄に戻す
function onRangeFreeBlur(inp) {
  if (!inp || inp.readOnly || (inp.value || '').trim() !== '') return;
  inp.value = '';
  syncRangeSelect(inp);
}
// 文字欄の値を、プログラムから書き換えたあと、選択欄の表示を合わせる
function syncRangeSelect(inp) {
  const sel = inp && inp.parentElement && inp.parentElement.querySelector('select.range-sel');
  if (!sel) return;
  const v = inp.value || '';
  const free = v !== '' && !presetsForInput(inp).includes(v);
  sel.value = free ? '自由枠' : v;
  sel.style.display = free ? 'none' : '';
  inp.style.display = free ? '' : 'none';
}

// レベルは1・2・3から選ぶ(保存データにそれ以外の値があっても、選択肢に加えて失わない)
function buildLevelOptionsHtml(selected) {
  const cur = String(selected === undefined || selected === null || selected === '' ? '1' : selected);
  const list = ['1', '2', '3'];
  if (!list.includes(cur)) list.push(cur);
  return list.map(v => `<option value="${escapeHtml(v)}" ${v === cur ? 'selected' : ''}>${escapeHtml(v)}</option>`).join('');
}

// 一覧にあるが、効果が書かれていないパーツ(タイミング・コスト・射程が空のもの)は、分類・Lv・タイミング・コスト・射程を自分で書けるようにする(名前は変えられない)
function isEffectlessListedPart(name) {
  try {
    const all = [].concat(...Object.values(typeof EXTRA_PARTS_DB !== 'undefined' ? EXTRA_PARTS_DB : {}), typeof COMMON_EXTRA_PARTS !== 'undefined' ? COMMON_EXTRA_PARTS : []);
    const p = all.find(x => x && x.name === name);
    return !!(p && !p.memo && !p.timing && !p.cost && !p.range);
  } catch (e) { return false; }
}
function unlockEffectlessPart(tr, name, isEditable) {
  try {
    if (isEditable || !isEffectlessListedPart(name)) return;
    ['.p-type', '.p-level', '.p-timing'].forEach(s => { const e = tr.querySelector(s); if (e) e.disabled = false; });
    ['.p-cost', '.p-range'].forEach(s => { const e = tr.querySelector(s); if (e) { e.readOnly = false; e.disabled = false; } });
    tr.querySelectorAll('.range-sel').forEach(e => { e.disabled = false; });
    tr.querySelectorAll('.p-timing option[value=""], .range-sel option[value=""]').forEach(o => { o.textContent = '（未選択）'; }); // 空の選択肢は、「－」ではなく「（未選択）」と表示する
    tr.classList.add('effectless-part');
  } catch (e) { /* 書けるようにできなくても、パーツは足される */ }
}
function addPartRow(tbody, name, type, level, timing, cost, range, memo, isEditable, defaultLoc = '頭部', tag = '') {
  const tr = document.createElement('tr');
  tr.className = 'part-row';
  const readOnlyAttr = isEditable ? '' : 'readonly';
  const disabledAttr = isEditable ? '' : 'disabled';

  const locations = ['頭部', '腕部', '胴部', '脚部'];
  const locOptions = locations.map(loc => `<option value="${loc}" ${loc === defaultLoc ? 'selected' : ''}>${loc}</option>`).join('');

  tr.innerHTML = `
    <td><input type="checkbox" class="p-broken" onchange="togglePartBreak(this)"></td>
    <td class="p-used-cell"><input type="checkbox" class="p-used" onchange="togglePartUsed(this)"></td>
    <td class="color-col"><select class="p-tag" onchange="onManeuverCategoryChange(this)">${buildCategoryOptions(tag)}</select></td>
    <td><select class="p-location" style="padding:2px;font-size:0.75rem;" onchange="onPartLocationChange(this)">${locOptions}</select></td>
    <td><input type="text" value="${escapeHtml(name)}" class="p-name" ${readOnlyAttr} onfocus="selectDefaultPartName(this)"></td>
    <td>
      <select class="p-type" ${disabledAttr} onchange="calcTotals()">
        ${type === '' ? '<option value="" selected>（未選択）</option>' : ''}${['基本','武装','変異','改造','たからもの'].map(t => `<option ${type===t?'selected':''}>${t}</option>`).join('')}
      </select>
    </td>
    <td><select class="p-level" ${disabledAttr} onchange="calcTotals()">${buildLevelOptionsHtml(level)}</select></td>
    <td><select class="p-timing" ${disabledAttr} onchange="updatePartUsedCheckboxVisibility(this.closest('tr'))">${buildTimingOptionsHtml(timing)}</select></td>
    <td>${buildRangeCellHtml('p-cost', cost, !isEditable)}</td>
    <td>${buildRangeCellHtml('p-range', range, !isEditable)}</td>
    <td class="col-op"><span class="op-stack"><span class="move-btns"><button type="button" class="move-btn" title="1つ上へ動かします(いちばん上のときは、ひとつ上の部位の最後へ)" aria-label="1つ上へ" onclick="movePartRow(this,-1)">▲</button><button type="button" class="move-btn" title="1つ下へ動かします(いちばん下のときは、ひとつ下の部位の先頭へ)" aria-label="1つ下へ" onclick="movePartRow(this,1)">▼</button></span><button type="button" class="chouai-btn" title="押すと「寵愛点で取得した」印が付きます(金色になります)。もう一度押すと外れます" onclick="toggleChouaiAcq(this)">寵</button><button type="button" class="other-btn" title="押すと「シナリオ中に獲得した」印が付きます(青緑になります)。寵愛点は使わず、上限だけ1増えます。もう一度押すと外れます" onclick="toggleOtherAcq(this)">獲得</button><button type="button" class="del" onclick="removeRowWithUndo(this, calcTotals)">X</button></span></td>
  `;
  tbody.appendChild(tr);
  unlockEffectlessPart(tr, name, isEditable);
  if (type === '' || (isEditable && !range)) tr.querySelectorAll('.range-sel option[value=""]').forEach(o => { o.textContent = '（未選択）'; }); // 分類が未選択の行は、射程の空も「（未選択）」と表示する
  syncTreasureLevel(tr);
  syncChouaiEligibility(tr);
  updatePartUsedCheckboxVisibility(tr);

  const memoTr = document.createElement('tr');
  memoTr.className = 'part-memo-row';
  const memoHasContent = !!(memo || '').trim();
  // 読み取り専用（カタログ由来）で効果メモが元々空のものは、初期状態では「+ 効果メモを追加」ボタンだけを見せ、
  // 押した時だけ入力欄を出す（完全に隠すと後から書き足せなくなるため）
  if (!isEditable && !memoHasContent) {
    memoTr.innerHTML = `<td colspan="11">
      <button type="button" class="add-memo-btn unregistered edit-only" onclick="revealPartMemo(this)">データ未登録：+ 効果メモを追加</button>
      <textarea class="p-memo" style="display:none;" oninput="onManeuverMemoInput(this, '.p-tag')" onfocus="setTimeout(() => autoResizeTextarea(this), 80)" placeholder="効果メモ"></textarea>
    </td>`;
    tr.classList.add('standalone-row'); // 2段目が畳まれている間は、1段目の下線を通常通り出す
  } else {
    memoTr.innerHTML = `<td colspan="11"><textarea class="p-memo" ${readOnlyAttr} oninput="onManeuverMemoInput(this, '.p-tag')" onfocus="setTimeout(() => autoResizeTextarea(this), 80)" placeholder="効果メモ">${escapeHtml(memo)}</textarea></td>`;
  }
  tbody.appendChild(memoTr);

  applyCategoryColorToRow(tr, tag);
  applyCategoryColorToRow(memoTr, tag);
  autoResizeTextarea(memoTr.querySelector('.p-memo'));
  markDirty();
  calcTotals();
}

// --- パーツ(マニューバ)の並べ替え：▲▼で1つずつ動かす。いちばん端で押すと、隣の部位に移る。「配置部位」を変えても、その部位へ移る ---
const PART_SEC_IDS = ['head', 'arm', 'body', 'leg'];
const PART_SEC_LOC = { head: '頭部', arm: '腕部', body: '胴部', leg: '脚部' };
function partMemoRowOf(tr) {
  const n = tr && tr.nextElementSibling;
  return (n && n.classList.contains('part-memo-row')) ? n : null;
}
function flashMovedPart(tr) {
  try {
    const memoTr = partMemoRowOf(tr);
    tr.classList.add('moved-flash'); if (memoTr) memoTr.classList.add('moved-flash');
    setTimeout(() => { tr.classList.remove('moved-flash'); if (memoTr) memoTr.classList.remove('moved-flash'); }, 1100);
    tr.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  } catch (e) { /* 目印や画面の移動に失敗しても、並べ替え自体は済んでいる */ }
}
// 本体行(tr)と効果メモ行を、1組のまま別の場所へ動かす。beforeNode が null なら tbody の最後へ
function relocatePartPair(tr, tbody, beforeNode) {
  const memoTr = partMemoRowOf(tr);
  tbody.insertBefore(tr, beforeNode);
  if (memoTr) tbody.insertBefore(memoTr, beforeNode);
  const secId = (tbody.id || '').replace('parts-tbody-', '');
  const sel = tr.querySelector('.p-location');
  if (sel && PART_SEC_LOC[secId]) sel.value = PART_SEC_LOC[secId];
}
function afterPartMoved(tr) {
  markDirty();
  try { calcTotals(); } catch (e) {}
  try { if (typeof updateExtraPartOptions === 'function') updateExtraPartOptions(); } catch (e) {}
  flashMovedPart(tr);
}
function movePartRow(btn, dir) {
  const tr = btn && btn.closest ? btn.closest('tr.part-row') : null;
  if (!tr || !tr.parentNode) return;
  const tbody = tr.parentNode;
  const snapshot = (() => { try { return JSON.stringify(getFullData()); } catch (e) { return null; } })();
  try {
    const rows = Array.from(tbody.querySelectorAll(':scope > tr.part-row'));
    const i = rows.indexOf(tr);
    const secIdx = PART_SEC_IDS.indexOf((tbody.id || '').replace('parts-tbody-', ''));
    let moved = false;
    if (dir < 0) {
      if (i > 0) { pushUndoSnapshot(); relocatePartPair(tr, tbody, rows[i - 1]); moved = true; }
      else if (secIdx > 0) {
        const to = document.getElementById('parts-tbody-' + PART_SEC_IDS[secIdx - 1]);
        if (to) { pushUndoSnapshot(); relocatePartPair(tr, to, null); moved = true; }
      } else { showToast('いちばん上です'); return; }
    } else {
      if (i >= 0 && i < rows.length - 1) {
        const nextMemo = partMemoRowOf(rows[i + 1]);
        pushUndoSnapshot();
        relocatePartPair(tr, tbody, nextMemo ? nextMemo.nextSibling : null);
        moved = true;
      } else if (secIdx >= 0 && secIdx < PART_SEC_IDS.length - 1) {
        const to = document.getElementById('parts-tbody-' + PART_SEC_IDS[secIdx + 1]);
        if (to) { pushUndoSnapshot(); relocatePartPair(tr, to, to.firstChild); moved = true; }
      } else { showToast('いちばん下です'); return; }
    }
    if (moved) afterPartMoved(tr);
  } catch (e) {
    // 途中で失敗したときは、動かす前の状態に戻す
    try { if (snapshot) applyData(JSON.parse(snapshot)); } catch (e2) {}
    showToast('並べ替えに失敗しました。元の並びに戻しました');
  }
}
function onPartLocationChange(sel) {
  const tr = sel && sel.closest ? sel.closest('tr.part-row') : null;
  if (!tr || !tr.parentNode) return;
  const secId = Object.keys(PART_SEC_LOC).find(k => PART_SEC_LOC[k] === sel.value);
  const to = secId ? document.getElementById('parts-tbody-' + secId) : null;
  if (!to || to === tr.parentNode) return;
  try {
    // 元に戻せるよう、部位を変える前の状態で記録する(このときセレクトは、もう新しい値になっているので、一時的に戻す)
    const newVal = sel.value, oldLoc = PART_SEC_LOC[String(tr.parentNode.id || '').replace('parts-tbody-', '')];
    if (oldLoc) sel.value = oldLoc;
    pushUndoSnapshot();
    sel.value = newVal;
    relocatePartPair(tr, to, null);
    afterPartMoved(tr);
  } catch (e) {
    showToast('部位を移せませんでした');
  }
}

function togglePartBreak(checkbox) {
  const tr = checkbox.closest('tr');
  const memoTr = tr.nextElementSibling && tr.nextElementSibling.classList.contains('part-memo-row') ? tr.nextElementSibling : null;
  const typeSelect = tr.querySelector('.p-type');
  const isTreasure = typeSelect && typeSelect.value === 'たからもの';

  if (checkbox.checked && isTreasure) {
    // Undoで壊れる前の状態に戻せるよう、一時的にチェックを外した状態でスナップショットを取ってから取り除く
    checkbox.checked = false;
    pushUndoSnapshot();
    checkbox.checked = true;

    const name = tr.querySelector('.p-name')?.value || 'たからもの';
    if (memoTr) memoTr.remove();
    tr.remove();
    markDirty();
    calcTotals();
    calcActionValue();
    alert(`「${name}」は損傷したため、所持パーツから取り除かれました。`);
    return;
  }

  tr.classList.toggle('broken', checkbox.checked);
  if (memoTr) memoTr.classList.toggle('broken', checkbox.checked);
  calcActionValue();
}

// メモ欄のテキストから「最大行動値+N」の合計を抽出する
function extractActionBonus(memoText) {
  // 全角の「＋」「２」や、空白が入った書き方（「最大行動値 ＋ 2」）も読む
  const text = String(memoText || '')
    .replace(/[０-９]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
    .replace(/[＋﹢]/g, '+');
  let sum = 0;
  const re = /最大行動値\s*\+\s*(\d+)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const n = parseInt(m[1], 10);
    if (!isNaN(n)) sum += n;
  }
  return sum;
}

// 基本行動値 ＋ 損傷していないパーツの「最大行動値+N」の合計を自動計算して反映する
function calcActionValue() {
  const baseInput = document.getElementById('act-base');
  const base = parseInt(baseInput && baseInput.value, 10) || 0;

  let bonus = 0;
  const contributions = [];
  document.querySelectorAll('#parts-container tr.part-row').forEach(tr => {
    const isBroken = tr.querySelector('.p-broken')?.checked;
    if (isBroken) return; // 損傷しているパーツの効果は反映しない
    const memoTr = tr.nextElementSibling;
    const memo = (memoTr && memoTr.classList.contains('part-memo-row')) ? (memoTr.querySelector('.p-memo')?.value || '') : '';
    const partBonus = extractActionBonus(memo);
    if (partBonus !== 0) {
      const name = tr.querySelector('.p-name')?.value || '';
      contributions.push({ name, amount: partBonus });
      bonus += partBonus;
    }
  });

  const total = base + bonus;
  const actInput = document.getElementById('act');
  if (actInput) actInput.value = total;

  const breakdownEl = document.getElementById('act-breakdown');
  if (breakdownEl) {
    const partsText = contributions
      .map(c => `+${c.name}${c.amount}`)
      .join('');
    breakdownEl.textContent = `（基本${base}${partsText}）`;
  }

  return total;
}

// マニューバの「使用」チェックは、「オート」「アクション」の時は非表示にする
// （常時効果や毎ターンの主行動は、損傷と違って使う/使わないの管理が不要なため）
const PART_USED_HIDE_TIMINGS = ['オート', 'アクション'];

function updatePartUsedCheckboxVisibility(tr) {
  if (!tr) return;
  const timingInput = tr.querySelector('.p-timing');
  const usedCell = tr.querySelector('.p-used-cell');
  const usedCb = tr.querySelector('.p-used');
  if (!timingInput || !usedCell || !usedCb) return;

  const shouldHide = PART_USED_HIDE_TIMINGS.includes((timingInput.value || '').trim());
  usedCb.style.visibility = shouldHide ? 'hidden' : 'visible';
  if (shouldHide && usedCb.checked) {
    usedCb.checked = false;
    togglePartUsed(usedCb);
  }
}

function togglePartUsed(checkbox) {
  const tr = checkbox.closest('tr');
  tr.classList.toggle('used', checkbox.checked);
  if (tr.nextElementSibling && tr.nextElementSibling.classList.contains('part-memo-row')) {
    tr.nextElementSibling.classList.toggle('used', checkbox.checked);
  }
}

function resetUsed() {
  pushUndoSnapshot();
  document.querySelectorAll('#parts-container tr input.p-broken').forEach(cb => {
    cb.checked = false;
    const tr = cb.closest('tr');
    tr.classList.remove('broken');
    if (tr.nextElementSibling && tr.nextElementSibling.classList.contains('part-memo-row')) {
      tr.nextElementSibling.classList.remove('broken');
    }
  });
  markDirty();
  calcActionValue();
}

// 戦闘終了：使用チェックを外し、希望すれば損傷も直す（「元に戻す」で戻せる）
function endBattle() {
  if (!confirm('戦闘終了：使用チェックをすべて外します。\nよろしいですか？')) return;
  const hasBroken = document.querySelector('#parts-container input.p-broken:checked');
  const repair = hasBroken && confirm('損傷しているパーツも、すべて修復しますか？\n（OK＝修復する／キャンセル＝損傷はそのまま）');
  resetPartUsedFlags(true);
  if (repair) {
    document.querySelectorAll('#parts-container tr input.p-broken').forEach(cb => {
      cb.checked = false;
      const tr = cb.closest('tr');
      tr.classList.remove('broken');
      if (tr.nextElementSibling && tr.nextElementSibling.classList.contains('part-memo-row')) tr.nextElementSibling.classList.remove('broken');
    });
    markDirty();
    calcActionValue();
  }
}

function resetPartUsedFlags(skipConfirm) {
  // 表示モードには「元に戻す」ボタンが出ないので、押し間違いを防ぐために確認する
  if (skipConfirm !== true && document.body.classList.contains('view-mode') && !confirm('使用チェックをすべて外します。よろしいですか？')) return;
  pushUndoSnapshot();
  document.querySelectorAll('#parts-container tr input.p-used').forEach(cb => {
    cb.checked = false;
    const tr = cb.closest('tr');
    tr.classList.remove('used');
    if (tr.nextElementSibling && tr.nextElementSibling.classList.contains('part-memo-row')) {
      tr.nextElementSibling.classList.remove('used');
    }
  });
  // スキル側の使用チェックも一緒に解除する
  document.querySelectorAll('#skill-tbody tr input.skill-used').forEach(cb => {
    cb.checked = false;
    const tr = cb.closest('tr');
    tr.classList.remove('used');
    if (tr.nextElementSibling && tr.nextElementSibling.classList.contains('skill-memo-row')) {
      tr.nextElementSibling.classList.remove('used');
    }
  });
  markDirty();
}



// --- 部位ごとの残りパーツ数と、固定バーの行動値・損傷数 ---
function updatePartCounts() {
  let allTotal = 0, allBroken = 0;
  // 固定バーの損傷数：基本パーツ（分類が「基本」）、たからもの（分類が「たからもの」）、強化パーツ（それ以外）に分けて数える
  const grp = { base: { n: 0, b: 0 }, ext: { n: 0, b: 0 }, tre: { n: 0, b: 0 } };
  ['head', 'arm', 'body', 'leg'].forEach(id => {
    const tbody = document.getElementById(`parts-tbody-${id}`);
    const el = document.getElementById(`part-count-${id}`);
    if (!tbody || !el) return;
    const rows = tbody.querySelectorAll('tr.part-row');
    const broken = Array.from(rows).filter(tr => tr.querySelector('.p-broken')?.checked).length;
    const alive = rows.length - broken;
    allTotal += rows.length; allBroken += broken;
    rows.forEach(tr => {
      const ty = tr.querySelector('.p-type')?.value;
      const g = ty === '基本' ? grp.base : (ty === 'たからもの' ? grp.tre : grp.ext);
      g.n++;
      if (tr.querySelector('.p-broken')?.checked) g.b++;
    });
    el.textContent = `残り ${alive}/${rows.length}`;
    el.classList.toggle('low', rows.length > 0 && alive === 0);
  });
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  set('bar-broken-base', grp.base.b); set('bar-parts-base', grp.base.n);
  set('bar-broken-ext', grp.ext.b); set('bar-parts-ext', grp.ext.n);
  set('bar-broken-tre', grp.tre.b); set('bar-parts-tre', grp.tre.n);
  set('bar-act', document.getElementById('act')?.value || '0');
}

(function () {
  // 最大行動値を計算し直したとき（損傷・パーツ追加など）に、一緒に更新する
  const baseCalc = calcActionValue;
  calcActionValue = function () {
    const r = baseCalc.apply(this, arguments);
    updatePartCounts();
    return r;
  };
  let timer = null;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(updatePartCounts, 30); };
  document.addEventListener('change', schedule);
  document.addEventListener('DOMContentLoaded', () => {
    const c = document.getElementById('parts-container');
    if (c) new MutationObserver(schedule).observe(c, { childList: true, subtree: true });
    schedule();
  });
})();


// 自由メモの折りたたみ
function toggleFreeMemo(force) {
  const body = document.getElementById('free-memo-body');
  if (!body) return;
  const fold = (typeof force === 'boolean') ? force : body.style.display !== 'none';
  body.style.display = fold ? 'none' : '';
  const chev = document.getElementById('free-memo-chev');
  if (chev) chev.textContent = fold ? '▸' : '▾';
  const pv = document.getElementById('free-memo-preview');
  if (pv) {
    const t = (document.getElementById('free-memo').value || '').replace(/\s+/g, ' ').trim();
    pv.textContent = fold && t ? '— ' + (t.length > 24 ? t.slice(0, 24) + '…' : t) : '';
  }
  try { localStorage.setItem('necro_memo_fold', fold ? '1' : '0'); } catch (e) {}
}
window.addEventListener('load', () => { try { if (localStorage.getItem('necro_memo_fold') === '1') toggleFreeMemo(true); } catch (e) {} });

// 「たからもの」に設定したマニューバの名前を覚えておく（保管所テキストの取り込みで、data.jsに無くても「たからもの」にするため）
function getKnownTreasureNames() {
  try { const a = JSON.parse(localStorage.getItem('necro_treasure_names') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}
document.addEventListener('change', e => {
  const sel = e.target;
  if (!sel || !sel.matches || !sel.matches('.p-type')) return;
  const tr = sel.closest('tr');
  const name = (tr?.querySelector('.p-name')?.value || '').trim();
  if (!name) return;
  try {
    const set = new Set(getKnownTreasureNames());
    if (sel.value === 'たからもの') set.add(name); else set.delete(name);
    localStorage.setItem('necro_treasure_names', JSON.stringify([...set].slice(-200)));
  } catch (err) {}
});

// 「たからもの」にはレベルが無いので、Lvの欄は「-」にして触れなくする(種別を変えたら、Lvの選択肢を元に戻す)
function syncTreasureLevel(tr) {
  try {
    const type = tr.querySelector('.p-type')?.value || '';
    const lv = tr.querySelector('.p-level');
    if (!lv) return;
    if (type === 'たからもの') {
      lv.innerHTML = '<option value="">-</option>';
      lv.value = '';
      lv.disabled = true;
      tr.classList.add('treasure-nolevel');
    } else if (tr.classList.contains('treasure-nolevel')) {
      lv.innerHTML = buildLevelOptionsHtml('1');
      lv.disabled = tr.querySelector('.p-type')?.disabled ? true : false;
      tr.classList.remove('treasure-nolevel');
    }
  } catch (e) { /* Lvの表示を直せなくても、ほかの動きには影響しない */ }
}
// 「基本」「たからもの」のパーツは、寵愛点では取らないので、「寵」ボタンと印の対象外にする(種別を変えたときも追従する)
function syncChouaiEligibility(tr) {
  if (!tr) return;
  const type = tr.querySelector('.p-type')?.value || '';
  const off = (type === '基本' || type === 'たからもの');
  tr.classList.toggle('no-chouai', off);
  if (off && (tr.classList.contains('chouai-acq') || tr.classList.contains('other-acq'))) { tr.classList.remove('chouai-acq'); tr.classList.remove('other-acq'); try { calcTotals(); } catch (e) {} }
}
document.addEventListener('change', e => {
  const sel = e.target;
  if (sel && sel.matches && sel.matches('.p-type')) { syncTreasureLevel(sel.closest('tr')); syncChouaiEligibility(sel.closest('tr')); }
});
