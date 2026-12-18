// MAP: 地区の陣取りマップ・市町に返す集計 / SURV: ワンタップ調査
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signup, connect, join, sleep , staffLogin } = require('./helpers');

let ctx, admin, staff;
const sockets = [];
before(async () => {
  ctx = await startServer();
  admin = await signup(ctx.base, { username: 'test_admin' });
  staff = await staffLogin(ctx);
});
after(() => sockets.forEach((s) => s.close()));
const open = async (c) => { const s = await connect(ctx.base, c); sockets.push(s); return s; };

// 今日の start〜end（'HH:MM'）に minutes 分勉強した記録を入れる
async function addSession(userId, minutes, startExpr = 'NOW() - INTERVAL 1 MINUTE') {
  await ctx.db.query(
    `INSERT INTO study_session_table (user_id, room_id, seat_no, started_at, ended_at, study_minutes, tickets_earned, is_shared)
     VALUES (?, 1, 0, ${startExpr}, ${startExpr} + INTERVAL ? MINUTE, ?, 0, 0)`, [userId, minutes, minutes]);
}
const areaOf = async (c, code) => (await c.get('/api/map')).body.areas.find((a) => a.code === code);
const YANAIZU = '07423', MINAMIAIZU = '07368';

test('MAP-01/05 南会津町の5人が60分ずつ勉強すると、合計300分・5人（何回入っても1人と数える）', async () => {
  const people = [];
  for (let i = 0; i < 5; i++) people.push(await signup(ctx.base, { areaCode: MINAMIAIZU }));
  for (const p of people) { await addSession(p.user.userId, 30); await addSession(p.user.userId, 30); }
  const a = await areaOf(people[0], MINAMIAIZU);
  assert.equal(a.open, true);
  assert.equal(a.people, 5);
  assert.equal(a.minutes, 300);
});

test('MAP-03 柳津町で使った人が4人だけのときは、時間も人数も出さない', async () => {
  for (let i = 0; i < 4; i++) { const p = await signup(ctx.base, { areaCode: YANAIZU }); await addSession(p.user.userId, 45); }
  const a = await areaOf(admin, YANAIZU);
  assert.equal(a.open, false);
  assert.equal(a.people, null);
  assert.equal(a.minutes, null);
  assert.equal(a.topHour, null);
});

test('MAP-04 柳津町に5人目が加わると、数字が出る', async () => {
  const p = await signup(ctx.base, { areaCode: YANAIZU });
  await addSession(p.user.userId, 15);
  const a = await areaOf(admin, YANAIZU);
  assert.equal(a.open, true);
  assert.equal(a.people, 5);
  assert.equal(a.minutes, 4 * 45 + 15);
});

test('MAP-06 マップの API には、ひとりひとりの名前や順位は入っていない', async () => {
  const r = await admin.get('/api/map');
  const text = JSON.stringify(r.body);
  assert.ok(!/nickname|username|user_id|userId|rank/.test(text));
});

test('MAP-07 市町に返す集計（地区×時間帯）は、5人未満の時間帯を出さない', async () => {
  const day = '2026-12-01';
  const ids = [];
  for (let i = 0; i < 5; i++) ids.push((await signup(ctx.base, { areaCode: '07421' })).user.userId); // 会津坂下町
  // 20時台は5人、21時台は2人
  for (const id of ids) await addSession(id, 30, `'${day} 20:10:00'`);
  for (const id of ids.slice(0, 2)) await addSession(id, 30, `'${day} 21:10:00'`);
  assert.equal((await staff.post('/api/admin/rebuild', { from: day, to: day })).status, 200);
  const [rows] = await ctx.db.query("SELECT hour, user_count, total_minutes, is_public FROM area_stat_table WHERE area_code = '07421' AND stat_date = ? ORDER BY hour", [day]);
  const h20 = rows.find((r) => r.hour === 20), h21 = rows.find((r) => r.hour === 21);
  assert.equal(h20.user_count, 5); assert.equal(h20.total_minutes, 150); assert.equal(!!h20.is_public, true);
  assert.equal(h21.user_count, 2); assert.equal(!!h21.is_public, false);
  // CSV にも 5人未満の行は出ない
  const csv = await staff.get(`/api/admin/area_stat.csv?from=${day}&to=${day}`);
  assert.equal(csv.status, 200);
  assert.ok(csv.text.includes(`${day},20,5,150`));
  assert.ok(!csv.text.includes(`${day},21,`));
  // 「閉館後」: 坂下の自習場所は21時に閉まるので、20時台は0分
  const sum = await staff.get(`/api/admin/summary?from=${day}&to=${day}`);
  const area = sum.body.areas.find((a) => a.code === '07421');
  assert.equal(area.open, true);
  assert.equal(area.afterClose, 60); // 21時台の2人×30分
});

