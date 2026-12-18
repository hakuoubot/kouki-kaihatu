// みんなでパズル：問題づくり（AI またはサンプル）・文字パネル・ピースのロック
// routes/puzzles.js から使う。AI は Claude API（.env の ANTHROPIC_API_KEY があるときだけ）
const db = require('./db');
const Pics = require('../public/js/puzzle-pics.js');

// ピース数の選択肢：[よこ, たて]。ピースの数＝正解する問題の数
const SIZES = { 16: [4, 4], 100: [10, 10], 300: [20, 15], 1000: [40, 25] };
const MAX_MEMBERS = 6;          // はじめた人をふくめて
const PLAYING_MAX = 10;         // 1人がとちゅうで持てるパズル（はじめた分）
const PER_DAY = 10;             // 1日にはじめられるパズル（AIの使いすぎ防止）
const LOCK_MS = 40 * 1000;      // ピースを選んでから答えるまで（ほかの人はそのピースを選べない）
const COOL_MS = 30 * 1000;      // まちがえたピースは、自分だけ30秒選べない
const FIRST_BATCH = 12;         // はじめにつくる問題の数（待ち時間を短く）
const BATCH = 40;               // あとから足すときの数
const EXTRA = 30;               // ピース数より多めにつくる上限（まちがえた分）
// 完成したときのチケット：自分がはめたピース20こごとに1枚（1〜20こで1枚、21〜40こで2枚…）。1こもはめていない人はなし。
// 大きいパズルほど多くもらえる（ひとりで全部はめると 16→1枚、100→5枚、300→15枚、1000→50枚）
const REWARD_PER = 20;
const SAMPLE_REWARD_MAX = 1;    // サンプルの問題は同じ問題がくり返し出るので、1人1枚まで
function rewardOf(opened, sample) {
  const n = Number(opened) || 0;
  if (n <= 0) return 0;
  const t = Math.ceil(n / REWARD_PER);
  return sample ? Math.min(t, SAMPLE_REWARD_MAX) : t;
}

