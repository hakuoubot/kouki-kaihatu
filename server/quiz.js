// クイズ対戦（みんはや風の早おし）。自習室のメニュー・人をタップ →「CPU」か「同じ部屋の人」と対戦する
// お題は1試合に1つ（申し込む人がきめて、相手は承認する前に見られる）。お題から AI が問題をまとめてつくる（1試合で1回）
// 早おし → 答えを1文字ずつ、4つの文字パネルからえらぶ。1文字でもまちがえたら、相手に答えるチャンス
// 正解で10点、先に50点とったほうが勝ち（問題がなくなったら点数の多いほう）
// 進行はぜんぶサーバーが決める（どちらが先におしたか・答えが合っているか）。試合の状態はメモリ上、結果と問題は DB に保存
//
//  client -> server : quiz_people(cb) / quiz_invite({to, topic}, cb) / quiz_cancel(inviteId) / quiz_reply({inviteId, ok}, cb)
//                     quiz_cpu({topic}, cb) / quiz_buzz({matchId, qi}) / quiz_char({matchId, qi, pos, ch}) / quiz_ready({matchId, qi})
//                     quiz_report({questionId, reason}, cb) / quiz_leave({matchId}) / quiz_sync({matchId})  ← つながったとき
//  server -> client : quiz_invite({inviteId, from, topic, ms}) / quiz_invite_end({inviteId, reason})  ← reason: declined / timeout / canceled / busy
//                     quiz_making({topic, topicBy, players}) / quiz_abort({message}) / quiz_start({matchId, topic, topicBy, players, sample, win, startMs})
//                     quiz_q({matchId, qi, text, openIn, ms}) / quiz_buzzed({qi, by, len}) / quiz_panel({qi, pos, len, filled, choices, ms})
//                     quiz_progress({qi, pos, len}) / quiz_miss({qi, by, ch, reason}) / quiz_chance({qi, to, ms})
//                     quiz_reveal({qi, who, answer, explanation, questionId, scores, over, nextMs}) / quiz_ready({qi, by})
//                     quiz_end({matchId, reason, scores, result, ticket, ticketNote, log})
const db = require('./db');
const live = require('./live');
const filter = require('./filter');
const fr = require('./friends');
const pz = require('./puzzle');

const WIN = 50;               // 先にこの点数をとったら勝ち
const PTS = 10;               // 1問正解で
const COUNT = 12;             // 1試合でつくる問題の数（5問正解で勝ちなので、多めに）
const INVITE_MS = 30 * 1000;  // 申し込みは30秒で自動で取り消し
const START_MS = 6600;        // 「まもなく開始」→ カットイン → 3・2・1・スタート（画面の演出の長さ）
const OPEN_IN = 1300;         // 「第N問」を見せてから、問題文が出はじめる（おせるようになる）まで
const Q_MS = 12000;           // 問題文が出はじめてから、だれもおさなければ時間切れ
const CHAR_MS = 4000;         // 1文字えらぶ時間
const CHANCE_MS = 8000;       // 相手がまちがえたあとの、自分の番の時間（バーは満タンから）
const GAP_MS = 1100;          // まちがえたあと、次の番になるまで
const NEXT_MS = 10000;        // 答えを見せてから次の問題まで（2人とも「次へ」をおしたらすぐ）
const CPU_THINK = 1400;       // CPU がおしてから答えるまで
const CPU_RATE = 0.5;         // CPU の正解率
const REPORT_STOP = 3;        // 1試合で「この問題おかしい」が3問になったら、その試合はそこで終わり
const TICKET_PER_DAY = 1;     // 人との対戦のチケットは1日1枚まで（CPU戦はなし）
const REASONS = [1, 2, 3, 4, 5]; // 1答えがまちがい 2正解が2つ以上 3問題文がへん 4お題と関係ない 5いやな内容
const CPU = 0;                // CPU の userId

let io = null;
const invites = new Map();    // inviteId -> { id, from, to, topic, roomId, timer }
const matches = new Map();    // matchId -> 試合の状態
const busy = new Map();       // userId -> matchId（問題づくり中は 'making'）
let inviteSeq = 1;

