// atk3-side.js  見せ方①：横スクロールで公開ゾーンを歩く
//   左端がアリスのゾーン、右端がボブのゾーン（どちらも霧で入れない）。足元をケーブルが通っている
import { el } from './atk3-core.js';

const W = 2200;        // 世界の横幅(px)
const FOG = 300;       // 両端の、入れないゾーンの幅
const RANGE = 130;     // 右クリックで操作できる距離
const SPEED = 320;     // 歩く速さ(px/秒)

export const sideView = {
  id: 'side',
  help: 'A・D（←→）：歩く　　右クリック：調べる・のぞく・コピー（左クリックでも、そこまで歩いて行く）　　E：パソコン',
  coach: {
    clue: '① A・Dキー（または←→）で歩いて、掲示板の前で右クリック →「調べる」',
    tap: '② ケーブルの点検口まで歩いて、右クリック →「のぞく」',
    start: '公開ゾーンを歩いて、手がかりと通信を集めよう（右クリックで操作）',
  },
  mount(root, api) {
    const { st } = api;
    const vp = el('div', 'ks-vp'); vp.tabIndex = 0; vp.classList.toggle('is-cipher', Boolean(st.message.cipher)); vp.setAttribute('aria-label', '公開ゾーン（歩ける場所）');
    const world = el('div', 'ks-world'); world.style.width = `${W}px`;
    // 背景のビル（決まった並び）
    for (let x = FOG + 20, i = 0; x < W - FOG - 80; i += 1) {
      const w = 90 + ((i * 53) % 70); const h = 120 + ((i * 97) % 150);
      const b = el('div', 'ks-bld'); b.style.left = `${x}px`; b.style.width = `${w}px`; b.style.height = `${h}px`;
      world.append(b); x += w + 30 + ((i * 31) % 50);
    }
    const ground = el('div', 'ks-ground'); const cable = el('div', 'ks-cable');
    for (let i = 0; i < 6; i += 1) { const d = el('span', 'ks-flow'); d.style.animationDelay = `${-i * 1.2}s`; cable.append(d); }
    world.append(ground, cable);
    // 両端のゾーン（霧）
    const fog = (who, left) => {
      const f = el('div', `ks-fog ks-fog-${who}`); f.style.left = `${left}px`; f.style.width = `${FOG}px`;
      f.append(el('span', 'ks-fog-tag', who === 'alice' ? 'アリスのゾーン（見えない・入れない）' : 'ボブのゾーン（見えない・入れない）'));
      const def = el('div', 'ks-fog-def'); def.append(el('small', null, who === 'alice' ? 'アリスの守り' : 'ボブの守り'));
      (st.defense[who] ?? []).forEach((t) => def.append(el('span', null, t)));
      f.append(def);
      const wall = el('div', 'ks-wall'); wall.style.left = `${who === 'alice' ? FOG - 6 : 0}px`; f.append(wall);
      return f;
    };
    world.append(fog('alice', 0), fog('bob', W - FOG));
    const tagPub = el('div', 'ks-pub-tag', '公開ゾーン（誰でも見られる）'); tagPub.style.left = `${W / 2}px`; world.append(tagPub);

    // 調べられる物
    const objs = [];
    const addObj = (x, cls, label, target) => {
      const o = el('button', `ks-obj ${cls}`); o.type = 'button'; o.style.left = `${x}px`;
      o.append(el('span', 'ks-obj-art'), el('span', 'ks-obj-label', label));
      o.setAttribute('aria-label', `${label}（右クリックで操作）`);
      world.append(o); objs.push({ x, o, target });
      return o;
    };
    addObj(st.tap.side, 'ks-tap', 'ケーブルの点検口', { type: 'tap' });
    st.clues.forEach((c) => addObj(c.side, c.kind === 'screen' ? 'ks-screen' : 'ks-board', c.title, { type: 'clue', clue: c }));

    // 自分
    const me = el('div', 'ks-me');
    me.append(api.makeCharacter(st.role === 'mallory' ? 'mallory' : 'eve', { width: 72, height: 92, className: 'character' }), el('span', 'ks-me-tag', 'あなた'));
    const prompt = el('div', 'ks-prompt', '右クリックで操作'); prompt.hidden = true;
    world.append(me, prompt);
    vp.append(world); root.append(vp);

    // ---------- 動き ----------
    let x = FOG + 80; let dir = 1; let goal = null; let after = null; const keys = new Set(); let raf = 0; let last = performance.now();
    const clampX = (v) => Math.max(FOG + 30, Math.min(W - FOG - 30, v));
    const nearest = () => objs.reduce((b, o) => (Math.abs(o.x - x) < (b ? Math.abs(b.x - x) : Infinity) ? o : b), null);
    function frame(t) {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      let v = 0;
      if (!api.busy) {
        if (keys.has('left')) v -= 1;
        if (keys.has('right')) v += 1;
        if (v) { goal = null; after = null; }
        if (!v && goal !== null) { const d = goal - x; if (Math.abs(d) < 6) { goal = null; const f = after; after = null; f?.(); } else v = Math.sign(d); }
      }
      if (v) { x = clampX(x + v * SPEED * dt); dir = v; }
      me.style.left = `${x}px`; me.classList.toggle('is-left', dir < 0); me.classList.toggle('is-walk', Boolean(v));
      const cam = Math.max(0, Math.min(W - vp.clientWidth, x - vp.clientWidth / 2));
      world.style.transform = `translateX(${-cam}px)`;
      const n = nearest(); const inR = n && Math.abs(n.x - x) <= RANGE;
      objs.forEach((o) => o.o.classList.toggle('is-near', o === n && inR));
      prompt.hidden = !inR || api.busy; if (inR) prompt.style.left = `${n.x}px`;
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    const K = { a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right' };
    const down = (e) => { const k = K[e.key.toLowerCase()]; if (!k || /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '')) return; e.preventDefault(); keys.add(k); };
    const up = (e) => { const k = K[e.key.toLowerCase()]; if (k) keys.delete(k); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    window.addEventListener('blur', () => keys.clear());

    // 物：右クリック（近ければメニュー、遠ければ「もっと近づこう」）／左クリック（そこまで歩いてからメニュー）
    const menuAt = (o) => { const r = o.o.getBoundingClientRect(); api.openMenu(r.left + r.width / 2, r.top + 20, o.target, true); };
    objs.forEach((o) => {
      o.o.addEventListener('contextmenu', (e) => { e.preventDefault(); api.openMenu(e.clientX, e.clientY, o.target, Math.abs(o.x - x) <= RANGE); });
      o.o.addEventListener('click', () => { if (api.busy) return; if (Math.abs(o.x - x) <= RANGE) menuAt(o); else { goal = clampX(o.x - Math.sign(o.x - x) * 60); after = () => menuAt(o); } });
    });
    // 地面をクリック：そこまで歩く
    vp.addEventListener('click', (e) => { if (e.target.closest('.ks-obj') || api.busy) return; const r = world.getBoundingClientRect(); goal = clampX(e.clientX - r.left); after = null; });
    vp.addEventListener('contextmenu', (e) => { if (!e.target.closest('.ks-obj')) e.preventDefault(); });

    return {
      refresh() { objs.forEach((o) => { if (o.target.type === 'clue') o.o.classList.toggle('is-done', api.S.opened.has(o.target.clue.id)); }); },
      destroy() { cancelAnimationFrame(raf); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); },
    };
  },
};
