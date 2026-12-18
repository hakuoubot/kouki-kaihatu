// ワンタップ調査の質問（1日1問、座ったときに出す）
// 「市や町がほしいデータ」を優先して聞く。答えは町ごと（・学年ごと）にまとめて返し、だれが答えたかは出さない。
// 決めた順位と理由: docs/市に返すデータ.md
//
//   rank    市がほしい順（A=必ず集める、B=あるとよい）
//   freq    聞く間隔。week=週1、month=月1、term=学期ごと（4月・9月・1月で区切る）
//   byGrade 町ごとにも学生の種類（中学生・高校生など）で分けて返すか。気持ちの質問（幸せ度・相談）は人数が少ない町で推測されないように、種類で分けるのは会津地域全体だけにする
//   compare 市のほかの調査と同じ聞き方にしたもの（くらべられる）
//   use     市や町の何に使えるか（市や町に渡すレポートに出す）
//   ref     くらべる相手（市の小・中学生アンケートの回答数。報告書 令和7年5月 の表から。選択肢と同じ順）
//   active  false の質問はもう聞かない（前に集めた答えを読むために残す）
//
// 質問番号は前の答えと混ざらないように、変えたり使い回したりしない。
const QUESTIONS = {
  4: { rank: 'A1', theme: '地元への気持ち', freq: 'term', byGrade: true,
    use: '総合計画の「シビックプライド」「若者の地元定着」の指標',
    text: '住んでいる町が好き？',
    options: ['好き', 'どちらかといえば好き', 'どちらともいえない', 'どちらかといえば好きではない', '好きではない'],
    compare: '会津若松市 小・中学生まちづくりアンケート 2-問1 と同じ聞き方',
    ref: { label: '市の小・中学生', note: '会津若松市 小・中学生まちづくりアンケート（小5〜中2・令和6年11〜12月・未回答をのぞく） 2-問1', counts: [1156, 703, 504, 137, 37] } },
  5: { rank: 'A1', theme: '地元への気持ち', freq: 'term', byGrade: true,
    use: '総合計画の「若者の地元定着」の指標',
    text: 'これからも今の町で暮らしたい？',
    options: ['これからも暮らし続けたい', '離れても、いつか戻ってきたい', '離れたら、戻ることは考えていない', 'わからない'],
    compare: '会津若松市 小・中学生まちづくりアンケート 2-問3 と同じ聞き方',
    ref: { label: '市の小・中学生', note: '会津若松市 小・中学生まちづくりアンケート（小5〜中2・令和6年11〜12月・未回答をのぞく） 2-問3', counts: [472, 1023, 416, 619] } },
  6: { rank: 'A2', theme: '進路', freq: 'term', byGrade: true,
    use: '「高卒者の地元就職」「進路の支援」を考える材料',
    text: '今の学校を卒業したあとは？',
    options: ['県内で進学', '県外で進学', '地元で就職', '県外で就職', 'まだ決めていない'] },
  1: { rank: 'A4', theme: '夜の居場所', freq: 'week', byGrade: true,
    use: '夜の自習場所やバスの時間を見なおすときの理由',
    text: '今日はなぜ家で勉強？',
    options: ['雪・天気', 'バスがない', '遠い', '施設が閉まってる', '家のほうが楽', 'その他'] },
  7: { rank: 'A4', theme: '夜の居場所', freq: 'term', byGrade: true,
    use: '図書館・公民館の開館時間を決める材料',
    text: '自習できる場所が何時まで開いていたら、行きたい？',
    options: ['19時まで', '20時まで', '21時まで', '22時まで', '開いていても行かない'] },
  3: { rank: 'A4', theme: '夜の居場所', freq: 'term', byGrade: true,
    use: '夜に開ける場所（公民館・学校など）をえらぶ材料',
    text: '開いていたら行きたい場所は？',
    options: ['近くの公民館', '学校の教室', '図書館（夜まで）', '駅やバス停の近く', '行かない', 'その他'] },
  8: { rank: 'B1', theme: '幸せ度', freq: 'month', byGrade: false, scale: true,
    use: '教育大綱・こども計画の「幸福感（ウェルビーイング）」の指標',
    text: 'いま、どのくらい幸せ？（とても幸せ=10、とても不幸=0）',
    options: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '答えない'],
    compare: '会津若松市 小・中学生まちづくりアンケート 1-問6 と同じ聞き方',
    ref: { label: '市の小・中学生', note: '会津若松市 小・中学生まちづくりアンケート（小5〜中2・令和6年11〜12月・未回答をのぞく） 1-問6', counts: [16, 8, 13, 48, 93, 220, 171, 302, 427, 355, 907, 0] } },
  9: { rank: 'B2', theme: '相談', freq: 'term', byGrade: false,
    use: '相談や学習支援の体制を考える材料',
    text: '勉強の悩みを、いちばん相談できる人は？',
    options: ['家族', '学校の先生', '友だち', '塾の先生', 'いない', '答えない'] },
  // もう聞かない（バスの時刻表と地図から計算できるため）
  2: { rank: '-', theme: '移動', freq: 'term', byGrade: true, active: false,
    text: 'ふだん図書館まで、何で何分？',
    options: ['徒歩・自転車 〜15分', 'バス 15〜30分', 'バス 30分以上', '家族の送迎', '行ったことがない', 'その他'] },
};
// 聞く順番（市がほしい順）
const ORDER = [4, 5, 6, 1, 7, 3, 8, 9];
const isActive = (no) => QUESTIONS[no] && QUESTIONS[no].active !== false;