const emit = (uid, ev, data) => { if (uid !== CPU && io) io.to(`user:${uid}`).emit(ev, data); };
const both = (m, ev, data) => m.players.forEach((u) => emit(u, ev, { matchId: m.id, ...data }));
const other = (m, uid) => m.players.find((p) => p !== uid);
const later = (m, fn, ms) => m.timers.push(setTimeout(() => { try { fn(); } catch (e) { console.error('クイズ対戦:', e); } }, ms));
const clearT = (m) => { m.timers.forEach(clearTimeout); m.timers = []; };
const online = (uid) => !!io?.sockets.adapter.rooms.get(`user:${uid}`)?.size;
const pendingOf = (uid) => [...invites.values()].find((v) => v.from === uid || v.to === uid);

// ---------- お題のチェック（申し込む前・CPU戦の前） ----------
function checkTopic(raw) {
  const topic = String(raw || '').normalize('NFKC').trim();
  if (!topic) return { error: 'お題を入れてね' };
  if ([...topic].length > 20) return { error: 'お題は20文字までです' };
  if (filter.hasProblem(topic)) return { error: 'このお題は使えません。勉強のお題を入れてね（連絡先や、人をきずつける言葉は使えません）' };
  return { topic };
}

// ---------- 問題（AI またはサンプル）。答えは文字パネルで答えられる短いことば ----------
const SCHEMA = {
  type: 'object',
  properties: {
    ok: { type: 'boolean' },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: { question: { type: 'string' }, answer: { type: 'string' }, explanation: { type: 'string' } },
        required: ['question', 'answer', 'explanation'],
        additionalProperties: false,
      },
    },
  },
  required: ['ok', 'questions'],
  additionalProperties: false,
};
const SYSTEM = `あなたは日本の高校生向け学習アプリの「早おしクイズ」の問題作成係です。お題にそった問題をつくります。
- 高校の授業・受験・資格の勉強に役立つ、事実として正しい問題だけ。答えが1つに決まらない問題、うろ覚えの数値や年号はつくらない
- 答え（answer）は1〜8文字で、ひらがな・カタカナ・英字・数字だけ（漢字・記号・空白はだめ）。漢字の言葉はひらがなで答えさせる。英単語は英小文字、化学式や記号は英大文字と数字
- 問題文に答え方を書く（例：（ひらがなで）（英語で）（化学式で）（数字で））。問題文は60文字以内。早おしなので、前から読むほど答えがしぼれるように書く
- 解説は1文で60文字以内
- 同じ問題・同じ答えの問題を2つ出さない
- お題が勉強と関係ない、人をきずつける、個人情報や連絡先をふくむときは ok=false、questions は空にする`;