// ---------- サンプル問題（APIキーがないとき・AIが失敗したとき） ----------
const C = (question, choices, answer, explanation) => ({ kind: 'choice', question, choices, answer: choices[answer], explanation });
const P = (question, answer, explanation) => ({ kind: 'panel', question, answer, explanation });
const SAMPLE = {
  英単語: [
    C('borrow の意味は？', ['借りる', '貸す', '返す', '買う'], 0, 'borrow＝借りる。lend は「貸す」です。'),
    P('「〜を減らす」を英語で（6文字）', 'reduce', 'reduce＝減らす。'),
    C('opinion の意味は？', ['意見', '選択', '機会', '意味'], 0, 'opinion＝意見。option は「選択肢」。'),
    P('environment の意味（ひらがな）', 'かんきょう', 'environment＝環境。'),
    C('improve の意味は？', ['改善する', '証明する', '提供する', '輸入する'], 0, 'improve＝改善する。prove は「証明する」。'),
    P('「正確な」を英語で（5文字）', 'exact', 'exact＝正確な。'),
    C('decide の名詞形は？', ['decision', 'decide', 'decisive', 'decided'], 0, 'decide→decision（決定）。'),
    C('「〜を避ける」は？', ['avoid', 'allow', 'admit', 'adopt'], 0, 'avoid＝避ける。allow は「許す」。'),
  ],
  日本史: [
    C('1221年、後鳥羽上皇が幕府をたおそうとして敗れた乱は？', ['承久の乱', '応仁の乱', '壬申の乱', '保元の乱'], 0, '承久の乱。このあと六波羅探題がおかれました。'),
    P('元の襲来を何という？（ひらがな）', 'げんこう', '元寇（文永の役・弘安の役）。'),
    C('御成敗式目を定めた執権は？', ['北条泰時', '北条時宗', '北条政子', '源頼朝'], 0, '北条泰時（1232年）。'),
    P('浄土真宗を開いた僧は？（ひらがな）', 'しんらん', '親鸞。師の法然は浄土宗。'),
    C('鎌倉幕府で、将軍を補佐した役職は？', ['執権', '関白', '老中', '管領'], 0, '執権。北条氏が代々つとめました。'),
    C('1467年に始まった大きな戦乱は？', ['応仁の乱', '承久の乱', '島原の乱', '平治の乱'], 0, '応仁の乱。戦国時代のきっかけに。'),
    P('室町幕府を開いた人物は、足利なに？（ひらがな）', 'たかうじ', '足利尊氏。'),
    C('戊辰戦争で、会津藩の少年たちが組織した隊は？', ['白虎隊', '新選組', '奇兵隊', '彰義隊'], 0, '白虎隊。飯盛山の話が有名です。'),
  ],
  化学: [
    C('pH7より小さい水溶液の性質は？', ['中性', '酸性', 'アルカリ性', 'どれでもない'], 1, '7が中性、7より小さいと酸性です。'),
    P('二酸化炭素の化学式は？', 'CO2', 'CO2。炭素1つと酸素2つ。'),
    P('原子番号6の元素（ひらがな）', 'たんそ', '炭素（C）。'),
    C('Na は何の元素？', ['ナトリウム', '窒素', 'ネオン', 'ニッケル'], 0, 'Na＝ナトリウム。窒素は N。'),
    P('水の化学式は？', 'H2O', 'H2O。'),
    C('1molの粒子の数（アボガドロ数）は約？', ['6.0×10²³', '3.0×10⁸', '1.0×10⁻¹⁴', '9.8'], 0, '約6.0×10²³個。'),
    C('イオン化傾向が大きいのは？', ['K', 'Cu', 'Ag', 'Au'], 0, 'K（カリウム）がいちばん大きい。'),
    C('塩酸と水酸化ナトリウムの反応は？', ['中和', '酸化', '還元', '電離'], 0, '中和。塩と水ができます。'),
  ],
  数学: [
    C('x² − 5x + 6 = 0 の解は？', ['x=2,3', 'x=−2,−3', 'x=1,6', 'x=−1,6'], 0, '(x−2)(x−3)=0 なので x=2,3。'),
    C('sin 30° の値は？', ['1/2', '√3/2', '√2/2', '1'], 0, 'sin30°=1/2、cos30°=√3/2。'),
    C('log₁₀ 100 の値は？', ['2', '10', '1', '100'], 0, '10²=100 なので 2。'),
    C('y=x² の頂点は？', ['(0,0)', '(1,1)', '(0,1)', '(1,0)'], 0, '原点(0,0)。'),
    C('5人から2人を選ぶ組み合わせは？', ['10通り', '20通り', '25通り', '5通り'], 0, '5C2=10。'),
    C('cos 60° の値は？', ['1/2', '√3/2', '0', '1'], 0, 'cos60°=1/2。'),
    C('(a+b)² を展開すると？', ['a²+2ab+b²', 'a²+b²', 'a²+ab+b²', '2a+2b'], 0, 'a²+2ab+b²。'),
    C('2³ × 2² は？', ['32', '64', '16', '10'], 0, '2⁵=32。'),
  ],
  古文単語: [
    P('「いと」の意味は？（ひらがな）', 'とても', 'いと＝とても・たいそう。'),
    C('「つとめて」の意味は？', ['早朝', '努力して', '夜ふけ', 'ずっと'], 0, 'つとめて＝早朝、翌朝。'),
    C('「をかし」の意味は？', ['趣がある', 'おかしい', 'こわい', 'くやしい'], 0, 'をかし＝趣がある。'),
    C('「ゆかし」の意味は？', ['見たい・知りたい', 'ゆかいだ', 'なつかしい', 'やさしい'], 0, 'ゆかし＝見たい・聞きたい・知りたい。'),
    C('「あやし」の意味のひとつは？', ['不思議だ', 'あやまる', 'あやうい', 'あやしげな人'], 0, 'あやし＝不思議だ／身分が低い。'),
    C('「ありがたし」の古文での意味は？', ['めったにない', '感謝する', 'あたりまえ', 'ありふれた'], 0, '有り難し＝めったにない。'),
    C('「うつくし」の古文での意味は？', ['かわいい', 'きれいな景色', 'うつろな', 'うらやましい'], 0, 'うつくし＝かわいい・いとしい。'),
    C('「やがて」の古文での意味は？', ['すぐに・そのまま', 'そのうち', 'やっと', 'たまに'], 0, 'やがて＝すぐに・そのまま。'),
  ],
};
const SAMPLE_TOPICS = Object.keys(SAMPLE);
function sampleFor(topic) {
  const key = SAMPLE_TOPICS.find((k) => topic.includes(k));
  return key ? SAMPLE[key] : Object.values(SAMPLE).flat();
}

