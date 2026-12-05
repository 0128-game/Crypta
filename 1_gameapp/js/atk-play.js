// atk-play.js
// 攻撃者ステージの「遊ぶ画面」。マイクラのように、道具を選んで、物をクリックして操作する。
//   拾う（コピー）/ 奪う / 取り替える / 合わせる / 計算する / 書き換える / 再送する / 遅らせる / 試す / 調べる
// 判定は、台本ではなく、ステージごとの「受け取る側のルール」（scenario.bob）で行う。
// 通信はすべて、この画面の中だけ。外部には、何も、送らない。

import { makeCharacter } from './characters.js';
import { text as dtext } from './dialogue.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
}

// ---------- 道具の部品（教材用のしくみ） ----------
export function fnv(str) {
  let h = 2166136261;
  for (const ch of String(str)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h.toString(16).padStart(8, '0');
}
const GROUPS = [[0x41, 26], [0x61, 26], [0x30, 10], [0x3041, 83], [0x30a1, 86]];
export function caesar(text, k) {
  return [...text].map((ch) => {
    const c = ch.codePointAt(0);
    for (const [b, n] of GROUPS) if (c >= b && c < b + n) return String.fromCodePoint(b + ((((c - b + k) % n) + n) % n));
    return ch;
  }).join('');
}
function scramble(seed, n = 12) {
  let h = parseInt(fnv(seed), 16);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0;
    out.push((h >>> 24).toString(16).padStart(2, '0'));
  }
  return out.join(' ');
}
let UID = 0;
// 自分で書いた文面の判定用：カタカナ→ひらがな、全角半角・大小文字・「〜」「ー」の違いをそろえる
export const normJa = (s) => String(s ?? '').normalize('NFKC').toLowerCase()
  .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
  .replace(/[〜~－−]/g, 'ー').replace(/ー+/g, 'ー').replace(/\s+/g, '');
// 手口が文面に入っているか。打ち消し（neg）を先に取り除いてから探す。has(needs) は、その材料を見つけているか
export function cueHit(cue, textRaw, has = () => true) {
  let t = normJa(textRaw);
  if (cue.neg) t = t.replace(new RegExp(normJa(cue.neg), 'g'), '／');
  const parts = cue.parts ?? [{ match: cue.match, needs: cue.needs }];
  return parts.some((p) => p.match && new RegExp(normJa(p.match)).test(t) && (!p.needs || has(p.needs)));
}
export const uid = () =>{ UID += 1; return `i${UID}`; };
export const pkt = (o = {}) => ({ id: uid(), kind: 'packet', from: 'alice', to: 'bob', body: '', enc: null, hash: null, mac: null, sig: null, seq: null, cert: null, ...o });
export const item = (o = {}) => ({ id: uid(), ...o });
const clone = (x) => ({ ...JSON.parse(JSON.stringify(x)), id: uid() });

export function shownText(p) {
  if (p.corrupt) return '▒▒▒▒▒▒';
  if (!p.enc) return p.body;
  if (p.enc.alg === 'caesar' || p.enc.alg === 'tls10') return caesar(p.body, 3);
  return `${scramble(p.enc.keyId + p.body)} …`;
}
const ALG = { caesar: 'シーザー', aes: 'AES', rsa: 'RSA', rsa2048: 'RSA-2048', tls13: 'TLS 1.3', tls10: 'TLS 1.0（古い）' };
function chips(p) {
  const c = [];
  if (p.enc) c.push(`暗号：${ALG[p.enc.alg] ?? p.enc.alg}`);
  if (p.hash) c.push(`指紋 ${p.hash.slice(0, 4)}`);
  if (p.mac) c.push('MAC');
  if (p.sig) c.push('署名');
  if (p.seq != null) c.push(`番号 ${p.seq}`);
  if (p.cert) c.push(p.cert.valid ? '証明書' : '自己署名の証明書');
  return c;
}
// 線の上で、攻撃者に見える「付いている物」（暗号の種類は、見えない）
function extras(p) {
  const c = [];
  if (p.hash) c.push(`指紋 ${p.hash.slice(0, 8)}`);
  if (p.mac) c.push(`MAC ${String(p.mac.tag ?? '').slice(0, 8)}`);
  if (p.sig) c.push('署名');
  if (p.seq != null) c.push(`番号 ${p.seq}`);
  if (p.cert) c.push(p.cert.valid ? '証明書' : '証明書（自分で署名したもの）');
  return c;
}
function itemTitle(it) {
  if (it.kind === 'packet') return it.invTitle ?? it.label ?? '通信';
  return it.label ?? it.kind;
}
function itemBody(it) {
  if (it.kind === 'packet') return shownText(it);
  if (it.kind === 'key') return `鍵：${it.keyName ?? it.keyId}`;
  if (it.kind === 'hash') return `指紋 ${it.value}`;
  if (it.kind === 'mac') return `MAC ${it.value}`;
  if (it.kind === 'text') return it.text;
  return it.text ?? '';
}

// ---------- 止め方の説明（結果パネルと、表面で止まる様子を見て戻ったときの画面で、共通） ----------
export function defenseBlock(sc) {
  const out = [];
  out.push(el('p', 'atk-principle', `考え方：${sc.principle}`));
  const df = el('div', 'atk-defense');
  df.append(el('b', null, '止め方'), el('p', null, `止める技術：${sc.tech ?? ''}`), el('p', null, `守る側（表面）は、どう考えれば防げたか：${sc.defense}`));
  out.push(df);
  if (sc.challenge) {
    const cb = el('button', 'button button-secondary button-quiet atk-ch-open', `${sc.challenge.title}（評価には関係しません）`); cb.type = 'button'; cb.id = 'atk-challenge';
    cb.onclick = () => openChallengeFor(sc); out.push(cb);
  }
  return out;
}
// 自作チャレンジ：ゲームの外でツールを作り、出てきた答えを入力する（評価には、関係しない）
export function openChallengeFor(sc) {
  const ch = sc.challenge; if (!ch) return;
  const back = el('div', 'atk-modal-back'); const box = el('div', 'atk-modal');
  box.append(el('h2', null, ch.title), el('p', 'atk-lead', ch.text));
  if (ch.show) box.append(el('p', 'atk-slide-out', `暗号文：${ch.show}`));
  if (ch.hint) box.append(el('p', 'atk-lead', ch.hint));
  box.append(el('p', 'atk-lead', '自分で書いても、AI に頼んでもかまいません。ゲームは、答えが合っているかだけを、確かめます（評価には、関係しません）。'));
  box.append(el('p', 'atk-lead', 'AI を使えば、プログラミングが苦手な人でも、攻撃のツールが作れてしまう。それが、今の攻撃の現実です。'));
  const input = document.createElement('input'); input.type = 'text'; input.id = 'atk-ch-input'; input.maxLength = 120;
  const f = el('label', 'atk-field', '答え'); f.append(input);
  const res = el('p', 'atk-lead', ''); res.id = 'atk-ch-res';
  const row = el('div', 'atk-modal-actions');
  const c = el('button', 'button button-secondary', 'とじる'); c.type = 'button';
  const okb = el('button', 'button button-primary', '答えを確かめる'); okb.type = 'button'; okb.id = 'atk-ch-ok';
  c.onclick = () => back.remove();
  // 名前の置き換え（アリス など）で、画面の文が変わっていても、画面に出ている文から計算した答えも、正解にする
  const shown = ch.target ? el('p', 'atk-slide-out atk-ch-target', ch.target) : null;
  okb.onclick = () => {
    const v = input.value.trim();
    const alt = shown ? fnv(shown.textContent.trim()) : null;
    res.textContent = v === ch.answer || (alt && v === alt) ? '正解です。ツールは、うまく動いています。' : '答えが、合っていません。もう一度、確かめてみよう。';
  };
  row.append(c, okb); box.append(f, res, row); if (shown) box.insertBefore(shown, f); back.append(box); document.body.append(back);
}

