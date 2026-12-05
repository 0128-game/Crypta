// atk2-stages.js  裏面（イブ・マロリー）のステージ
//
// 筋：どのステージでも、アリスとボブは「表面で組んだ正しい守り」を使っている。
//     暗号の技術そのものは、最後まで破れない。それでも通ってしまう理由は、ステージ中は言わず、エピローグで明かす。
//
// ステージの形：
//   aim      したいこと（左のパネル）
//   lead     状況の一言（盤面の上の帯）
//   defense  相手の守り。name＝名前、alice / bob＝各ゾーンに固定で並べる部品
//   wire     線を流れる通信。text＝見える文字、kind＝plain（平文）/ cipher（暗号文）
//   clues    公開ゾーンの「？」。kind：sns（投稿）/ note（メモ）
//   parts    下のパレットの部品。input があると、置いたときに入力欄が出る
//   attack(partId, input) → { ok, flow, pkt, lines }
//   hint     うまくいかなかったときの一言
//   recap    エピローグの振り返りで使う

export const normJa = (s) => String(s ?? '').normalize('NFKC').toLowerCase()
  .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
  .replace(/\s+/g, '');

// ---------- 入門 ----------
const s0 = {
  id: 'b0', label: '入門', title: 'のぞき見', theme: '公開ゾーンを通る物は、誰でも見られる', role: 'eve',
  aim: 'アリスからボブへの連絡を読む',
  lead: 'あなたはイブ。公開ゾーンを通る線を、のぞくことができる。',
  defense: { name: '守りなし', alice: ['そのまま送る'], bob: ['そのまま読む'] },
  wire: { text: 'あしたの 6じ、えきまえで', kind: 'plain' },
  clues: [
    { id: 'wifi', kind: 'sns', who: 'アリス', title: 'アリスの投稿', body: 'カフェの無料Wi-Fi、パスワードなしでつながった！ラッキー' },
  ],
  parts: [{ id: 'peek', name: 'のぞく', desc: '線を流れる物を見る' }],
  attack: () => ({
    ok: true, flow: [['alice', 'slot'], ['slot', 'bob']], pkt: { text: 'あしたの 6じ、えきまえで', kind: 'plain' },
    lines: ['線を流れる文字が、そのまま読めた：「あしたの 6じ、えきまえで」'],
  }),
  tutorial: true,
  recap: { defense: '守りなし', label: '暗号化されていない通信で、大事な連絡を送った', fix: '鍵マークのない通信や、パスワードなしのWi-Fiで、大事なことを送らない' },
};

// ---------- 1 AESは破れない ----------
const CIPHER1 = '8f 3a c1 07 e9 52 4b d0 6e 11 …';
const PLAIN1 = 'こんどの 土曜、10時に 図書館で';
const pwOk = (s) => { const t = normJa(s); return /alice|ありす/.test(t) && /0412|412/.test(t); };
const s1 = {
  id: 'b1', label: '1', title: 'AESは破れない', theme: '強い暗号の鍵は、どこから来ているか', role: 'eve',
  aim: 'アリスの連絡を読む',
  lead: 'アリスは、表面で組んだ AES で暗号化している。線に見えるのは、意味のない文字だけ。',
  defense: { name: 'AES（表面 ステージ2）', alice: ['パスワードから鍵を作る', 'AES で暗号化'], bob: ['同じパスワード', 'AES で元に戻す'] },
  wire: { text: CIPHER1, kind: 'cipher' },
  clues: [
    { id: 'bday', kind: 'sns', who: 'アリス', title: 'アリスの投稿', body: '今日で17歳になりました！4月12日生まれ。ケーキおいしかった' },
    { id: 'pw', kind: 'sns', who: 'アリス', title: 'アリスの投稿', body: 'パスワードって覚えられない…だから、自分の名前（英語）と誕生日の数字にしてる。これなら絶対忘れない' },
    { id: 'cat', kind: 'sns', who: 'アリス', title: 'アリスの投稿', body: 'うちの猫、今日もずっと寝てる' },
  ],
  parts: [
    { id: 'peek', name: 'のぞく', desc: '線を流れる物を見る' },
    { id: 'brute', name: '鍵を全部試す', desc: '考えられる鍵を、片っ端から試す' },
    { id: 'pw', name: 'パスワードを試す', desc: 'パスワードを入れて、元に戻してみる', input: { label: '試すパスワード', placeholder: '英数字で入力' } },
  ],
  attack: (part, input) => {
    if (part === 'peek') return { ok: false, flow: [['alice', 'slot'], ['slot', 'bob']], pkt: { text: CIPHER1, kind: 'cipher' }, lines: ['見えたのは、意味のない文字だけ。', 'AES で暗号化されていて、読めなかった。'] };
    if (part === 'brute') return { ok: false, flow: [['alice', 'slot'], ['slot', 'bob']], pkt: { text: CIPHER1, kind: 'cipher' }, lines: ['AES の鍵は、2 の 128 乗通りある。', '今のコンピュータで全部試すと、宇宙の年齢よりずっと長くかかる。終わらなかった。'] };
    if (pwOk(input)) return { ok: true, flow: [['alice', 'slot'], ['slot', 'bob']], pkt: { text: PLAIN1, kind: 'plain' }, lines: [`パスワード「⟦${input}⟧」で、鍵が合った。`, `読めた：「${PLAIN1}」`] };
    return { ok: false, flow: [['alice', 'slot'], ['slot', 'bob']], pkt: { text: CIPHER1, kind: 'cipher' }, lines: [`パスワード「⟦${input}⟧」では、鍵が合わなかった。`] };
  },
  hint: '暗号そのものは破れない。公開ゾーンの「？」に、別の入口がないか探そう。',
  recap: { defense: 'AES', label: '名前と誕生日をパスワードにしていた', fix: '名前・誕生日など、調べれば分かるものをパスワードにしない' },
};

const stage = (st) => ({ ...st, roles: [st.role], build: () => st }); // roles：一覧のカードのバッジ用
export const ATK_STAGES = [s0, s1].map(stage);
