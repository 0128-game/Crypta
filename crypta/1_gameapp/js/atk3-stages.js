// atk3-stages.js  裏面（イブ・マロリー）のステージ
//   中身（文章・手がかり・操作・クイズ）は、すべて crypta.json の "atk-stages" にある。ここは、それを動く形にするだけ。
//   書き方は、crypta.json の "atk-stages" の "_書き方" を参照。
//
//   条件（need・hide・live など）は、文字で書く：
//     "has:akey"     持ち物 akey を持っている
//     "on:swapped"   できごと swapped が起きた
//     "opened:board" 「？」board を調べた
//     先頭に "!" で、その反対。配列にすると「全部」
//   効果（effects）は、上から順に行う：
//     { "give": { "id", "kind", "title", "text" } }  持ち物をパソコンに入れる
//     { "set": "swapped" }                            できごとを起こす
//     { "toast": ["文", …] }                          画面に短く出す
//     { "say": "文" }                                 パソコンの結果に「できた」として出す
//     { "win": ["文", …] }                            成功で終わる
import { normJa } from './atk2-stages.js';
import { ATK_STAGE_DATA } from './atk3-data.js';

export { normJa };

const list = (x) => (x == null ? [] : [].concat(x));
export function cond(spec) {
  const parts = list(spec);
  return (c) => parts.every((p) => {
    const not = p.startsWith('!'); const [k, id] = (not ? p.slice(1) : p).split(':');
    const v = k === 'has' ? c.has(id) : k === 'on' ? c.on(id) : k === 'opened' ? c.opened(id) : false;
    return not ? !v : v;
  });
}
const fill = (s, vars) => String(s).replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
function run(effects, c) {
  for (const e of list(effects)) {
    if (e.give) c.give({ ...e.give });
    if (e.set) c.set(e.set);
    if (e.toast) c.toast(list(e.toast));
    if (e.say) c.say(e.say);
    if (e.win) { c.win(list(e.win)); return; }
  }
}
const act = (a) => ({ ...a, hide: a.hide ? cond(a.hide) : undefined, do: (c) => run(a.effects, c) });

function build(src) {
  const st = { ...src };
  if (src.wires) st.wires = src.wires.map((w) => ({ ...w, live: w.live ? cond(w.live) : undefined, acts: (w.acts ?? []).map(act) }));
  st.clues = (src.clues ?? []).map((c) => ({ ...c, acts: (c.acts ?? []).map(act) }));
  if (src.lock) {
    const L = src.lock;
    st.lock = { ...L };
    if (L.options) st.lock.options = L.options.map((o) => ({ ...o, hide: o.hide ? cond(o.hide) : undefined, do: o.effects ? (c) => run(o.effects, c) : undefined }));
    st.lock.win = (v) => list(L.win).map((s) => fill(s, { v: `⟦${v}⟧` }));
    if (L.type === 'pw') {
      const res = list(L.answer).map((r) => new RegExp(r, 'i'));
      st.lock.check = (v) => { const n = normJa(v); return res.length > 0 && res.every((r) => r.test(n)); };
      st.lock.ng = (v) => fill(L.ng ?? '', { v: `⟦${v}⟧` });
    }
  }
  st.roles = [st.role];
  st.build = () => st;
  return st;
}

export const ATK_STAGES = (ATK_STAGE_DATA.stages ?? []).map(build);
