// テスト版 → 公開版 への反映を、1コマンドで行う。
// 使い方（テスト版のフォルダの一番上で）:
//   node tools/release.mjs --public ../doll-sekkeizukan --entry "更新内容の文章" [--entry "もう1件"] [--date 2026/12/20] [--dry]
//   node tools/release.mjs --public ../doll-sekkeizukan --check        （ずれがないかだけ調べる）
// やること: ファイルのコピー / ?v= の番号を1つ上げる / 計測タグを残す / 更新履歴（サイトとREADME）を追加 / 差の確認
// やらないこと: git の commit と push（最後に表示するコマンドを、自分で実行してください）
import fs from 'node:fs'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
const args = process.argv.slice(2); const get = k => { const r = []; for (let i = 0; i < args.length; i++) if (args[i] === k) r.push(args[++i]); return r; };
const has = k => args.includes(k);
const SRC = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const pubArg = get('--public')[0]; if (!pubArg) { console.error('--public <公開版のフォルダ> を指定してください'); process.exit(2); }
const PUB = path.resolve(pubArg); const dry = has('--dry'), checkOnly = has('--check');
const entries = get('--entry'); const today = new Date(); const pad = n => String(n).padStart(2, '0');
const date = get('--date')[0] || `${today.getFullYear()}/${pad(today.getMonth() + 1)}/${pad(today.getDate())}`;
if (!fs.existsSync(path.join(PUB, 'index.html'))) { console.error('公開版のフォルダに index.html がありません: ' + PUB); process.exit(2); }
const SKIP = new Set(['.git', '.github', 'tests', 'tools', 'node_modules', 'MAINTAINING.md', 'package.json', 'package-lock.json', 'index.html', 'README.md', '.DS_Store']);
const read = f => fs.readFileSync(f, 'utf8');
const datedLi = t => t.split('\n').filter(l => /^\s*<li>\d{4}\/\d\d\/\d\d /.test(l));
const datedMd = t => t.split('\n').filter(l => /^- \d{4}\/\d\d\/\d\d /.test(l));
const mostCommonV = t => { const c = {}; for (const m of t.matchAll(/\?v=(\d+)/g)) c[m[1]] = (c[m[1]] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0]; };
const GC = l => /data-goatcounter/.test(l);

// --- 1. 組み立て（メモリ上） ---
const srcHtml = read(path.join(SRC, 'index.html')), pubHtml = read(path.join(PUB, 'index.html'));
const srcMd = read(path.join(SRC, 'README.md')), pubMd = read(path.join(PUB, 'README.md'));
const pubV = Number(mostCommonV(pubHtml)), srcV = mostCommonV(srcHtml);
if (!pubV || !srcV) { console.error('?v= の番号が見つかりません'); process.exit(2); }
const newV = checkOnly ? pubV : pubV + 1;
const entryLis = entries.map(e => `      <li>${date} ${e}</li>`), entryMds = entries.map(e => `- ${date} ${e}`);

// index.html: テスト版を土台に、公開版にだけある更新履歴と計測タグを足す
let html = srcHtml.split(`?v=${srcV}`).join(`?v=${newV}`);
const srcLi = new Set(datedLi(srcHtml).map(l => l.trim()));
const extraLi = datedLi(pubHtml).filter(l => !srcLi.has(l.trim()));
const lines = html.split('\n'); const lastDated = lines.map((l, i) => /^\s*<li>\d{4}\/\d\d\/\d\d /.test(l) ? i : -1).filter(i => i >= 0).pop();
if (lastDated === undefined) { console.error('更新履歴の場所が見つかりません（index.html に「<li>2026/..」の行がない）'); process.exit(2); }
lines.splice(lastDated + 1, 0, ...extraLi, ...entryLis);
html = lines.join('\n');
const gc = pubHtml.split('\n').find(GC);
if (gc && !html.split('\n').some(GC)) { const i = html.lastIndexOf('</body>'); html = i >= 0 ? html.slice(0, i) + gc + '\n' + html.slice(i) : html + '\n' + gc + '\n'; }
if (!gc) console.warn('注意: 公開版に計測タグ(data-goatcounter)が見つかりません');

// README.md
const srcMdSet = new Set(datedMd(srcMd).map(l => l.trim()));
const extraMd = datedMd(pubMd).filter(l => !srcMdSet.has(l.trim()));
const mdLines = srcMd.split('\n'); const lastMd = mdLines.map((l, i) => /^- \d{4}\/\d\d\/\d\d /.test(l) ? i : -1).filter(i => i >= 0).pop();
if (lastMd === undefined) { console.error('README に更新履歴の行（- 2026/..）が見つかりません'); process.exit(2); }
mdLines.splice(lastMd + 1, 0, ...extraMd, ...entryMds);
const md = mdLines.join('\n');

// --- 2. 差の確認（意図しない差がないか） ---
const strip = t => t.split('\n').filter(l => !/^\s*<li>\d{4}\/\d\d\/\d\d /.test(l) && !GC(l)).join('\n').replace(/\?v=\d+/g, '?v=X');
const diffOk = strip(html) === strip(srcHtml);
const liIdx = datedLi(html).map(l => l.trim().replace(/^<li>|<\/li>$/g, '')), mdIdx = datedMd(md).map(l => l.slice(2).trim());
const sameLog = liIdx.length === mdIdx.length && liIdx.every(x => mdIdx.includes(x));
console.log(`公開版 ?v=${pubV} → ?v=${newV}　追加する更新履歴: ${entries.length}件（日付 ${date}）`);
if (!diffOk) { console.error('エラー: index.html に、想定外の差があります（処理を中止します）'); process.exit(1); }
if (!sameLog) { console.error('エラー: サイトとREADMEの更新履歴が一致しません（処理を中止します）'); process.exit(1); }

// ファイル一覧の差
const list = d => fs.readdirSync(d, { withFileTypes: true }).filter(e => !SKIP.has(e.name)).map(e => e.name);
const copyList = list(SRC); const changed = [];
const same = (a, b) => { try { return fs.statSync(a).isDirectory() ? JSON.stringify(walk(a)) === JSON.stringify(walk(b)) : Buffer.compare(fs.readFileSync(a), fs.readFileSync(b)) === 0; } catch { return false; } };
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [[path.join(d, e.name).slice(d.length), fs.readFileSync(path.join(d, e.name)).toString('base64')]]);
for (const n of copyList) if (!same(path.join(SRC, n), path.join(PUB, n))) changed.push(n);
if (html !== pubHtml) changed.push('index.html'); if (md !== pubMd) changed.push('README.md');
console.log(changed.length ? '変わるファイル:\n  ' + changed.join('\n  ') : '変わるファイルはありません');
if (checkOnly) { console.log(changed.length ? '→ テスト版と公開版にずれがあります' : '→ ずれなし'); process.exit(changed.length ? 1 : 0); }
if (!entries.length) console.warn('注意: --entry がありません（更新履歴は追加されません）');
if (dry) { console.log('（--dry なので、書き込みはしていません）'); process.exit(0); }

// --- 3. 書き込み ---
for (const n of copyList) fs.cpSync(path.join(SRC, n), path.join(PUB, n), { recursive: true });
fs.writeFileSync(path.join(PUB, 'index.html'), html); fs.writeFileSync(path.join(PUB, 'README.md'), md);
for (const f of fs.readdirSync(PUB).filter(f => f.endsWith('.js'))) execFileSync(process.execPath, ['--check', path.join(PUB, f)]);
console.log('\n反映しました。公開するには、次を実行してください:\n  cd ' + PUB + '\n  git add -A && git commit -m "公開版を更新(' + date + ')" && git push');
