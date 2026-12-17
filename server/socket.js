// 自習室のリアルタイム通信（Socket.IO）
//  client -> server : join(roomId) / leave / sit(seatNo) / stand / visibility(true|false)
//                     chat(text) / stamp({to, type}) / block(userId) / report({to, reason, detail, alsoBlock})
//  server -> client : state({roomId, code(ルームID), capacity, shard, shards, total, members})  ← 同じ号室の人だけ。members にはアバター(avatar、未作成なら null)も入る / sat / error_msg(文)
//                     moved({roomId, userId, pos})  ← だれかが歩いた（その人の位置だけ）
//                     result({minutes, tickets, sessionId, subject, memo})  ← 勉強おわりの画面で教科・内容を直せる
//                     chat({userId, nickname, body, at}) / chat_log([...]) / stamp({from, to, type, fromName})
//                     survey({questionNo, text, options, scale}) / survey_help(text)  ← 座ったとき、今日まだ答えていなければ
//  client -> server : survey_answer({questionNo, answerNo}) / survey_skip
//                     subject({subject, memo}, cb)  ← 座っている間に「なにを勉強する？」をえらぶ（cb に保存した値）
//                     friend_status(userId, cb) / friend_request(userId, cb)  ← 部屋で人をタップしたときの「友だち申請」（全国の部屋ではできない）
//  server -> client : friend_update({type, name, toast}) / friend_invite({fromName, roomId, roomName, ...})  ← どの画面にいても届く
// ブロックした人・された人は、おたがいの画面に出ない（人もチャットもスタンプも）
const db = require('./db');
const live = require('./live');
const { mask } = require('./filter');
const { QUESTIONS, isActive, pickQuestion, LOW_HAPPY, HELP_TEXT } = require('./survey');
const avatarLib = require('./avatar');
const { canJoin } = require('./routes/rooms');
const { setSubject } = require('./routes/timeline');
const friends = require('./friends');
const quiz = require('./quiz');
const bots = require('./bots');

const CHAT_MAX = 40;              // チャット1回の文字数
const CHAT_GAP_MS = 2000;         // 2秒に1回まで
const CHAT_PER_MIN = 10;          // 1分に10回まで
const STAMP_GAP_MS = 30 * 1000;   // 同じ人へのスタンプは30秒に1回まで
const STAMP_TYPES = { 1: 'がんばれ', 2: 'おつかれ', 3: 'いっしょにがんばろう' };
const REPORT_REASONS = [1, 2, 3, 4, 5, 9];

const ROOM_W = 12, ROOM_H = 10; // 自習室のマス目（public/js/room.js の W, H と同じ）
const TICKET_MIN = 30;           // 30分ごとにチケット1枚
const DAILY_CAP_MIN = 12 * 60;   // 1日に数える上限（仮: 12時間）

// 全国(anonymous)の部屋では、自分以外の名前は「名無しさん」にする
function shownName(m, viewerId, anonymous) { return anonymous && m.userId !== viewerId ? '名無しさん' : m.nickname; }
function publicMember(m, viewerId, anonymous) {
  return { userId: m.userId, nickname: shownName(m, viewerId, anonymous), seat: m.seat, pos: m.seat == null ? m.pos || null : null, away: m.seat != null && !m.visibleSince,
    seatedAt: m.seatedAt || null, ...(m.bot ? { bot: true } : {}), avatar: anonymous && m.userId !== viewerId ? noPhoto(m.avatar) : m.avatar };
}
// 全国(anonymous)の部屋では、ほかの人の写真アイコンは出さない（だれか分かってしまうので、キャラの顔にする）
function noPhoto(av) { return av && av.icon && av.icon.t === 'photo' ? { ...av, icon: { t: 'chara' } } : av; }
// a と b のどちらかがブロックしているか / a から b が見えるか（同じ号室で、ブロックなし）
const blocked = live.blockedEither;
const sees = live.sees;
// 部屋の様子は、変わるたびにすぐ送らず、FLUSH_MS の間の変化をまとめて1回送る（大人数対策）
const FLUSH_MS = Number(process.env.STATE_FLUSH_MS ?? 80);