// ---------- 答えのチェック ----------
const shuffle = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const PANEL_OK = /^[ぁ-ゖーァ-ヺa-zA-Z0-9]{1,8}$/;
// 問題文くらべ用（全角・半角、空白、句読点やかっこのちがいは同じとみなす）
const keyOf = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/[\s、。,.!?「」『』()\[\]・:;"'“”‘’〜~]/g, '');
const CHOICE_MAX = 40; // 4択の選択肢1つの長さ。puzzle_question_table.answer が VARCHAR(40) なので、これより長いと保存できない（AIには30文字以内とたのむ）
function clean(q) {
  if (!q || typeof q.question !== 'string') return null;
  const question = q.question.trim().slice(0, 200), explanation = String(q.explanation || '').trim().slice(0, 200);
  if (!question) return null;
  if (q.kind === 'choice') {
    const choices = (q.choices || []).map((c) => String(c).trim()).filter(Boolean);
    const answer = String(q.answer || '').trim();
    if (choices.length !== 4 || new Set(choices).size !== 4 || !choices.includes(answer)) return null;
    if (choices.some((c) => c.length > CHOICE_MAX)) return null; // 長い選択肢は画面に入らず、DB にも入らない（answer は40文字まで）
    return { kind: 'choice', question, choices: shuffle(choices), answer, explanation };
  }
  if (q.kind === 'panel') {
    const answer = String(q.answer || '').trim();
    if (!PANEL_OK.test(answer)) return null;
    return { kind: 'panel', question, choices: null, answer, explanation };
  }
  return null;
}

// 文字パネル：答えの1文字ごとに、正しい文字をふくむ4つ（どれが正しいかは画面に送らない）
const HIRA = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゃゅょっー'.split('');
const KATA = HIRA.map((c) => (c === 'ー' ? c : String.fromCharCode(c.charCodeAt(0) + 0x60)));
const LOWER = 'abcdefghijklmnopqrstuvwxyz'.split('');
const UPNUM = 'ABCDEHKLMNOPS0123456789'.split('');
function panels(answer) {
  return [...answer].map((ch) => {
    const pool = /[a-z]/.test(ch) ? LOWER : /[A-Z0-9]/.test(ch) ? UPNUM : /[ァ-ヺ]/.test(ch) ? KATA : HIRA;
    const set = new Set([ch]);
    while (set.size < 4) set.add(pool[Math.floor(Math.random() * pool.length)]);
    return shuffle([...set]);
  });
}

// ---------- AI（Claude API） ----------
let client = null;
function ai() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  if (!client) { const Anthropic = require('@anthropic-ai/sdk'); client = new (Anthropic.default || Anthropic)(); }
  return client;
}
const MODEL = () => process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
const SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['choice', 'panel'] },
          question: { type: 'string' },
          choices: { type: 'array', items: { type: 'string' } },
          answer: { type: 'string' },
          explanation: { type: 'string' },
        },
        required: ['kind', 'question', 'choices', 'answer', 'explanation'],
        additionalProperties: false,
      },
    },
  },
  required: ['ok', 'questions'],
  additionalProperties: false,
};
const SYSTEM = `あなたは日本の高校生向け学習アプリの問題作成係です。お題にそった復習問題をつくります。
- 高校の授業・受験・資格の勉強に役立つ、事実として正しい問題だけをつくる。答えが1つに決まらない問題、うろ覚えの数値や年号はつくらない
- 4択（kind=choice）を7割、文字パネル（kind=panel）を3割。4択は choices に4つ（同じものなし、まぎらわしいが明らかにまちがいの3つ）、answer は choices のどれかと同じ文
- 文字パネルは answer が1〜8文字で、ひらがな・カタカナ・英字・数字だけ（漢字・記号・空白はだめ）。問題文に（ひらがな）（4文字）のように答え方を書く。choices は空の配列
- 問題文は60文字以内、4択の選択肢はそれぞれ30文字以内、解説は1文で60文字以内
- お題が勉強と関係ない、人をきずつける、個人情報や連絡先をふくむときは ok=false、questions は空にする`;