const S = (question, answer, explanation) => ({ question, answer, explanation });
const SAMPLE = {
  英単語: [S('「〜を改善する」を英語で言うと？', 'improve', 'improve＝改善する。'), S('「〜を説明する」を英語で言うと？', 'explain', 'explain＝説明する。'),
    S('society の意味は？（ひらがなで）', 'しゃかい', 'society＝社会。'), S('experience の意味は？（ひらがなで）', 'けいけん', 'experience＝経験。'),
    S('「〜を選ぶ」を英語で言うと？', 'choose', 'choose＝選ぶ。'), S('culture の意味は？（ひらがなで）', 'ぶんか', 'culture＝文化。'),
    S('「〜を減らす」を英語で言うと？', 'reduce', 'reduce＝減らす。produce は「生産する」です。'), S('environment の意味は？（ひらがなで）', 'かんきょう', 'environment＝環境。'),
    S('「正確な」を英語で言うと？（5文字）', 'exact', 'exact＝正確な。'), S('「〜を借りる」を英語で言うと？', 'borrow', 'borrow＝借りる。lend は「貸す」です。'),
    S('opinion の意味は？（ひらがなで）', 'いけん', 'opinion＝意見。'), S('「〜を避ける」を英語で言うと？', 'avoid', 'avoid＝避ける。allow は「許す」です。')],
  日本史: [S('鎌倉幕府で、将軍を補佐した役職は？（ひらがなで）', 'しっけん', '執権。北条氏が代々つとめました。'),
    S('御家人が将軍から土地を守ってもらうことを何という？（ひらがなで）', 'ごおん', '御恩。かわりに奉公します。'),
    S('1297年、御家人の借金を帳消しにした法令は永仁の何？（ひらがなで）', 'とくせいれい', '永仁の徳政令。'),
    S('鎌倉時代、臨済宗を伝えた僧は？（ひらがなで）', 'えいさい', '栄西。'), S('曹洞宗を開いた僧は？（ひらがなで）', 'どうげん', '道元。'),
    S('承久の乱のあと、京都に置かれた役所は六波羅なに？（ひらがなで）', 'たんだい', '六波羅探題。'),
    S('鎌倉幕府をほろぼした天皇は、後なに天皇？（ひらがなで）', 'だいご', '後醍醐天皇。'),
    S('征夷大将軍となり、鎌倉に幕府を開いた源氏の人物は、源なに？（ひらがなで）', 'よりとも', '源頼朝。'),
    S('1274年と1281年、2度にわたる元の襲来を何という？（ひらがなで）', 'げんこう', '元寇（文永の役・弘安の役）。'),
    S('1232年に御成敗式目を定めた執権は、北条なに？（ひらがなで）', 'やすとき', '北条泰時。'),
    S('1221年、後鳥羽上皇が幕府をたおそうとして敗れた乱は、なにの乱？（ひらがなで）', 'じょうきゅう', '承久の乱。'),
    S('鎌倉時代、浄土真宗を開いた僧は？（ひらがなで）', 'しんらん', '親鸞。師の法然は浄土宗。')],
  化学: [S('塩化ナトリウムの化学式は？', 'NaCl', 'NaCl（食塩）。'), S('原子番号1の元素は？（ひらがなで）', 'すいそ', '水素（H）。'),
    S('O は何という元素？（ひらがなで）', 'さんそ', '酸素。'), S('pH7の水溶液の性質は？（ひらがなで）', 'ちゅうせい', '中性。'),
    S('Fe は何という元素？（ひらがなで）', 'てつ', '鉄。'), S('アンモニアの化学式は？', 'NH3', 'NH3。'),
    S('物質が酸素と結びつく変化は？（ひらがなで）', 'さんか', '酸化。'), S('水の化学式は？', 'H2O', 'H2O。'),
    S('原子番号6の元素は？（ひらがなで）', 'たんそ', '炭素（C）。'), S('pH7より小さい水溶液の性質は？（ひらがなで）', 'さんせい', '酸性。'),
    S('二酸化炭素の化学式は？', 'CO2', 'CO2。'), S('Na は何という元素？（カタカナで）', 'ナトリウム', 'ナトリウム。')],
  数学: [S('2の5乗は？（数字で）', '32', '2×2×2×2×2＝32。'), S('√144 は？（数字で）', '12', '12×12＝144。'),
    S('5人から2人を選ぶ組み合わせは何通り？（数字で）', '10', '5C2＝10。'), S('log₁₀1000 の値は？（数字で）', '3', '10³＝1000。'),
    S('0! の値は？（数字で）', '1', '0!＝1 と決められています。'), S('三角形の内角の和は何度？（数字で）', '180', '180°。'),
    S('4P2 の値は？（数字で）', '12', '4×3＝12。'), S('(−3)² の値は？（数字で）', '9', '(−3)×(−3)＝9。'),
    S('x²−6x+9=0 の解 x は？（数字で）', '3', '(x−3)²＝0 なので x＝3。'), S('正六角形の1つの内角は何度？（数字で）', '120', '(6−2)×180÷6＝120。'),
    S('1から10までの整数の和は？（数字で）', '55', '10×11÷2＝55。'), S('sin30° を2倍した値は？（数字で）', '1', 'sin30°＝1/2。')],
  古文単語: [S('「うつくし」の意味は？（ひらがなで）', 'かわいい', 'うつくし＝かわいらしい。'), S('「ありがたし」の意味は「めったに〜」？（ひらがなで）', 'ない', 'ありがたし＝めったにない。'),
    S('「めでたし」の意味は？（ひらがなで）', 'すばらしい', 'めでたし＝すばらしい。'), S('「やがて」の意味は？（ひらがなで）', 'すぐに', 'やがて＝すぐに・そのまま。'),
    S('「おどろく」の意味は「目が〜」？（ひらがなで）', 'さめる', 'おどろく＝目をさます・はっと気づく。'), S('「ののしる」の意味は「大声で〜」？（ひらがなで）', 'さわぐ', 'ののしる＝大声でさわぐ。'),
    S('「いと」の意味は？（ひらがなで）', 'とても', 'いと＝とても・たいそう。'), S('「つとめて」の意味は？（ひらがなで）', 'そうちょう', 'つとめて＝早朝、翌朝。'),
    S('「あやし」の意味のひとつは「〜だ」？（ひらがなで）', 'ふしぎ', 'あやし＝不思議だ。'), S('「ゆかし」の意味は「〜たい」？（ひらがなで）', 'みたい', 'ゆかし＝見たい・知りたい。'),
    S('「をかし」の意味は「〜がある」？（ひらがなで）', 'おもむき', 'をかし＝趣がある。'), S('「いみじ」の意味は「とても〜」？（ひらがなで）', 'すばらしい', 'いみじ＝はなはだしい・すばらしい。')],
};
const SAMPLE_TOPICS = Object.keys(SAMPLE);