module.exports = (io) => {
  live.io = io; // 友だち申請・さそうの知らせを、routes からも送れるようにする
  quiz.setup(io); // クイズ対戦（server/quiz.js）
  // 前回サーバーが止まったときに終わっていない記録を閉じる（時間は数えない）
  db.query(`UPDATE study_session_table SET ended_at = NOW(), study_minutes = COALESCE(study_minutes, 0)
             WHERE ended_at IS NULL`).catch((e) => console.error(e.message));

  // 部屋の様子を、1人ずつ「同じ号室で、見えてよい人だけ」にしぼって送る。
  // shard を渡すとその号室の人にだけ、渡さないと部屋の全員に。すぐには送らず、少しの間の変化をまとめる
  const pending = new Map(); // roomId -> Set(号室 | '*')
  const broadcast = (roomId, shard = null) => {
    let p = pending.get(roomId);
    if (!p) { p = new Set(); pending.set(roomId, p); setTimeout(() => flush(roomId), FLUSH_MS); }
    p.add(shard == null ? '*' : shard);
  };
  const flush = (roomId) => {
    const p = pending.get(roomId);
    pending.delete(roomId);
    const r = live.rooms.get(roomId);
    if (!r || !p) return;
    const all = [...r.members.values()];
    const shards = live.shardCount(r);
    for (const viewer of all) {
      if (viewer.bot) continue; // お試し用のボット（server/bots.js）には送らない
      if (!p.has('*') && !p.has(viewer.shard)) continue;
      const mates = all.filter((m) => m.shard === viewer.shard);
      io.to(viewer.socketId).emit('state', {
        roomId, code: r.code || null, capacity: r.capacity, anonymous: !!r.anonymous, shard: viewer.shard, shards, total: all.length,
        members: mates.filter((m) => m === viewer || !blocked(viewer, m)).map((m) => publicMember(m, viewer.userId, r.anonymous)),
        // ブロックの相手が座っている席も「使用中」として知らせる（その席には座れないので）
        hiddenSeats: mates.filter((m) => m !== viewer && blocked(viewer, m) && m.seat != null).map((m) => m.seat),
      });
    }
  };
  // 部屋の中で、from を見てよい人にだけ送る（チャットは号室をまたいで部屋全体に届く）
  const sendVisible = (roomId, from, event, makePayload) => {
    const r = live.rooms.get(roomId);
    if (!r) return;
    for (const m of r.members.values()) if (m === from || !blocked(m, from)) io.to(m.socketId).emit(event, makePayload(m));
  };
  live.broadcast = broadcast; // ブロック解除（routes/settings.js）から部屋の様子を送りなおす
  async function loadBlocks(userId) {
    const [rows] = await db.query(
      'SELECT blocker_user_id AS a, blocked_user_id AS b FROM block_table WHERE blocker_user_id = ? OR blocked_user_id = ?', [userId, userId]);
    return new Set(rows.map((x) => (x.a === userId ? x.b : x.a)));
  }

  // 立ち上がる: 記録を閉じて、時間とチケットを保存する
  async function stand(roomId, m) {
    if (m.seat == null) return null;
    const ms = live.studiedMs(m);
    m.seat = null; m.seatedAt = null; m.visibleSince = null;
    const sessionId = m.sessionId; m.sessionId = null;
    if (!sessionId) return null;
    const [[today]] = await db.query(
      `SELECT COALESCE(SUM(study_minutes), 0) AS done FROM study_session_table
        WHERE user_id = ? AND started_at >= CURDATE() AND session_id <> ?`, [m.userId, sessionId]);
    const minutes = Math.max(0, Math.min(Math.floor(ms / 60000), DAILY_CAP_MIN - Number(today.done)));
    const tickets = Math.floor(minutes / TICKET_MIN);
    await db.query(
      'UPDATE study_session_table SET ended_at = NOW(), study_minutes = ?, tickets_earned = ? WHERE session_id = ?',
      [minutes, tickets, sessionId]);
    if (tickets > 0) {
      await db.query(
        `INSERT INTO wallet_table (user_id, ticket_count) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE ticket_count = ticket_count + VALUES(ticket_count)`, [m.userId, tickets]);
    }
    const [[s]] = await db.query('SELECT is_shared FROM study_session_table WHERE session_id = ?', [sessionId]);
    // 記録に残すか・時間・教科・内容・タイムラインに出すかは、このあと画面で決める（POST /api/records/:id/finish）
    return { minutes, tickets, sessionId, subject: m.subject || null, memo: m.memo || null, share: !!s?.is_shared };
  }

  // つながる前に、ログインしている人かを確かめておく。
  // （connection の中で DB を待つと、その間に届いた join などが受けとられずに消えてしまうため）
  io.use(async (socket, next) => {
    try {
      const userId = socket.request.session?.userId;
      if (!userId) return next(new Error('ログインしていません'));
      const [[u]] = await db.query(
        'SELECT nickname, share_timeline FROM user_table WHERE user_id = ? AND is_deleted = FALSE AND (suspended_until IS NULL OR suspended_until <= NOW())', [userId]);
      if (!u) return next(new Error('ログインしていません'));
      socket.data.user = u;
      next();
    } catch (e) { next(e); }
  });

  io.on('connection', (socket) => {
    const userId = socket.request.session?.userId;
    const u = socket.data.user;
    if (!userId || !u) return socket.disconnect(true);
    socket.join(`user:${userId}`); // この人あての知らせ（友だち申請・さそう）を受けとる
    let roomId = null;

    const me = () => live.rooms.get(roomId)?.members.get(userId);
    // つかまえたエラーは画面に出して、サーバーは止めない
    const safe = (fn) => async (...args) => {
      try { await fn(...args); } catch (e) { console.error(e); socket.emit('error_msg', 'サーバーでエラーが起きました'); }
    };

    const leave = async () => {
      if (roomId == null) return;
      const r = live.rooms.get(roomId);
      const m = r?.members.get(userId);
      let all = false;
      if (m && m.socketId === socket.id) {
        const res = await stand(roomId, m);
        if (res) socket.emit('result', res);
        const before = live.shardCount(r);
        r.members.delete(userId);
        all = live.shardCount(r) !== before;
      }
      socket.leave(`room:${roomId}`);
      broadcast(roomId, all ? null : m?.shard);
      roomId = null;
    };

    socket.on('join', safe(async (id) => {
      await leave();
      const [[room]] = await db.query('SELECT room_id, capacity, visibility, room_type, owner_user_id, room_code FROM room_table WHERE room_id = ?', [Number(id)]);
      if (!room || !(await canJoin(room, userId))) return socket.emit('error_msg', 'その部屋には入れません');
      roomId = room.room_id;
      const r = live.room(roomId, room.capacity);
      r.anonymous = room.room_type === 'anonymous';
      r.code = room.room_code; // ルームID（部屋の上に出す）
      // 同じ人が別のタブで入っていたら、前のタブを追い出す
      const old = r.members.get(userId);
      if (old) {
        const res = await stand(roomId, old);
        const oldSock = io.sockets.sockets.get(old.socketId);
        if (oldSock) { if (res) oldSock.emit('result', res); oldSock.emit('kicked'); oldSock.leave(`room:${roomId}`); }
      }
      // プロフィールを変えていたら反映する。地域の部屋では、本人が許していれば名前のあとに市町村を出す
      const [[fresh]] = await db.query(
        `SELECT u.nickname, u.share_timeline, u.show_town, a.area_name FROM user_table u LEFT JOIN area_table a USING (area_code)
          WHERE u.user_id = ?`, [userId]);
      if (fresh) Object.assign(u, fresh);
      const label = room.room_type === 'area' && u.show_town && u.area_name ? `${u.nickname}（${u.area_name}）` : u.nickname;
      const me0 = { userId, nickname: label, avatar: await avatarLib.load(userId), socketId: socket.id, seat: null,
        sessionId: null, visibleMs: 0, visibleSince: null, blocks: await loadBlocks(userId), chatTimes: [], stampAt: new Map() };
      // 人が多い部屋では号室に分ける。友だちがいれば、なるべく同じ号室に入れる
      const prefer = [];
      if (old) prefer.push(old.shard);
      if (r.members.size >= live.SHARD_MAX - 1) {
        const fids = new Set(await friends.friendIds(userId));
        for (const o of r.members.values()) if (fids.has(o.userId) && !me0.blocks.has(o.userId) && !o.blocks.has(userId)) prefer.push(o.shard);
      }
      me0.shard = live.pickShard(r, userId, prefer);
      if (old && old.shard !== me0.shard) broadcast(roomId, old.shard);
      const shardsBefore = live.shardCount(r);
      r.members.set(userId, me0);
      // 最近1時間のチャット（ブロックの相手のものはのぞく）
      const [log] = await db.query(
        `SELECT c.user_id AS userId, u.nickname, c.body, c.sent_at AS at FROM chat_message_table c JOIN user_table u USING (user_id)
          WHERE c.room_id = ? AND c.sent_at >= NOW() - INTERVAL 1 HOUR ORDER BY c.message_id DESC LIMIT 20`, [roomId]);
      socket.emit('chat_log', log.reverse().filter((c) => !me0.blocks.has(c.userId))
        .map((c) => ({ ...c, nickname: r.anonymous && c.userId !== userId ? '名無しさん' : c.nickname })));
      await db.query('INSERT IGNORE INTO room_member_table (room_id, user_id, joined_at) VALUES (?, ?, NOW())', [roomId, userId]);
      socket.join(`room:${roomId}`);
      // 号室の数が変わったら、ほかの号室の人にも知らせる（「2号室」の表示のため）
      broadcast(roomId, live.shardCount(r) === shardsBefore ? me0.shard : null);
    }));

    socket.on('sit', safe(async (seatNo) => {
      const m = me();
      const r = live.rooms.get(roomId);
      seatNo = Number(seatNo);
      if (!m || !Number.isInteger(seatNo) || seatNo < 0 || seatNo >= r.capacity) return;
      if (m.seat != null) return socket.emit('error_msg', 'もう座っています');
      if ([...r.members.values()].some((o) => o.shard === m.shard && o.seat === seatNo)) return socket.emit('error_msg', 'その席は使われています');
      m.pos = null;
      m.seat = seatNo; // 先に席を取ってから DB に書く（2人同時に押しても1人だけになる）
      m.seatedAt = Date.now(); m.visibleMs = 0; m.visibleSince = Date.now();
      const [ins] = await db.query(
        `INSERT INTO study_session_table (user_id, room_id, seat_no, started_at, is_shared) VALUES (?, ?, ?, NOW(), ?)`,
        [userId, roomId, seatNo, u.share_timeline ? 1 : 0]);
      m.sessionId = ins.insertId; m.subject = null; m.memo = null;
      socket.emit('sat', { seat: seatNo });
      broadcast(roomId, m.shard);
      if (!m.surveySkipped) { const q = await pickQuestion(db, userId); if (q) { m.surveyQ = q.questionNo; socket.emit('survey', q); } }
    }));

    // なにを勉強する？（教科・内容）。座っている間の記録につける。教科と内容は市町への集計には使わない
    socket.on('subject', safe(async (body, cb) => {
      if (typeof cb !== 'function') cb = () => {};
      const m = me();
      if (!m || !m.sessionId) return cb({ error: '席に座ってからえらんでね' });
      const v = await setSubject(userId, m.sessionId, body);
      if (!v) return cb({ error: '教科がちがいます' });
      m.subject = v.subject; m.memo = v.memo;
      cb(v);
    }));

    // 床をタップしたところへ歩く（立っているときだけ）。位置はマス目 [x, y]。部屋のみんなに同じ位置で見える
    socket.on('move', safe(async (pos) => {
      const m = me();
      if (!m || m.seat != null || !pos) return;
      const x = Number(pos.x), y = Number(pos.y);
      if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= ROOM_W || y >= ROOM_H) return;
      const now = Date.now();
      if (m.movedAt && now - m.movedAt < 250) return; // 連打しすぎない
      m.movedAt = now; m.pos = [x, y];
      // 歩いたときは、部屋の全員分ではなく「歩いた人の位置」だけを同じ号室の人に送る（大人数対策）
      for (const v of live.rooms.get(roomId).members.values()) if (sees(v, m)) io.to(v.socketId).emit('moved', { roomId, userId, pos: m.pos });
    }));

    socket.on('stand', safe(async () => {
      const m = me();
      if (!m) return;
      const res = await stand(roomId, m);
      if (res) socket.emit('result', res);
      broadcast(roomId, m.shard);
    }));

    // 画面を閉じた・別のアプリに行ったら時間を止める（Page Visibility API）
    socket.on('visibility', (visible) => {
      const m = me();
      if (!m || m.seat == null) return;
      if (visible && !m.visibleSince) m.visibleSince = Date.now();
      if (!visible && m.visibleSince) { m.visibleMs += Date.now() - m.visibleSince; m.visibleSince = null; }
      broadcast(roomId, m.shard);
    });

    // チャット（連絡先・NGワードは ＊＊＊ にしてから保存・送信）
    socket.on('chat', safe(async (text) => {
      const m = me();
      if (!m) return;
      text = String(text || '').slice(0, CHAT_MAX).trim();
      if (!text) return;
      const now = Date.now();
      m.chatTimes = m.chatTimes.filter((t) => now - t < 60000);
      if (m.chatTimes.length && now - m.chatTimes[m.chatTimes.length - 1] < CHAT_GAP_MS) return socket.emit('error_msg', '少し待ってから送ってね');
      if (m.chatTimes.length >= CHAT_PER_MIN) return socket.emit('error_msg', '送りすぎです。1分ほど待ってね');
      m.chatTimes.push(now);
      const body = mask(text);
      await db.query('INSERT INTO chat_message_table (room_id, user_id, body, sent_at) VALUES (?, ?, ?, NOW())', [roomId, userId, body]);
      const r = live.rooms.get(roomId);
      sendVisible(roomId, m, 'chat', (viewer) => ({ userId, nickname: shownName(m, viewer.userId, r.anonymous), body, at: new Date() }));
    }));

    // がんばれスタンプ
    socket.on('stamp', safe(async ({ to, type } = {}) => {
      const m = me();
      const r = live.rooms.get(roomId);
      const target = r?.members.get(Number(to));
      type = Number(type);
      if (!m || !target || target === m || !STAMP_TYPES[type] || !sees(m, target)) return;
      const last = m.stampAt.get(target.userId) || 0;
      if (Date.now() - last < STAMP_GAP_MS) return socket.emit('error_msg', '同じ人へのスタンプは30秒に1回までです');
      m.stampAt.set(target.userId, Date.now());
      // お試し用のボットあて: DB には残さず、きらきらだけ見せて、ボットが少しあとで返す
      if (target.bot) {
        emitStamp(r, m, target, type, false);
        return bots.stampBack(roomId, target, m, (b, to, t) => emitStamp(r, b, to, t, false));
      }
      await db.query('INSERT INTO stamp_table (from_user_id, to_user_id, room_id, stamp_type, sent_at) VALUES (?, ?, ?, ?, NOW())',
        [userId, target.userId, roomId, type]);
      const [[tn]] = await db.query('SELECT notify_cheer FROM user_table WHERE user_id = ?', [target.userId]);
      const cheerOn = !!tn?.notify_cheer;
      emitStamp(r, m, target, type, !cheerOn); // 受けた人が「がんばれが届いたとき」をオフにしていたら、お知らせ（トースト）を出さない
    }));
    // 送った人・受けた人の両方が見える人にだけ、きらきらを見せる
    function emitStamp(r, from, target, type, quietForTarget) {
      for (const v of r.members.values()) {
        if (v.bot || !sees(v, from) || !sees(v, target)) continue;
        io.to(v.socketId).emit('stamp', { from: from.userId, to: target.userId, type, label: STAMP_TYPES[type], fromName: shownName(from, v.userId, r.anonymous),
          quiet: v === target && quietForTarget });
      }
    }

    // ブロック（相手には知らせない）
    async function doBlock(targetId) {
      targetId = Number(targetId);
      if (!targetId || targetId === userId) return;
      if (targetId < 0) return; // お試し用のボット（DB にいない）
      const [[exists]] = await db.query('SELECT block_id FROM block_table WHERE blocker_user_id = ? AND blocked_user_id = ?', [userId, targetId]);
      if (!exists) await db.query('INSERT INTO block_table (blocker_user_id, blocked_user_id) VALUES (?, ?)', [userId, targetId]);
      await friends.endBetween(userId, targetId); // ブロックしたら友だち・申請もなくなる
      const r = live.rooms.get(roomId);
      const m = me();
      if (m) m.blocks.add(targetId);
      const t = r?.members.get(targetId);
      if (t) t.blocks.add(userId);
      if (roomId != null) broadcast(roomId);
    }
    socket.on('block', safe(async (targetId) => { await doBlock(targetId); socket.emit('done_msg', 'ブロックしました。おたがいに見えなくなります'); }));

    // 通報（相手には知らせない）
    socket.on('report', safe(async ({ to, reason, detail, alsoBlock } = {}) => {
      to = Number(to); reason = Number(reason);
      if (!to || to === userId || !REPORT_REASONS.includes(reason)) return socket.emit('error_msg', '理由をえらんでください');
      if (to < 0) return socket.emit('done_msg', '通報しました。運営が確認します'); // お試し用のボット（DB にいない）
      // 同じ人を同じ日に何回通報しても、数えるのは1件だけ（画面には「通報しました」と出す）
      const [[dup]] = await db.query(
        'SELECT 1 AS x FROM report_table WHERE reporter_user_id = ? AND target_user_id = ? AND created_at >= CURDATE() LIMIT 1', [userId, to]);
      if (!dup) {
        await db.query(
          `INSERT INTO report_table (reporter_user_id, target_user_id, room_id, reason, detail, also_blocked, status)
           VALUES (?, ?, ?, ?, ?, ?, 1)`, [userId, to, roomId, reason, String(detail || '').slice(0, 100) || null, alsoBlock ? 1 : 0]);
      }
      if (alsoBlock) await doBlock(to);
      socket.emit('done_msg', '通報しました。運営が確認します');
    }));

    // ワンタップ調査の答え（1日1問。答えたらチケット+1）
    socket.on('survey_answer', safe(async ({ questionNo, answerNo } = {}) => {
      questionNo = Number(questionNo); answerNo = Number(answerNo);
      const q = QUESTIONS[questionNo];
      if (!q || !isActive(questionNo) || me()?.surveyQ !== questionNo || !Number.isInteger(answerNo) || answerNo < 1 || answerNo > q.options.length) return;
      const [[today]] = await db.query(
        'SELECT COUNT(*) AS n FROM survey_answer_table WHERE user_id = ? AND answered_at >= CURDATE()', [userId]);
      if (today.n > 0) return socket.emit('error_msg', '今日の質問はもう答えています');
      const [[user]] = await db.query('SELECT area_code FROM user_table WHERE user_id = ?', [userId]);
      await db.query(
        `INSERT INTO survey_answer_table (user_id, area_code, question_no, answer_no, session_id, answered_at) VALUES (?, ?, ?, ?, ?, NOW())`,
        [userId, user.area_code, questionNo, answerNo, me()?.sessionId || null]);
      await db.query(
        `INSERT INTO wallet_table (user_id, ticket_count) VALUES (?, 1) ON DUPLICATE KEY UPDATE ticket_count = ticket_count + 1`, [userId]);
      socket.emit('done_msg', '回答ありがとう！チケット+1');
      // 幸せ度がとても低いときは、本人の画面に相談先だけを出す（記録や通知はしない）
      if (questionNo === LOW_HAPPY.questionNo && answerNo <= LOW_HAPPY.maxAnswerNo) socket.emit('survey_help', HELP_TEXT);
    }));
    socket.on('survey_skip', () => { const m = me(); if (m) m.surveySkipped = true; }); // 今回の入室中はもう聞かない

    // 部屋で人をタップしたときの友だち申請。同じ部屋にいて、全国（名前を出さない）の部屋ではないときだけ
    const roomPeer = (targetId) => {
      const r = live.rooms.get(roomId);
      const t = r?.members.get(Number(targetId));
      const m = me();
      if (!r || r.anonymous || !t || t.bot || !m || t === m || blocked(m, t)) return null;
      return t;
    };
    socket.on('friend_status', safe(async (targetId, cb) => {
      if (typeof cb !== 'function') return;
      const t = roomPeer(targetId);
      cb(t ? (await friends.relation(userId, t.userId)).status : 'unavailable');
    }));
    socket.on('friend_request', safe(async (targetId, cb) => {
      if (typeof cb !== 'function') cb = () => {};
      const t = roomPeer(targetId);
      if (!t) return cb({ error: 'この部屋では友だち申請できません' });
      const res = await friends.request(userId, t.userId, u.nickname);
      cb(res.error ? { error: res.error } : { status: res.status });
    }));

    // クイズ対戦（自習室のメニュー・人をタップ → CPU か同じ部屋の人と早おしクイズ）
    quiz.attach(socket, { userId, roomId: () => roomId, nickname: () => u.nickname });

    socket.on('leave', safe(leave));
    socket.data.leave = leave; // 退会のとき（routes/settings.js）、先に立ち上がらせて記録を閉じる
    socket.on('disconnect', safe(leave));
  });
};