// Claude API に JSON（schema の形）で答えてもらう。キーがなければ null。断られたら { refused: true }
async function askJson(system, user, schema) {
  const c = ai();
  if (!c) return null;
  const model = MODEL();
  const fallback = /^claude-(opus-5|sonnet-5-5|fable)/.test(model); // 断られたとき、別のモデルでやり直す（使えるモデルだけ）
  const req = {
    model, max_tokens: 16000,
    system,
    output_config: { effort: 'low', format: { type: 'json_schema', schema } },
    messages: [{ role: 'user', content: user }],
  };
  if (fallback) { req.betas = ['server-side-fallback-2026-07-01']; req.fallbacks = 'default'; }
  const res = await c.beta.messages.create(req);
  if (res.stop_reason === 'refusal') return { refused: true };
  const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  return JSON.parse(text);
}

// rows = このパズルにもうある問題（question・answer）。同じ問題をつくらないように見せる
async function generate(topic, n, rows) {
  // 問題文は長いので直近の60問だけ。答えの言葉は短いので、ぜんぶ見せる（大きいパズルで、前と同じ問題をつくりにくくする）
  let used = [...new Set(rows.map((q) => q.answer))].join('、');
  if (used.length > 1500) used = used.slice(-1500);
  const data = await askJson(SYSTEM, `お題：「${topic}」\n${n}問つくってください。` +
    (rows.length ? `\nすでに出した問題（同じ・ほぼ同じ問題は出さない）：\n${rows.slice(-60).map((q) => '- ' + q.question).join('\n')}` +
      `\nすでに答えにした言葉（これが答えになる問題は、なるべくつくらない）：${used}` : ''), SCHEMA);
  if (!data) return null;
  if (data.refused) return { ok: false, questions: [] };
  return { ok: !!data.ok, questions: (data.questions || []).map(clean).filter(Boolean) };
}

// パズルに問題を足す。AI がだめならサンプル。もどり値：足した数・AIが「お題がだめ」と言ったか
async function addQuestions(puzzleId, topic, n, source) {
  const [rows] = await db.query('SELECT question, answer, seq FROM puzzle_question_table WHERE puzzle_id = ? ORDER BY seq', [puzzleId]);
  let qs = null, refused = false;
  if (source !== 'sample') {
    try {
      const r = await generate(topic, n, rows);
      if (r && !r.ok) refused = true;
      else if (r) qs = r.questions;
    } catch (e) { console.error('パズルの問題づくり（AI）に失敗:', e.message); }
  }
  const usedAi = !!(qs && qs.length);
  // サンプルは、はじめて作るときだけ（足りない分はくり返し出す）。AI のパズルに足すときに失敗しても、お題とちがうサンプルはまぜない
  if (!usedAi && !refused && !rows.length) qs = shuffle(sampleFor(topic)).map(clean).filter(Boolean);
  // 同じ文の問題は入れない（AI が前と同じ問題をつくったとき・1回の答えの中でかさなったとき）
  if (qs) {
    const seen = new Set(rows.map((x) => keyOf(x.question)));
    qs = qs.filter((q) => { const k = keyOf(q.question); if (seen.has(k)) return false; seen.add(k); return true; });
  }
  if (refused || !(qs && qs.length)) return { added: 0, refused, ai: false };
  // 番号は入れる直前の最後の番号のつづき（AI を待っているあいだに、ほかで足されていてもかさならない）
  const [[last]] = await db.query('SELECT MAX(seq) AS s FROM puzzle_question_table WHERE puzzle_id = ?', [puzzleId]);
  let seq = last.s == null ? 0 : Number(last.s) + 1;
  const row = (q) => [puzzleId, seq++, q.kind, q.question, q.choices ? JSON.stringify(q.choices) : null, q.answer, q.explanation || null];
  const INS = 'INSERT INTO puzzle_question_table (puzzle_id, seq, kind, question, choices, answer, explanation) VALUES ?';
  const start = seq;
  try {
    await db.query(INS, [qs.map(row)]);
    return { added: qs.length, refused: false, ai: usedAi };
  } catch (e) {
    // まとめて入らなかったら（長すぎる問題があったなど）、1問ずつ入れて、入らない問題だけとばす
    console.error('パズルの問題をまとめて保存できませんでした。1問ずつ入れます:', e.message);
    seq = start;
    let added = 0;
    for (const q of qs) {
      try { await db.query(INS, [[row(q)]]); added++; } catch (e2) { seq--; console.error('とばした問題:', e2.message); }
    }
    return { added, refused: false, ai: usedAi && added > 0 };
  }
}

