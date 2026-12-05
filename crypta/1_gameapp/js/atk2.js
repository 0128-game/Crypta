// atk2.js  裏面のステージ画面（表面と同じ並び：アリスのゾーン｜公開ゾーン｜ボブのゾーン、下に部品パレット）
//
// 遊び方：公開ゾーンの「？」を調べる → 下の部品を、線の上の点線の枠へドラッグ（クリックでも置ける）→「攻撃開始」
import { makeCharacter } from './characters.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; if (fn) b.onclick = fn; return b; };
const ROLE = { eve: ['イブ', 'のぞき見る人'], mallory: ['マロリー', 'すり替える人'] };
const DOTS = [[16, 18], [72, 14], [30, 80], [80, 76], [50, 20], [10, 64]]; // 「？」の位置（公開ゾーンの中の %）
// 文の中の ⟦…⟧ は、プレイヤーが入力した文字。名前の置き換えをせず、そのまま見せる
function rich(tag, cls, text) {
  const n = el(tag, cls);
  String(text).split(/⟦(.*?)⟧/).forEach((part, i) => { if (i % 2) { const r = el('span', 'k2-raw', part); r.dataset.raw = ''; n.append(r); } else if (part) n.append(document.createTextNode(part)); });
  return n;
}
const reduce = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function playStage(root, st, hooks = {}) {
  let S;
  const reset = () => { S = { opened: new Set(), placed: null, fails: 0, done: false, running: false, banner: null }; render(); };

  // ---------- 盤面 ----------
  function render() {
    root.replaceChildren();
    root.className = 'k2';
    const [roleName, roleDesc] = ROLE[st.role] ?? ROLE.eve;

    // 上の帯
    const top = el('div', 'k2-top');
    const ttl = el('div', 'k2-title');
    ttl.append(el('span', 'k2-badge', st.label === '入門' ? '入門' : `ステージ ${st.label}`), el('h1', null, st.title), el('span', `k2-role k2-role-${st.role}`, `あなたは ${roleName}（${roleDesc}）`));
    const acts = el('div', 'k2-actions');
    const gl = el('a', 'button button-secondary k2-small', '用語集'); gl.href = 'glossary.html';
    const run = btn('button button-primary k2-run', '攻撃開始', attack); run.id = 'k2-run';
    if (S.running || S.done) run.disabled = true;
    if (st.tutorial && step() === 3) run.classList.add('k2-glow');
    acts.append(gl, btn('button button-secondary k2-small', '最初から', reset), run);
    top.append(ttl, acts);

    // 左のパネル（表面の「ステージの条件」と同じ位置）
    const side = el('aside', 'k2-panel');
    side.append(el('h2', null, 'したいこと'), el('p', 'k2-aim', st.aim));
    side.append(el('h2', null, '相手の守り'), el('p', 'k2-def', st.defense.name));
    side.append(el('h2', null, 'わかったこと'));
    const ul = el('ul', 'k2-found');
    const opened = st.clues.filter((c) => S.opened.has(c.id));
    if (!opened.length) ul.append(el('li', 'k2-none', 'まだ何も調べていない'));
    opened.forEach((c) => { const li = el('li'); li.append(btn('k2-found-item', `${c.title}：${c.body}`, () => openClue(c))); ul.append(li); });
    side.append(ul);
    if (S.fails && st.hint) { side.append(el('h2', null, 'ヒント')); side.append(el('p', 'k2-hint', st.hint)); }

    // 盤面
    const board = el('div', 'k2-board');
    const coach = el('div', 'k2-coach', coachText());
    board.append(coach);
    const tags = el('div', 'k2-zones');
    tags.append(el('span', 'k2-tag k2-tag-alice', 'アリスのゾーン（見えない）'), el('span', 'k2-tag k2-tag-public', '公開ゾーン（誰でも見られる）'), el('span', 'k2-tag k2-tag-bob', 'ボブのゾーン（見えない）'));
    const field = el('div', 'k2-field');
    field.append(el('div', 'k2-wire'));
    field.append(zone('alice'), publicZone(), zone('bob'));
    field.append(el('div', 'k2-wall k2-wall-l'), el('div', 'k2-wall k2-wall-r'));
    board.append(tags, field);
    if (S.banner) board.append(banner(S.banner));

    // 下のパレット（表面と同じ位置）
    const pal = el('div', 'k2-palette');
    pal.append(el('span', 'k2-pal-label', '攻撃の部品'));
    st.parts.forEach((p) => pal.append(partTile(p)));
    const legend = el('span', 'k2-legend');
    legend.append(el('i', 'k2-dot-plain'), document.createTextNode('平文'), el('i', 'k2-dot-cipher'), document.createTextNode('暗号文'));
    pal.append(legend);

    const body = el('div', 'k2-body');
    body.append(side, board);
    root.append(top, body, pal);
  }

  function zone(who) {
    const z = el('div', `k2-zone k2-zone-${who}`);
    const def = el('div', 'k2-def-box');
    def.append(el('span', 'k2-def-head', who === 'alice' ? 'アリスの守り' : 'ボブの守り'));
    (st.defense[who] ?? []).forEach((t) => def.append(el('span', 'k2-def-part', t)));
    const card = el('div', `k2-person k2-person-${who}`); card.dataset.anchor = who;
    card.append(makeCharacter(who, { width: 44, height: 56, className: 'character' }), el('span', null, who === 'alice' ? 'アリス' : 'ボブ'));
    z.append(def, card);
    return z;
  }

  function publicZone() {
    const z = el('div', 'k2-zone k2-zone-public');
    st.clues.forEach((c, i) => {
      const [x, y] = DOTS[i % DOTS.length];
      const d = btn(`k2-q${S.opened.has(c.id) ? ' is-open' : ''}`, S.opened.has(c.id) ? '済' : '？', () => openClue(c));
      d.style.left = `${x}%`; d.style.top = `${y}%`;
      d.setAttribute('aria-label', S.opened.has(c.id) ? `${c.title}（調べた）` : '落ちている情報を調べる');
      if (st.tutorial && step() === 1) d.classList.add('k2-glow');
      z.append(d);
    });
    // 線の上の枠（部品を置く場所）
    const slot = el('div', `k2-slot${S.placed ? ' is-filled' : ''}`); slot.dataset.anchor = 'slot'; slot.id = 'k2-slot';
    if (S.placed) {
      const p = st.parts.find((x) => x.id === S.placed.id);
      const name = el('span', 'k2-slot-name', p.name);
      slot.append(name);
      if (p.input) { const b = btn('k2-slot-input', '', () => askInput(p)); b.append('「', rich('span', null, `⟦${S.placed.input}⟧`), '」（押して書き直す）'); slot.append(b); }
      const x = btn('k2-slot-x', '×', () => { S.placed = null; S.banner = null; render(); }); x.setAttribute('aria-label', '部品を外す');
      if (!S.done && !S.running) slot.append(x);
    } else {
      slot.append(el('span', 'k2-slot-hint', 'ここに部品を置く'));
      if (st.tutorial && step() === 2) slot.classList.add('k2-glow');
    }
    const me = el('div', 'k2-me'); me.dataset.anchor = 'me';
    me.append(makeCharacter(st.role === 'mallory' ? 'mallory' : 'eve', { width: 40, height: 51, className: 'character' }), el('span', null, 'あなた'));
    z.append(slot, me);
    return z;
  }

  function partTile(p) {
    const t = el('button', 'k2-part'); t.type = 'button';
    t.append(el('strong', null, p.name), el('span', null, p.desc));
    if (S.placed?.id === p.id) t.classList.add('is-placed');
    if (st.tutorial && step() === 2) t.classList.add('k2-glow');
    if (S.done || S.running) { t.disabled = true; return t; }
    // ドラッグで枠へ。動かさずに離したら、そのまま置く
    t.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const sx = e.clientX; const sy = e.clientY; let ghost = null;
      const move = (ev) => {
        if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        if (!ghost) { ghost = el('div', 'k2-ghost', p.name); document.body.append(ghost); }
        ghost.style.left = `${ev.clientX}px`; ghost.style.top = `${ev.clientY}px`;
        document.getElementById('k2-slot')?.classList.toggle('is-over', overSlot(ev));
      };
      const up = (ev) => {
        window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
        if (!ghost) { place(p); return; }
        ghost.remove();
        if (overSlot(ev)) place(p); else document.getElementById('k2-slot')?.classList.remove('is-over');
      };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
    });
    t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); place(p); } });
    return t;
  }
  const overSlot = (ev) => { const r = document.getElementById('k2-slot')?.getBoundingClientRect(); return r && ev.clientX >= r.left - 20 && ev.clientX <= r.right + 20 && ev.clientY >= r.top - 20 && ev.clientY <= r.bottom + 20; };

  function place(p) {
    S.banner = null;
    if (p.input) { askInput(p); return; }
    S.placed = { id: p.id }; render();
  }

  // ---------- 小さな窓 ----------
  function modal(build) {
    const back = el('div', 'k2-modal-back'); back.setAttribute('role', 'dialog'); back.setAttribute('aria-modal', 'true');
    const box = el('div', 'k2-modal');
    const close = () => { back.remove(); document.removeEventListener('keydown', esc); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    back.addEventListener('click', (e) => { if (e.target === back) close(); });
    build(box, close);
    back.append(box); document.body.append(back);
    box.querySelector('input, button')?.focus();
    return close;
  }

  function openClue(c) {
    const first = !S.opened.has(c.id);
    S.opened.add(c.id);
    modal((box, close) => {
      box.classList.add(`k2-clue-${c.kind}`);
      box.append(el('p', 'k2-modal-tag', '公開ゾーンで見つけた'));
      const post = el('div', 'k2-post');
      if (c.kind === 'sns') {
        const head = el('div', 'k2-post-head');
        head.append(makeCharacter(c.who === 'ボブ' ? 'bob' : 'alice', { width: 30, height: 38, className: 'character' }), el('strong', null, c.who));
        post.append(head);
      } else post.append(el('strong', null, c.title));
      post.append(el('p', null, c.body));
      box.append(post);
      const row = el('div', 'k2-modal-actions');
      row.append(btn('button button-primary', '閉じる', () => { close(); render(); }));
      box.append(row);
    });
    if (first) render();
  }

  function askInput(p) {
    modal((box, close) => {
      box.append(el('h2', null, p.name));
      const f = el('label', 'k2-field-label', p.input.label);
      const input = el('input', 'k2-input'); input.dataset.raw = ''; input.type = 'text'; input.placeholder = p.input.placeholder ?? ''; input.maxLength = 40; input.id = 'k2-input';
      input.value = S.placed?.id === p.id ? S.placed.input : '';
      f.append(input);
      const err = el('p', 'k2-err', '');
      const ok = () => {
        const v = input.value.trim();
        if (!v) { err.textContent = '何か入力してから、置こう。'; input.focus(); return; }
        S.placed = { id: p.id, input: v }; close(); render();
      };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
      input.addEventListener('input', () => { err.textContent = ''; });
      const row = el('div', 'k2-modal-actions');
      const okb = btn('button button-primary', 'これで置く', ok); okb.id = 'k2-input-ok';
      row.append(btn('button button-secondary', 'やめる', close), okb);
      box.append(f, err, row);
    });
    setTimeout(() => document.getElementById('k2-input')?.focus(), 0);
  }

  // ---------- 攻撃 ----------
  async function attack() {
    if (S.running || S.done) return;
    if (!S.placed) { S.banner = { tone: 'info', title: 'まだ部品がない', lines: ['下の部品を、線の上の点線の枠に置いてから、押そう。'] }; render(); return; }
    const res = st.attack(S.placed.id, S.placed.input);
    S.running = true; S.banner = null; render();
    await animate(res);
    S.running = false;
    if (res.ok) {
      S.done = true;
      const r = S.fails <= 1 ? 'S' : S.fails <= 3 ? 'A' : 'B';
      S.banner = { tone: 'ok', title: '攻撃に成功', lines: res.lines };
      render();
      hooks.onRecord?.(r);
      setTimeout(() => showResult(res, r), reduce() ? 0 : 700);
    } else {
      S.fails += 1;
      S.banner = { tone: 'ng', title: '攻撃は通らなかった', lines: res.lines };
      render();
    }
  }

  async function animate(res) {
    const field = root.querySelector('.k2-field');
    if (!field || !res.flow?.length) return;
    const pkt = el('div', `k2-pkt k2-pkt-${res.pkt?.kind ?? 'plain'}`, res.pkt?.text ?? '');
    field.append(pkt);
    const at = (name) => {
      const n = field.querySelector(`[data-anchor="${name}"]`); const fr = field.getBoundingClientRect();
      if (!n) return { x: 0, y: 0 };
      const r = n.getBoundingClientRect();
      return { x: r.left + r.width / 2 - fr.left, y: field.querySelector('.k2-wire').getBoundingClientRect().top - fr.top };
    };
    const ms = reduce() ? 1 : 900;
    for (const [a, b] of res.flow) {
      const p = at(a); const q = at(b);
      // eslint-disable-next-line no-await-in-loop
      await pkt.animate([{ left: `${p.x}px`, top: `${p.y}px` }, { left: `${q.x}px`, top: `${q.y}px` }], { duration: ms, easing: 'ease-in-out', fill: 'forwards' }).finished;
      // eslint-disable-next-line no-await-in-loop
      if (b === 'slot') await new Promise((r) => { setTimeout(r, reduce() ? 0 : 450); });
    }
    pkt.classList.add('is-arrived');
    await new Promise((r) => { setTimeout(r, reduce() ? 0 : 300); });
  }

  function banner(b) {
    const n = el('div', `k2-banner k2-banner-${b.tone}`); n.setAttribute('role', 'status');
    n.append(el('strong', null, b.title));
    b.lines.forEach((l) => n.append(rich('p', null, l)));
    return n;
  }

  function showResult(res, r) {
    modal((box, close) => {
      box.classList.add('k2-result');
      const head = el('div', 'k2-result-head');
      head.append(el('h2', null, '攻撃に成功'));
      const chip = el('span', `rating rating-${r}`, r); chip.setAttribute('aria-label', `評価 ${r}`); head.append(chip);
      box.append(head);
      res.lines.forEach((l) => box.append(rich('p', null, l)));
      box.append(el('p', 'k2-result-note', st.defense.name === '守りなし' ? '守りがなければ、のぞくだけで読める。' : `あなたが破った暗号：なし。${st.defense.name} は、最後まで正しく働いていた。`));
      const row = el('div', 'k2-modal-actions');
      if (hooks.nextHref) { const a = el('a', 'button button-primary', '次のステージへ'); a.href = hooks.nextHref; a.id = 'k2-next'; row.append(a); }
      row.append(btn('button button-secondary', 'もう一度', () => { close(); reset(); }));
      const l = el('a', 'button button-secondary', 'ステージ一覧へ'); l.href = hooks.listHref ?? 'attacker.html'; row.append(l);
      box.append(row);
    });
  }

  // ---------- 入門の案内 ----------
  function step() { if (!S.opened.size) return 1; if (!S.placed) return 2; if (!S.done) return 3; return 4; }
  function coachText() {
    if (st.tutorial) {
      return ['', '① 公開ゾーンの「？」を押して、落ちている情報を調べてみよう。', '② 下の「のぞく」を、線の上の点線の枠までドラッグしよう（押すだけでも置ける）。', '③ 右上の「攻撃開始」を押そう。', 'できた！ 線を流れる物は、そのまま読めてしまう。'][step()];
    }
    return S.done ? '攻撃が通った。' : st.lead;
  }

  reset();
}