test('MAP-07b 集計の画面・CSVは、管理画面の管理者・オーナーしか見られない（アプリのアカウントでは見られない）', async () => {
  const p = await signup(ctx.base);
  assert.equal((await p.get('/api/admin/summary?from=2026-12-01&to=2026-12-01')).status, 401);
  assert.equal((await p.get('/api/admin/area_stat.csv?from=2026-12-01&to=2026-12-01')).status, 401);
  // 前の管理者（アプリの ADMIN_USERNAMES）でも見られない
  assert.equal((await admin.get('/api/admin/summary?from=2026-12-01&to=2026-12-01')).status, 401);
  const support = await staffLogin(ctx, 'support');
  assert.equal((await support.get('/api/admin/summary?from=2026-12-01&to=2026-12-01')).status, 403);
});

test('MAP-08 23時55分〜0時05分の勉強は、2日に分けて集計される', async () => {
  const { buildDay } = require('../server/stats');
  const p = await signup(ctx.base, { areaCode: '07208' });
  await addSession(p.user.userId, 10, "'2026-12-02 23:55:00'");
  await buildDay('2026-12-02'); await buildDay('2026-12-03');
  const [rows] = await ctx.db.query(
    "SELECT DATE_FORMAT(stat_date, '%Y-%m-%d') AS d, hour, total_minutes FROM area_stat_table WHERE area_code = '07208' ORDER BY stat_date, hour");
  assert.deepEqual(rows.map((r) => [r.d, r.hour, r.total_minutes]), [['2026-12-02', 23, 5], ['2026-12-03', 0, 5]]);
});

// ---- ワンタップ調査 ----
test('SURV-01 座ると1問出て、答えると保存されチケットが1枚ふえる', async () => {
  const p = await signup(ctx.base, { areaCode: YANAIZU });
  const s = await open(p);
  await join(s, 1, p.user.userId);
  s.emit('sit', 0);
  const q = await s.waitFor('survey');
  assert.equal(q.questionNo, 4); // 市がほしい順の1番目
  s.emit('survey_answer', { questionNo: q.questionNo, answerNo: 1 });
  assert.match(await s.waitFor('done_msg'), /チケット\+1/);
  const [[row]] = await ctx.db.query('SELECT area_code, question_no, answer_no FROM survey_answer_table WHERE user_id = ?', [p.user.userId]);
  assert.deepEqual({ ...row }, { area_code: YANAIZU, question_no: 4, answer_no: 1 });
  assert.equal((await p.get('/api/me/today')).body.tickets, 1);
  s.close();
});

test('SURV-02 「スキップ」すると、答えなくても勉強はつづき、この入室中はもう聞かれない', async () => {
  const p = await signup(ctx.base);
  const s = await open(p);
  await join(s, 1, p.user.userId);
  s.emit('sit', 1); await s.waitFor('survey');
  s.emit('survey_skip');
  s.emit('stand'); await s.waitFor('result');
  s.clear('survey'); s.clear('sat');
  s.emit('sit', 1); await s.waitFor('sat');
  await sleep(300);
  assert.equal(s.events.survey, undefined);
  s.close();
});

test('SURV-03 同じ日に2回目は聞かれず、チケットも2回はもらえない', async () => {
  const p = await signup(ctx.base);
  const s = await open(p);
  await join(s, 1, p.user.userId);
  s.emit('sit', 2);
  const q = await s.waitFor('survey');
  s.emit('survey_answer', { questionNo: q.questionNo, answerNo: 2 }); await s.waitFor('done_msg');
  s.emit('survey_answer', { questionNo: q.questionNo, answerNo: 3 }); // もう一度送っても
  await s.waitFor('error_msg');
  s.emit('stand'); await s.waitFor('result');
  // 入りなおしても今日はもう出ない
  s.clear(); await join(s, 1, p.user.userId);
  s.emit('sit', 2); await s.waitFor('sat'); await sleep(300);
  assert.equal(s.events.survey, undefined);
  assert.equal((await p.get('/api/me/today')).body.tickets, 1);
  s.close();
});