// ---------- 画面 ----------
export function playScenario(root, scenario, hooks = {}) {
  const S = {
    phase: 0, tool: 'pick', sel: null, tick: 0, round: 0,
    inv: [], wire: [], lying: [], log: [], flags: {}, msgs: [], effort: [], done: false, moves: 0, brute: false,
  };
  const agg = {};
  const P = () => scenario.phases[S.phase];

  const tools = {
    pick: ['拾う', 'コピーを持ち物に入れる。元の物は、そのまま流れる'],
    grab: ['奪う', '流れている物を、持ち物に入れる。Bob には、届かなくなる'],
    swap: ['取り替える', '持ち物の物を選び、流れている物をクリックして、差し替える'],
    combine: ['合わせる', '持ち物から2つ選ぶ（暗号文＋鍵、通信＋指紋 など）'],
    compute: ['計算する', '持ち物の物から、指紋（ハッシュ）や MAC を作る'],
    edit: ['書き換える', '持ち物の物の、本文を書き換える'],
    replay: ['再送する', '持ち物の物を、もう一度、線に流す'],
    reorder: ['順番を入れ替える', '流れている通信と、次の通信の、届く順番を入れ替える'],
    delay: ['遅らせる', '流れている物を、2ステップ遅らせる'],
    try: ['試す', '解読を試す。手間の見積もりも、出る'],
    inspect: ['調べる', '物の種類・置き場所・手間を、確かめる'],
    compose: ['文面を作る', '連絡の文面を、手口を選んで作る'],
  };

  // 短い通知：盤面の上に、一瞬だけ出す（メッセージボックスの「結果」列は、廃止）
  let toastTimer = null;
  function say(text, tone = '') {
    S.msgs.unshift({ text, tone }); S.msgs = S.msgs.slice(0, 6);
    let t = document.getElementById('atk-toast');
    if (!t) { t = el('div', 'toast atk-toast'); t.id = 'atk-toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.append(t); }
    t.textContent = text; t.hidden = false; t.dataset.tone = tone;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 5000);
  }
  const flag = (k) => { S.flags[k] = true; };
  const api = { S, say, flag, pkt, item, clone, fnv, caesar, shownText };

  function startPhase(i) {
    if (i === 0) Object.keys(agg).forEach((k) => delete agg[k]);
    S.phase = i; S.moves = 0; S.brute = false; S.round = 0; S.tick = 0; S.log = []; S.flags = {}; S.msgs = []; S.effort = []; S.pick = null; S.pending = null; S.recorded = false; S.celebrated = false; S.resultClosed = false; S.stopSeen = false; S.demo = null; S.voices = []; S.reveal = false; S.revealShown = false; S.autoEnded = false;
    S.inv = (P().inv?.(api) ?? []).map((x) => ({ ...x }));
    S.lying = (P().lying?.(api) ?? []).map((x) => ({ ...x }));
    newWire();
    S.tool = P().tools[0];
    S.sel = null;
    view.touched = false;
    if (i > 0) S.briefHidden = false; // 新しいパートでは、変わったことが読めるように、条件パネルを開く
    render();
  }
  function newWire() {
    const list = P().makeWire(S.round, api) ?? [];
    S.wire = list.map((p, i) => ({ p, eta: i + 1, state: 'wait', id: uid() }));
    S.tick = 0;
  }

  // ----- 操作 -----
  const find = (id) => S.inv.find((x) => x.id === id);
  const slotOf = (id) => S.wire.find((s) => s.id === id);
  const addInv = (it) => { S.inv.push(it); if (S.inv.length > 12) S.inv.shift(); };

  async function onTarget(type, id) {
    const T = S.tool;
    if (S.done) return;
    // ---- 流れている物 ----
    if (type === 'slot') {
      const s = slotOf(id);
      if (!s || s.state !== 'wait') return;
      const p = s.p;
      if (T === 'pick' || T === 'inspect' || T === 'try') s.analysed = true;
      if (T === 'pick') {
        // コピーする＝のぞいて、写しを取る（中身も、線の上に出る）
        const cp = clone(p); cp.invTitle = `線 ${S.wire.indexOf(s) + 1} のコピー`; addInv(cp);
        flag('pick'); flag(`pick:${p.label ?? p.kind}`); flag('inspect'); flag(`inspect:${p.label ?? p.kind}`);
        say('コピーして、持ち物に入れた。見えた文字列は、線の上に出ている。（元の通信は、そのまま流れる）', 'ok');
        P().onUse?.('inspect', p, api); P().onUse?.('pick', p, api);
      }
      else if (T === 'grab') { s.state = 'grabbed'; addInv(clone(p)); S.log.push({ pkt: p, res: { ok: false, missed: true, note: 'Bob には、届きませんでした' } }); flag('grab'); say('通信を奪った。Bob には、届かない。', 'ok'); }
      else if (T === 'delay') { s.eta += 2; s.modified = true; flag('delay'); say(`この通信を、2ステップ遅らせた（届くのは ${s.eta} ステップ目）。`, 'ok'); }
      else if (T === 'reorder') {
        const other = S.wire.filter((x) => x.state === 'wait' && x.id !== s.id).sort((a, b) => a.eta - b.eta)[0];
        if (!other) say('入れ替える相手の通信が、ありません。', 'bad');
        else { const t = s.eta; s.eta = other.eta; other.eta = t; s.modified = true; flag('reorder'); say('届く順番を、入れ替えた。', 'ok'); }
      }
      else if (T === 'inspect') { say(`線 ${S.wire.indexOf(s) + 1} に、こんな文字列が流れていた：「${shownText(p)}」`, ''); flag('inspect'); flag(`inspect:${p.label ?? p.kind}`); P().onUse?.('inspect', p, api); }
      else if (T === 'try') { await doTry(p); }
      else if (T === 'swap') {
        const src = S.sel && find(S.sel);
        if (!src) { say('先に、持ち物から、差し替えたい物を選んでください。', 'bad'); }
        else if (src.kind !== 'packet') { say('通信（手紙）の形をした物しか、取り替えられません。', 'bad'); }
        else { S.log.push({ note: `取り替え：${p.label ?? '通信'} → ${src.label ?? '通信'}` }); s.p = { ...src, id: uid() }; s.modified = true; s.analysed = true; /* 自分で差し込んだ物なので、中身は分かっている */ S.inv = S.inv.filter((x) => x.id !== src.id); addInv(clone(p)); S.sel = null; flag('swap'); say('通信を取り替えた。「流す」が押せるようになったら、流そう。', 'ok'); }
      }
      else say('この道具では、流れている物は、操作できません。', 'bad');
      render();
      return;
    }
    // ---- 公開ゾーンに落ちている物 ----
    if (type === 'lying') {
      const it = S.lying.find((x) => x.id === id);
      if (!it) return;
      if (T === 'pick' || T === 'grab') {
        if (it.noPick) { say('これは、持ち出せません。調べるだけにしましょう。', 'bad'); }
        else { addInv(clone(it)); flag('pick'); flag(`pick:${it.label}`); say(`「${it.label}」のコピーを、持ち物に入れた。`, 'ok'); it.onPick?.(api); P().onUse?.('pick', it, api); }
      } else if (T === 'inspect') { it.revealed = true; flag(`inspect:${it.label}`); P().onUse?.('inspect', it, api); }
      else if (T === 'try') { await doTry(it); }
      else say('この道具では、これは、操作できません。', 'bad');
      render();
      return;
    }
    // ---- 持ち物 ----
    if (type === 'inv') {
      const it = find(id);
      if (!it) return;
      if (T === 'inspect') {
        flag('inspect'); flag(`inspect:${it.label ?? it.kind}`);
        if (it.kind === 'packet' && (it.enc?.alg === 'caesar' || it.enc?.alg === 'tls10') && !it.corrupt) { S.moves += 1; await doTry(it); } // 総当たりは、何通り試しても1手
        else say(`${itemTitle(it)}：${it.kind === 'packet' ? `「${shownText(it)}」` : itemBody(it)}`, '');
      }
      else if (T === 'swap') { S.sel = S.sel === id ? null : id; say(S.sel ? '選んだ。次に、流れている通信をクリックして、取り替えます。' : '選択を外した。', ''); }
      else if (T === 'combine') {
        if (!S.sel || S.sel === id) { S.sel = id; say('1つ目を選んだ。もう1つ、合わせたい物をクリック。', ''); }
        else { const a = find(S.sel); S.sel = null; combine(a, it); }
      } else if (T === 'compute') { await computeMenu(it); }
      else if (T === 'edit') { await editItem(it); }
      else if (T === 'replay') {
        if (it.kind !== 'packet') say('通信の形をした物だけ、再送できます。', 'bad');
        else { S.wire.push({ p: { ...JSON.parse(JSON.stringify(it)), id: uid(), replayed: true }, eta: S.wire.filter((s) => s.state === 'wait').length + S.tick + 1, state: 'wait', analysed: true, id: uid() }); flag('replay'); say('持ち物の通信を、もう一度、線に流した。', 'ok'); }
      } else if (T === 'try') { await doTry(it); }
      else if (T === 'pick') say('持ち物の物は、すでに、持っています。', '');
      else say('この道具では、持ち物は、操作できません。', 'bad');
      render();
    }
  }

  async function doTry(it) {
    flag('try'); flag(`try:${it.label ?? it.kind}`);
    if (it.kind === 'packet' && it.enc?.alg && (it.enc.alg === 'caesar' || it.enc.alg === 'tls10')) {
      const out = await bruteCaesar(it);
      if (out) { addInv(item({ kind: 'text', label: '解読した本文', text: it.body })); flag('decoded'); say('解読できた。本文が、持ち物に入った。', 'ok'); P().onUse?.('decoded', it, api); }
      return;
    }
    if (it.tryResult) {
      const r = it.tryResult(api);
      say(r.text, r.ok ? 'ok' : 'bad');
      if (r.ok && r.gain) { addInv(r.gain); }
      if (r.effort) S.effort.push(r.effort);
      return;
    }
    if (it.kind === 'packet' && it.enc) {
      if (!P().noBrute) S.brute = true; // 力ずくで試した
      say(`${ALG[it.enc.alg] ?? '暗号'}は、試しても、解けませんでした。手間：${it.attackCost ?? 'ほぼ、無限'}。`, 'bad');
      return;
    }
    say('試せる物ではありません。', 'bad');
  }

  // 解読：ゲームの中には、道具を用意しない。自分のやり方（紙・自作プログラム・AI など）で読み解いて、読めた文を入力する
  const norm = (t) => String(t ?? '').replace(/[\s、。，．,.!！?？「」『』（）()・:：]/g, '');
  function decodeOk(input, plain) {
    const a = norm(input); const b = norm(plain);
    if (a.length < 4) return false;
    if (b.includes(a)) return a.length >= Math.min(6, b.length);
    // 一部だけ合っていればよい（6文字以上、続けて合っている所がある）
    for (let i = 0; i + 6 <= a.length; i += 1) if (b.includes(a.slice(i, i + 6))) return true;
    return false;
  }
  async function bruteCaesar(it) {
    return new Promise((resolve) => {
      const back = el('div', 'atk-modal-back'); const box = el('div', 'atk-modal atk-decode');
      box.append(el('h2', null, 'この文字列を、解読してみよう'));
      box.append(el('p', 'atk-lead', 'ゲームの中には、解読の道具はありません。紙に書き出す・自分でプログラムを作る・AI に手伝ってもらう など、自分のやり方で読み解いてください。読めた文を、一部でもよいので入力しよう。'));
      const cipher = shownText(it);
      const out = el('p', 'atk-slide-out atk-decode-src', cipher); out.title = 'コピーして、外のツールで使えます';
      const copy = el('button', 'button button-secondary button-quiet', '文字列をコピー'); copy.type = 'button';
      copy.onclick = async () => { try { await navigator.clipboard.writeText(cipher); copy.textContent = 'コピーしました'; } catch { copy.textContent = '選択してコピーしてください'; } };
      const f = el('label', 'atk-field', '読めた文'); const input = document.createElement('textarea'); input.rows = 3; input.id = 'atk-decode-input'; f.append(input);
      const note = el('p', 'atk-lead atk-decode-note', '');
      const row = el('div', 'atk-modal-actions');
      const cancel = el('button', 'button button-secondary', 'やめる'); cancel.type = 'button';
      const okb = el('button', 'button button-primary', '答え合わせ'); okb.type = 'button'; okb.id = 'atk-decode-ok';
      okb.onclick = () => { if (decodeOk(input.value, it.body)) { back.remove(); resolve(true); } else note.textContent = 'まだ、読めていないようです。もう一度、試してみよう。'; };
      cancel.onclick = () => { back.remove(); resolve(false); };
      row.append(cancel, okb);
      box.append(out, copy, f, note, row); back.append(box); document.body.append(back); input.focus();
    });
  }

  function combine(a, b) {
    const pair = (x, y) => [a, b].find((i) => i.kind === x) && [a, b].find((i) => i.kind === y);
    const get = (k) => [a, b].find((i) => i.kind === k);
    if (a.kind === 'packet' && b.kind === 'packet') {
      const kp = [a, b].find((x) => x.carries); const cp = [a, b].find((x) => x.enc);
      if (kp && cp) {
        if (cp.enc.keyId === kp.carries.keyId) { addInv(item({ kind: 'text', label: '解読した本文', text: cp.body })); flag('decoded'); say('鍵が合った。本文が、持ち物に入った。', 'ok'); P().onUse?.('decoded', cp, api); }
        else say('鍵が合いません。壊れたデータが出てきただけでした。', 'bad');
        return;
      }
    }
    if (pair('packet', 'key')) {
      const p = get('packet'); const k = get('key');
      if (!p.enc) { say('この通信は、暗号化されていません。鍵は、要りません。', ''); return; }
      if (p.enc.alg === 'tls13') { say('TLS 1.3 の通信は、手元の鍵では、開きません。', 'bad'); return; }
      if (k.opens?.includes(p.enc.keyId)) {
        addInv(item({ kind: 'text', label: '解読した本文', text: p.body })); flag('decoded'); say('鍵が合った。本文が、持ち物に入った。', 'ok'); P().onUse?.('decoded', p, api);
      } else { say('鍵が合いません。壊れたデータが出てきただけでした。', 'bad'); }
      return;
    }
    if (pair('packet', 'hash')) {
      const p = clone(get('packet')); p.hash = get('hash').value; S.inv = S.inv.filter((x) => x.id !== a.id && x.id !== b.id); addInv(p); say('通信に、指紋を付けた。', 'ok'); flag('attachHash'); return;
    }
    if (pair('packet', 'mac')) {
      const p = clone(get('packet')); p.mac = { keyId: get('mac').keyId, tag: get('mac').value }; S.inv = S.inv.filter((x) => x.id !== a.id && x.id !== b.id); addInv(p); say('通信に、MAC を付けた。', 'ok'); return;
    }
    say('この2つは、合わせられません。', 'bad');
  }

  async function computeMenu(it) {
    if (it.kind !== 'packet' && it.kind !== 'text') { say('通信か、本文だけ、計算できます。', 'bad'); return; }
    const body = it.kind === 'packet' ? it.body : it.text;
    const back = el('div', 'atk-modal-back');
    const box = el('div', 'atk-modal');
    box.append(el('h2', null, '何を計算する？'), el('p', 'atk-lead', `対象の本文：「${body}」`));
    const row = el('div', 'atk-modal-actions');
    const h = el('button', 'button button-primary', '指紋（ハッシュ）');
    const macKey = S.inv.find((x) => x.kind === 'key' && x.macKey);
    const m = el('button', 'button btn-mal', macKey ? 'MAC（鍵つきの指紋）' : 'MAC（鍵がないので、作れない）');
    if (!macKey) { m.disabled = true; m.title = 'MAC を作る鍵は、Alice と Bob の霧の中にあり、拾えません'; }
    const c = el('button', 'button button-secondary', 'やめる');
    [h, m, c].forEach((b) => { b.type = 'button'; });
    row.append(c, m, h); box.append(row); back.append(box); document.body.append(back);
    await new Promise((resolve) => {
      c.onclick = () => { back.remove(); resolve(); };
      h.onclick = () => {
        back.remove();
        addInv(item({ kind: 'hash', label: '指紋', value: fnv(body), of: body }));
        flag('computeHash'); say('指紋を計算した。誰でも作れる。持ち物に入った。', 'ok'); render(); resolve();
      };
      m.onclick = () => {
        const key = S.inv.find((x) => x.kind === 'key' && x.macKey);
        if (!key) { flag('macFailed'); say('MAC は、鍵がないと、作れません。その鍵は、Alice と Bob の霧の中にあり、拾えません。', 'bad'); }
        else { addInv(item({ kind: 'mac', label: 'MAC', value: fnv(`${key.keyId}|${body}`), keyId: key.keyId })); say('MAC を作った。', 'ok'); }
        back.remove(); resolve();
      };
    });
  }

  async function editItem(it) {
    if (it.kind !== 'packet' && it.kind !== 'text') { say('通信か、本文だけ、書き換えられます。', 'bad'); return; }
    const cur = it.kind === 'packet' ? (it.enc ? shownText(it) : it.body) : it.text;
    const t = await askText(it.enc ? '暗号文は、書き換えると、壊れます' : '本文を書き換える', cur);
    if (t == null) return;
    if (it.kind === 'packet') { if (it.enc) { it.corrupt = true; say('暗号文を書き換えた。中身は、壊れたはず。', ''); } else { it.body = t; say('本文を書き換えた。', 'ok'); } }
    else it.text = t;
    flag('edit');
  }

  function askText(title, initial) {
    return new Promise((resolve) => {
      const back = el('div', 'atk-modal-back');
      const box = el('div', 'atk-modal');
      box.append(el('h2', null, title));
      const f = el('label', 'atk-field', '本文');
      const input = document.createElement('input');
      input.type = 'text'; input.value = initial; input.maxLength = 60; input.id = 'atk-edit-input';
      f.append(input);
      const row = el('div', 'atk-modal-actions');
      const c = el('button', 'button button-secondary', 'やめる'); c.type = 'button';
      const ok = el('button', 'button button-primary', '決定'); ok.type = 'button'; ok.id = 'atk-edit-ok';
      c.onclick = () => { back.remove(); resolve(null); };
      ok.onclick = () => { const v = input.value; back.remove(); resolve(v); };
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok.click(); });
      row.append(c, ok); box.append(f, row); back.append(box); document.body.append(back); input.focus();
    });
  }

  // 進める: 次に届く通信を、霧の向こうへ流す。向こうでどう処理されたかは、攻撃者には見えない。
  function advance() {
    if (S.done) return;
    const waiting = S.wire.filter((s) => s.state === 'wait').sort((a, b) => a.eta - b.eta);
    if (waiting.length === 0) { S.round += 1; newWire(); say('Alice が、次の通信を送った。', ''); render(); return; }
    const s = waiting[0];
    // 「流す」は、手数に数えない（時間を進めるだけ）
    S.tick = s.eta;
    s.state = 'done';
    const res = P().bob(s.p, api, s) ?? { ok: true };
    S.log.push({ pkt: s.p, res, tick: S.tick });
    say('通信は、霧の向こうへ流れていった。向こうでどうなったかは、ここからは、見えない。', '');
    P().onDeliver?.(s.p, res, api);
    checkGoals();
    render();
  }

  function checkGoals() {
    P().goals.forEach((g) => { if (!S.flags[`goal:${g.key}`] && g.test(api)) { S.flags[`goal:${g.key}`] = true; } });
  }
  const allDone = () => P().goals.every((g) => S.flags[`goal:${g.key}`]);

  // ----- 選んだ物に対する、コマンド（下のメッセージボックスに出る） -----
  const MENU = {
    slot: ['pick', 'grab', 'swap', 'delay', 'reorder', 'inspect', 'try'],
    lying: ['pick', 'inspect', 'try'],
    inv: ['inspect', 'edit', 'compute', 'combine', 'replay', 'try'],
  };
  const CMD = { pick: 'コピーする', grab: '止める（奪う）', reorder: '順番を入れ替える', swap: '取り替える…', delay: '遅らせる', inspect: '調べる', try: '解読を試す', edit: '書き換える', compute: '計算する…', combine: '合わせる…', replay: '再送する', compose: '文面を作る（Alice に送る）' };
  // 新しい手の説明（はじめて出てきたときは「NEW」と一緒に、下に出す。いつでも、ボタンに重ねると読める）
  const CMD_DESC = {
    pick: '写しを取って、持ち物に入れる。中身（見えた文字列）も分かる。元の通信は、そのまま流れていく（気づかれない・手数に数えない）。',
    grab: '流れている通信を、線から取り上げる。Bob には、届かなくなる。',
    swap: '線の上の通信を、持ち物の通信と、差し替える。',
    delay: 'この通信が届くのを、2つ分、遅らせる。',
    reorder: 'この通信と、次の通信の、届く順番を入れ替える。',
    inspect: '何が流れているかを、のぞいて確かめる。見えた文字列が、線の上に出る（手数に数えない）。',
    try: '解読に挑戦する。道具は用意されていない。自分のやり方で読み解く。',
    edit: '持ち物の通信の本文を書き換える。暗号文は、読めなくても壊せる。',
    compute: '本文から、指紋（ハッシュ）などを計算する。',
    combine: '持ち物の2つを合わせる（暗号文＋鍵 で解読、通信＋指紋 で付け直し など）。',
    replay: '持ち物の通信を、もう一度、線に流す。',
    compose: '拾った情報を材料に、Bob のふりをした連絡を作って、Alice に送る。',
  };
  const SEEN_KEY = 'crypta:atk:seenCmd';
  const seenCmds = (() => { try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]')); } catch { return new Set(); } })();
  const markSeen = (c) => { if (seenCmds.has(c)) return; seenCmds.add(c); try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seenCmds])); } catch { /* なし */ } };
  const TYPE_NAME = { slot: '流れている通信', lying: '落ちている物', inv: '持ち物' };
  const isText = (x) => x && (x.kind === 'packet' || x.kind === 'text');
  // いまは、できない手（グレーにして、理由を出す）
  function cantDo(c, type, x) {
    if (!x) return '';
    if (c === 'swap' && !S.inv.some((i) => i.kind === 'packet')) return '持ち物に、差し替えられる通信がありません';
    if (c === 'reorder' && !S.wire.some((s) => s.state === 'wait' && s.p !== x)) return '入れ替える相手の通信がありません';
    if (c === 'pick' && type === 'lying' && x.noPick) return 'これは、持ち出せません';
    if (c === 'try') {
      if (x.tryResult) return '';
      if (x.kind === 'packet' && x.enc) return '';
      return '暗号になっていないので、試す必要がありません';
    }
    if ((c === 'edit' || c === 'compute') && !isText(x)) return '通信か、本文だけです';
    if (c === 'replay' && x.kind !== 'packet') return '通信の形をした物だけです';
    if (c === 'combine' && S.inv.filter((i) => i.id !== x.id).length === 0) return '合わせる相手が、持ち物にありません';
    return '';
  }

  function selectTarget(type, id) {
    if (scenario.auto) return; // 自動再生中は、操作しない
    if (S.pending) { // 「何と取り替える？」の最中は、持ち物から選ぶ
      if (type === 'inv') { const it = find(id); if (it && S.pending.ok(it)) S.pending.go(it); }
      return;
    }
    S.pick = { type, id };
    render();
  }
  function runCmd(c) {
    markSeen(c);
    if (c === 'compose') { openCompose(); return; }
    const { type, id } = S.pick;
    if (c === 'swap') {
      S.pending = { title: '取り替える：右の持ち物から、差し込む通信を選んでください', ok: (x) => x.kind === 'packet', go: (it) => { S.pending = null; S.tool = 'swap'; S.sel = it.id; S.moves += 1; onTarget('slot', id); } };
      render(); return;
    }
    if (c === 'combine') {
      S.pending = { title: '合わせる：右の持ち物から、もう1つを選んでください', ok: (x) => x.id !== id, go: (it) => { S.pending = null; S.tool = 'combine'; S.sel = id; S.moves += 1; onTarget('inv', it.id); } };
      render(); return;
    }
    S.tool = c; S.sel = null;
    if (c !== 'inspect' && c !== 'pick') S.moves += 1; // コピーする・調べる（見るだけ）は、数えない
    onTarget(type, id);
  }

  // ----- 色と文字（調べた線だけ。表面と同じ考え方） -----
  // 表面（engine.js の COLORS・凡例）と同じ色。データの線は実線、鍵の線は点線
  const KIND_COLOR = { plain: '#D9892F', cipher: '#53679B', key: '#747093', proof: '#347C79', bad: '#A65361', garbled: '#8A93A3' };
  const KIND_NAME = { plain: '平文', cipher: '暗号文', key: '鍵', proof: '確認用の印', bad: '改ざん・偽物', garbled: '壊れたデータ' };
  const isKeyPkt = (p) => Boolean(p.carries || p.pubkey || p.wrapsKey);
  function wireInfo(p) {
    const extra = [];
    if (p.hash) extra.push('指紋つき');
    if (p.mac) extra.push('MAC');
    if (p.sig) extra.push('署名');
    if (p.seq != null) extra.push(`番号${p.seq}`);
    if (p.cert) extra.push(p.cert.valid ? '証明書' : '自己署名の証明書');
    let kind = 'plain'; let text = `本文「${p.body}」`;
    if (p.corrupt) { kind = 'garbled'; text = '壊れたデータ'; }
    else if (p.enc && isKeyPkt(p)) { kind = 'cipher'; text = `暗号化された鍵（${ALG[p.enc.alg] ?? p.enc.alg}）`; }
    else if (p.enc) { kind = 'cipher'; text = `暗号文（${ALG[p.enc.alg] ?? p.enc.alg}）`; }
    else if (p.carries) { kind = 'key'; text = '鍵（暗号文を開く共通鍵）が、そのまま'; }
    else if (p.pubkey) { kind = 'key'; text = p.from === 'mallory' ? '公開鍵（中身は Mallory の鍵）' : '公開鍵（Bob の鍵）'; }
    else if (p.cert || p.sig) kind = 'proof';
    return { kind, key: isKeyPkt(p), text: extra.length ? `${text} ＋ ${extra.join('・')}` : text };
  }

  const TUTORIAL = () => scenario.tutorial && S.phase === 0 ? scenario.tutorial : null;
  function tutorialStep() {
    const t = TUTORIAL();
    const i = t.findIndex((x) => !(x.ok ? x.ok(S) : false));
    return i < 0 ? t.length - 1 : i;
  }

  // ----- 画面の割り付け（コンソール型）-----
  //   上：ステージの帯（題・役・したいこと・ボタン）
  //   中：線のレーン（Alice の霧 ── 通信カード ──▶ Bob の霧）と、公開ゾーンに落ちている物
  //   下：作業スペース（できること／持ち物）。間の仕切りを、ドラッグで動かせる
  const view = { touched: false }; // 以前の盤面（拡大・移動）の名残。startPhase から触られる
  const clampN = (v, a, b) => Math.min(Math.max(v, a), b);
  const MBH_KEY = 'crypta:atk:mbh';
  let mbh = (() => { try { return Number(localStorage.getItem(MBH_KEY)) || 0; } catch { return 0; } })();
  const mbDefault = () => Math.round(clampN(window.innerHeight * 0.3, 190, 300));
  function setMbh(px, save = false) {
    const H = root.clientHeight || window.innerHeight;
    mbh = Math.round(clampN(px, 130, Math.max(160, H - 220)));
    root.style.setProperty('--mb-h', `${mbh}px`);
    document.documentElement.style.setProperty('--atk-mb-h', `${mbh}px`);
    if (save) { try { localStorage.setItem(MBH_KEY, String(mbh)); } catch { /* なし */ } }
  }
  // 「流す」が要るのは、線の上の物に手を加えるステージだけ
  const FLOW_TOOLS = ['swap', 'replay', 'delay', 'reorder', 'grab'];
  const needsFlow = () => P().tools.some((t) => FLOW_TOOLS.includes(t));
  // 「流す」を押せるのは、手を加えた結果、流せば「したいこと」を満たせるときだけ（ためしに流してみて、確かめる）
  function flowReady() {
    const waiting = S.wire.filter((s) => s.state === 'wait');
    if (waiting.length === 0) return false;
    const todo = P().goals.filter((g) => !S.flags[`goal:${g.key}`]);
    const n = S.log.length;
    waiting.sort((a, b) => a.eta - b.eta).forEach((s) => S.log.push({ pkt: s.p, res: { ok: true }, trial: true }));
    let ok = false;
    try { ok = todo.some((g) => g.test(api)); } catch { ok = false; }
    S.log.length = n;
    // 流したあとに、向こうが反応する（次の通信が来る）ステージでは、手を加えた通信があれば、流せる
    if (!ok && P().onDeliver) ok = waiting.some((s) => s.modified || s.p.replayed);
    return ok;
  }

  // 成功したとき、霧の向こうで起きたこと
  function revealRows() {
    const rows = S.log.filter((l) => l.pkt && l.res).map((l) => ({ ok: l.res.ok !== false, text: l.res.note ?? (l.res.ok ? '受け取った' : '拒否した') }));
    // まだ何も届いていないとき：Eve（見るだけ）は「気づかれていない」、Mallory（止める・遅らせる）は「まだ届いていない」
    if (rows.length === 0) rows.push({ ok: true, text: scenario.who === 'eve' ? dtext('atk.voice.unnoticed') : '受け手は、まだ何も受け取っていない。じゃまされたことにも、気づいていない。' });
    return rows.slice(-3);
  }
  function successLine() {
    const dec = [...S.inv].reverse().find((x) => x.kind === 'text' && x.label === '解読した本文');
    if (dec) return { tag: '読めた文', text: `「${dec.text}」` };
    const read = S.wire.find((s) => s.analysed && !s.p.enc && !s.p.pubkey && !s.p.carries);
    if (read && scenario.who === 'eve') return { tag: '読めた文', text: `「${read.p.body}」` };
    return null;
  }

  // レーンの両端：Alice・Bob（霧の中。成功すると、霧が晴れて見える）
  function personCap(kind, clear) {
    const cap = el('div', `ac-person ac-person-${kind}${clear ? ' is-clear' : ''}`);
    const fig = makeCharacter(kind, { width: 46, height: 58, className: 'character ac-person-fig' });
    fig.style.setProperty('--who', kind === 'alice' ? '#4c6fff' : '#2bb673');
    cap.append(fig, el('span', 'ac-person-name', kind === 'alice' ? 'アリス' : 'ボブ'));
    cap.append(el('span', 'ac-person-fog', clear ? (kind === 'alice' ? '送り手' : '受け手') : '霧で見えない'));
    return cap;
  }
  const STATE_TEXT = { wait: '流れている', done: '霧の向こうへ流れた', grabbed: '奪った（届かない）' };

  let lastLayout = null; // 画面の大きさが変わったとき、合わせ直すため
  function render() {
    checkGoals();
    root.replaceChildren();
    root.classList.remove('editor', 'atk-editor');
    root.classList.add('atk-console');
    if (!mbh) mbh = mbDefault();
    setMbh(mbh);
    const ph = P();
    if (S.pick) {
      const ok = S.pick.type === 'slot' ? S.wire.some((s) => s.id === S.pick.id && s.state === 'wait')
        : S.pick.type === 'lying' ? S.lying.some((x) => x.id === S.pick.id) : !!find(S.pick.id);
      if (!ok) { S.pick = null; S.pending = null; }
    }
    const done = allDone();
    const fresh = done && !S.celebrated; // 成功の演出は、最初の1回だけ動かす
    root.classList.toggle('is-success', done);
    root.classList.toggle('is-fresh', fresh);
    const showRes = done && !S.resultClosed;
    root.classList.toggle('has-result', showRes);
    root.classList.toggle('is-auto', Boolean(scenario.auto));
    root.classList.toggle('is-eve', scenario.who === 'eve');
    root.classList.toggle('is-mallory', scenario.who !== 'eve');
    const anyInspected = S.wire.some((s) => s.analysed) || S.lying.some((x) => x.revealed);
    const clear = done || S.reveal;
    const tut = TUTORIAL();
    const tutSpec = tut && !done ? tut[tutorialStep()] : null;
    const tutTarget = tutSpec?.target ? (typeof tutSpec.target === 'function' ? tutSpec.target(S) : tutSpec.target) : null;

    // ===== 上：ステージの帯 =====
    const top = el('header', 'ac-top'); top.setAttribute('aria-label', 'ステージの条件');
    const ttl = el('div', 'ac-title');
    if (scenario.badge) ttl.append(el('span', 'ac-badge', scenario.badge));
    ttl.append(el('h1', null, scenario.title));
    if (scenario.roleText) ttl.append(el('span', 'ac-role', scenario.roleText));
    if (scenario.phases.length > 1) ttl.append(el('span', 'ac-part', `パート ${S.phase + 1} / ${scenario.phases.length}`));
    const goal = el('div', `ac-goal${done ? ' is-done' : ''}`); goal.id = 'atk-tasks';
    goal.append(el('span', 'ac-goal-k', 'したいこと'), el('span', 'ac-goal-mark', done ? '✓' : '●'), el('span', 'ac-goal-t', ph.aim ?? ph.goals[0].text));
    const tb = el('div', 'ac-actions'); tb.id = 'toolbar';
    const gls = el('a', 'ac-link', '用語集'); gls.href = 'glossary.html'; gls.target = '_blank'; gls.rel = 'noopener';
    tb.append(gls);
    if (scenario.auto) {
      if (!S.autoEnded) { const sk = el('button', 'button button-secondary', 'スキップ'); sk.type = 'button'; sk.id = 'atk-skip'; sk.onclick = () => { autoToken += 1; showEnding(); }; tb.append(sk); }
      else { const ag = el('button', 'button button-secondary', 'もう一度見る'); ag.type = 'button'; ag.id = 'atk-auto-again'; ag.onclick = () => { startPhase(0); runAuto(); }; tb.append(ag); }
    } else {
      const mv = el('span', 'atk-moves', `手数 ${S.moves}`); mv.id = 'atk-moves'; mv.title = '実行したコマンドの数（コピー・流すは、数えない）';
      const again = el('button', 'button button-secondary button-quiet', '最初から'); again.type = 'button'; again.id = 'atk-restart'; again.onclick = () => startPhase(S.phase);
      tb.append(mv, again);
      if (!done) { const gu = el('button', 'button button-secondary button-quiet', 'あきらめる'); gu.type = 'button'; gu.id = 'atk-giveup'; gu.onclick = () => hooks.onGiveUp?.(); tb.append(gu); }
      if (done && S.resultClosed) { const rb = el('button', 'button button-primary', '結果を見る'); rb.type = 'button'; rb.id = 'atk-show-result'; rb.onclick = () => { S.resultClosed = false; render(); }; tb.append(rb); }
      if (needsFlow() && !done) {
        const ready = flowReady();
        const next = el('button', 'button button-primary atk-advance', '流す ▶'); next.type = 'button'; next.id = 'atk-advance'; next.onclick = advance;
        next.disabled = !ready;
        next.title = ready ? '線の上の通信を、霧の向こう（受け手）へ流す' : 'まだ流せません。通信に手を加えて、「したいこと」を満たせる形にすると、押せるようになります';
        tb.append(next);
      }
    }
    top.append(ttl, goal, tb);
    if (ph.change && !scenario.auto) {
      const cg = el('p', 'ac-change');
      cg.append(el('b', null, S.phase > 0 ? `パート ${S.phase + 1}：変わったこと` : '状況'), ph.change);
      top.append(cg);
    }
    root.append(top);

    // ===== 中：レーン =====
    const stage = el('div', 'ac-stage');
    const main = el('div', 'ac-main'); main.id = 'board';
    // チュートリアル（レーンの上に、重ならずに出す）
    if (tut && !done && !scenario.auto) {
      const st = tutorialStep();
      const coach = el('div', 'ac-coach'); coach.setAttribute('role', 'status');
      coach.append(el('span', 'coach-step', `ステップ ${st + 1} / ${tut.length}`), el('span', 'coach-text', tut[st].text));
      main.append(coach);
    }
    // 自動再生の字幕
    if (scenario.auto && S.demo) {
      const db = el('div', `ac-demo${S.demo.tone ? ` is-${S.demo.tone}` : ''}`); db.setAttribute('role', 'status');
      db.append(el('span', 'ac-demo-tag', S.demo.tag ?? ''), el('b', 'ac-demo-title', S.demo.title ?? ''));
      if (S.demo.line) db.append(el('span', 'ac-demo-line', S.demo.line));
      main.append(db);
    }
    // 成功の帯
    if (done) {
      const ban = el('div', 'ac-banner'); ban.id = 'atk-banner';
      ban.append(el('b', 'atk-banner-h', scenario.who === 'eve' ? '盗み見に成功' : '攻撃に成功'));
      const sl = successLine();
      if (sl) { const l = el('span', 'atk-banner-line'); l.append(el('b', null, `${sl.tag}：`), sl.text); ban.append(l); }
      main.append(ban);
    }

    // 霧の向こうの声（成功後・自動再生）
    const voices = done ? revealRows() : (scenario.auto ? (S.voices ?? []).map((v) => ({ ok: !v.bad, text: v.text })) : []);
    // 声は、その通信が流れた線の下に出す（どの線の反応か、分かるように）
    const laneVoice = (s) => {
      if (!done) return null;
      const l = [...S.log].reverse().find((x) => x.pkt && x.res && (x.pkt === s.p || x.pkt.id === s.p.id));
      return l ? { ok: l.res.ok !== false, text: l.res.note ?? (l.res.ok ? '受け取った' : '拒否した') } : null;
    };
    const anyLaneVoice = done && S.wire.some((s) => laneVoice(s));
    const bobVoice = voices.length ? voices[voices.length - 1] : null;
    const aliceVoice = scenario.auto && S.voices?.length > 1 ? { ok: !S.voices[0].bad, text: S.voices[0].text } : null;

    // 見出し（3つのゾーン）
    const zonesHead = el('div', 'ac-zones');
    zonesHead.append(el('span', 'ac-zone-l', clear ? '送り手側' : '送り手側（見えない）'), el('span', 'ac-zone-c', '公開ゾーン（誰でも見られる）── あなたに見えるのは、ここだけ'), el('span', 'ac-zone-r', clear ? '受け手側' : '受け手側（見えない）'));
    main.append(zonesHead);

    // アリス（左に1人）── 線（何本でも）── ボブ（右に1人）
    const field = el('div', 'ac-field');
    const aliceCol = el('div', 'ac-side ac-side-alice'); aliceCol.append(personCap('alice', clear));
    if (aliceVoice) aliceCol.append(el('span', `ac-voice is-alice${aliceVoice.ok ? '' : ' is-no'}`, aliceVoice.text));
    const bobCol = el('div', 'ac-side ac-side-bob'); bobCol.append(personCap('bob', clear));
    const lanes = el('div', 'ac-lanes');
    if (S.wire.length === 0) lanes.append(el('p', 'ac-empty', '線の上には、いま、何も流れていません。'));
    const anySel = S.pick?.type === 'slot';
    S.wire.forEach((s, i) => {
      const sel = anySel && S.pick.id === s.id;
      const seen = s.analysed;
      const lane = el('div', `ac-lane is-${s.state}${sel ? ' is-sel' : ''}${anySel && !sel ? ' is-dim' : ''}`);
      const track = el('div', 'ac-track');
      track.append(el('span', 'ac-track-line'));
      if (s.state === 'wait') track.append(el('span', 'ac-track-dot'));
      // 通信カード（クリックで選ぶ）。種類（暗号文か、など）は出さない。見えた文字列だけ
      const card = el('button', `ac-pkt atk-wire${seen ? ' is-analysed' : ''}`); card.type = 'button';
      card.dataset.id = s.id; card.dataset.type = 'slot';
      card.disabled = s.state !== 'wait' || Boolean(scenario.auto);
      const head = el('span', 'ac-pkt-head');
      head.append(el('span', 'ac-pkt-no', `線 ${i + 1}`));
      if (s.modified || s.p.replayed) head.append(el('span', 'ac-pkt-mod', s.p.replayed ? '再送' : '手を加えた'));
      head.append(el('span', 'ac-pkt-state', s.state === 'wait' && s.eta ? `${STATE_TEXT.wait}（${s.eta - S.tick > 0 ? `あと ${s.eta - S.tick}` : '次'}）` : STATE_TEXT[s.state] ?? ''));
      card.append(head);
      if (seen) {
        card.append(el('span', 'ac-pkt-k', 'こんな文字列が流れていた'));
        card.append(el('span', 'ac-pkt-body', `「${shownText(s.p)}」`));
        const ex = extras(s.p); if (ex.length) card.append(el('span', 'ac-pkt-chips', `いっしょに付いていた：${ex.join('・')}`));
      } else {
        card.classList.add('is-unknown');
        card.append(el('span', 'ac-pkt-q', '？'));
      }
      if (s.state === 'wait' && !scenario.auto) card.append(el('span', 'ac-pkt-hint', sel ? '選択中：下で、することを選ぶ' : 'クリックで選ぶ'));
      card.title = `線 ${i + 1}：クリックで、選ぶ`;
      if (tutTarget === 'wire' && !S.pick && s.state === 'wait') card.classList.add('tutorial-target');
      track.append(card);
      lane.append(track);
      // 声は、その通信が流れた線の下に、ボブ側へ寄せて出す
      const v = laneVoice(s) ?? (!anyLaneVoice && i === S.wire.length - 1 ? bobVoice : null);
      if (v) { const row = el('div', 'ac-voices'); row.append(el('span', `ac-voice${v.ok ? '' : ' is-no'}`, v.text)); lane.append(row); }
      lanes.append(lane);
    });
    // 公開ゾーン：線と、あちこちに落ちている「？」
    const pub = el('div', 'ac-public');
    pub.append(lanes);
    const found = [];
    if (S.lying.length) {
      const scatter = el('div', 'ac-scatter'); scatter.setAttribute('aria-label', '公開ゾーンに落ちている物');
      const hidden = S.lying.filter((x) => !x.revealed);
      S.lying.forEach((it, i) => {
        if (it.revealed) { found.push(it); return; }
        // 置き場所は、物ごとに決まった「でたらめ」な位置（描き直しても、動かない）
        const h = parseInt(fnv(`${it.label}|${i}`), 16);
        const r1 = (h % 1000) / 1000; const r2 = ((h >>> 10) % 1000) / 1000; const r3 = ((h >>> 20) % 1000) / 1000;
        const k = i; const n = Math.max(S.lying.length, 1); // 全体の数で決める（1つ調べても、ほかが動かない）
        const q = el('button', 'ac-dot'); q.type = 'button'; q.dataset.id = it.id;
        q.style.left = `${((k + 0.15 + 0.7 * r1) / n) * 92 + 2}%`;
        q.style.top = `${12 + r2 * 58}%`;
        q.style.setProperty('--rot', `${Math.round((r3 - 0.5) * 30)}deg`);
        q.append(el('span', null, '？'));
        q.title = '何か落ちている。クリックで、調べる（手数に数えない）';
        q.setAttribute('aria-label', '落ちている物を調べる');
        if (scenario.auto) q.disabled = true;
        q.onclick = () => { if (S.done || scenario.auto) return; const t = S.tool; S.tool = 'inspect'; onTarget('lying', it.id); S.tool = t; say(`見つけた：${it.label}`, 'ok'); };
        scatter.append(q);
      });
      if (hidden.length) pub.append(scatter);
    }
    field.append(aliceCol, pub, bobCol);
    main.append(field);

    // 見つけた情報（調べた物だけ。選ぶと、拾う・試す などができる）
    if (found.length) {
      const shelf = el('section', 'ac-shelf'); shelf.setAttribute('aria-label', '見つけた情報');
      shelf.append(el('h2', 'ac-shelf-t', `公開ゾーンで見つけた情報（${found.length}）`));
      const grid = el('div', 'ac-shelf-grid');
      found.forEach((it) => {
        const n = el('button', `ac-obj is-open${S.pick?.type === 'lying' && S.pick.id === it.id ? ' is-sel' : ''}`); n.type = 'button';
        n.dataset.id = it.id; n.dataset.type = 'lying';
        if (scenario.auto) n.disabled = true;
        n.append(el('b', 'ac-obj-t', it.label));
        const cap = el('span', 'ac-obj-cap'); (it.inspect ?? [it.text ?? '']).forEach((t) => cap.append(el('span', null, t))); n.append(cap);
        n.title = 'クリックで選ぶ';
        grid.append(n);
      });
      shelf.append(grid); main.append(shelf);
    }
    stage.append(main);

    // 結果（右の引き出し。レーンは隠さない）
    if (showRes) {
      const res = el('section', 'ac-result result is-safe'); res.id = 'result'; res.tabIndex = -1; res.setAttribute('aria-live', 'polite');
      stage.append(res);
    }
    root.append(stage);

    // ===== 下：作業スペース（できること／持ち物） =====
    if (!scenario.auto) {
      const mb = el('section', 'ac-work'); mb.setAttribute('aria-label', '作業スペース');
      const split = el('div', 'atk-splitter'); split.setAttribute('role', 'separator'); split.setAttribute('aria-orientation', 'horizontal'); split.title = 'ドラッグで、作業スペースの大きさを変える（ダブルクリックで元に戻す）';
      split.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const y0 = e.clientY; const h0 = mbh;
        split.setPointerCapture?.(e.pointerId);
        const moveFn = (ev) => { setMbh(h0 + (y0 - ev.clientY)); };
        const upFn = () => { split.removeEventListener('pointermove', moveFn); split.removeEventListener('pointerup', upFn); setMbh(mbh, true); };
        split.addEventListener('pointermove', moveFn); split.addEventListener('pointerup', upFn);
      });
      split.addEventListener('dblclick', () => { setMbh(mbDefault(), true); render(); });
      split.append(el('span', 'atk-splitter-grip'));
      const c1 = el('div', 'ac-col ac-col-cmd');
      const cmdGrid = el('div', 'ac-cmds');
      const addCmd = (c, x, type) => {
        const why = cantDo(c, type, x);
        const b = el('button', `ac-cmd${why ? ' is-off' : ''}`); b.type = 'button'; b.dataset.cmd = c;
        const nm = el('span', 'atk-cmd-name', CMD[c]);
        if (!seenCmds.has(c)) nm.append(el('span', 'atk-new', 'NEW'));
        b.append(nm, el('span', 'atk-cmd-desc', why ? `いまは使えません：${why}` : CMD_DESC[c]));
        b.title = why ? `いまは使えません：${why}` : CMD_DESC[c];
        if (why) b.disabled = true;
        else b.onclick = () => runCmd(c);
        cmdGrid.append(b);
      };
      if (S.pending) {
        c1.append(el('b', 'ac-col-t', S.pending.title));
        if (!S.inv.some((x) => S.pending.ok(x))) c1.append(el('p', 'atk-lead', '持ち物に、選べる物がありません。'));
        const x = el('button', 'ac-cmd is-quiet', 'やめる'); x.type = 'button'; x.id = 'atk-pending-cancel'; x.onclick = () => { S.pending = null; render(); };
        cmdGrid.append(x);
      } else if (S.pick) {
        const tx = S.pick.type === 'slot' ? slotOf(S.pick.id)?.p : (S.pick.type === 'lying' ? S.lying : S.inv).find((x) => x.id === S.pick.id);
        const cur = S.pick.type === 'slot' ? `線 ${S.wire.findIndex((s) => s.id === S.pick.id) + 1}` : itemTitle(tx);
        const t = el('div', 'ac-col-t');
        t.append(el('span', null, `できること ─ ${TYPE_NAME[S.pick.type]}「${cur}」を選んでいます`));
        const un = el('button', 'ac-unsel', '選択を外す'); un.type = 'button'; un.onclick = () => { S.pick = null; render(); };
        t.append(un);
        c1.append(t);
        const slidable = (x) => x?.kind === 'packet' && (x.enc?.alg === 'caesar' || x.enc?.alg === 'tls10') && !x.corrupt;
        // 「コピーする」と「調べる」は、1つにまとめた（コピーすると、中身も見える）
        const allow = (c) => ph.tools.includes(c)
          || (c === 'pick' && ph.tools.includes('inspect'))
          || (c === 'try' && S.pick.type === 'inv' && slidable(tx) && ph.tools.includes('inspect'));
        MENU[S.pick.type].filter((c) => c !== 'inspect').filter(allow).forEach((c) => addCmd(c, tx, S.pick.type));
      } else {
        c1.append(el('b', 'ac-col-t', 'できること'), el('p', 'ac-empty-hint', '上の線（通信カード）・落ちている物・右の持ち物をクリックすると、ここに、できることが出ます。'));
      }
      // 文面を作る（人をだます）：ふだんのコマンドと同じ場所に出す
      if (ph.compose && !S.pending && !done) addCmd('compose', {}, 'none');
      c1.append(cmdGrid);
      const c3 = el('div', 'ac-col ac-col-inv');
      c3.append(el('b', 'ac-col-t', S.pending ? '持ち物（光っている物から、選ぶ）' : `持ち物（自分で手に入れた物）${S.inv.length ? ` ${S.inv.length}` : ''}`));
      const slots = el('div', 'ac-inv');
      if (S.inv.length === 0) slots.append(el('p', 'ac-empty-hint', 'まだ、何も持っていません。「コピーする」などで、手に入れた物が、ここに入ります。'));
      S.inv.forEach((it) => {
        const cand = S.pending ? S.pending.ok(it) : false;
        const c = el('button', `ac-item atk-inv-item kind-${it.kind}${S.pick?.type === 'inv' && S.pick.id === it.id ? ' is-sel' : ''}${S.pending ? (cand ? ' is-candidate' : ' is-off') : ''}`); c.type = 'button'; c.dataset.id = it.id; c.dataset.type = 'inv';
        if (cand) c.dataset.pick = it.id;
        if (S.pending && !cand) c.disabled = true;
        c.append(el('b', null, itemTitle(it)), el('span', 'atk-card-body', itemBody(it)));
        const ch = it.kind === 'packet' ? extras(it) : []; if (ch.length) c.append(el('span', 'atk-chips', ch.join('・')));
        slots.append(c);
      });
      c3.append(slots);
      mb.append(split, c1, c3);
      root.append(mb);
    }

    root.querySelectorAll('[data-type]').forEach((c) => { c.addEventListener('click', (e) => { e.stopPropagation(); selectTarget(c.dataset.type, c.dataset.id); }); });
    if (tutTarget && tutTarget !== 'wire') root.querySelectorAll(tutTarget).forEach((n) => n.classList.add('tutorial-target'));
    lastLayout = { refit: () => {} };
    if (showRes) { showClear(fresh); const t = document.getElementById('atk-toast'); if (t) t.hidden = true; }
    if (done) S.celebrated = true;
  }

  // 評価：力ずく（強い暗号を、正面から破ろうとした）＝B。弱点を見抜いて、最小の手数＝S。見抜いたが、遠回り＝A。あきらめ＝C
  function rateNow() {
    const total = Object.values(agg).reduce((x, v) => ({ m: x.m + v.m, p: x.p + v.p, b: x.b || v.b }), { m: 0, p: 0, b: false });
    const r = total.b ? 'B' : total.m <= total.p ? 'S' : 'A';
    return { r, ...total };
  }
  const RATE_TEXT = { S: '弱点を見抜いて、最小の手数で成功', A: '弱点は見抜いた。もっと少ない手数でもできる', B: '力ずくで、強い守りを正面から破ろうとした' };
  // 結果パネル：まず「止まる様子を見る」。見終わってから、止め方の説明と、次へのボタンを出す
  function showClear(fresh) {
    const last = S.phase === scenario.phases.length - 1;
    agg[S.phase] = { m: S.moves, p: P().par ?? 99, b: S.brute };
    const box = root.querySelector('#result');
    if (!box) return;
    if (fresh) box.classList.add('is-fresh');
    let rt = null;
    if (last) { rt = rateNow(); if (!S.recorded) { S.recorded = true; hooks.onRecord?.(rt.r, { moves: rt.m }); } }
    const head = el('div', 'result-head');
    head.append(el('h2', 'result-title', last ? '成功！' : `このパートは、成功（${S.phase + 1} / ${scenario.phases.length}）`));
    if (rt) { const chip = el('span', `rating rating-${rt.r}`, rt.r); chip.setAttribute('aria-label', `評価 ${rt.r}`); head.append(chip); }
    const close = el('button', 'result-close', '×'); close.type = 'button'; close.id = 'atk-result-close'; close.setAttribute('aria-label', '結果を閉じる');
    close.onclick = () => { S.resultClosed = true; render(); };
    head.append(close);
    box.append(head);
    // 狭い画面では、盤面の上の「成功」表示と吹き出しを出さず、ここにまとめる
    const sl = successLine();
    const extra = el('div', 'atk-res-extra');
    if (sl) { const l = el('p', 'atk-banner-line'); l.append(el('b', null, `${sl.tag}：`), sl.text); extra.append(l); }
    revealRows().forEach((r) => extra.append(el('p', `atk-bubble${r.ok ? '' : ' is-no'}`, r.text)));
    box.append(extra);
    if (P().after) box.append(el('p', 'atk-after', P().after));
    const row = el('div', 'result-actions');
    if (!last) {
      const nx = el('button', 'button button-primary', '次のパートへ'); nx.type = 'button'; nx.id = 'atk-clear-next';
      nx.onclick = () => startPhase(S.phase + 1);
      const again = el('button', 'button button-secondary', 'もう一度'); again.type = 'button'; again.id = 'atk-again'; again.onclick = () => startPhase(S.phase);
      row.append(nx, again); box.append(row);
      if (fresh) box.focus({ preventScroll: true });
      return;
    }
    const note = el('div', `result-note rating-note${rt.r === 'S' ? ' is-nice' : ''}`); note.id = 'atk-rate';
    note.append(el('strong', null, RATE_TEXT[rt.r]), el('small', null, `手数 ${rt.m}`));
    box.append(note);
    if (!S.stopSeen) {
      // 次へ進む前に、必ず、止まる様子を見る
      box.append(el('p', 'atk-next-hint', 'この攻撃は、守る側（表面）の回路では、どう止まるのか。見てから、次へ進もう。'));
      const front = scenario.replay && hooks.onStopReplay;
      const sp = el('button', 'button button-primary', front ? '止まる様子を見る（表面で再生）' : '止まる様子を見る'); sp.type = 'button'; sp.id = 'atk-stop-play';
      sp.onclick = front ? () => hooks.onStopReplay(scenario.replay) : playStop;
      row.append(sp); box.append(row);
      if (fresh) box.focus({ preventScroll: true });
      return;
    }
    box.append(...defenseBlock(scenario));
    const nextHref = hooks.nextHref; const list = hooks.listHref ?? 'attacker.html#stage-section';
    const nx = el('a', 'button button-primary', nextHref ? '次のステージへ' : 'ステージ一覧へ'); nx.id = 'atk-clear-next'; nx.href = nextHref ?? list;
    const again = el('button', 'button button-secondary', 'もう一度'); again.type = 'button'; again.id = 'atk-again'; again.onclick = () => startPhase(0);
    row.append(nx, again);
    if (nextHref) { const ls = el('a', 'button button-secondary', 'ステージ一覧へ'); ls.id = 'atk-list'; ls.href = list; row.append(ls); }
    box.append(row);
  }

  // 止まる様子（表面で再生できないステージ用。画面の中で、短く再生する）
  function playStop() {
    const back = el('div', 'atk-modal-back'); const box = el('div', 'atk-modal');
    box.append(el('h2', null, '止まる様子'), el('p', 'atk-lead', `守り：${scenario.tech}`));
    const bar = el('div', 'atk-stopbar');
    ['攻撃者', scenario.block ? `守り（${scenario.block}）` : '守り', 'Bob'].forEach((t, i) => { if (i) bar.append(el('span', 'atk-arrow', '→')); bar.append(el('span', `atk-part-box${i === 1 ? ' is-guard' : ''}`, t)); });
    bar.append(el('span', 'atk-stopdot'));
    const ul = el('ul', 'atk-stoplog');
    const row = el('div', 'atk-modal-actions'); const close = el('button', 'button button-primary', 'とじる'); close.type = 'button'; close.id = 'atk-stop-close';
    let timer = null;
    close.disabled = true; // 最後まで見てから、閉じられる
    close.onclick = () => { clearInterval(timer); back.remove(); S.stopSeen = true; render(); };
    row.append(close); box.append(bar, ul, row); back.append(box); document.body.append(back);
    let i = 0;
    timer = setInterval(() => {
      if (i >= scenario.stop.length) { clearInterval(timer); bar.classList.add('is-blocked'); ul.append(el('li', 'is-end', `止まった：${scenario.block ?? '攻撃は、通らなかった'}`)); close.disabled = false; close.focus(); return; }
      ul.append(el('li', null, scenario.stop[i])); i += 1; if (i === 1) bar.classList.add('is-play');
    }, 900);
  }

  // 文面を作る（人をだます）：手口は、選ばせない。自分で、文面を書く。
  // 書いた文面に、どんな手口が入っていたかは、送ったあとに分かる
  function openCompose() {
    const ph = P();
    if (!ph.compose) return;
    const back = el('div', 'atk-modal-back');
    const box = el('div', 'atk-modal');
    box.append(el('h2', null, 'Bob のふりをして、Alice への連絡を書く'));
    box.append(el('p', 'atk-lead', '公開ゾーンで見つけた情報を材料に、Alice が「本当に Bob からだ」と信じそうな文面を、自分で考えて書いてみよう。'));
    const f = el('label', 'atk-field', '文面'); const input = document.createElement('textarea'); input.rows = 4; input.maxLength = 200; input.id = 'atk-compose-input'; f.append(input);
    const note = el('p', 'atk-lead', '');
    const row = el('div', 'atk-modal-actions');
    const c = el('button', 'button button-secondary', 'やめる'); c.type = 'button';
    const ok = el('button', 'button btn-mal', 'Alice に送る（想定）'); ok.type = 'button'; ok.id = 'atk-compose-send';
    c.onclick = () => back.remove();
    ok.onclick = () => {
      const t = input.value.trim();
      if (t.length < 5) { note.textContent = 'もう少し、書いてみよう。'; return; }
      const sel = [];
      ph.compose.cues.forEach((cue, i) => {
        const has = (n) => S.flags[`pick:${n}`] || S.flags[`inspect:${n}`] || S.inv.some((x) => x.label === n);
        if (cueHit(cue, t, has)) sel.push(i);
      });
      back.remove(); S.moves += 1; ph.compose.send(sel, api);
      const names = sel.map((i) => String(ph.compose.cues[i].text).replace(/（\+\d+）/, ''));
      say(names.length ? `送った文面に入っていた手口：${names.join('／')}` : '送った文面には、Alice をだます決め手が、あまり入っていなかったようだ。', names.length >= 3 ? 'ok' : 'bad');
      render();
    };
    row.append(c, ok); box.append(f, note, row); back.append(box); document.body.append(back); input.focus();
  }

  // ---------- 自動で進むステージ（エピローグ） ----------
  let autoToken = 0;
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  async function runAuto() {
    const T = scenario.script; const token = ++autoToken;
    const step = async (title, line, tone, ms, fn) => {
      if (token !== autoToken) throw new Error('skip');
      fn?.(); S.demo = { tag: T.tag, title, line, tone }; render();
      await wait(ms);
      if (token !== autoToken) throw new Error('skip');
    };
    // 字幕は、content/dialogue.json の atk.epilogue.steps から
    const ST = (k) => { const v = T.steps?.[k] ?? {}; const f = (x) => String(x ?? '').replace(/\{pw\}/g, T.pw); return [f(v.title), f(v.line)]; };
    try {
      await step(...ST('intro'), null, 3400);
      await step(...ST('eve'), null, 3400, () => { S.wire[0].analysed = true; });
      await step(...ST('mallory'), null, 2200, () => { S.wire[0].p = { ...S.wire[0].p, corrupt: true }; });
      await step(...ST('bounced'), 'safe', 3200, () => { S.wire[0].state = 'done'; S.voices = [{ text: T.bobBounced }]; });
      await step(...ST('hold'), 'safe', 3000, () => { S.voices = []; S.wire = []; newWire(); });
      await step(...ST('twist'), 'bad', 2600);
      await step(...ST('remember'), 'bad', 4200);
      const login = item({ kind: 'note', label: T.loginLabel, text: '', zone: 'public', noPick: true, inspect: ['ID：alice', 'パスワード：'], revealed: true });
      await step(...ST('login'), 'bad', 1200, () => { S.lying = [login]; });
      for (let k = 1; k <= T.pw.length; k += 1) {
        if (token !== autoToken) throw new Error('skip');
        login.inspect = ['ID：alice', `パスワード：${'●'.repeat(k)}`]; render(); await wait(140);
      }
      await step(...ST('success'), 'bad', 3000, () => { login.inspect = ['ID：alice', `パスワード：${'●'.repeat(T.pw.length)}`, T.loginOk]; });
      await step(...ST('reveal'), 'bad', 4000, () => { S.reveal = true; S.voices = [{ text: T.aliceVoice, bad: true }, { text: T.bobVoice, bad: true }]; });
      showEnding();
    } catch { /* スキップされた */ }
  }
  // 終わりの画面（表面のエピローグと同じ形）
  function showEnding() {
    S.demo = null; S.autoEnded = true; S.reveal = true; render();
    if (!S.recorded) { S.recorded = true; hooks.onRecord?.(null, {}); }
    document.querySelectorAll('.atk-ending').forEach((n) => n.remove());
    const box = el('div', 'guide demo-dialog atk-ending'); box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    const card = el('div', 'guide-card');
    const E = scenario.script?.ending ?? {}; // 文は、content/dialogue.json の atk.epilogue.ending から
    const head = el('div', 'guide-head'); head.append(el('h2', null, E.title ?? 'エピローグ'));
    const body = el('div', 'guide-body');
    (E.lines ?? []).forEach((t) => body.append(el('p', 'epilogue-line', t)));
    const st = el('div', 'atk-defense atk-ending-stop');
    st.append(el('b', null, E.stopTitle ?? '止め方'), ...(E.stop ?? []).map((t) => el('p', null, t)));
    body.append(st);
    if (E.closing) body.append(el('p', 'epilogue-line', E.closing));
    if (E.question) body.append(el('p', 'epilogue-question', E.question));
    const foot = el('div', 'guide-foot');
    const list = el('a', 'button button-primary', 'ステージ一覧へ'); list.href = hooks.listHref ?? 'attacker.html#stage-section'; list.id = 'atk-ending-list';
    const again = el('button', 'button button-secondary', 'もう一度見る'); again.type = 'button'; again.id = 'atk-ending-again';
    again.onclick = () => { box.remove(); startPhase(0); runAuto(); };
    const close = el('button', 'button button-secondary', 'とじる'); close.type = 'button'; close.onclick = () => box.remove();
    foot.append(list, again, close);
    card.append(head, body, foot); box.append(card); document.body.append(box);
    list.focus();
  }

  function chr(kind, w) { return makeCharacter(kind, { width: w, height: Math.round(w * 1.28), className: 'character' }); }

  S.briefHidden = window.innerWidth < 900;
  // 画面（ウィンドウ）の大きさが変わったら、仕切りの位置と、盤面の表示を、合わせ直す
  const onResize = () => { if (!lastLayout) return; setMbh(mbh); lastLayout.refit(); };
  if (window.ResizeObserver) new ResizeObserver(onResize).observe(root); else window.addEventListener('resize', onResize);
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const modal = [...document.querySelectorAll('.atk-modal-back')].pop();
    if (modal) { const c = modal.querySelector('#atk-stop-close, .button-secondary'); if (c && !c.disabled) c.click(); else if (!c) modal.remove(); return; }
    if (allDone() && !S.resultClosed) { S.resultClosed = true; render(); return; }
    if (S.pick || S.pending) { S.pick = null; S.pending = null; render(); }
  });
  startPhase(0);
  if (scenario.auto) runAuto();
  return { advance, S };
}