function cleanQ(q) {
  if (!q || typeof q.question !== 'string') return null;
  const question = q.question.trim().slice(0, 200), answer = String(q.answer || '').normalize('NFKC').trim();
  if (!question || !pz.PANEL_OK.test(answer)) return null;
  return { question, answer, explanation: String(q.explanation || '').trim().slice(0, 200) };
}
// もどり値：{ qs, ai, refused }
async function makeQuestions(topic) {
  if (pz.aiReady()) {
    try {
      const data = await pz.askJson(SYSTEM, `お題：「${topic}」\n${COUNT}問つくってください。`, SCHEMA);
      if (data && (data.refused || !data.ok)) return { refused: true };
      const seen = new Set();
      const qs = (data?.questions || []).map(cleanQ).filter((q) => q && !seen.has(q.answer) && seen.add(q.answer));
      if (qs.length >= 6) return { qs: qs.slice(0, COUNT), ai: true };
    } catch (e) { console.error('クイズ対戦の問題づくり（AI）に失敗:', e.message); }
  }
  const key = SAMPLE_TOPICS.find((k) => topic.includes(k));
  const pool = key ? SAMPLE[key] : pz.shuffle(Object.values(SAMPLE).flat()).slice(0, COUNT);
  return { qs: pz.shuffle(pool).map(cleanQ).filter(Boolean), ai: false };
}

// ---------- 試合 ----------
async function startMatch({ a, b, topic, topicBy, roomId, infoA, infoB }) {
  busy.set(a, 'making'); if (b !== CPU) busy.set(b, 'making');
  const players = [a, b], info = [infoA, infoB];
  players.forEach((u) => emit(u, 'quiz_making', { topic, topicBy, players: info }));
  const free = () => players.forEach((u) => busy.get(u) === 'making' && busy.delete(u));
  let r;
  try { r = await makeQuestions(topic); } catch (e) { r = { error: true }; console.error(e); }
  if (r.refused || r.error || !r.qs?.length) {
    free();
    const message = r.refused ? 'このお題では問題をつくれませんでした。勉強のお題（例：英単語、日本史の鎌倉時代）にしてね' : '問題をつくれませんでした。もう一度ためしてね';
    return players.forEach((u) => emit(u, 'quiz_abort', { message }));
  }
  // 問題をつくっているあいだに、どちらかが抜けていたら始めない
  const gone = players.find((u) => u !== CPU && !online(u));
  if (gone != null) { free(); return players.forEach((u) => emit(u, 'quiz_abort', { message: 'あいてがいなくなったので、対戦をやめました' })); }
  const [ins] = await db.query(
    `INSERT INTO quiz_match_table (topic, topic_user_id, user_a_id, user_b_id, room_id, question_source, started_at)
     VALUES (?, ?, ?, ?, ?, ?, NOW())`, [topic, topicBy, a, b === CPU ? null : b, roomId || null, r.ai ? 'ai' : 'sample']);
  const id = ins.insertId;
  const [qi] = await db.query('INSERT INTO quiz_question_table (match_id, seq, question, answer, explanation) VALUES ?',
    [r.qs.map((q, k) => [id, k, q.question, q.answer, q.explanation || null])]);
  r.qs.forEach((q, k) => (q.id = qi.insertId + k)); // まとめて入れたときの ID は連番
  const m = { id, players, info, topic, topicBy, qs: r.qs, i: -1, scores: { [a]: 0, [b]: 0 }, phase: 'start', timers: [],
    tried: new Set(), ready: new Set(), reported: new Map(), log: [], vs: b === CPU ? 'cpu' : 'person' };
  matches.set(id, m);
  players.forEach((u) => u !== CPU && busy.set(u, id));
  both(m, 'quiz_start', { topic, topicBy, players: info, sample: !r.ai, win: WIN, startMs: START_MS });
  later(m, () => ask(m), START_MS);
}

