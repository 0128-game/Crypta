// paths.js
// データ（文章・ステージ）は、すべて 2_content-stages/crypta.json の、1つのファイルにまとめてある。
//   ゲームの中では、これまでどおり 'content/dialogue.json'・'content/stages/stage01.json'・'stages/stage01.json' のような名前で読む。
//   その名前を、crypta.json の中の「まとまり」に読み替えるのが、ここ。
//     content/<名前>.json        → crypta.json の <名前>（dialogue・ui-texts・glossary など）
//     content/stages/<id>.json   → crypta.json の stageTexts.<id>（ステージの文章）
//     stages/<id>.json           → crypta.json の stages.<id>（ステージの設定）
export const DATA_ROOT = '../2_content-stages/';
export const DATA_FILE = `${DATA_ROOT}crypta.json`;
export const DATA_FILE_REPO = '2_content-stages/crypta.json'; // リポジトリの中での場所（zip・点検用）
export const dataUrl = (p) => (/^(content|stages)\//.test(String(p)) ? DATA_ROOT + p : p);

// 'content/dialogue.json' などを、crypta.json の中の場所に読み替える（データでなければ null）
export function dataKey(p) {
  const s = String(p);
  let m = /^content\/stages\/([^/]+)\.json$/.exec(s); if (m) return ['stageTexts', decodeURIComponent(m[1])];
  m = /^stages\/([^/]+)\.json$/.exec(s); if (m) return ['stages', decodeURIComponent(m[1])];
  m = /^content\/([^/]+)\.json$/.exec(s); if (m) return [m[1]];
  return null;
}
// 管理者センターの「JSON の編集」で「この端末で試す」にした、まとまり（crypta:override:json:<名前>）。
//   管理者モードのときだけ、crypta.json の、そのまとまりを、まるごと置き換えて使う（ふつうのプレイヤーには、影響しない）
export const JSON_OVERRIDE_PREFIX = 'crypta:override:json:';
function applyJsonOverrides(data) {
  try {
    if (sessionStorage.getItem('crypta:admin') !== '1') return data;
    Object.keys(localStorage).filter((k) => k.startsWith(JSON_OVERRIDE_PREFIX)).forEach((k) => {
      try { data[k.slice(JSON_OVERRIDE_PREFIX.length)] = JSON.parse(localStorage.getItem(k)); } catch { /* 読めない試しは、飛ばす */ }
    });
  } catch { /* 使えなければ、ふつうのファイル */ }
  return data;
}
// crypta.json を探す場所。ふつうは ../2_content-stages/crypta.json（フォルダの形のまま置いたとき）。
//   公開のしかたで、場所がずれても動くように、ほかの場所も、順に試す
//   （1_gameapp だけを公開したとき → 1_gameapp/2_content-stages/ か 1_gameapp/crypta.json に置けば読める）
// まず、この paths.js の場所（…/1_gameapp/js/）から数えた場所。リポジトリのいちばん上でも、crypta フォルダの中でも、同じように見つかる
const HERE_DATA = (() => { try { return new URL('../../2_content-stages/crypta.json', import.meta.url).href; } catch { return DATA_FILE; } })();
export const DATA_CANDIDATES = [HERE_DATA, DATA_FILE, '2_content-stages/crypta.json', 'crypta.json', '/2_content-stages/crypta.json', '../crypta.json'];
export let dataError = '';
export async function fetchBundle() { // 試し（上書き）を入れない、ファイルそのままの中身
  const tried = [];
  for (const url of DATA_CANDIDATES) {
    try {
      const r = await fetch(url, { cache: 'no-cache' });
      if (r.ok) {
        const text = await r.text();
        try { return JSON.parse(text); } catch (err) { tried.push(`${url}（JSON の書き方のまちがい: ${err.message}）`); continue; }
      }
      tried.push(`${url}（HTTP ${r.status}）`);
    } catch (err) { tried.push(`${url}（${err.message}）`); }
  }
  dataError = `crypta.json が見つかりませんでした。試した場所: ${tried.join(' / ')}`;
  console.error(`[paths] ${dataError}`);
  throw new Error(dataError);
}
let bundle = null;
export function loadBundle(force = false) {
  if (!bundle || force) {
    bundle = fetchBundle().then(applyJsonOverrides);
    bundle.catch(() => { bundle = null; });
  }
  return bundle;
}
export const getIn = (obj, keys) => keys.reduce((o, k) => (o == null ? undefined : o[k]), obj);
export function setIn(obj, keys, v) { const last = keys[keys.length - 1]; keys.slice(0, -1).reduce((o, k) => (o[k] ??= {}), obj)[last] = v; }
// fetch の代わり：データの名前なら、crypta.json の中から返す（Response の形で）。それ以外は、ふつうの fetch
export async function fetchData(p, opts = {}) {
  const key = dataKey(p);
  if (!key) return fetch(dataUrl(p), opts);
  try {
    const value = getIn(await loadBundle(), key);
    if (value === undefined) return new Response('', { status: 404 });
    return new Response(opts.method === 'HEAD' ? null : JSON.stringify(value), { status: 200, headers: { 'Content-Type': 'application/json' } });
  } catch {
    return new Response('', { status: 404 });
  }
}
