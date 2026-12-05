// atk3-front.js  見せ方：表面の画面と同じ部品・同じ見た目で、公開ゾーンだけを映す
//   表面と同じクラス（board / zone / zone-wall / world / edges / attacker / side-stack / toolbar / palette-bar / coach / toast）
//   アリスとボブのゾーンは、壁の向こうに隠す。攻撃者は WASD・矢印キーで、公開ゾーンの中を歩く
import { el, btn, rich } from './atk3-core.js';
import { t } from './atk3-data.js';

const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}) => { const n = document.createElementNS(SVG, tag); Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v)); return n; };
const FW = 1100; const FH = 640;   // 公開ゾーンの大きさ（world の座標）
const WIRE_Y = 360;               // 線の高さ
const RANGE = 95;                 // 操作できる距離
const SPEED = 300;                // 歩く速さ（world の px／秒）
const SPOTS = [[760, 170], [460, 560], [980, 520], [960, 140], [700, 580]]; // 左上は条件パネルが重なるので、置かない
const COLOR = { plain: '#D9892F', cipher: '#53679B' }; // 表面の凡例と同じ色

export const frontView = {
  id: 'front',
  ownChrome: true,
  mount(root, api) {
    const { st } = api;

    // ---------- 盤面 ----------
    const board = el('div', 'board kf-board'); board.tabIndex = 0; board.setAttribute('aria-label', t('zone.aria'));
    const zone = el('div', 'zone zone-public');
    const wallL = el('div', 'zone-wall'); const wallR = el('div', 'zone-wall');
    const world = el('div', 'world');
    const edges = svg('svg', { class: 'edges' });
    const gates = svg('g');
    // 線（1本〜数本）。のぞくまでは、中身が分からない
    const targets = [];
    const wireY = (w, i) => w.y ?? (api.wires.length === 1 ? WIRE_Y : 300 + i * 130);
    const wireEls = api.wires.map((w, i) => {
      const y = wireY(w, i); const d = `M 0 ${y} H ${FW}`;
      const edge = svg('g', { class: 'edge edge-data kf-edge' });
      const tt = svg('title'); tt.textContent = t('wire.tooltip'); edge.append(tt);
      const energy = svg('path', { class: 'edge-energy kf-energy', d, stroke: COLOR[w.kind] ?? COLOR.cipher });
      edge.append(svg('path', { class: 'edge-line', d }), energy);
      const hit = svg('path', { class: 'edge-hit kf-hit', d }); edge.append(hit);
      const label = svg('g', { class: 'edge-label', transform: `translate(${FW - 170} ${y - 26})` });
      const lr = svg('rect', { rx: 10, ry: 10, stroke: '#747093', x: -60, y: -10, width: 120, height: 20 });
      const lt = svg('text', { x: 0, y: 0, 'text-anchor': 'middle', 'dominant-baseline': 'central' }); lt.textContent = t('wire.unknown');
      label.append(lr, lt);
      if (api.wires.length > 1) { const nm = svg('text', { class: 'kf-wire-name', x: 46, y: y - 22 }); nm.textContent = t('wire.name', { id: w.id.toUpperCase() }); edges.append(nm); }
      [0, FW].forEach((x) => { const g = svg('g', { class: 'wall-gate' }); g.append(svg('rect', { x: x - 17, y: y - 24, width: 34, height: 48, rx: 12, ry: 12 })); gates.append(g); });
      edges.append(edge, label);
      const tg = { type: 'tap', wire: w, node: edge, hit, y };
      targets.push(tg);
      return { w, edge, energy, lt, lr, tg };
    });
    edges.prepend(gates);
    world.append(edges);

    // 落ちている情報「？」
    st.clues.forEach((c, i) => {
      const [x, y] = c.pos ?? SPOTS[i % SPOTS.length];
      const q = btn('kf-q', t('clue.mark')); q.style.left = `${x}px`; q.style.top = `${y}px`;
      q.setAttribute('aria-label', t('clue.aria'));
      world.append(q);
      // link: "bob" … 調べたあと、ボブのゾーン（右の壁）へ線を出す。ボブがここから情報を取っていく
      let link = null;
      if (c.link) {
        const d2 = `M ${x} ${y} H ${FW}`;
        link = svg('g', { class: 'kf-link' });
        link.append(svg('path', { class: 'kf-link-line', d: d2 }), svg('path', { class: 'kf-link-flow', d: d2 }));
        const g = svg('g', { class: 'wall-gate' }); g.append(svg('rect', { x: FW - 17, y: y - 24, width: 34, height: 48, rx: 12, ry: 12 })); link.append(g);
        link.style.display = 'none'; edges.append(link);
      }
      targets.push({ type: 'clue', clue: c, node: q, x, y, link });
    });

    // 自分（表面の攻撃者と同じ部品）
    const me = { x: FW / 2, y: 230, dir: 1 };
    const who = st.role === 'mallory' ? 'mallory' : 'eve';
    const meEl = el('div', 'attacker kf-me'); meEl.dataset.who = who; meEl.style.setProperty('--who', `var(--${who})`); meEl.style.transitionDuration = '0s';
    const bubble = el('div', 'attacker-bubble'); bubble.hidden = true; const bText = el('span', 'bubble-text'); const bodyB = el('div', 'bubble-body'); bodyB.append(bText); bubble.append(bodyB);
    meEl.append(bubble, api.makeCharacter(who, { width: 84, height: 107, className: 'attacker-figure character' }), el('span', 'attacker-name', t(`role.${who}You`)));
    world.append(meEl);

    const tags = el('div', 'zone-tags');
    const tagPub = el('span', 'zone-tag zone-tag-public', t('zone.public')); tags.append(tagPub);
    board.append(zone, wallL, wallR, world, tags);

    // ---------- 左：ステージの条件（表面と同じ） ----------
    const stack = el('div', 'side-stack');
    const panel = el('aside', 'brief-panel'); panel.setAttribute('aria-label', t('panel.aria'));
    const bar = el('div', 'brief-bar');
    const h1 = el('h1', null, st.title);
    const bbtn = el('div', 'brief-buttons');
    const gl = el('a', 'brief-toggle brief-glossary', t('panel.glossary')); gl.href = 'glossary.html'; gl.target = '_blank'; gl.rel = 'noopener';
    const hide = btn('brief-toggle', t('panel.hide'), () => { const c = panel.classList.toggle('is-collapsed'); hide.textContent = c ? t('panel.show') : t('panel.hide'); layout(); });
    bbtn.append(gl, hide); bar.append(h1, bbtn);
    const body = el('div', 'brief-body');
    body.append(el('p', 'brief-goal', st.aim));
    const gA = el('section', 'brief-group');
    const ha = el('div', 'brief-group-head'); ha.append(el('h2', null, t('panel.you')));
    const badges = el('div', 'brief-badges'); badges.append(el('span', `badge badge-${who}`, t(`role.${who}Badge`)));
    gA.append(ha, badges);
    const gT = el('section', 'brief-group'); gT.append(el('h2', null, t('tutorial.todoTitle'))); gT.hidden = !st.tutorial; // 「やること」は入門だけ
    const todo = el('ol', 'objectives kf-todo'); gT.append(todo);
    const gF = el('section', 'brief-group'); gF.append(el('h2', null, t('panel.found')));
    const found = el('ol', 'objectives'); gF.append(found);
    body.append(gT, gF, gA);
    panel.append(bar, body); stack.append(panel);

    // ---------- 右上：ボタン ----------
    const tb = el('div', 'toolbar');
    const pcB = btn('button button-primary', t('toolbar.pc'), () => api.togglePC(true)); pcB.id = 'run-button';
    tb.append(btn('button button-secondary button-quiet', t('toolbar.restart'), () => api.reset()), pcB);

    const toastEl = el('div', 'toast is-note'); toastEl.setAttribute('role', 'status'); toastEl.hidden = true;
    const coach = el('div', 'coach'); coach.setAttribute('role', 'status');
    const cStep = el('p', 'coach-step'); const cText = el('p', 'coach-text'); coach.append(cStep, cText);
    root.append(board, stack, tb, toastEl, coach);

    // ---------- 配置：公開ゾーンを、空いている所いっぱいに ----------
    let s = 1; let tx = 0; let ty = 0;
    function layout() {
      const br = board.getBoundingClientRect(); if (!br.width) return;
      const sr = stack.getBoundingClientRect(); const tr = tb.getBoundingClientRect();
      const left = 36; // 左の条件パネルは、盤面の上に重ねる（空欄を作らない）
      const right = br.width - 36;
      const top = Math.max(tr.bottom - br.top + 44, 60);
      const palTop = br.height - 6;
      // 入門の案内は、下の帯のすぐ上に置き、盤面はその上まで
      coach.style.bottom = `${br.height - palTop + 10}px`;
      const cr = coach.hidden ? null : coach.getBoundingClientRect();
      const bottom = (cr && cr.height ? cr.top - br.top : palTop) - 24;
      s = Math.max(0.3, Math.min((right - left) / FW, (bottom - top) / FH));
      tx = left + Math.max(0, (right - left) - FW * s) / 2; ty = top + Math.max(0, (bottom - top) - FH * s) / 2;
      world.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`;
      board.style.backgroundSize = `${24 * s}px ${24 * s}px`; board.style.backgroundPosition = `${tx}px ${ty}px`;
      const w = FW * s;
      zone.style.left = `${tx}px`; zone.style.width = `${w}px`;
      wallL.style.left = `${tx - 4}px`; wallR.style.left = `${tx + w - 4}px`; [wallL, wallR].forEach((x) => { x.style.width = '8px'; });
      tagPub.style.left = `${tx + w / 2}px`; tagPub.style.maxWidth = `${w}px`;
      const freeL = sr.width < br.width * 0.55 ? sr.right : br.left; toastEl.style.left = `${(freeL + br.right) / 2}px`; toastEl.style.maxWidth = `${Math.max(320, w - 40)}px`;
    }
    const ro = new ResizeObserver(layout); ro.observe(board); ro.observe(stack); ro.observe(coach);
    requestAnimationFrame(layout);

    // ---------- 動き ----------
    const clampX = (x) => Math.max(40, Math.min(FW - 40, x));
    const clampY = (y) => Math.max(110, Math.min(FH - 10, y));
    const posOf = (tg) => (tg.type === 'tap' ? { x: clampX(me.x), y: tg.y } : { x: tg.x, y: tg.y });
    const dist = (tg) => { const p = posOf(tg); return Math.hypot(p.x - me.x, p.y - (me.y - 30)); };
    const nearest = () => targets.reduce((b, tg) => (!b || dist(tg) < dist(b) ? tg : b), null);
    const keys = new Set(); let goal = null; let after = null; let raf = 0; let last = performance.now();
    function frame(now) {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      let vx = 0; let vy = 0;
      if (!api.busy) {
        if (keys.has('l')) vx -= 1; if (keys.has('r')) vx += 1; if (keys.has('u')) vy -= 1; if (keys.has('d')) vy += 1;
        if (vx || vy) { goal = null; after = null; } else if (goal) {
          const dx = goal.x - me.x; const dy = goal.y - me.y; const dd = Math.hypot(dx, dy);
          if (dd < 6) { goal = null; const f = after; after = null; f?.(); } else { vx = dx / dd; vy = dy / dd; }
        }
      }
      const len = Math.hypot(vx, vy);
      if (len) { me.x = clampX(me.x + (vx / len) * SPEED * dt); me.y = clampY(me.y + (vy / len) * SPEED * dt); if (vx) me.dir = Math.sign(vx); }
      meEl.style.left = `${me.x}px`; meEl.style.top = `${me.y}px`;
      meEl.classList.toggle('is-left', me.dir < 0); meEl.classList.toggle('is-walk', Boolean(len));
      const n = nearest(); const inR = n && dist(n) <= RANGE && !api.busy;
      targets.forEach((tg) => tg.node.classList.toggle('is-near', tg === n && inR));
      bubble.hidden = !inR; if (inR) bText.textContent = n.type === 'clue' ? t('bubble.clue') : t('bubble.other');
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    const K = { a: 'l', arrowleft: 'l', d: 'r', arrowright: 'r', w: 'u', arrowup: 'u', s: 'd', arrowdown: 'd' };
    const typing = () => /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '');
    const screenOf = (p) => { const br = board.getBoundingClientRect(); return { x: br.left + tx + p.x * s, y: br.top + ty + p.y * s }; };
    const asTarget = (tg) => (tg.type === 'tap' ? { type: 'tap', wire: tg.wire } : { type: 'clue', clue: tg.clue });
    const menuFor = (tg) => { const p = screenOf(posOf(tg)); api.openMenu(p.x + 10, p.y + 10, asTarget(tg), true); };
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
    const toWorld = (e) => { const br = board.getBoundingClientRect(); return { x: (e.clientX - br.left - tx) / s, y: (e.clientY - br.top - ty) / s }; };
    targets.forEach((tg) => {
      const node = tg.type === 'tap' ? tg.hit : tg.node;
      node.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); if (tg.type === 'tap') { const p = toWorld(e); const near = Math.hypot(clampX(p.x) - me.x, tg.y - (me.y - 30)) <= RANGE; api.openMenu(e.clientX, e.clientY, asTarget(tg), near); return; } api.openMenu(e.clientX, e.clientY, asTarget(tg), dist(tg) <= RANGE); });
      node.addEventListener('click', (e) => {
        e.stopPropagation(); if (api.busy) return;
        if (dist(tg) <= RANGE && (tg.type !== 'tap' || Math.abs(toWorld(e).x - me.x) < RANGE)) { menuFor(tg); return; }
        if (tg.type === 'tap') { const p = toWorld(e); goal = { x: clampX(p.x), y: clampY(tg.y - 40 > 110 ? tg.y - 40 : tg.y + 70) }; } else goal = { x: clampX(tg.x), y: clampY(tg.y + (tg.y > WIRE_Y ? -20 : 70)) };
        after = () => menuFor(tg);
      });
    });
    board.addEventListener('click', (e) => { if (api.busy) return; const p = toWorld(e); goal = { x: clampX(p.x), y: clampY(p.y + 40) }; after = null; board.focus({ preventScroll: true }); });
    board.addEventListener('contextmenu', (e) => e.preventDefault());
    board.focus({ preventScroll: true });

    let toastT = 0;
    return {
      toast(lines) {
        toastEl.replaceChildren(...lines.map((l) => rich('p', null, l))); toastEl.hidden = false;
        clearTimeout(toastT); toastT = setTimeout(() => { toastEl.hidden = true; }, 4500);
      },
      refresh() {
        const S = api.S;
        // 「？」
        targets.forEach((tg) => {
          if (tg.type !== 'clue') return;
          const done = S.opened.has(tg.clue.id); tg.node.classList.toggle('is-done', done); tg.node.textContent = done ? t('clue.done') : t('clue.mark');
          if (tg.link) tg.link.style.display = done ? '' : 'none';
        });
        // 線のラベル（のぞくまでは、中身が分からない）
        wireEls.forEach(({ w, lt, energy, edge }) => {
          const live = !w.live || w.live(api.ctx);
          lt.textContent = !live ? t('wire.idle') : S.peekedW.has(w.id) ? (w.label ?? t(w.kind === 'cipher' ? 'wire.cipher' : 'wire.plain')) : t('wire.unknown');
          energy.style.opacity = live ? '' : '0'; edge.classList.toggle('is-idle', !live);
        });
        // わかったこと
        found.replaceChildren();
        const opened = st.clues.filter((c) => S.opened.has(c.id));
        if (!opened.length) found.append(el('li', 'objective-note', t('panel.foundEmpty')));
        opened.forEach((c, i) => {
          const li = el('li', 'objective is-single');
          li.append(el('span', 'objective-mark', String.fromCharCode(65 + i)));
          const dv = el('div'); dv.append(el('strong', null, t('clue.memo', { who: c.who, memo: c.memo ?? t('clue.memoDefault') })), el('p', 'objective-note', c.body)); li.append(dv);
          found.append(li);
        });
        // やること（入門だけ）
        if (st.tutorial) {
          const nC = st.clues.length; const nO = st.clues.filter((c) => S.opened.has(c.id)).length;
          const li = el('li', `objective${S.peeked ? ' is-done' : ' is-current'}`);
          li.append(el('span', 'objective-mark', S.peeked ? '✓' : '1'), el('span', null, t('tutorial.todo')));
          todo.replaceChildren(li);
          if (nC) { const o = el('li', 'objective kf-todo-opt'); o.append(el('span', 'objective-mark', t('tutorial.optional')), el('span', null, t('tutorial.optionalText', { n: nO, total: nC }))); todo.append(o); }
        }
        // 案内（入門だけ）
        const ct = api.coachText;
        coach.hidden = !st.tutorial || !ct;
        cStep.textContent = t('tutorial.step'); cText.textContent = ct;
        requestAnimationFrame(layout);
      },
      destroy() { cancelAnimationFrame(raf); ro.disconnect(); clearTimeout(toastT); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', blur); },
    };
  },
};