test('SURV-04/05 「なぜ家で？」の答えは町ごとに数え、5件未満の町は出さない', async () => {
  const day = '2026-12-04';
  const ans = async (area, n, answerNo) => {
    for (let i = 0; i < n; i++) {
      const p = await signup(ctx.base, { areaCode: area });
      await ctx.db.query(`INSERT INTO survey_answer_table (user_id, area_code, question_no, answer_no, answered_at) VALUES (?, ?, 1, ?, '${day} 20:00:00')`,
        [p.user.userId, area, answerNo]);
    }
  };
  await ans('07405', 5, 4); // 西会津町: 5人が「施設が閉まってる」
  await ans('07407', 3, 2); // 磐梯町: 3人だけ
  const sum = (await staff.get(`/api/admin/summary?from=${day}&to=${day}`)).body;
  const nishi = sum.areas.find((a) => a.code === '07405').survey[1].all;
  const bandai = sum.areas.find((a) => a.code === '07407').survey[1].all;
  assert.equal(nishi.total, 5);
  assert.equal(nishi.counts[3], 5); // 4番目の選択肢「施設が閉まってる」
  assert.deepEqual(bandai, { total: null, counts: null });
});

test('MAP-09 自習場所が閉まってから21時までに勉強した人を町ごとに数える。5人未満の町は「その他の町（合計）」にまとめる', async () => {
  const day = '2026-11-10';
  const mk = async (area, n, time) => {
    for (let i = 0; i < n; i++) await addSession((await signup(ctx.base, { areaCode: area })).user.userId, 30, `'${day} ${time}'`);
  };
  await mk(MINAMIAIZU, 5, '18:30:00'); // 南会津町（図書館は18時に閉まる）: 18時半からの5人は数える
  await mk(MINAMIAIZU, 1, '21:30:00'); //   21時半からの1人は数えない
  await mk('07421', 5, '19:00:00'); // 会津坂下町（公民館は21時まで開いている）: 数えない
  await mk('07367', 3, '18:30:00'); // 只見町3人・下郷町2人（どちらも5人未満で、町ごとには出ない）
  await mk('07362', 2, '18:30:00');
  const sum = (await staff.get(`/api/admin/summary?from=${day}&to=${day}`)).body;
  const mn = sum.areas.find((a) => a.code === MINAMIAIZU), sk = sum.areas.find((a) => a.code === '07421');
  assert.equal(mn.people, 6);
  assert.equal(mn.night, 5);
  assert.equal(sk.nightNa, true);
  assert.equal(sk.night, null);
  assert.equal(sum.areas.find((a) => a.code === '07367').open, false);
  assert.equal(sum.rest.study.people, 5); // 只見3人＋下郷2人
  assert.equal(sum.rest.night, 5);
  assert.ok(sum.rest.names.includes('只見町') && sum.rest.names.includes('下郷町'));
  assert.equal(sum.total.night, 10); // 南会津5人＋只見・下郷5人（坂下は数えない）
});

test('SURV-06 週1回の質問に同じ人が何回も答えても、答えた人が5人未満の町は出さない（合わせて5人以上なら「その他の町」に出る）。市の小・中学生の数字がつく', async () => {
  const days = ['2026-11-02', '2026-11-09', '2026-11-16'];
  const put = async (p, area, d) => ctx.db.query(
    `INSERT INTO survey_answer_table (user_id, area_code, question_no, answer_no, answered_at) VALUES (?, ?, 1, 2, '${d} 20:00:00')`, [p.user.userId, area]);
  for (let i = 0; i < 2; i++) { // 猪苗代町の2人が3週つづけて答える（6件・2人）
    const p = await signup(ctx.base, { areaCode: '07408' });
    for (const d of days) await put(p, '07408', d);
  }
  for (let i = 0; i < 3; i++) await put(await signup(ctx.base, { areaCode: '07407' }), '07407', days[0]); // 磐梯町の3人
  const sum = (await staff.get(`/api/admin/summary?from=${days[0]}&to=${days[2]}`)).body;
  assert.deepEqual(sum.areas.find((a) => a.code === '07408').survey[1].all, { total: null, counts: null });
  assert.deepEqual(sum.areas.find((a) => a.code === '07407').survey[1].all, { total: null, counts: null });
  const rest = sum.rest.survey[1].all; // 2人＋3人 = 5人・9件
  assert.equal(rest.total, 9);
  assert.equal(rest.counts[1], 9);
  assert.equal(sum.total.survey[1].all.total, 9);
  assert.equal(sum.total.answered, 5); // どれかの質問に答えた人
  assert.equal(sum.areas.find((a) => a.code === '07408').answered, null); // 2人だけの町は出さない
  // 市の小・中学生アンケートと同じ質問には、くらべる数字がつく（選択肢と同じ数）
  for (const no of [4, 5, 8]) {
    const q = sum.questions.find((x) => x.no === no);
    assert.equal(q.ref.counts.length, q.options.length);
  }
});

