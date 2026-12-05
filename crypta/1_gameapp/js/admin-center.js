// admin-center.js
// 管理者センター: 管理者用の、すべての機能を、1か所に、まとめたページ。
//   色は、来た面（表面＝黄色 / 裏面＝紺）に、そろえる（admin.html?side=back）。上の切り替えで、変えられる
//   ・いまの状態（表面・裏面）  ・進み具合と開閉（表面 / 裏面 のタブ）  ・確認用の設定
//   ・crypta.zip のダウンロード  ・試し用の設定  ・バックアップ  ・ファイルの点検  ・ほかのツール  ・情報
import { fetchData, fetchBundle, dataKey, setIn, DATA_FILE_REPO, JSON_OVERRIDE_PREFIX } from './paths.js';
import './texts.js';
import { requireAdmin, TOOLS, OVERRIDE_PREFIX, overrideKeys } from './admin.js';
import { makeZip, downloadBlob } from './zip.js';
import { loadStages } from './stages.js';
import { loadDialogue } from './dialogue.js';
import { ATK_STAGES } from './atk3-stages.js';
import { ATK_KEY, RANK_KEY } from './atk-progress.js';
if (!requireAdmin()) await new Promise(() => {}); // 管理者モードでなければ、ここで止める

const $root = document.getElementById('center');
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
const btn = (label, onClick, cls = '') => {
  const b = el('button', `ac-btn ${cls}`, label);
  b.type = 'button';
  b.addEventListener('click', () => onClick(b));
  return b;
};
const statusEl = () => el('p', 'ac-status');
const say = (p, msg, cls = '') => { p.textContent = msg; p.className = `ac-status ${cls}`; };
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch { /* 同上 */ } };
const lsJson = (k, d) => { try { return JSON.parse(lsGet(k) ?? '') ?? d; } catch { return d; } };
const card = (title, note, parent = $root) => {
  const c = el('section', 'ac-card');
  c.append(el('h2', null, title));
  if (note) c.append(el('p', 'ac-note', note));
  parent.append(c);
  return c;
};
async function fetchJson(path) {
  const res = await fetchData(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path} を読み込めませんでした（${res.status}）`);
  return res.json();
}

/* ======================= 面（表面 / 裏面）と、色 ======================= */
const SIDE_KEY = 'crypta:admin:side';
const qSide = new URLSearchParams(location.search).get('side');
if (qSide === 'back' || qSide === 'front') { try { sessionStorage.setItem(SIDE_KEY, qSide); } catch { /* 続ける */ } }
let side = qSide ?? (() => { try { return sessionStorage.getItem(SIDE_KEY); } catch { return null; } })() ?? 'front';
function applySide() {
  document.body.classList.toggle('side-back', side === 'back');
  const logo = document.querySelector('.site-logo'); if (logo) logo.href = side === 'back' ? 'attacker.html' : 'index.html';
  const top = document.querySelector('.header-link'); if (top) { top.href = side === 'back' ? 'attacker.html' : 'index.html'; top.textContent = side === 'back' ? '裏面のトップへ' : 'トップへ'; }
}

/* ======================= 進み具合（表面・裏面） ======================= */
const PROGRESS_KEY = 'crypta:progress';
const EPI_KEY = 'crypta:epilogue:read';
const DEV_KEY = 'crypta:dev';
const SOL_KEY = 'crypta:showSolution';
const NOTICE_KEY = 'crypta:atk:notice';
let FRONT = [];
const frontMain = () => FRONT.filter((s) => !s.tutorial && !s.epilogue);
const frontProg = () => lsJson(PROGRESS_KEY, {});
const backDone = () => lsJson(ATK_KEY, []);
const backRank = () => lsJson(RANK_KEY, {});
const backOpen = () => lsGet(EPI_KEY) === '1' && frontMain().every((s) => frontProg()[s.id]?.rating === 'S');

/* ======================= いまの状態 ======================= */
let summaryEl;
function drawSummary() {
  if (!summaryEl) return;
  summaryEl.replaceChildren();
  const fp = frontProg();
  const fDone = FRONT.filter((s) => fp[s.id]?.done || fp[s.id]).length;
  const fS = frontMain().filter((s) => fp[s.id]?.rating === 'S').length;
  const bd = backDone();
  const box = (title, rows, cls) => {
    const b = el('div', `ac-sum ${cls}`);
    b.append(el('h3', null, title));
    const dl = el('dl', 'ac-kv');
    rows.forEach(([k, v, ok]) => { dl.append(el('dt', null, k)); const dd = el('dd', ok === undefined ? null : ok ? 'is-ok' : 'is-ng', v); dl.append(dd); });
    b.append(dl);
    return b;
  };
  summaryEl.append(
    box('表面（Alice と Bob）', [
      ['クリア', `${fDone} / ${FRONT.length}`],
      ['S 評価', `${fS} / ${frontMain().length}`],
      ['エピローグ', lsGet(EPI_KEY) === '1' ? '読んだ' : 'まだ', lsGet(EPI_KEY) === '1'],
    ], 'is-front'),
    box('裏面（Eve と Mallory）', [
      ['裏面', backOpen() ? '開いている' : '閉じている（表面の全ステージ S ＋ エピローグ）', backOpen()],
      ['クリア', `${ATK_STAGES.filter((s) => bd.includes(s.id)).length} / ${ATK_STAGES.length}`],
      ['注意画面', lsGet(NOTICE_KEY) === '1' ? '確認済み' : 'まだ'],
    ], 'is-back'),
  );
}

/* ======================= 進み具合と開閉（表面 / 裏面 のタブ） ======================= */
function buildProgressCard() {
  const c = card('進み具合と開閉', 'ステージを、クリア済みにしたり、評価をつけたりできます。上のタブで、表面と裏面を切り替えます。解放前のステージは、トップページから見えません（確認したいときは、下の「確認用の設定」で、全ステージを解放）。');
  const tabs = el('div', 'ac-tabs'); tabs.setAttribute('role', 'tablist');
  const body = el('div', 'ac-tabbody');
  c.append(tabs, body);
  const status = statusEl();
  let tab = side;
  const draw = () => {
    tabs.replaceChildren();
    [['front', '表面（Alice と Bob）'], ['back', '裏面（Eve と Mallory）']].forEach(([k, t]) => {
      const b = btn(t, () => { tab = k; draw(); }, `ac-tab is-${k}${tab === k ? ' is-on' : ''}`); b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(tab === k)); tabs.append(b);
    });
    body.replaceChildren();
    if (tab === 'front') drawFront(body, status); else drawBack(body, status);
    body.append(status);
  };
  draw();
}
function stageTable(rows) {
  const table = el('table', 'ac-table');
  table.append(Object.assign(el('thead'), { innerHTML: '<tr><th>ステージ</th><th>クリア済み</th><th>評価</th><th></th></tr>' }));
  const tb = el('tbody');
  const out = rows.map((r) => {
    const tr = el('tr');
    const check = el('input'); check.type = 'checkbox'; check.checked = r.done; check.setAttribute('aria-label', `${r.title} クリア済み`);
    const sel = el('select'); sel.setAttribute('aria-label', `${r.title} 評価`);
    ['', 'S', 'A', 'B', 'C'].forEach((v) => sel.append(Object.assign(el('option', null, v || '（なし）'), { value: v })));
    sel.value = r.rating ?? '';
    const open = el('a', null, '開く'); open.href = r.href; open.target = '_blank'; open.rel = 'noopener';
    const td = (...n) => { const t = el('td'); t.append(...n); return t; };
    const name = el('span'); name.append(el('span', 'ac-num', r.num), el('strong', null, r.title));
    tr.append(td(name), td(check), td(sel), td(open));
    tb.append(tr);
    return { id: r.id, check, sel };
  });
  table.append(tb);
  return [table, out];
}
function drawFront(body, status) {
  const fp = frontProg();
  const [table, rows] = stageTable(FRONT.map((s) => ({
    id: s.id, num: s.tutorial ? '入門' : s.epilogue ? 'エピローグ' : String(parseInt(s.id.replace(/\D/g, ''), 10) || s.id), title: s.title ?? s.id,
    done: Boolean(fp[s.id]?.done || fp[s.id]), rating: fp[s.id]?.rating, href: `simulator.html?stage=${s.id}`,
  })));
  const apply = () => {
    const next = {};
    rows.forEach((r) => { if (r.check.checked) next[r.id] = { rating: r.sel.value || 'S', objectives: ['A'], done: true }; });
    lsSet(PROGRESS_KEY, JSON.stringify(next));
    say(status, `表面の進み具合を、保存しました（クリア済み ${Object.keys(next).length} 件）。`, 'is-ok'); drawSummary();
  };
  const row = el('div', 'ac-row');
  row.append(
    btn('この内容で、保存', apply, 'is-main'),
    btn('すべて、クリア済み（S）にする', () => { rows.forEach((r) => { r.check.checked = true; r.sel.value = 'S'; }); apply(); }),
    btn('表面の記録を、すべて消す', () => { if (!window.confirm('表面の、クリアの記録を、消します。よいですか？')) return; rows.forEach((r) => { r.check.checked = false; r.sel.value = ''; }); lsDel(PROGRESS_KEY); say(status, '消しました。', 'is-ok'); drawSummary(); }),
  );
  body.append(table, row);
}
function drawBack(body, status) {
  const done = backDone(); const rank = backRank();
  const [table, rows] = stageTable(ATK_STAGES.map((s) => ({
    id: s.id, num: s.label, title: s.title, done: done.includes(s.id), rating: rank[s.id], href: `attack.html?stage=${s.id}`,
  })));
  const apply = () => {
    const d = rows.filter((r) => r.check.checked).map((r) => r.id);
    const rk = {}; rows.forEach((r) => { if (r.sel.value) rk[r.id] = r.sel.value; });
    lsSet(ATK_KEY, JSON.stringify(d)); lsSet(RANK_KEY, JSON.stringify(rk));
    say(status, `裏面の進み具合を、保存しました（クリア済み ${d.length} 件）。`, 'is-ok'); drawSummary();
  };
  const note = el('p', 'ac-note', backOpen() ? '裏面は、いま開いています。' : '裏面は、いま閉じています。開く条件：表面の全ステージで S ＋ 表面のエピローグを読む（下の「確認用の設定」で、すぐ開く状態にできます）。');
  const row = el('div', 'ac-row');
  row.append(
    btn('この内容で、保存', apply, 'is-main'),
    btn('すべて、クリア済み（S）にする', () => { rows.forEach((r) => { r.check.checked = true; r.sel.value = 'S'; }); apply(); }),
    btn('裏面の記録を、すべて消す', () => { if (!window.confirm('裏面の、クリアの記録を、消します。よいですか？')) return; rows.forEach((r) => { r.check.checked = false; r.sel.value = ''; }); lsDel(ATK_KEY); lsDel(RANK_KEY); say(status, '消しました。', 'is-ok'); drawSummary(); }),
  );
  body.append(note, table, row);
}

/* ======================= 確認用の設定（表面・裏面 共通） ======================= */
function buildSettingsCard() {
  const c = card('確認用の設定', 'この端末だけの設定です。発表や確認のときに使います。');
  const status = statusEl();
  const list = el('div', 'ac-switches');
  const toggle = (key, label, desc) => {
    const on = () => lsGet(key) === '1';
    const b = el('button', 'ac-switch'); b.type = 'button';
    const draw = () => { b.classList.toggle('is-on', on()); b.setAttribute('aria-pressed', String(on())); b.replaceChildren(el('span', 'ac-switch-dot'), el('strong', null, label), el('span', 'ac-switch-state', on() ? 'オン' : 'オフ'), el('small', null, desc)); };
    b.addEventListener('click', () => { if (on()) lsDel(key); else lsSet(key, '1'); draw(); drawSummary(); });
    draw(); list.append(b);
  };
  toggle(DEV_KEY, '全ステージを解放（表面・裏面）', '前のステージをクリアしなくても、すべて遊べる。裏面も、開く条件なしで入れる。');
  toggle(SOL_KEY, '想定解ボタンを、最初から出す（表面）', '表面のステージで、答えの例を、すぐ見られる。');
  toggle(EPI_KEY, '表面のエピローグを、読んだことにする', '裏面が開く条件の1つ。');
  toggle(NOTICE_KEY, '裏面の注意画面を、確認済みにする', '裏面に入るときの、注意の画面を出さない。');
  const row = el('div', 'ac-row');
  row.append(
    btn('裏面が開く状態にする', () => {
      const fp = frontProg();
      FRONT.forEach((s) => { fp[s.id] = { ...(typeof fp[s.id] === 'object' ? fp[s.id] : {}), rating: 'S', objectives: ['A'], done: true }; });
      lsSet(PROGRESS_KEY, JSON.stringify(fp)); lsSet(EPI_KEY, '1');
      say(status, '表面を全部 S、エピローグを既読にしました。裏面が開きます。ページを読み込み直すと、表にも反映されます。', 'is-ok'); drawSummary();
    }, 'is-main'),
    btn('はじめから（表面・裏面の記録を、全部消す）', () => {
      if (!window.confirm('表面と裏面の、クリアの記録・エピローグの既読を、全部消します。よいですか？')) return;
      [PROGRESS_KEY, EPI_KEY, ATK_KEY, RANK_KEY, NOTICE_KEY].forEach(lsDel);
      say(status, '全部、消しました。ページを読み込み直すと、表にも反映されます。', 'is-ok'); drawSummary();
    }),
  );
  c.append(list, row, status);
}

/* ======================= 試し用の設定（上書き） ======================= */
const OV = {
  dialogue: { key: `${OVERRIDE_PREFIX}dialogue`, label: 'セリフ（content/dialogue.json）' },
  names: { key: `${OVERRIDE_PREFIX}names`, label: '名前（content/names.json）' },
  theme: { key: `${OVERRIDE_PREFIX}theme`, label: 'CSS（css/theme.css）' },
};
const activeOverrides = () => Object.entries(OV).filter(([, o]) => lsGet(o.key));

/* ======================= zip のダウンロード ======================= */
const enc = new TextEncoder();
async function collectFiles(setProgress) {
  const man = await fetchJson('content/files.json');
  const list = [...man.files];
  const files = new Map();
  const missing = [];
  let done = 0;
  const queue = [...list];
  const worker = async () => {
    while (queue.length) {
      const path = queue.shift();
      try {
        const res = await fetch(`../${path}`, { cache: 'no-cache' });
        if (res.ok) files.set(path, new Uint8Array(await res.arrayBuffer()));
        else missing.push(path);
      } catch {
        missing.push(path);
      }
      done += 1;
      setProgress(done, list.length);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return { files, missing };
}

// この端末に、保存されている、変更（書きかけの下書き・試し用の設定）の、一覧
function savedChanges() {
  const out = [];
  const pushIf = (key, path, label) => { const v = lsGet(key); if (v) out.push({ key, path, label, value: v }); };
  [['dialogue', 'content/dialogue.json', 'セリフ'], ['names', 'content/names.json', '名前'], ['parts', 'content/parts.json', 'ブロックの説明'],
    ['glossary', 'content/glossary.json', '用語集'], ['uitexts', 'content/ui-texts.json', '画面の文章']].forEach(([k, path, label]) => {
    pushIf(`${OVERRIDE_PREFIX}${k}`, path, `${label}（試し）`);
    pushIf(`crypta:draft:${k}`, path, `${label}（書きかけ）`);
  });
  let keys = [];
  try { keys = Object.keys(localStorage); } catch { keys = []; }
  keys.filter((k) => k.startsWith(`${OVERRIDE_PREFIX}stage:`)).forEach((k) => pushIf(k, `content/stages/${k.split(':').pop()}.json`, `ステージの文章 ${k.split(':').pop()}（試し）`));
  keys.filter((k) => k.startsWith(`${OVERRIDE_PREFIX}stagejson:`)).forEach((k) => pushIf(k, `stages/${k.split(':').pop()}.json`, `ステージの設定 ${k.split(':').pop()}（試し）`));
  keys.filter((k) => k.startsWith('crypta:draft:stage:')).forEach((k) => pushIf(k, `content/stages/${k.split(':').pop()}.json`, `ステージの文章 ${k.split(':').pop()}（書きかけ）`));
  keys.filter((k) => k.startsWith('crypta:draft:raw:')).forEach((k) => pushIf(k, `stages/${k.split(':').pop()}.json`, `ステージの設定 ${k.split(':').pop()}（書きかけ）`));
  [['atk-ui', '裏面の画面の文字'], ['atk-stages', '裏面のステージ']].forEach(([k, label]) => pushIf(`${OVERRIDE_PREFIX}${k}`, `content/${k}.json`, `${label}（試し）`));
  // 「JSON の編集」で試した、まとまり（いちばん後に、まるごと置き換える）
  keys.filter((k) => k.startsWith(JSON_OVERRIDE_PREFIX)).sort().forEach((k) => {
    const name = k.slice(JSON_OVERRIDE_PREFIX.length);
    const v = lsGet(k); if (v) out.push({ key: k, keyPath: [name], label: `JSON「${name}」（試し）`, value: v });
  });
  return out;
}

// 「変更後」: この端末の、変更を、ファイルに、反映する
function applyOverrides(files) {
  const changed = [];
  const dec = new TextDecoder();
  let data = null;
  try { data = JSON.parse(dec.decode(files.get(DATA_FILE_REPO))); } catch { data = null; }
  savedChanges().forEach((c) => {
    const key = c.keyPath ?? dataKey(c.path);
    if (!data || !key) return;
    try { setIn(data, key, JSON.parse(c.value)); if (!changed.includes(c.label)) changed.push(c.label); } catch { /* 読めない下書きは、飛ばす */ }
  });
  const css = lsGet(OV.theme.key);
  if (css) { files.set('1_gameapp/css/theme.css', enc.encode(css)); changed.push('1_gameapp/css/theme.css'); }
  if (data && changed.length) { files.set(DATA_FILE_REPO, enc.encode(`${JSON.stringify(data, null, 1)}\n`)); changed.push(DATA_FILE_REPO); }
  return changed;
}

const toEntries = (files, prefix) => [...files.entries()].map(([name, data]) => ({ name: `${prefix}${name}`, data }));
// GitHub Pages に、そのまま置ける形（3_docs/tools/make_zip.py と同じ）:
//   index.html（crypta/ へ飛ばす入口）・.nojekyll・crypta/（ゲームのすべてのファイル）
const PAGES_INDEX = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>CRYPTA</title>
  <meta http-equiv="refresh" content="0; url=crypta/1_gameapp/index.html">
  <link rel="canonical" href="crypta/1_gameapp/index.html">
  <script>
    // 付いている ?dev=1 などは、そのまま引き継ぐ
    location.replace('crypta/1_gameapp/index.html' + location.search + location.hash);
  </${'script'}>
</head>
<body>
  <p>自動で移動しない場合は、<a href="crypta/1_gameapp/index.html">ここをクリック</a>してください。</p>
</body>
</html>
`;
const pagesEntries = (files, top = '') => [
  { name: `${top}index.html`, data: enc.encode(PAGES_INDEX) },
  { name: `${top}.nojekyll`, data: new Uint8Array(0) },
  ...toEntries(files, `${top}crypta/`),
];

function buildDownloadCard() {
  const c = card('crypta.zip のダウンロード', 'ゲームの、すべてのファイル（表面・裏面とも）を、1つの zip にして、ダウンロードします。展開して出てくる index.html・.nojekyll・crypta フォルダを、そのまま、リポジトリのいちばん上に置くと、GitHub Pages で遊べます（index.html が crypta に飛ばします）。「データだけ」は、crypta フォルダの上に、重ねて置きます。');
  const saved = savedChanges();
  const labels = [...new Set([...saved.map((x) => x.label), ...activeOverrides().filter(([id]) => id === 'theme').map(([, o]) => o.label)])];
  c.append(el('p', 'ac-note', labels.length
    ? `「変更後」に入る、この端末の、変更（自動保存した書きかけも、含みます）: ${labels.join(' / ')}`
    : '「変更後」に入る変更は、ありません（いまは、変更前と、同じ中身になります）。'));
  const status = statusEl();
  const row = el('div', 'ac-row');
  const run = async (mode) => {
    const all = [...row.querySelectorAll('button')];
    all.forEach((x) => { x.disabled = true; });
    try {
      say(status, 'ファイルを、集めています…');
      const { files, missing } = await collectFiles((d, t) => say(status, `ファイルを、集めています… ${d} / ${t}`));
      const entries = [];
      let changed = [];
      if (mode === 'content') {
        const copy = new Map(files);
        changed = applyOverrides(copy);
        const only = new Map([...copy].filter(([path]) => path.startsWith('2_content-stages/') || changed.includes(path)));
        entries.push(...toEntries(only, 'crypta/'));
      }
      if (mode === 'before' || mode === 'both') entries.push(...pagesEntries(files, mode === 'both' ? 'before/' : ''));
      if (mode === 'after' || mode === 'both') {
        const copy = new Map(files);
        changed = applyOverrides(copy);
        entries.push(...pagesEntries(copy, mode === 'both' ? 'after/' : ''));
      }
      const blob = makeZip(entries);
      const name = { before: 'crypta-before.zip', after: 'crypta-after.zip', both: 'crypta-both.zip', content: 'crypta-content.zip' }[mode];
      downloadBlob(blob, name);
      const mb = (blob.size / 1048576).toFixed(1);
      say(status, `${name}（${entries.length} ファイル・${mb} MB）を、ダウンロードしました。${changed.length ? ` 変更後に反映したファイル: ${changed.join('、')}` : ''}${missing.length ? ` 見つからなかったファイル: ${missing.length} 個（${missing.slice(0, 3).join('、')}…）` : ''}`, missing.length ? 'is-ng' : 'is-ok');
    } catch (err) {
      say(status, `ダウンロードできませんでした: ${err.message}`, 'is-ng');
    }
    all.forEach((x) => { x.disabled = false; });
  };
  row.append(
    btn('データ（crypta.json）だけ（変更後）', () => run('content'), 'is-main'),
    btn('変更前（いまのファイルのまま）', () => run('before')),
    btn('変更後（この端末の変更を、反映）', () => run('after')),
    btn('両方（before と after の2つのフォルダ）', () => run('both')),
  );
  c.append(row, status);
}

/* ======================= バックアップ ======================= */
function buildBackupCard() {
  const c = card('バックアップ', 'この端末の、保存データ（表面・裏面のクリアの記録・保存した回路・既読・設定・編集画面の書きかけ）を、ファイルに書き出したり、読み込んだりします。端末を変えるときや、ブラウザのデータを消す前の、控えに使います。');
  const status = statusEl();
  const file = el('input'); file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
  const keys = () => { try { return Object.keys(localStorage).filter((k) => k.startsWith('crypta:') && !k.startsWith(OVERRIDE_PREFIX)); } catch { return []; } };
  const row = el('div', 'ac-row');
  row.append(
    btn('書き出す', () => {
      const data = {};
      keys().forEach((k) => { data[k] = lsGet(k); });
      downloadBlob(new Blob([`${JSON.stringify({ app: 'crypta', savedAt: new Date().toISOString(), data }, null, 2)}\n`], { type: 'application/json' }), 'crypta-save.json');
      say(status, `${Object.keys(data).length} 件を、書き出しました（crypta-save.json）。`, 'is-ok');
    }, 'is-main'),
    btn('読み込む', () => file.click()),
  );
  file.addEventListener('change', async () => {
    const f = file.files[0];
    if (!f) return;
    try {
      const obj = JSON.parse(await f.text());
      if (obj.app !== 'crypta' || typeof obj.data !== 'object') throw new Error('CRYPTA のバックアップでは、ありません');
      if (!window.confirm(`${Object.keys(obj.data).length} 件を、読み込みます。いまの、保存データは、上書きされます。よいですか？`)) return;
      Object.entries(obj.data).forEach(([k, v]) => { if (k.startsWith('crypta:')) lsSet(k, v); });
      say(status, '読み込みました。', 'is-ok'); drawSummary();
    } catch (err) {
      say(status, `読み込めませんでした: ${err.message}`, 'is-ng');
    }
    file.value = '';
  });
  c.append(row, file, status, el('p', 'ac-note', `いま、保存されているデータ: ${keys().length} 件`));
}

/* ======================= ファイルの点検 ======================= */
function buildCheckCard() {
  const c = card('ファイルの点検', 'ゲームの、すべてのファイルが、あるか、JSON の書き方に、まちがいがないか、表面・裏面のステージが読み込めるかを、調べます（書き換えたあとの、確認に）。');
  const status = statusEl();
  const list = el('ul', 'ac-list');
  const add = (ok, text) => list.append(Object.assign(el('li', ok ? 'is-ok' : 'is-ng'), { textContent: text }));
  c.append(btn('点検する', async (b) => {
    b.disabled = true;
    list.replaceChildren();
    say(status, '調べています…');
    let bad = 0;
    try {
      const man = await fetchJson('content/files.json');
      add(true, `ファイルの一覧（crypta.json の files）: ${man.files.length} 件（${man.generated ?? ''}）`);
      const missing = [];
      const jsons = man.files.filter((f) => f.endsWith('.json'));
      const queue = [...man.files];
      await Promise.all(Array.from({ length: 8 }, async () => {
        while (queue.length) {
          const f = queue.shift();
          try { const r = await fetch(`../${f}`, { method: 'HEAD', cache: 'no-cache' }); if (!r.ok) missing.push(f); } catch { missing.push(f); }
        }
      }));
      if (missing.length) { bad += missing.length; missing.forEach((f) => add(false, `見つからないファイル: ${f}`)); } else add(true, '一覧の、すべてのファイルが、あります。');
      let parsed = 0;
      for (const f of jsons) {
        try { JSON.parse(await (await fetch(`../${f}`, { cache: 'no-cache' })).text()); parsed += 1; } catch (err) { bad += 1; add(false, `JSON の書き方に、まちがい: ${f}（${err.message}）`); }
      }
      add(parsed === jsons.length, `JSON の書き方: ${parsed} / ${jsons.length} 件が、正しい`);
      const names = await fetchJson('content/names.json');
      const lack = ['Alice', 'Bob', 'Eve', 'Mallory'].filter((k) => !names.names?.[k]);
      add(lack.length === 0, lack.length ? `名前（names.json）に、足りない項目: ${lack.join('、')}` : '名前（names.json）: 4 人とも、あります。');
      if (lack.length) bad += 1;
      const stages = await loadStages();
      add(stages.length > 0, `表面のステージ: ${stages.length} 件を、読み込めました。`);
      const noQuiz = ATK_STAGES.filter((s) => !s.quiz).map((s) => s.label);
      add(ATK_STAGES.length > 0, `裏面のステージ: ${ATK_STAGES.length} 件を、読み込めました。`);
      add(noQuiz.length === 0, noQuiz.length ? `裏面で、確認クイズがないステージ: ${noQuiz.join('、')}` : '裏面: すべてのステージに、確認クイズがあります。');
      const ids = new Set(stages.map((s) => s.id));
      const badLink = ATK_STAGES.filter((s) => s.quiz?.link && !ids.has(s.quiz.link.stage)).map((s) => `${s.label}→${s.quiz.link.stage}`);
      if (badLink.length) bad += 1;
      add(badLink.length === 0, badLink.length ? `裏面のクイズから、表面へのリンク先が、見つからない: ${badLink.join('、')}` : '裏面のクイズから、表面へのリンク先: すべて、あります。');
    } catch (err) {
      bad += 1;
      add(false, `点検できませんでした: ${err.message}`);
    }
    say(status, bad ? `${bad} 件の、問題が、見つかりました。` : '問題は、見つかりませんでした。', bad ? 'is-ng' : 'is-ok');
    b.disabled = false;
  }, 'is-main'), status, list);
}

/* ======================= JSON の編集（crypta.json の、どのまとまりでも） ======================= */
// まとまりの説明（並べる順番も、これ）
const SECTION_INFO = {
  'ui-texts': '画面の文字（表面）: ホーム・用語集・シミュレータのボタン・見出し・小さいタグ・判定の文など。「元の文 → 新しい文」',
  names: 'キャラクターの名前（文章のどこに出ても、置き換わる）',
  dialogue: 'セリフ（表面のチュートリアル・ステージの会話）',
  stageTexts: 'ステージの文章（表面の各ステージの、題・状況・解説・クイズ）',
  stages: 'ステージの設定（表面の各ステージの、部品・クリア条件）',
  glossary: '用語集（単語帳）の用語と説明',
  parts: '部品（ブロック）の説明',
  characters: 'キャラクター画像の設定',
  logo: 'ロゴ',
  admin: '管理者モードの設定',
  'atk-ui': '画面の文字（裏面）: ボタン・見出し・決まり文句・ホーム',
  'atk-stages': '裏面のステージ（文章・手がかり・操作・クイズ）',
};
// 古い「試し」のキー（同じまとまりを、別の画面で試したもの）。JSON の試しを保存するときに、消して、ぶつからないようにする
const LEGACY_OV = { dialogue: ['dialogue'], names: ['names'], parts: ['parts'], glossary: ['glossary'], 'ui-texts': ['uitexts'], 'atk-ui': ['atk-ui'], 'atk-stages': ['atk-stages'], stages: ['stagejson:'], stageTexts: ['stage:'] };
function dropLegacy(name) {
  let keys = [];
  try { keys = Object.keys(localStorage); } catch { keys = []; }
  const dropped = [];
  (LEGACY_OV[name] ?? []).forEach((suffix) => {
    const full = `${OVERRIDE_PREFIX}${suffix}`;
    keys.filter((k) => (suffix.endsWith(':') ? k.startsWith(full) : k === full)).forEach((k) => { lsDel(k); dropped.push(k); });
  });
  return dropped;
}
async function buildJsonCard() {
  const c = card('JSON の編集（すべての文字・設定）', 'crypta.json の、まとまりを選んで、そのまま書き換えます。表面（ホーム・単語帳・小さいタグも）・裏面の、画面に出る文字は、すべて、ここのどれかに入っています。「この端末で試す」は、管理者モードの、この端末だけに反映します。zip の「変更後」にも入ります。');
  let original = {};
  try { original = await fetchBundle(); } catch { original = {}; }
  const names = [...Object.keys(SECTION_INFO).filter((k) => k in original), ...Object.keys(original).filter((k) => !(k in SECTION_INFO) && !k.startsWith('_') && k !== 'files')];
  const row = el('div', 'ac-row');
  const sel = el('select', 'ac-select');
  names.forEach((n) => { const o = el('option', null, n); o.value = n; sel.append(o); });
  const info = el('p', 'ac-note');
  const ta = el('textarea', 'ac-json'); ta.spellcheck = false; ta.rows = 22; ta.setAttribute('data-raw', '');
  const status = statusEl();
  const keyOf = () => `${JSON_OVERRIDE_PREFIX}${sel.value}`;
  const load = () => {
    const ov = lsGet(keyOf());
    info.textContent = `${SECTION_INFO[sel.value] ?? ''}${ov ? '　（いまは「試し」の中身を表示しています）' : ''}`;
    let v = original[sel.value];
    if (ov) { try { v = JSON.parse(ov); } catch { /* 元を出す */ } }
    ta.value = JSON.stringify(v, null, 2);
    say(status, '');
  };
  const parse = () => {
    try { return { ok: true, v: JSON.parse(ta.value) }; } catch (err) { say(status, `JSON の形が、まちがっています: ${err.message}`, 'is-ng'); return { ok: false }; }
  };
  sel.addEventListener('change', load);
  row.append(sel,
    btn('形を確かめる', () => { if (parse().ok) say(status, '形は、正しいです。', 'is-ok'); }),
    btn('この端末で試す', () => {
      const r = parse(); if (!r.ok) return;
      const same = JSON.stringify(r.v) === JSON.stringify(original[sel.value]);
      if (same) { lsDel(keyOf()); say(status, '元と同じなので、試しは、ありません。', 'is-ok'); load(); return; }
      if (!lsSet(keyOf(), JSON.stringify(r.v))) { say(status, '保存できませんでした（端末の容量が、足りないかもしれません）。', 'is-ng'); return; }
      const dropped = dropLegacy(sel.value);
      say(status, `「${sel.value}」を、この端末で試します。ゲームのページを開き直すと、反映されます。${dropped.length ? `（同じまとまりの、古い試し ${dropped.length} 件は、消しました）` : ''}`, 'is-ok');
    }, 'is-main'),
    btn('元に戻す', () => { lsDel(keyOf()); load(); say(status, `「${sel.value}」の、試しを消して、元の中身に戻しました。`, 'is-ok'); }),
    btn('この まとまりを保存', () => {
      const r = parse(); if (!r.ok) return;
      downloadBlob(new Blob([`${JSON.stringify(r.v, null, 1)}\n`], { type: 'application/json' }), `crypta-${sel.value}.json`);
    }),
  );
  c.append(row, info, ta, status);
  load();
}

/* ======================= 試し用の設定 ======================= */
function buildOverrideCard() {
  const c = card('試し用の設定', 'JSON の編集・文章の編集・CSS などで、「試し」として、この端末だけに、反映している内容です。ふつうのプレイヤーには、影響しません。');
  const list = el('ul', 'ac-list');
  const status = statusEl();
  const labelOf = (k) => {
    const id = k.slice(OVERRIDE_PREFIX.length);
    const known = Object.values(OV).find((o) => o.key === k);
    if (known) return known.label;
    if (id.startsWith('json:')) return `JSON「${id.slice(5)}」`;
    return id;
  };
  const draw = () => {
    list.replaceChildren();
    const ov = overrideKeys().sort();
    if (!ov.length) { list.append(Object.assign(el('li'), { textContent: '試し用の設定は、ありません。' })); return; }
    ov.forEach((k) => {
      const li = el('li');
      li.append(`${labelOf(k)}（${Math.round((lsGet(k) ?? '').length / 1024 * 10) / 10} KB）　`);
      li.append(btn('消す', () => { lsDel(k); draw(); say(status, `${labelOf(k)} の、試しを、消しました。`, 'is-ok'); }));
      list.append(li);
    });
  };
  draw();
  const row = el('div', 'ac-row');
  row.append(btn('すべて、消す', () => { overrideKeys().forEach(lsDel); draw(); say(status, 'すべて、消しました。', 'is-ok'); }));
  c.append(list, row, status);
}

/* ======================= 情報 ======================= */
async function buildInfoCard() {
  const c = card('情報');
  const kv = el('dl', 'ac-kv');
  const add = (k, v) => kv.append(el('dt', null, k), el('dd', null, String(v)));
  try {
    const man = await fetchJson('content/files.json');
    add('ファイル数', `${man.files.length}（一覧の日付: ${man.generated ?? '-'}）`);
    add('ステージ数', `表面 ${FRONT.length} ／ 裏面 ${ATK_STAGES.length}`);
    const d = await fetchJson('content/dialogue.json');
    const cnt = (o) => Object.entries(o).reduce((n, [k, v]) => n + (k.startsWith('_') ? 0 : (v && typeof v === 'object' ? (typeof v.text === 'string' ? 1 : cnt(v)) : 1)), 0);
    add('セリフの数', cnt(d));
    add('裏面の手がかり（？）', ATK_STAGES.reduce((n, s) => n + (s.clues?.length ?? 0), 0));
    add('用語の数', (await fetchJson('content/glossary.json')).terms?.length ?? '-');
    const ui = await fetchJson('content/ui-texts.json');
    add('画面の文章（ui-texts）', Object.entries(ui).filter(([k]) => !k.startsWith('_')).reduce((n, [, m]) => n + Object.keys(m).length, 0));
  } catch (err) { add('読み込み', `できませんでした（${err.message}）`); }
  let bytes = 0;
  try { Object.keys(localStorage).forEach((k) => { bytes += k.length + (localStorage.getItem(k) ?? '').length; }); } catch { /* 数えられなくても、続けられる */ }
  add('この端末の保存データ', `${Math.round(bytes / 1024 * 10) / 10} KB`);
  add('ブラウザ', navigator.userAgent.slice(0, 80));
  c.append(kv);
}

/* ======================= ページ ======================= */
async function init() {
  applySide();
  try { await loadDialogue(); } catch { /* 題が読めなくても、続ける */ }
  try { FRONT = await loadStages(); } catch { FRONT = []; }
  const head = el('div', 'ac-head');
  const ttl = el('div');
  ttl.append(el('h1', null, '管理者センター'), el('p', 'ac-lead', '表面・裏面の、すべての管理機能です。管理者モードは、トップページを開き直すか、タブを閉じると、終わります。'));
  const sw = el('div', 'ac-side'); sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', '色');
  const drawSw = () => {
    sw.replaceChildren(el('span', 'ac-side-h', '色'));
    [['front', '表面'], ['back', '裏面']].forEach(([k, t]) => sw.append(btn(t, () => { side = k; try { sessionStorage.setItem(SIDE_KEY, k); } catch { /* 続ける */ } applySide(); drawSw(); }, `ac-side-b${side === k ? ' is-on' : ''}`)));
  };
  drawSw();
  head.append(ttl, sw);
  $root.replaceChildren(head);
  summaryEl = el('div', 'ac-summary'); $root.append(summaryEl); drawSummary();
  buildProgressCard();
  buildSettingsCard();
  buildDownloadCard();
  buildJsonCard();
  buildOverrideCard();
  buildBackupCard();
  buildCheckCard();
  const tools = card('ほかの管理者用ツール');
  const grid = el('div', 'ac-tools');
  TOOLS.forEach((g) => g.items.filter((t) => t.href !== 'admin.html').forEach((t) => {
    const a = el('a', 'admin-tool');
    a.href = t.href;
    a.append(el('strong', null, t.title), el('span', null, t.desc));
    grid.append(a);
  }));
  tools.append(grid);
  await buildInfoCard();
}
init();
