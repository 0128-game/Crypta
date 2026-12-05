// atk3-room.js  見せ方②：公開ゾーンの場面を、矢印で移動する（ポイント＆クリック）
//   左端の場面の左はアリスのゾーン、右端の場面の右はボブのゾーン（どちらも入れない）
import { el, btn } from './atk3-core.js';

export const roomView = {
  id: 'room',
  help: '←→ の矢印（A・D）：場所を移動　　右クリック：調べる・のぞく・コピー（左クリックでもよい）　　E：パソコン',
  coach: {
    clue: '① 矢印で場所を移動しよう。掲示板を右クリック →「調べる」',
    tap: '② 「ケーブルの点検口」へ移動して、ケーブルを右クリック →「のぞく」',
    start: '場所を移動して、手がかりと通信を集めよう（右クリックで操作）',
  },
  mount(root, api) {
    const { st } = api;
    let at = 0;
    const wrap = el('div', 'kr');
    root.append(wrap);

    function draw() {
      wrap.replaceChildren();
      const sc = st.scenes[at];
      const scene = el('div', `kr-scene kr-look-${sc.look}${st.message.cipher ? ' is-cipher' : ''}`); scene.setAttribute('aria-label', `場所：${sc.name}`);
      scene.append(el('div', 'kr-art'));
      scene.append(el('div', 'kr-name', sc.name));
      // ケーブル
      if (st.tap.room === sc.id) {
        const t = btn('kr-hot kr-tap', '');
        t.append(el('span', 'kr-tap-art'), el('span', 'kr-hot-label', 'ケーブル（通信が流れている）'));
        bind(t, { type: 'tap' });
        scene.append(t);
      }
      // 手がかり
      st.clues.filter((c) => c.room.scene === sc.id).forEach((c) => {
        const h = btn(`kr-hot kr-clue kr-clue-${c.kind}${api.S.opened.has(c.id) ? ' is-done' : ''}`, '');
        h.style.left = `${c.room.x}%`; h.style.top = `${c.room.y}%`;
        h.append(el('span', 'kr-clue-art'), el('span', 'kr-hot-label', c.kind === 'screen' ? '大きな画面' : '貼り紙'));
        bind(h, { type: 'clue', clue: c });
        scene.append(h);
      });
      // 両端：入れないゾーン
      if (at === 0) scene.append(el('div', 'kr-fog kr-fog-l', 'この先はアリスのゾーン（見えない・入れない）'));
      if (at === st.scenes.length - 1) scene.append(el('div', 'kr-fog kr-fog-r', 'この先はボブのゾーン（見えない・入れない）'));
      const prev = btn('kr-arrow kr-prev', '←', () => go(-1)); prev.setAttribute('aria-label', '左の場所へ'); prev.disabled = at === 0;
      const next = btn('kr-arrow kr-next', '→', () => go(1)); next.setAttribute('aria-label', '右の場所へ'); next.disabled = at === st.scenes.length - 1;
      scene.append(prev, next);
      // 地図（いまどこか）
      const map = el('ol', 'kr-map');
      const li0 = el('li', 'kr-map-zone', 'アリスのゾーン'); map.append(li0);
      st.scenes.forEach((s, i) => { const li = el('li', i === at ? 'is-here' : ''); li.append(btn('kr-map-b', s.name, () => { at = i; draw(); })); map.append(li); });
      map.append(el('li', 'kr-map-zone', 'ボブのゾーン'));
      wrap.append(scene, map);
    }
    function bind(n, target) {
      n.setAttribute('aria-label', `${target.type === 'tap' ? 'ケーブル' : target.clue.title}（右クリックで操作）`);
      n.addEventListener('contextmenu', (e) => { e.preventDefault(); api.openMenu(e.clientX, e.clientY, target, true); });
      n.addEventListener('click', (e) => { const r = n.getBoundingClientRect(); api.openMenu(e.clientX || r.left + r.width / 2, e.clientY || r.top + r.height / 2, target, true); });
    }
    function go(d) { const n = at + d; if (n < 0 || n >= st.scenes.length) return; at = n; draw(); }
    const key = (e) => {
      if (api.busy || /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '')) return;
      const k = e.key.toLowerCase();
      if (k === 'a' || k === 'arrowleft') { e.preventDefault(); go(-1); }
      if (k === 'd' || k === 'arrowright') { e.preventDefault(); go(1); }
    };
    window.addEventListener('keydown', key);
    wrap.addEventListener('contextmenu', (e) => { if (!e.target.closest('.kr-hot')) e.preventDefault(); });
    draw();
    return { refresh: draw, destroy() { window.removeEventListener('keydown', key); } };
  },
};