test('SURV-07 答えは学生の種類（中学生・高校生・大学生など）ごとにも分けて返す。5人未満の種類は出さない', async () => {
  const day = '2026-10-05';
  const put = async (grade, n, answerNo) => {
    for (let i = 0; i < n; i++) {
      const p = await signup(ctx.base, { areaCode: '07202', grade });
      await ctx.db.query(`INSERT INTO survey_answer_table (user_id, area_code, question_no, answer_no, answered_at) VALUES (?, '07202', 5, ?, '${day} 20:00:00')`,
        [p.user.userId, answerNo]);
    }
  };
  await put(12, 5, 3); // 中学2年の5人:「離れたら、戻ることは考えていない」
  await put(2, 5, 1); // 高校2年の5人:「これからも暮らし続けたい」
  await put(21, 2, 2); // 大学1年の2人だけ
  const sum = (await staff.get(`/api/admin/summary?from=${day}&to=${day}`)).body;
  assert.equal(sum.grades.jh, '中学生');
  assert.equal(sum.grades.hs, '高校生');
  const g = sum.total.survey[5].grades;
  assert.equal(g.jh.counts[2], 5);
  assert.equal(g.hs.counts[0], 5);
  assert.deepEqual(g.un, { total: null, counts: null });
  assert.equal(sum.total.survey[5].all.total, 12);
});

test('SURV-08 幸せ度は、会津地域全体だけ学生の種類で分ける（町ごとには分けない）', async () => {
  const day = '2026-10-06';
  for (let i = 0; i < 5; i++) {
    const p = await signup(ctx.base, { areaCode: '07202', grade: 11 });
    await ctx.db.query(`INSERT INTO survey_answer_table (user_id, area_code, question_no, answer_no, answered_at) VALUES (?, '07202', 8, 9, '${day} 20:00:00')`, [p.user.userId]);
  }
  const sum = (await staff.get(`/api/admin/summary?from=${day}&to=${day}`)).body;
  assert.equal(sum.total.survey[8].grades.jh.counts[8], 5);
  assert.deepEqual(sum.total.survey[8].grades.hs, { total: null, counts: null });
  const town = sum.areas.find((a) => a.code === '07202');
  assert.equal(town.survey[8].all.total, 5);
  assert.equal(town.survey[8].grades, null);
});

test('MAP-10 平日1日あたりの勉強時間を、全国学力・学習状況調査と同じ区切りで人数に分ける。週ごとの「2時間以上」の割合は5人未満の週を出さない', async () => {
  const at = async (userId, minutes, start) => ctx.db.query(
    `INSERT INTO study_session_table (user_id, room_id, seat_no, started_at, ended_at, study_minutes, tickets_earned, is_shared)
     VALUES (?, 1, 0, ?, ? + INTERVAL ? MINUTE, ?, 0, 0)`, [userId, start, start, minutes, minutes]);
  const jh = [];
  for (let i = 0; i < 6; i++) jh.push((await signup(ctx.base, { areaCode: '07202', grade: 11 })).user.userId);
  // 2026-09-14 は月曜。3人は平日に1日2時間以上（平均140分）、2人は平均50分、1人は土曜だけ
  for (const id of jh.slice(0, 3)) { await at(id, 150, '2026-09-14 19:00:00'); await at(id, 100, '2026-09-15 19:00:00'); await at(id, 30, '2026-09-15 21:00:00'); }
  for (const id of jh.slice(3, 5)) { await at(id, 60, '2026-09-14 19:00:00'); await at(id, 40, '2026-09-16 19:00:00'); }
  await at(jh[5], 200, '2026-09-19 10:00:00');
  // 次の週は2人だけ（5人未満なので、その週の割合は出さない）
  for (const id of jh.slice(0, 2)) await at(id, 130, '2026-09-22 19:00:00');
  // 期間は土曜（9/12）から。土日しかない週（9/7の週）は、週ごとの変化に入れない
  const sum = (await staff.get('/api/admin/summary?from=2026-09-12&to=2026-09-27')).body;
  assert.deepEqual(sum.dayBins, ['30分未満', '30分〜1時間', '1〜2時間', '2〜3時間', '3時間以上']);
  assert.deepEqual(sum.trend, { unit: 'week', buckets: ['2026-09-14', '2026-09-21'] });
  const g = sum.total.study.grades.jh;
  assert.equal(g.people, 6); // 土曜だけの人も「勉強した人」には入る
  assert.deepEqual(g.day, { people: 5, counts: [0, 2, 0, 3, 0], longPct: 60 }); // 平日の数字には入らない
  assert.deepEqual(g.trend, [60, null]);
  assert.equal(sum.total.study.grades.hs, null);
  const csv = (await staff.get('/api/admin/study.csv?from=2026-09-14&to=2026-09-27')).text;
  assert.match(csv, /平日1日あたり2時間以上の人の割合/);
});
