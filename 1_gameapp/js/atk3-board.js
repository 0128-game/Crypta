// atk3-board.js  見せ方：表面と同じ盤面を上から見て、攻撃者が歩く（RPG風）
//   アリスのゾーン｜公開ゾーン｜ボブのゾーン。壁と通信口、線も表面と同じ並び
//   攻撃者は、公開ゾーンの中だけを歩ける（WASD・矢印キー）
import { el } from './atk3-core.js';

// 盤面の大きさ（この大きさで並べて、画面に合わせて縮める）
const FW = 1320; const FH = 640;
const PUB = [400, 920];   // 公開ゾーンの左右の端（壁の位置）
const WIRE_Y = 400;       // 線の高さ
const RANGE = 85;         // 操作できる距離
const SPEED = 280;        // 歩く速さ（盤面の px／秒）
const SPOTS = [[500, 170], [820, 150], [560, 560], [840, 545], [680, 110], [470, 280]]; // 「？」の置き場所

export const boardView = {
  id: 'board',
  help: 'WASD・矢印キー：歩く　　右クリック・スペース：調べる・のぞく・コピー　　左クリック：そこまで歩く　　E：パソコン',
  coach: {
    clue: '① WASD（矢印キー）で歩いて「？」に近づき、右クリック（またはスペース）→「調べる」',
    tap: '② 線（通信が流れている）に近づいて、右クリック →「のぞく」',
    start: '公開ゾーンを歩いて、手がかりと通信を集めよう（右クリック・スペースで操作）',
  },
  mount(root, api) {
    const { st } = api;
    const vp = el('div', 'kb-vp'); vp.tabIndex = 0; vp.setAttribute('aria-label', '盤面（公開ゾーンを歩ける）');
    const field = el('div', `kb-field${st.message.cipher ? ' is-cipher' : ''}`);
    field.style.width = `${FW}px`; field.style.height = `${FH}px`;

    // ゾーン
    const zone = (cls, x, w) => { const z = el('div', `kb-zone ${cls}`); z.style.left = `${x}px`; z.style.width = `${w}px`; field.append(z); return z; };
    zone('kb-zone-alice', 0, PUB[0]); zone('kb-zone-public', PUB[0], PUB[1] - PUB[0]); zone('kb-zone-bob', PUB[1], FW - PUB[1]);
    const tag = (cls, text, x) => { const t = el('span', `kb-tag ${cls}`, text); t.style.left = `${x}px`; field.append(t); };
    tag('kb-tag-alice', 'アリスのゾーン（見えない・入れない）', PUB[0] / 2);
    tag('kb-tag-public', '公開ゾーン（誰でも見られる）', (PUB[0] + PUB[1]) / 2);
    tag('kb-tag-bob', 'ボブのゾーン（見えない・入れない）', (PUB[1] + FW) / 2);

    // 線（アリス → 通信口 → 公開ゾーン → 通信口 → ボブ）
    const wire = el('div', 'kb-wire'); wire.style.top = `${WIRE_Y}px`;
    for (let i = 0; i < 5; i += 1) { const d = el('span', 'kb-flow'); d.style.animationDelay = `${-i * 1.3}s`; wire.append(d); }
    field.append(wire);
    const wireHit = el('button', 'kb-wire-hit'); wireHit.type = 'button'; wireHit.style.left = `${PUB[0] + 10}px`; wireHit.style.width = `${PUB[1] - PUB[0] - 20}px`; wireHit.style.top = `${WIRE_Y}px`;
    wireHit.setAttribute('aria-label', '線（通信が流れている）右クリックで操作');
    field.append(wireHit);
    // 壁と通信口
    [PUB[0], PUB[1]].forEach((x) => { const w = el('div', 'kb-wall'); w.style.left = `${x}px`; const p = el('span', 'kb-port'); p.style.top = `${WIRE_Y}px`; w.append(p); field.append(w); });

    // アリスとボブ、その守り（固定の部品）
    const side = (who, cx) => {
      const def = el('div', 'kb-def'); def.style.left = `${cx}px`;
      def.append(el('span', 'kb-def-h', who === 'alice' ? 'アリスの守り（表面で組んだ物）' : 'ボブの守り（表面で組んだ物）'));
      (st.defense[who] ?? []).forEach((t) => def.append(el('span', 'kb-def-part', t)));
      const card = el('div', `kb-person kb-person-${who}`); card.style.left = `${cx}px`; card.style.top = `${WIRE_Y}px`;
      card.append(api.makeCharacter(who, { width: 46, height: 59, className: 'character' }), el('strong', null, who === 'alice' ? 'アリス' : 'ボブ'));
      field.append(def, card);
    };
    side('alice', PUB[0] / 2); side('bob', (PUB[1] + FW) / 2);

    // 落ちている情報「？」
    const targets = [{ type: 'tap', node: wireHit, pos: () => ({ x: clampPub(me.x), y: WIRE_Y }) }];
    st.clues.forEach((c, i) => {
      const [x, y] = c.pos ?? SPOTS[i % SPOTS.length];
      const q = el('button', 'kb-q'); q.type = 'button'; q.style.left = `${x}px`; q.style.top = `${y}px`;
      q.append(el('span', 'kb-q-mark', '？'));
      q.setAttribute('aria-label', '落ちている情報（右クリックで調べる）');
      field.append(q);
      targets.push({ type: 'clue', clue: c, node: q, pos: () => ({ x, y }) });
    });

    // 自分
    const me = { x: (PUB[0] + PUB[1]) / 2, y: 250, dir: 1 };
    const meEl = el('div', 'kb-me');
    meEl.append(api.makeCharacter(st.role === 'mallory' ? 'mallory' : 'eve', { width: 52, height: 66, className: 'character' }), el('span', 'kb-me-tag', 'あなた'));
    const prompt = el('div', 'kb-prompt', '右クリック（スペース）で操作'); prompt.hidden = true;
    field.append(meEl, prompt);
    vp.append(field); root.append(vp);

    // 画面に合わせて縮める
    let scale = 1;
    const fit = () => {
      const w = vp.clientWidth; const h = vp.clientHeight;
      scale = Math.min(w / FW, h / FH);
      field.style.transform = `translate(${(w - FW * scale) / 2}px, ${(h - FH * scale) / 2}px) scale(${scale})`;
    };
    const ro = new ResizeObserver(fit); ro.observe(vp); fit();

    // ---------- 動き ----------
    const clampPub = (x) => Math.max(PUB[0] + 34, Math.min(PUB[1] - 34, x));
    const clampY = (y) => Math.max(70, Math.min(FH - 40, y));
    const keys = new Set(); let goal = null; let after = null; let raf = 0; let last = performance.now();
    const dist = (t) => { const p = t.pos(); return Math.hypot(p.x - me.x, p.y - me.y); };
    const nearest = () => targets.reduce((b, t) => (!b || dist(t) < dist(b) ? t : b), null);
    function frame(t) {
      const dt = Math.min(0.05, (t - last) / 1000); last = t;
      let vx = 0; let vy = 0;
      if (!api.busy) {
        if (keys.has('l')) vx -= 1; if (keys.has('r')) vx += 1; if (keys.has('u')) vy -= 1; if (keys.has('d')) vy += 1;
        if (vx || vy) { goal = null; after = null; }
        else if (goal) {
          const dx = goal.x - me.x; const dy = goal.y - me.y; const d = Math.hypot(dx, dy);
          if (d < 6) { goal = null; const f = after; after = null; f?.(); } else { vx = dx / d; vy = dy / d; }
        }
      }
      const len = Math.hypot(vx, vy);
      if (len) { me.x = clampPub(me.x + (vx / len) * SPEED * dt); me.y = clampY(me.y + (vy / len) * SPEED * dt); if (vx) me.dir = Math.sign(vx); }
      meEl.style.left = `${me.x}px`; meEl.style.top = `${me.y}px`;
      meEl.classList.toggle('is-left', me.dir < 0); meEl.classList.toggle('is-walk', Boolean(len));
      const n = nearest(); const inR = n && dist(n) <= RANGE;
      targets.forEach((x) => x.node.classList.toggle('is-near', x === n && inR));
      prompt.hidden = !inR || api.busy;
      if (inR) { const p = n.pos(); prompt.style.left = `${p.x}px`; prompt.style.top = `${p.y - 70}px`; }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    const K = { a: 'l', arrowleft: 'l', d: 'r', arrowright: 'r', w: 'u', arrowup: 'u', s: 'd', arrowdown: 'd' };
    const typing = () => /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '');
    const menuFor = (t) => { const r = t.node.getBoundingClientRect(); const p = t.pos(); const fr = field.getBoundingClientRect(); const x = t.type === 'tap' ? fr.left + p.x * scale : r.left + r.width / 2; const y = t.type === 'tap' ? fr.top + p.y * scale : r.top + r.height / 2; api.openMenu(x, y, t.type === 'tap' ? { type: 'tap' } : { type: 'clue', clue: t.clue }, true); };
    const down = (e) => {
      if (typing() || document.querySelector('.k3-modal-back')) return;
      const k = K[e.key.toLowerCase()];
      if (k) { if (api.busy) return; e.preventDefault(); keys.add(k); return; }
      if ((e.key === ' ' || e.key === 'Enter') && !api.busy && document.activeElement?.tagName !== 'BUTTON') {
        const n = nearest(); if (n && dist(n) <= RANGE) { e.preventDefault(); menuFor(n); }
      }
    };
    const up = (e) => { const k = K[e.key.toLowerCase()]; if (k) keys.delete(k); };
    const blur = () => keys.clear();
    window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', blur);

    // 右クリック：近ければメニュー、遠ければ「もっと近づこう」／左クリック：そこまで歩いてからメニュー
    const toField = (e) => { const fr = field.getBoundingClientRect(); return { x: (e.clientX - fr.left) / scale, y: (e.clientY - fr.top) / scale }; };
    targets.forEach((t) => {
      t.node.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (t.type === 'tap') { const p = toField(e); const near = Math.hypot(clampPub(p.x) - me.x, WIRE_Y - me.y) <= RANGE; api.openMenu(e.clientX, e.clientY, { type: 'tap' }, near); return; }
        api.openMenu(e.clientX, e.clientY, { type: 'clue', clue: t.clue }, dist(t) <= RANGE);
      });
      t.node.addEventListener('click', (e) => {
        if (api.busy) return;
        if (t.type === 'tap') { const p = toField(e); goal = { x: clampPub(p.x), y: WIRE_Y - 50 }; } else { const p = t.pos(); goal = { x: clampPub(p.x), y: clampY(p.y + (p.y > WIRE_Y ? -50 : 50)) }; }
        if (dist(t) <= RANGE) { goal = null; menuFor(t); } else after = () => menuFor(t);
      });
    });
    vp.addEventListener('click', (e) => { if (e.target.closest('.kb-q, .kb-wire-hit') || api.busy) return; const p = toField(e); goal = { x: clampPub(p.x), y: clampY(p.y) }; after = null; });
    vp.addEventListener('contextmenu', (e) => { if (!e.target.closest('.kb-q, .kb-wire-hit')) e.preventDefault(); });
    vp.focus({ preventScroll: true });

    return {
      refresh() { targets.forEach((t) => { if (t.type === 'clue') { const done = api.S.opened.has(t.clue.id); t.node.classList.toggle('is-done', done); t.node.querySelector('.kb-q-mark').textContent = done ? '済' : '？'; } }); },
      destroy() { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); },
    };
  },
};
