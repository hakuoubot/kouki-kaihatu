// 記録を残す期間（プライバシーポリシー第9条）
//  ・チャット：送ってから1年たったら消す
//  ・通報（人の通報・写真アイコンの通報）：通報から1年たち、運営の対応が「対応済み」になったものを消す
//    （まだ対応していない通報は、対応が終わるまで残す）
//  ・クイズ問題の報告：報告から1年たち、「確認ずみ」になったものを消す
// 1日1回（サーバーを起動したときにも1回）動かす。期間を変えたら public/legal/privacy.html も直す
const db = require('./db');

const KEEP_DAYS = 365;

async function purge(days = KEEP_DAYS) {
  const [c] = await db.query('DELETE FROM chat_message_table WHERE sent_at < NOW() - INTERVAL ? DAY', [days]);
  const [r] = await db.query('DELETE FROM report_table WHERE status = 3 AND created_at < NOW() - INTERVAL ? DAY', [days]);
  const [q] = await db.query('DELETE FROM quiz_report_table WHERE status = 2 AND created_at < NOW() - INTERVAL ? DAY', [days]);
  return { chats: c.affectedRows, reports: r.affectedRows, quizReports: q.affectedRows };
}

function startSchedule() {
  const run = () => purge()
    .then((n) => { if (n.chats || n.reports || n.quizReports) console.log('古い記録を消しました:', n); })
    .catch((e) => console.error('古い記録を消すときのエラー:', e.message));
  run();
  setInterval(run, 24 * 3600000);
}

module.exports = { purge, startSchedule, KEEP_DAYS };
