// atk3-data.js  裏面の文章とステージを、crypta.json から読む
//   crypta.json の "atk-stages"＝裏面のステージ（文章・手がかり・操作・クイズ）
//   crypta.json の "atk-ui"    ＝裏面の画面に出る文字（ボタン・見出し・決まり文句）
//   文の中の {名前} は、そのときの値に置き換わる（例：{text}＝のぞいた文字、{v}＝入力した文字）
import { fetchData, getIn } from './paths.js';

async function load(name) {
  try {
    // 管理者モードの「試し」（この端末だけ）があれば、それを使う
    if (sessionStorage.getItem('crypta:admin') === '1') {
      const raw = localStorage.getItem(`crypta:override:${name}`);
      if (raw) return JSON.parse(raw);
    }
  } catch { /* 読めなければ、ふつうのファイル */ }
  try {
    const r = await fetchData(`content/${name}.json`, { cache: 'no-cache' });
    if (r.ok) return await r.json();
  } catch (err) { console.error(`[atk3-data] ${name} を読み込めませんでした`, err); }
  return null;
}

export const ATK_UI = (await load('atk-ui')) ?? {};
export const ATK_STAGE_DATA = (await load('atk-stages')) ?? { stages: [] };

// t('pc.title') → ATK_UI.pc.title。{名前} を vars で置き換える。見つからなければ、キーをそのまま出す（抜けに気づけるように）
export function t(key, vars = {}) {
  const v = getIn(ATK_UI, key.split('.'));
  const s = typeof v === 'string' ? v : key;
  return s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? String(vars[k]) : m));
}