// のこりの問題が少なくなったら、うしろで足しておく（AI のパズルだけ。サンプルはくり返す）
const filling = new Set();
const failedAt = new Map(); // AI で足せなかった時刻（1分は待つ）
async function topUp(p) {
  if (p.question_source !== 'ai' || filling.has(p.puzzle_id)) return;
  if (Date.now() - (failedAt.get(p.puzzle_id) || 0) < 60 * 1000) return;
  filling.add(p.puzzle_id); // 先に印をつける（ピースを続けて押しても、2回同時に足さない）
  try {
    const [[r]] = await db.query('SELECT COUNT(*) AS n FROM puzzle_question_table WHERE puzzle_id = ?', [p.puzzle_id]);
    const total = Number(r.n), left = total - p.next_question_seq;
    if (left > 10 || total >= p.piece_count + EXTRA) return;
    const a = await addQuestions(p.puzzle_id, p.topic, Math.min(BATCH, p.piece_count + EXTRA - total), 'ai');
    if (a.added) failedAt.delete(p.puzzle_id); else failedAt.set(p.puzzle_id, Date.now());
  } catch (e) {
    failedAt.set(p.puzzle_id, Date.now());
    console.error('パズルの問題を足せませんでした:', e.message);
  } finally {
    filling.delete(p.puzzle_id);
  }
}

// ---------- 次に出す問題 ----------
// ・正解してピースになった問題は、もう出さない（同じ文の問題も出さない。前に同じ問題が2回入ってしまったパズルも）
// ・新しい問題を順番に出す。5回に1回は、前にまちがえた（とじた・時間切れの）問題を、5問以上あいだをあけてもう一度出す（ふくしゅう）
// ・新しい問題を使い切ったら、まだ正解していない問題を順番に出す
// ・それもなければ（サンプルの問題を全部正解したなど）、前と同じように最初からくり返す
// puzzle_table.next_question_seq は「まだ出していない問題が、seq の順で何番目からか」（使い切ったあとは、そこからの回数）
const REVIEW_EVERY = 5;
const REVIEW_GAP = 5;
const starts = new Map(); // パズルごとの、問題を出した回数（メモリ上。ふくしゅうを何回に1回にするかだけに使う）
async function nextQuestion(pid) {
  const n = (starts.get(pid) || 0) + 1;
  starts.set(pid, n);
  for (let tries = 0; ; tries++) {
    const [[p]] = await db.query('SELECT next_question_seq FROM puzzle_table WHERE puzzle_id = ?', [pid]);
    const S = Number(p.next_question_seq);
    const [qs] = await db.query('SELECT question_id, question FROM puzzle_question_table WHERE puzzle_id = ? ORDER BY seq, question_id', [pid]);
    const T = qs.length;
    if (!T) return null;
    const [done] = await db.query('SELECT question_id FROM puzzle_piece_table WHERE puzzle_id = ? AND question_id IS NOT NULL', [pid]);
    const solved = new Set(done.map((d) => d.question_id));
    const keys = qs.map((q) => keyOf(q.question));
    const first = new Map();
    keys.forEach((k, i) => { if (!first.has(k)) first.set(k, i); });
    const solvedKeys = new Set(keys.filter((k, i) => solved.has(qs[i].question_id)));
    const busy = new Set(); // いまほかの人が答えている問題
    for (const [k, l] of locks) if (k.startsWith(pid + ':') && l.until >= Date.now()) busy.add(l.questionId);
    const ok = (i) => !solved.has(qs[i].question_id) && !solvedKeys.has(keys[i]) && first.get(keys[i]) === i;
    const free = (i) => ok(i) && !busy.has(qs[i].question_id);
    let pick = -1, next = null;
    if (n % REVIEW_EVERY === 0 && S < T) { // ふくしゅう
      const missed = [];
      for (let i = 0; i < Math.min(S, T) - REVIEW_GAP; i++) if (free(i)) missed.push(i);
      if (missed.length) pick = missed[Math.floor(n / REVIEW_EVERY) % missed.length];
    }
    if (pick < 0 && S < T) { // 新しい問題
      for (let i = S; i < T; i++) if (ok(i)) { pick = i; next = i + 1; break; }
    }
    if (pick < 0) { // 使い切ったあと：まだ正解していない問題を順番に
      let el = [];
      for (let i = 0; i < T; i++) if (free(i)) el.push(i);
      if (!el.length) for (let i = 0; i < T; i++) if (ok(i)) el.push(i);
      const base = Math.max(S, T);
      if (el.length) { pick = el[(base - T) % el.length]; next = base + 1; }
      else { pick = S % T; next = S + 1; } // どれもない：最初からくり返す
    }
    if (next != null) {
      // ほかの人が同時にえらんで、先に進めていたら読みなおす（同じ新しい問題を2人に出さない）
      const [u] = await db.query('UPDATE puzzle_table SET next_question_seq = ? WHERE puzzle_id = ? AND next_question_seq = ?', [next, pid, S]);
      if (!u.affectedRows && tries < 3) continue;
    }
    const [[q]] = await db.query('SELECT question_id, kind, question, choices, answer FROM puzzle_question_table WHERE question_id = ?', [qs[pick].question_id]);
    return { q, nextSeq: next != null ? next : S };
  }
}

