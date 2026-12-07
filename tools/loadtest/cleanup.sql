-- 負荷テストのボット（ユーザー名が ltbot_ ではじまる人）と、その人たちが作ったデータを消す
-- TiDB Cloud の SQL Editor で、studynest を選んでから全部まとめて実行する
-- ※ 先に「確かめる」の SELECT を実行して、ボットだけが数えられていることを見てから消す

-- 確かめる（ボットの人数と、ふつうの人がまざっていないか）
SELECT COUNT(*) AS bots FROM user_table WHERE username LIKE 'ltbot\_%';

-- ここから消す
CREATE TEMPORARY TABLE lt_users AS SELECT user_id FROM user_table WHERE username LIKE 'ltbot\_%';
CREATE TEMPORARY TABLE lt_rooms AS SELECT room_id FROM room_table WHERE owner_user_id IN (SELECT user_id FROM lt_users);
CREATE TEMPORARY TABLE lt_sess AS SELECT session_id FROM study_session_table WHERE user_id IN (SELECT user_id FROM lt_users);

DELETE FROM cheer_table          WHERE from_user_id IN (SELECT user_id FROM lt_users) OR session_id IN (SELECT session_id FROM lt_sess);
DELETE FROM stamp_table          WHERE from_user_id IN (SELECT user_id FROM lt_users) OR to_user_id IN (SELECT user_id FROM lt_users);
DELETE FROM chat_message_table   WHERE user_id IN (SELECT user_id FROM lt_users) OR room_id IN (SELECT room_id FROM lt_rooms);
DELETE FROM report_table         WHERE reporter_user_id IN (SELECT user_id FROM lt_users) OR target_user_id IN (SELECT user_id FROM lt_users);
DELETE FROM block_table          WHERE blocker_user_id IN (SELECT user_id FROM lt_users) OR blocked_user_id IN (SELECT user_id FROM lt_users);
DELETE FROM friend_table         WHERE from_user_id IN (SELECT user_id FROM lt_users) OR to_user_id IN (SELECT user_id FROM lt_users);
DELETE FROM study_session_table  WHERE user_id IN (SELECT user_id FROM lt_users);
DELETE FROM room_member_table    WHERE user_id IN (SELECT user_id FROM lt_users) OR room_id IN (SELECT room_id FROM lt_rooms);
DELETE FROM room_table           WHERE room_id IN (SELECT room_id FROM lt_rooms);
DELETE FROM survey_answer_table  WHERE user_id IN (SELECT user_id FROM lt_users);
DELETE FROM user_goal_table      WHERE user_id IN (SELECT user_id FROM lt_users);
DELETE FROM user_skin_table      WHERE user_id IN (SELECT user_id FROM lt_users);
DELETE FROM wallet_table         WHERE user_id IN (SELECT user_id FROM lt_users);
DELETE FROM gacha_log_table      WHERE user_id IN (SELECT user_id FROM lt_users);
DELETE FROM purchase_table       WHERE user_id IN (SELECT user_id FROM lt_users);
DELETE FROM notice_read_table    WHERE user_id IN (SELECT user_id FROM lt_users);
DELETE FROM puzzle_member_table  WHERE user_id IN (SELECT user_id FROM lt_users);
DELETE FROM avatar_table         WHERE user_id IN (SELECT user_id FROM lt_users);
DELETE FROM user_table           WHERE user_id IN (SELECT user_id FROM lt_users);

-- 確かめる（0 になっていれば OK）
SELECT COUNT(*) AS bots_left FROM user_table WHERE username LIKE 'ltbot\_%';
-- 市や町に返す集計（area_stat_table）は1時間ごとに作りなおされるので、そのままで直ります