function ask(m) {
  clearT(m); m.i++;
  const q = m.qs[m.i];
  m.phase = 'wait'; m.tried = new Set(); m.answering = null; m.only = null; m.ready = new Set();
  both(m, 'quiz_q', { qi: m.i, text: q.question, openIn: OPEN_IN, ms: Q_MS });
  later(m, () => open(m, Q_MS, null), OPEN_IN);
}
// おせる状態にする。only を入れたら、その人だけ（相手がまちがえたあとのチャンス）
function open(m, ms, only) {
  clearT(m); m.phase = 'open'; m.only = only;
  later(m, () => reveal(m, null), ms);
  if (m.players.includes(CPU) && !m.tried.has(CPU) && (only == null || only === CPU)) {
    later(m, () => buzz(m, CPU), only === CPU ? 900 : 1800 + Math.random() * 3800);
  }
}
function buzz(m, uid) {
  if (m.phase !== 'open' || m.tried.has(uid) || (m.only != null && m.only !== uid)) return;
  clearT(m); m.phase = 'answer'; m.answering = uid; m.pos = 0;
  const q = m.qs[m.i];
  m.chars = [...q.answer];
  both(m, 'quiz_buzzed', { qi: m.i, by: uid, len: m.chars.length });
  if (uid === CPU) return later(m, () => (Math.random() < CPU_RATE ? correct(m, CPU) : miss(m, CPU, '', 'wrong')), CPU_THINK);
  m.panels = pz.panels(q.answer); // 1文字ごとに、正しい文字をふくむ4つ（どれが正しいかは送らない）
  sendPanel(m);
}
function sendPanel(m) {
  clearT(m);
  emit(m.answering, 'quiz_panel', { matchId: m.id, qi: m.i, pos: m.pos, len: m.chars.length, filled: m.chars.slice(0, m.pos).join(''),
    choices: m.panels[m.pos], ms: CHAR_MS });
  emit(other(m, m.answering), 'quiz_progress', { matchId: m.id, qi: m.i, pos: m.pos, len: m.chars.length });
  later(m, () => miss(m, m.answering, '', 'time'), CHAR_MS + 400); // 通信のおくれ分だけ少し待つ
}
function pressChar(m, uid, qi, pos, ch) {
  if (m.phase !== 'answer' || m.answering !== uid || qi !== m.i || pos !== m.pos) return;
  ch = String(ch ?? '').normalize('NFKC');
  if (ch !== m.chars[m.pos]) return miss(m, uid, ch.slice(0, 2), 'wrong');
  m.pos++;
  if (m.pos >= m.chars.length) correct(m, uid); else sendPanel(m);
}
function miss(m, uid, ch, reason) {
  clearT(m); m.phase = 'gap'; m.tried.add(uid); m.answering = null;
  both(m, 'quiz_miss', { qi: m.i, by: uid, ch, reason });
  const o = other(m, uid);
  if (m.tried.has(o)) return later(m, () => reveal(m, null), GAP_MS);
  later(m, () => { both(m, 'quiz_chance', { qi: m.i, to: o, ms: CHANCE_MS }); open(m, CHANCE_MS, o); }, GAP_MS);
}
function correct(m, uid) { m.scores[uid] += PTS; reveal(m, uid); }
function reveal(m, who) {
  if (m.phase === 'reveal') return;
  clearT(m); m.phase = 'reveal'; m.answering = null;
  const q = m.qs[m.i];
  m.log.push({ questionId: q.id, question: q.question, answer: q.answer, who });
  db.query('UPDATE quiz_question_table SET is_asked = TRUE, correct_user_id = ? WHERE question_id = ?', [who, q.id]).catch((e) => console.error(e.message));
  const over = isOver(m);
  both(m, 'quiz_reveal', { qi: m.i, who, answer: q.answer, explanation: q.explanation, questionId: q.id, scores: m.scores, over, nextMs: NEXT_MS });
  m.ready = new Set(m.players.filter((u) => u === CPU));
  later(m, () => next(m), NEXT_MS);
}
const isOver = (m) => Object.values(m.scores).some((s) => s >= WIN) || m.i >= m.qs.length - 1 || m.reported.size >= REPORT_STOP;
function setReady(m, uid, qi) {
  if (m.phase !== 'reveal' || qi !== m.i) return;
  m.ready.add(uid);
  emit(other(m, uid), 'quiz_ready', { matchId: m.id, qi, by: uid });
  if (m.players.every((u) => m.ready.has(u))) next(m);
}
function next(m) {
  if (!matches.has(m.id)) return;
  if (m.reported.size >= REPORT_STOP) return end(m, 'report');
  if (isOver(m)) return end(m, Object.values(m.scores).some((s) => s >= WIN) ? 'win' : 'out');
  ask(m);
}