// ---------- ピースのロック（サーバーのメモリ上） ----------
// locks: "puzzleId:pieceNo" -> { userId, questionId, until } / cools: "puzzleId:pieceNo:userId" -> until
const locks = new Map(), cools = new Map();
function lockOf(pid, no) {
  const k = `${pid}:${no}`, l = locks.get(k);
  if (l && l.until < Date.now()) { locks.delete(k); return null; }
  return l || null;
}
function locksFor(pid) {
  const out = [];
  for (const [k, l] of locks) {
    const [p, no] = k.split(':').map(Number);
    if (p !== pid) continue;
    if (l.until < Date.now()) { locks.delete(k); continue; }
    out.push({ pieceNo: no, userId: l.userId });
  }
  return out;
}
function coolLeft(pid, no, uid) {
  const t = cools.get(`${pid}:${no}:${uid}`);
  return t && t > Date.now() ? t - Date.now() : 0;
}
function coolsFor(pid, uid) {
  const out = [];
  for (const [k, t] of cools) {
    const [p, no, u] = k.split(':').map(Number);
    if (t < Date.now()) { cools.delete(k); continue; }
    if (p === pid && u === uid) out.push({ pieceNo: no, ms: t - Date.now() });
  }
  return out;
}
// 1人が同時に選べるピースは1つ
function releaseUser(pid, uid) { for (const [k, l] of locks) if (l.userId === uid && k.startsWith(pid + ':')) locks.delete(k); }

function pickPicture() { return Pics.KEYS[Math.floor(Math.random() * Pics.KEYS.length)]; }

module.exports = {
  SIZES, MAX_MEMBERS, PLAYING_MAX, PER_DAY, LOCK_MS, COOL_MS, FIRST_BATCH, EXTRA, SAMPLE_TOPICS, REWARD_PER, SAMPLE_REWARD_MAX, rewardOf,
  addQuestions, topUp, nextQuestion, panels, askJson, shuffle, PANEL_OK, locks, cools, lockOf, locksFor, coolLeft, coolsFor, releaseUser, pickPicture,
  aiReady: () => !!process.env.ANTHROPIC_API_KEY, pictureName: (k) => Pics.NAMES[k] || '',
};
