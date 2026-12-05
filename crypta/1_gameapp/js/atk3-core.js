// atk3-core.js  裏面：歩いて調べる版の共通部分
//   右クリックのメニュー・攻撃者のパソコン（持ち物と道具）・結果の画面・確認クイズ
//   見せ方（表面と同じ画面）は、view として差し替える
//   画面に出る文字は、すべて crypta.json の "atk-ui"（t('…')）と "atk-stages" から来る
import { makeCharacter } from './characters.js';
import { t, ATK_UI } from './atk3-data.js';

export const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
export const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; if (fn) b.onclick = fn; return b; };
// 文の中の ⟦…⟧ は、プレイヤーが入力した文字。名前の置き換えをせず、そのまま見せる
export function rich(tag, cls, text) {
  const n = el(tag, cls);
  String(text).split(/⟦(.*?)⟧/).forEach((part, i) => { if (i % 2) { const r = el('span', 'k3-raw', part); r.dataset.raw = ''; n.append(r); } else if (part) n.append(document.createTextNode(part)); });
  return n;
}
const shuffle = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// ステージの形は atk3-stages.js（と crypta.json の "atk-stages" の "_書き方"）を参照
//   できない操作は、グレーにするだけ（理由や、次にすることは書かない）。案内は入門だけ

export function playWalk(root, st, hooks, view) {
  let S; let mounted = null; let pcEl = null; let menuEl = null;
  const isCipher = () => Boolean(st.message?.cipher);
  const needsPC = () => Boolean(st.lock); // 守りがある：のぞくだけでは終わらない
  const wires = (st.wires ?? [{ id: 'w', text: st.message.cipher ?? st.message.plain, kind: isCipher() ? 'cipher' : 'plain', label: st.message.label, peek: st.message.peek }])
    .map((w) => ({ kind: 'cipher', ...w }));

  function reset() {
    mounted?.destroy?.();
    pcEl?.remove(); pcEl = null; menuEl?.remove(); menuEl = null; // 開いていた物は、閉じる
    S = { opened: new Set(), inv: [], flags: {}, peeked: false, peekedW: new Set(), fails: 0, done: false, log: [], flash: false, tried: new Set() };
    build();
  }

  // ---------- ステージの効果に渡す道具 ----------
  const has = (id) => S.inv.some((x) => x.id === id);
  const needOk = (a) => [].concat(a?.need ?? []).every(has);
  const ctx = {
    get S() { return S; },
    has,
    opened: (id) => S.opened.has(id),
    give(it) { addInv(it); refresh(); drawPC(); },
    set(k, v = true) { S.flags[k] = v; refresh(); },
    on: (k) => Boolean(S.flags[k]),
    toast: (lines, tone) => toast(lines, tone),
    say: (text, tone = 'is-ok') => say(text, tone),
    win: (lines) => win(lines),
  };
  const visible = (a) => !a.hide?.(ctx);
  function doAct(a) {
    if (S.done || !needOk(a)) return;
    a.do(ctx); refresh(); drawPC();
  }

  // ---------- 画面の骨組み（見せ方に任せる） ----------
  function build() {
    root.replaceChildren();
    root.className = 'editor k3f';
    mounted = view.mount(root, api);
    refresh();
  }
  function refresh() { if (S) mounted?.refresh?.(); }
  const coach = () => (st.tutorial && !S.peeked && !S.done ? t('tutorial.coach') : '');

  // ---------- 右クリックのメニュー ----------
  function closeMenu() { menuEl?.remove(); menuEl = null; }
  function openMenu(x, y, target, inRange = true) {
    closeMenu();
    if (S.done || pcEl) return; // パソコンを開いている間は、メニューを出さない
    const m = el('div', 'k3-menu'); m.setAttribute('role', 'menu');
    const w = target.type === 'tap' ? (target.wire ?? wires[0]) : null;
    const head = w ? (w.name && S.peekedW.has(w.id) ? w.name : t('wire.menu')) : target.clue.title;
    m.append(el('div', 'k3-menu-h', head));
    if (!inRange) m.append(el('div', 'k3-menu-far', t('menu.far')));
    else {
      const item = (label, fn, ok = true) => {
        const b = btn('k3-menu-i', label, () => { closeMenu(); fn(); });
        b.disabled = !ok; b.setAttribute('role', 'menuitem'); m.append(b);
      };
      const acts = (list) => list.filter(visible).forEach((a) => item(a.t, () => doAct(a), needOk(a)));
      if (w) { item(t('menu.peek'), () => peek(w.id)); acts(w.acts ?? []); }
      else { item(t('menu.look'), () => readClue(target.clue)); if (S.opened.has(target.clue.id)) acts(target.clue.acts ?? []); }
    }
    m.style.left = `${Math.min(x, window.innerWidth - 280)}px`; m.style.top = `${Math.min(y, window.innerHeight - 180)}px`;
    document.body.append(m); menuEl = m;
    m.querySelector('button:not(:disabled)')?.focus();
  }
  document.addEventListener('pointerdown', (e) => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }, true);

  // ---------- 行動 ----------
  function toast(lines, tone = '') { mounted?.toast?.(lines, tone); }
  function addInv(it) { if (!S.inv.some((x) => x.id === it.id)) S.inv.push(it); }
  const memoTitle = (c) => t('clue.memo', { who: c.who, memo: c.memo ?? t('clue.memoDefault') });

  function readClue(c) {
    S.opened.add(c.id);
    addInv({ id: `memo-${c.id}`, kind: 'memo', title: memoTitle(c), text: `${c.who}「${c.body}」` });
    modal((box, close) => {
      box.append(el('p', 'k3-modal-tag', t('clue.found', { place: c.title })));
      const post = el('div', 'k3-post');
      const head = el('div', 'k3-post-head');
      const kind = c.face ?? ATK_UI.faces?.[c.who]; // 投稿した人の顔（crypta.json の atk-ui.faces。clue に face を書けば、そちらが優先）
      if (kind) head.append(makeCharacter(kind, { width: 30, height: 38, className: 'character' })); else head.append(el('span', 'k3-post-icon', t('clue.postIcon')));
      head.append(el('strong', null, c.who));
      post.append(head, el('p', null, c.body));
      box.append(post, el('p', 'k3-note', t('clue.noted')));
      const row = el('div', 'k3-modal-actions'); row.append(btn('button button-primary', t('clue.close'), close)); box.append(row);
    });
    refresh();
  }
  function peek(wid) {
    const w = wires.find((x) => x.id === wid) ?? wires[0];
    if (w.live && !w.live(ctx)) { toast([w.empty ?? t('wire.empty')]); return; }
    S.peeked = true; S.peekedW.add(w.id);
    if (!needsPC()) { win([t('peek.plain', { text: st.message.plain })]); return; }
    // のぞいた通信は、自動でパソコンにコピーする
    addInv({ id: `pkt-${w.id}`, kind: 'packet', title: w.name ?? t('pc.packet'), text: w.text });
    toast([t('peek.seen', { text: w.text }), w.peek ?? t('peek.default'), t('peek.copied')]);
    refresh(); drawPC();
  }

  // ---------- 攻撃者のパソコン ----------
  function togglePC(force) {
    const open = force ?? !pcEl;
    if (!open) { pcEl?.remove(); pcEl = null; refresh(); return; }
    if (pcEl) return;
    closeMenu();
    pcEl = el('div', 'k3-pc-back');
    pcEl.addEventListener('click', (e) => { if (e.target === pcEl) togglePC(false); });
    drawPC();
    document.body.append(pcEl);
  }
  // パソコン：持ち物（コピーした通信など）と、使える道具。結果は、道具の上に大きく出す
  function drawPC() {
    if (!pcEl) return;
    const typed = pcEl.querySelector('.k3-pw-input')?.value ?? '';
    pcEl.replaceChildren();
    const pc = el('div', 'k3-pc k3-pc-simple'); pc.setAttribute('role', 'dialog'); pc.setAttribute('aria-label', t('pc.title'));
    const bar = el('div', 'k3-pc-bar');
    bar.append(el('span', null, t('pc.title')), btn('k3-pc-x', t('pc.close'), () => togglePC(false)));
    const main = el('div', 'k3-pc-main');
    const L = st.lock;
    const items = S.inv.filter((x) => x.kind !== 'memo');
    const view2 = el('div', 'k3-pc-view');
    view2.append(el('div', 'k3-pc-h', t('pc.inside')));
    if (!items.length) view2.append(el('p', 'k3-pc-empty', t('pc.empty')));
    items.forEach((it) => { const box = el('div', 'k3-pc-item'); box.append(el('span', 'k3-pc-item-h', it.title), el('pre', `k3-pc-text${it.kind === 'packet' && isCipher() ? ' is-cipher' : ''}`, it.text)); view2.append(box); });
    if (L?.note) view2.append(el('p', 'k3-pc-note', L.note));
    const tools = el('div', 'k3-pc-tools');
    tools.append(el('div', 'k3-pc-h', L?.head ?? t('pc.tools')));
    // 結果：いちばん新しい1つを、道具の上に大きく出す（失敗は赤・成功は緑）
    const last = S.log[S.log.length - 1];
    if (last) {
      const al = rich('div', `k3-pc-alert ${last.tone}${S.flash ? ' is-flash' : ''}`, last.text); al.setAttribute('role', 'alert');
      al.prepend(el('span', 'k3-pc-alert-h', last.tone === 'is-ng' ? t('pc.ng') : t('pc.ok')));
      tools.append(al); S.flash = false;
    }
    if (!L) tools.append(el('p', 'k3-pc-empty', t('pc.none')));
    const hasPkt = S.inv.some((x) => x.kind === 'packet');
    if (L?.type === 'pw') {
      const off = !hasPkt || S.done;
      const f = el('form', 'k3-tool k3-tool-pw'); f.dataset.tool = L.type;
      f.append(el('strong', null, L.name));
      const row = el('div', 'k3-pw-row');
      const input = el('input', 'k3-input k3-pw-input'); input.type = 'text'; input.maxLength = 40; input.placeholder = L.placeholder ?? t('pc.placeholder'); input.dataset.raw = ''; input.value = typed; input.disabled = off;
      const go = el('button', 'button button-primary k3-pw-go', L.go ?? t('pc.go')); go.type = 'submit'; go.disabled = off;
      row.append(input, go); f.append(row);
      f.addEventListener('submit', (e) => { e.preventDefault(); const v = input.value.trim(); if (!v) { input.focus(); return; } input.value = ''; tryLock(v); });
      tools.append(f);
    }
    if (L?.type === 'pick') {
      const box = el('div', 'k3-tool k3-tool-pw k3-pick'); box.append(el('strong', null, L.name));
      L.options.forEach((o, i) => {
        if (!visible(o)) return;
        const tried = S.tried.has(i); const ok = needOk(o);
        const b = btn('button button-secondary k3-pick-opt', o.t, () => tryPick(i)); b.disabled = S.done || tried || !ok;
        if (!ok && !tried) b.classList.add('is-wait');
        box.append(b);
      });
      tools.append(box);
    }
    const log = el('div', 'k3-pc-log'); log.setAttribute('aria-live', 'polite');
    log.append(el('p', 'k3-pc-log-h', t('pc.log')));
    if (!S.log.length) log.append(el('p', 'is-dim', t('pc.logEmpty')));
    S.log.slice(-6, -1).reverse().forEach((l) => log.append(rich('p', l.tone, l.text)));
    main.append(view2, tools, log);
    pc.append(bar, main);
    pcEl.append(pc);
  }
  const say = (text, tone = '') => { S.log.push({ text, tone }); S.flash = true; drawPC(); };
  function tryLock(v) {
    if (S.done) return;
    const L = st.lock;
    if (L.check(v) === true) { win(L.win(v)); return; }
    S.fails += 1; say(L.ng(v), 'is-ng'); refresh();
  }
  function tryPick(i) {
    if (S.done) return;
    const o = st.lock.options[i];
    if (!needOk(o)) return;
    if (o.do) { S.tried.add(i); o.do(ctx); refresh(); drawPC(); return; }
    if (o.ok) { win(st.lock.win()); return; }
    S.tried.add(i);
    if (st.lock.allFail) { // 破れないステージ：全部試したら、攻撃失敗のまま終わる（減点しない）
      say(o.ng, 'is-ng');
      const all = st.lock.options.every((x, j) => !visible(x) || S.tried.has(j));
      if (all) setTimeout(() => finish(st.lock.end, 'fail'), 900);
      refresh(); return;
    }
    S.fails += 1; say(o.ng, 'is-ng'); refresh();
  }

  // ---------- 小さな窓 ----------
  function modal(build2) {
    const back = el('div', 'k3-modal-back'); back.setAttribute('role', 'dialog'); back.setAttribute('aria-modal', 'true');
    const box = el('div', 'k3-modal');
    const close = () => { back.remove(); document.removeEventListener('keydown', esc, true); };
    const esc = (e) => { if (e.key === 'Escape' && !box.classList.contains('k3-result')) { e.stopPropagation(); close(); } };
    document.addEventListener('keydown', esc, true);
    back.addEventListener('click', (e) => { if (e.target === back && !box.classList.contains('k3-result')) close(); });
    build2(box, close);
    back.append(box); document.body.append(back);
    setTimeout(() => (box.querySelector('input') ?? box.querySelector('button'))?.focus(), 0);
    return close;
  }
  const win = (lines) => finish(lines, st.epilogue ? 'epilogue' : 'win');
  // 終わりの窓：win＝攻撃に成功／fail＝攻撃は通らなかった（破れないステージ）／epilogue＝最後の種明かし
  // そのあと、確認クイズ。評価は、失敗の数＋クイズで決まる
  function finish(lines, kind) {
    if (S.done) return;
    S.done = true;
    hooks.onRecord?.(null); // クリアの記録（評価は、クイズのあと）
    togglePC(false); refresh();
    modal((box) => { box.classList.add('k3-result'); showResult(box, lines, kind); });
  }
  const restartBtn = () => btn('button button-secondary', t('result.retry'), () => { document.querySelector('.k3-modal-back')?.remove(); reset(); });
  const listLink = () => { const l = el('a', 'button button-secondary', t('result.list')); l.href = hooks.listHref ?? 'attacker.html'; return l; };
  function nextLink(kind) {
    if (kind === 'epilogue') { const a = el('a', 'button button-primary', t('result.back')); a.href = 'index.html'; a.id = 'k3-next'; return a; }
    if (!hooks.nextHref) return null;
    const a = el('a', 'button button-primary', t('result.next')); a.href = hooks.nextHref; a.id = 'k3-next'; return a;
  }
  function showResult(box, lines, kind) {
    box.replaceChildren();
    box.classList.remove('k3-quiz');
    box.classList.toggle('k3-result-epilogue', kind === 'epilogue');
    const head = el('div', 'k3-result-head');
    head.append(el('h2', null, t(`result.${kind}`)));
    box.append(head);
    lines.forEach((l) => box.append(rich('p', null, l)));
    if (kind !== 'epilogue' && st.learn) { const n = el('div', 'k3-learn'); n.append(el('strong', null, t('result.learn')), el('p', null, st.learn)); box.append(n); }
    if (kind === 'epilogue' && st.ending) {
      const end = el('div', 'k3-ending');
      st.ending.forEach(([cls, text]) => end.append(el('p', `k3-ending-${cls}`, text)));
      box.append(end);
    }
    const row = el('div', 'k3-modal-actions');
    if (st.quiz) { const q = btn('button button-primary', t('result.quiz'), () => showQuiz(box, kind, lines)); q.id = 'k3-quiz'; row.append(q); }
    else { const n = nextLink(kind); if (n) row.append(n); }
    row.append(restartBtn(), listLink());
    box.append(row);
  }
  function showQuiz(box, kind, lines) {
    const Z = st.quiz;
    const one = Z.qs[Math.floor(Math.random() * Z.qs.length)];
    const choices = shuffle([one.a, ...shuffle(Z.wrong.filter((w) => w !== one.a)).slice(0, 2)]);
    let miss = 0;
    box.replaceChildren();
    box.classList.add('k3-quiz');
    const head = el('div', 'k3-result-head'); head.append(el('h2', null, t('quiz.title'))); box.append(head);
    box.append(el('p', 'k3-quiz-tag', Z.tag ?? t('quiz.tag')), el('p', 'k3-quiz-q', one.q));
    const list = el('div', 'k3-quiz-list'); box.append(list);
    const fb = el('p', 'k3-quiz-fb'); fb.setAttribute('aria-live', 'polite'); box.append(fb);
    const extra = el('div', 'k3-quiz-extra'); box.append(extra);
    if (Z.link) {
      const a = el('a', 'k3-quiz-link', t('quiz.link', { name: Z.link.name }));
      a.href = `simulator.html?stage=${Z.link.stage}`; a.target = '_blank'; a.rel = 'noopener'; extra.append(a);
    }
    const row = el('div', 'k3-modal-actions'); box.append(row);
    row.append(btn('button button-secondary', t('quiz.backToResult'), () => showResult(box, lines, kind)));
    choices.forEach((c) => {
      const b = btn('k3-quiz-opt', c, () => {
        if (c !== one.a) { miss += 1; b.classList.add('is-ng'); b.disabled = true; fb.className = 'k3-quiz-fb is-ng'; fb.textContent = t('quiz.wrong'); return; }
        b.classList.add('is-ok'); list.querySelectorAll('button').forEach((x) => { x.disabled = true; });
        fb.className = 'k3-quiz-fb is-ok'; fb.textContent = t('quiz.right', { why: one.why ?? '' });
        const r = (S.fails <= 1 && miss === 0) ? 'S' : (S.fails + miss <= 3 ? 'A' : 'B');
        hooks.onRecord?.(r);
        const chip = el('span', `rating rating-${r}`, r); chip.setAttribute('aria-label', t('quiz.rateAria', { r })); head.append(chip);
        extra.prepend(el('p', 'k3-quiz-rate', t('quiz.rate', { r, fails: S.fails, miss })));
        row.replaceChildren();
        const n = nextLink(kind); if (n) row.append(n);
        row.append(restartBtn(), listLink());
        n?.focus();
      });
      list.append(b);
    });
    list.querySelector('button')?.focus();
  }

  // ---------- キー操作 ----------
  const typing = () => /INPUT|TEXTAREA/.test(document.activeElement?.tagName ?? '');
  document.addEventListener('keydown', (e) => {
    if (document.querySelector('.k3-modal-back')) return;
    if (e.key === 'Escape') { closeMenu(); togglePC(false); return; }
    if (typing()) return;
    if (e.key === 'e' || e.key === 'E') { e.preventDefault(); togglePC(); }
  });

  const api = {
    st, get S() { return S; }, ctx, wires, openMenu, closeMenu,
    get busy() { return Boolean(pcEl || menuEl || document.querySelector('.k3-modal-back')) || S.done; },
    makeCharacter,
    reset: () => reset(),
    togglePC: (v) => togglePC(v),
    get coachText() { return coach(); },
  };
  reset();
}