// 試合おわり。reason: win（50点先取）/ out（問題がなくなった）/ leave（loser が抜けた）/ report（おかしい問題が多い）
async function end(m, reason, loser) {
  if (!matches.has(m.id)) return;
  clearT(m); matches.delete(m.id); m.phase = 'end';
  m.players.forEach((u) => busy.get(u) === m.id && busy.delete(u));
  const [a, b] = m.players;
  let winner = null; // null = ひきわけ・とちゅうで終わり
  if (reason === 'leave') winner = other(m, loser);
  else if (reason !== 'report' && m.scores[a] !== m.scores[b]) winner = m.scores[a] > m.scores[b] ? a : b;
  const tickets = {};
  if (m.vs === 'person' && reason !== 'report') {
    for (const u of m.players) {
      if (u === loser) continue;
      const [[c]] = await db.query(
        `SELECT COUNT(*) AS n FROM quiz_match_table WHERE ended_at >= CURDATE() AND ((user_a_id = ? AND ticket_a) OR (user_b_id = ? AND ticket_b))`, [u, u]);
      tickets[u] = Number(c.n) < TICKET_PER_DAY;
    }
    const give = m.players.filter((u) => tickets[u]);
    if (give.length) await db.query('INSERT INTO wallet_table (user_id, ticket_count) VALUES ? ON DUPLICATE KEY UPDATE ticket_count = ticket_count + 1', [give.map((u) => [u, 1])]);
  }
  await db.query(
    `UPDATE quiz_match_table SET score_a = ?, score_b = ?, winner_user_id = ?, end_reason = ?, ticket_a = ?, ticket_b = ?, ended_at = NOW() WHERE match_id = ?`,
    [m.scores[a], m.scores[b], winner === CPU ? null : winner, reason, !!tickets[a], !!tickets[b], m.id]);
  for (const u of m.players) {
    if (u === CPU) continue;
    const result = reason === 'report' ? 'stopped' : winner == null ? 'draw' : winner === u ? 'win' : 'lose';
    emit(u, 'quiz_end', {
      matchId: m.id, reason, scores: m.scores, result, ticket: !!tickets[u],
      ticketNote: m.vs === 'cpu' ? 'CPU戦は練習なので、チケットはもらえません' : reason === 'report' ? 'おかしい問題が多かったので、この試合は勝ち負けなしです'
        : u === loser ? '' : tickets[u] ? '' : 'きせかえチケットは1日1枚までです（今日はもうもらいました）',
      log: m.log.map((l) => ({ ...l, reported: !!m.reported.get(l.questionId)?.has(u) })),
    });
  }
}

// ---------- 申し込み ----------
function closeInvite(v, reason, notify) {
  clearTimeout(v.timer); invites.delete(v.id);
  for (const u of notify) emit(u, 'quiz_invite_end', { inviteId: v.id, reason });
}