// 幸せ度で 0〜2点 を選んだ人には、その場で相談先だけを出す（だれかに知らせたりはしない）
const LOW_HAPPY = { questionNo: 8, maxAnswerNo: 3 }; // answer_no 1〜3 = 0〜2点
const HELP_TEXT = 'つらいときは、学校の先生や保健室の先生に話してみてください。24時間子供SOSダイヤル 0120-0-78310（夜も休みの日もつながります）';

const JST = 9 * 3600000;
const pad = (n) => String(n).padStart(2, '0');
// その質問の「今の区切り」が始まった日（日本時間 'YYYY-MM-DD'）
function periodStart(freq, now = Date.now()) {
  const d = new Date(now + JST);
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, day = d.getUTCDate();
  if (freq === 'week') {
    const mon = new Date(Date.UTC(y, m - 1, day) - ((d.getUTCDay() + 6) % 7) * 86400000);
    return mon.toISOString().slice(0, 10);
  }
  if (freq === 'month') return `${y}-${pad(m)}-01`;
  if (freq === 'term') return m >= 9 ? `${y}-09-01` : m >= 4 ? `${y}-04-01` : `${y}-01-01`;
  return '1970-01-01';
}

// 今日だす質問を決める。今日もう答えたなら null。
// 市がほしい順に見て、今の区切り（週・月・学期）でまだ答えていない最初の質問を出す。
async function pickQuestion(db, userId, now = Date.now()) {
  const [[today]] = await db.query(
    'SELECT COUNT(*) AS n FROM survey_answer_table WHERE user_id = ? AND answered_at >= CURDATE()', [userId]);
  if (today.n > 0) return null;
  const [last] = await db.query(
    `SELECT question_no AS q, DATE_FORMAT(MAX(answered_at), '%Y-%m-%d') AS d
       FROM survey_answer_table WHERE user_id = ? GROUP BY question_no`, [userId]);
  const lastBy = Object.fromEntries(last.map((r) => [r.q, r.d]));
  const no = ORDER.find((q) => isActive(q) && !(lastBy[q] && lastBy[q] >= periodStart(QUESTIONS[q].freq, now)));
  if (!no) return null;
  const q = QUESTIONS[no];
  return { questionNo: no, text: q.text, options: q.options, scale: !!q.scale };
}

module.exports = { QUESTIONS, ORDER, isActive, pickQuestion, periodStart, LOW_HAPPY, HELP_TEXT };