// いま部屋にいる人（自分・ブロックの相手はのぞく）。席が近い順。立っている人はあと
async function people(roomId, uid) {
  const r = live.rooms.get(roomId), me = r?.members.get(uid);
  if (!r || !me) return { error: '部屋に入ってからえらんでね' };
  if (r.anonymous) return { anonymous: true, people: [] };
  const friends = new Set(await fr.friendIds(uid));
  const dist = (m) => (m.seat == null ? 100 : me.seat == null ? m.seat : Math.abs(m.seat - me.seat));
  const list = [...r.members.values()].filter((m) => m !== me && !(me.blocks.has(m.userId) || m.blocks.has(uid)));
  list.sort((x, y) => dist(x) - dist(y) || x.userId - y.userId);
  return {
    anonymous: false,
    people: list.map((m) => ({
      userId: m.userId, nickname: m.nickname, avatar: m.avatar, friend: friends.has(m.userId), seat: m.seat,
      status: busy.has(m.userId) ? 'クイズ中' : m.seat == null ? '立っている' : m.visibleSince ? '勉強中' : '休憩中', busy: busy.has(m.userId),
    })),
  };
}
const infoOf = (m) => ({ userId: m.userId, nickname: m.nickname, avatar: m.avatar || null, cpu: false });

function attach(socket, ctx) {
  const uid = ctx.userId;
  const on = (ev, fn) => socket.on(ev, async (...args) => {
    const cb = typeof args[args.length - 1] === 'function' ? args.pop() : () => {};
    try { await fn(args[0] || {}, cb); } catch (e) { console.error('クイズ対戦:', e); cb({ error: 'サーバーでエラーが起きました' }); }
  });
  const mine = (id) => { const m = matches.get(Number(id)); return m && m.players.includes(uid) ? m : null; };

  on('quiz_people', async (_, cb) => cb(await people(ctx.roomId(), uid)));

  on('quiz_invite', async ({ to, topic }, cb) => {
    to = Number(to);
    const t = checkTopic(topic);
    if (t.error) return cb(t);
    const roomId = ctx.roomId(), r = live.rooms.get(roomId), me = r?.members.get(uid), target = r?.members.get(to);
    if (!me) return cb({ error: '部屋に入ってから申し込んでね' });
    if (r.anonymous) return cb({ error: 'この部屋では人に申し込めません（CPUとは対戦できます）' });
    if (!target || target === me || me.blocks.has(to) || target.blocks.has(uid)) return cb({ error: 'その人はいまこの部屋にいません' });
    if (busy.has(uid)) return cb({ error: 'いま対戦中です' });
    if (pendingOf(uid)) return cb({ error: '返事を待っている申し込みがあります' });
    if (busy.has(to) || pendingOf(to)) return cb({ error: 'その人はいまほかの人とクイズ中です。少し待ってね' });
    const v = { id: inviteSeq++, from: uid, to, topic: t.topic, roomId };
    v.timer = setTimeout(() => invites.get(v.id) === v && closeInvite(v, 'timeout', [v.from, v.to]), INVITE_MS);
    invites.set(v.id, v);
    emit(to, 'quiz_invite', { inviteId: v.id, from: infoOf(me), topic: v.topic, ms: INVITE_MS });
    cb({ inviteId: v.id, topic: v.topic, ms: INVITE_MS });
  });

  on('quiz_cancel', async ({ inviteId }) => {
    const v = invites.get(Number(inviteId));
    if (v && v.from === uid) closeInvite(v, 'canceled', [v.to]);
  });

  on('quiz_reply', async ({ inviteId, ok }, cb) => {
    const v = invites.get(Number(inviteId));
    if (!v || v.to !== uid) return cb({ error: 'この申し込みはもう取り消されました' });
    if (!ok) { closeInvite(v, 'declined', [v.from]); return cb({ ok: true }); } // 相手には「いまは無理みたい」とだけ出る
    if (busy.has(uid) || busy.has(v.from)) { closeInvite(v, 'busy', [v.from]); return cb({ error: 'あいてはいまほかの対戦中です' }); }
    const r = live.rooms.get(v.roomId), from = r?.members.get(v.from), me = r?.members.get(uid);
    if (!from || !online(v.from)) { closeInvite(v, 'canceled', []); return cb({ error: 'あいてが部屋からいなくなりました' }); }
    closeInvite(v, 'accepted', []);
    cb({ ok: true });
    await startMatch({ a: v.from, b: uid, topic: v.topic, topicBy: v.from, roomId: v.roomId, infoA: infoOf(from), infoB: me ? infoOf(me) : { userId: uid, nickname: ctx.nickname(), avatar: null, cpu: false } });
  });

  on('quiz_cpu', async ({ topic }, cb) => {
    const t = checkTopic(topic);
    if (t.error) return cb(t);
    if (busy.has(uid)) return cb({ error: 'いま対戦中です' });
    const me = live.rooms.get(ctx.roomId())?.members.get(uid);
    cb({ ok: true });
    await startMatch({ a: uid, b: CPU, topic: t.topic, topicBy: uid, roomId: ctx.roomId(),
      infoA: me ? infoOf(me) : { userId: uid, nickname: ctx.nickname(), avatar: null, cpu: false },
      infoB: { userId: CPU, nickname: 'CPU', avatar: null, cpu: true } });
  });

  on('quiz_buzz', async ({ matchId }) => { const m = mine(matchId); if (m) buzz(m, uid); });
  on('quiz_char', async ({ matchId, qi, pos, ch }) => { const m = mine(matchId); if (m) pressChar(m, uid, Number(qi), Number(pos), ch); });
  on('quiz_ready', async ({ matchId, qi }) => { const m = mine(matchId); if (m) setReady(m, uid, Number(qi)); });
  on('quiz_leave', async ({ matchId }) => { const m = mine(matchId); if (m) await end(m, 'leave', uid); });
  // つながったとき、画面が知っている試合を教えてもらう。ページを開きなおして試合の画面がなくなっていたら、その試合は負け
  on('quiz_sync', async ({ matchId }) => {
    const id = busy.get(uid), m = matches.get(id);
    if (m && Number(matchId) !== m.id) await end(m, 'leave', uid);
  });

  // この問題おかしい（試合のあとの「ふりかえり」からも送れる）
  on('quiz_report', async ({ questionId, reason }, cb) => {
    questionId = Number(questionId); reason = Number(reason);
    if (!REASONS.includes(reason)) return cb({ error: '理由をえらんでね' });
    const [[q]] = await db.query(
      `SELECT q.question_id, q.match_id FROM quiz_question_table q JOIN quiz_match_table x USING (match_id)
        WHERE q.question_id = ? AND (x.user_a_id = ? OR x.user_b_id = ?)`, [questionId, uid, uid]);
    if (!q) return cb({ error: '問題が見つかりません' });
    const [[dup]] = await db.query('SELECT 1 AS x FROM quiz_report_table WHERE question_id = ? AND user_id = ?', [questionId, uid]);
    if (dup) return cb({ error: 'この問題はもう報告しました' });
    await db.query('INSERT INTO quiz_report_table (question_id, user_id, reason, status) VALUES (?, ?, ?, 1)', [questionId, uid, reason]);
    await db.query('UPDATE quiz_question_table SET report_count = report_count + 1 WHERE question_id = ?', [questionId]);
    const m = matches.get(q.match_id);
    if (m) { if (!m.reported.has(questionId)) m.reported.set(questionId, new Set()); m.reported.get(questionId).add(uid); }
    cb({ ok: true, stop: !!m && m.reported.size >= REPORT_STOP });
  });

  // 画面を閉じた・通信が切れた：10秒たってももどらなければ、申し込みは取り消し、試合は負け
  socket.on('disconnect', () => setTimeout(() => {
    if (online(uid)) return;
    for (const v of [...invites.values()]) if (v.from === uid || v.to === uid) closeInvite(v, v.from === uid ? 'canceled' : 'declined', [v.from === uid ? v.to : v.from]);
    const id = busy.get(uid), m = matches.get(id);
    if (m) end(m, 'leave', uid).catch((e) => console.error(e));
  }, 10000));
}

function setup(server) { io = server; }

module.exports = { setup, attach, checkTopic, SAMPLE_TOPICS, WIN, aiReady: pz.aiReady };
