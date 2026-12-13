-- このファイルは tools/make_schema.py が DB設計書 から自動で作ります。直接編集しないでください。
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

DROP TABLE IF EXISTS `user_table`;
CREATE TABLE `user_table` (
  `user_id` INT NOT NULL AUTO_INCREMENT COMMENT 'ユーザーID：自動採番',
  `login_id` VARCHAR(50) NOT NULL UNIQUE COMMENT 'ログインID：重複不可。ログインにだけ使い、ほかの人には見せない',
  `password_hash` VARCHAR(255) NOT NULL COMMENT 'パスワード：bcrypt でハッシュ化して保存する',
  `email` VARCHAR(254) COMMENT 'メールアドレス：【追加】任意。保護者のアドレスでもよい。ログインIDを忘れた・パスワードの再発行・お問い合わせの返事のメールを送る先。ほかの人には見せない。兄弟で同じアドレスもOK（重複可）。退会で NULL',
  `username` VARCHAR(15) NOT NULL UNIQUE COMMENT 'ユーザー名：【追加】友だち申請に使う公開ID。半角英数字と_で4〜15文字、重複不可',
  `nickname` VARCHAR(8) NOT NULL COMMENT 'なまえ：部屋で頭の上に出る名前。本名は登録しない',
  `grade` TINYINT COMMENT '学年：【変更】高1〜3=1〜3 中学生(学年なし)=4 その他=9、中1〜3=11〜13 大学1〜4=21〜24 大学院=25 専門1〜3=31〜33 浪人生=41（public/js/grades.js）。市町への集計は高1〜3だけ',
  `area_code` VARCHAR(11) NOT NULL COMMENT '地区コード：area_table.area_code を参照。住所そのものは持たない',
  `show_town` BOOLEAN NOT NULL DEFAULT TRUE COMMENT '市町村を表示：【追加】地域の部屋で名前のあとに市町村を出すか。初期値 TRUE',
  `bio` VARCHAR(30) COMMENT 'ひとこと：【追加】連絡先・NGワードは保存前にチェック',
  `share_timeline` BOOLEAN NOT NULL DEFAULT TRUE COMMENT 'タイムライン公開：【追加】自分の記録を友だち・同じ目標の人に出すか。初期値 TRUE',
  `icon_type` TINYINT NOT NULL DEFAULT 0 COMMENT 'アイコン：【追加】プロフィールの丸アイコン。0=キャラの顔 1=なし 2=写真（user_icon_table）。写真は全員に見える。初期値 0',
  `parent_consent` BOOLEAN NOT NULL COMMENT '保護者同意：保護者の同意を得たか',
  `failed_login_count` TINYINT NOT NULL DEFAULT 0 COMMENT 'ログイン失敗回数：【追加】続けてまちがえた回数。成功で0に戻す。初期値 0',
  `locked_until` DATETIME COMMENT 'ロック解除日時：【追加】5回まちがえたら今から15分後を入れ、それまでログインさせない',
  `must_change_password` BOOLEAN NOT NULL DEFAULT FALSE COMMENT 'パスワード変更が必要：【追加】運営が仮パスワードを出したら TRUE。次にログインしたとき新しいパスワードを決めてもらい、変えたら FALSE。初期値 FALSE',
  `terms_version` VARCHAR(10) NOT NULL COMMENT '同意した規約の版：【追加】例 2026-11。規約を変えたら再同意してもらう',
  `terms_agreed_at` DATETIME NOT NULL COMMENT '規約同意日時：【追加】利用規約・プライバシーポリシーに同意した日時',
  `notify_friend` BOOLEAN NOT NULL DEFAULT TRUE COMMENT '友だち申請の通知：【追加】設定画面のお知らせ。初期値 TRUE',
  `notify_cheer` BOOLEAN NOT NULL DEFAULT TRUE COMMENT 'がんばれの通知：【追加】初期値 TRUE',
  `notify_event` BOOLEAN NOT NULL DEFAULT TRUE COMMENT '勉強タイムの通知：【追加】21時のみんなで勉強タイム。初期値 TRUE',
  `is_deleted` BOOLEAN NOT NULL DEFAULT FALSE COMMENT '退会フラグ：初期値 FALSE。TRUE のあとはログイン不可',
  `deleted_at` DATETIME COMMENT '退会日時：【追加】退会した日時',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '登録日時',
  `updated_at` DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP COMMENT '更新日時',
  `notify_comeback` BOOLEAN NOT NULL DEFAULT TRUE COMMENT 'もどってきての通知：友だちから「もどってきて」が届いたとき、この端末に通知（Web Push）を出すか。初期値 TRUE',
  `suspended_until` DATETIME COMMENT '利用停止の期限：【追加】運営が利用を止めたとき、その期限。この時刻まではログイン・部屋に入るのができない。無期限は 9999-12-31。止めていなければ NULL',
  `suspend_reason` VARCHAR(100) COMMENT '利用停止の理由：【追加】本人に見せる理由（例: 通報が続いたため）。運営のメモは staff_audit_table に残す',
  PRIMARY KEY (`user_id`),
  INDEX `idx_login_id` (`login_id`),
  INDEX `idx_email` (`email`),
  INDEX `idx_username` (`username`),
  INDEX `idx_area_code` (`area_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='ユーザー登録テーブル';

DROP TABLE IF EXISTS `avatar_table`;
CREATE TABLE `avatar_table` (
  `avatar_id` INT NOT NULL AUTO_INCREMENT COMMENT 'アバターID：自動採番',
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照。1人1件',
  `hair_style` VARCHAR(16) NOT NULL COMMENT '髪型：【変更】bob/short/spiky/pony/twin/long/wing/bun/braid/side/mash/center/dread',
  `hair_color` CHAR(7) NOT NULL COMMENT '髪の色：【変更】色コード(#RRGGBB)。8色から選ぶ',
  `eye_shape` VARCHAR(16) NOT NULL COMMENT '目：【変更】anime/a_tsuri/a_tare/a_jito/a_kire/itome/bean/dot/tare/smile',
  `eye_color` CHAR(7) NOT NULL COMMENT '目の色：【追加】色コード。7色から選ぶ',
  `mouth` VARCHAR(16) NOT NULL COMMENT '口：【変更】open/grin/small/o/smile/wide/fang/tongue/flat/wavy',
  `skin_color` CHAR(7) NOT NULL COMMENT 'はだの色：【変更】色コード。3色から選ぶ',
  `top_style` VARCHAR(16) NOT NULL COMMENT '上の服：【追加】blazer/gakuran/sailor/hoodie/jersey',
  `top_color` CHAR(7) NOT NULL COMMENT '上の服の色：【追加】色コード。8色から選ぶ',
  `bottom_style` VARCHAR(16) NOT NULL COMMENT '下の服：【追加】plaid/skirt/pants',
  `bottom_color` CHAR(7) NOT NULL COMMENT '下の服の色：【追加】色コード。6色から選ぶ',
  `sock_color` CHAR(7) NOT NULL COMMENT 'くつした：【追加】色コード。4色から選ぶ',
  `accessory` VARCHAR(16) NOT NULL COMMENT 'こもの：【追加】none/pin/glasses/band/knit/phones',
  `updated_at` DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP COMMENT '更新日時',
  PRIMARY KEY (`avatar_id`),
  INDEX `idx_user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='アバターテーブル';

DROP TABLE IF EXISTS `goal_table`;
CREATE TABLE `goal_table` (
  `goal_id` INT NOT NULL AUTO_INCREMENT COMMENT '目標ID：自動採番',
  `goal_group` VARCHAR(20) NOT NULL COMMENT 'グループ：受験 / 試験勉強 / 資格・検定 / 就職・公務員 / 習慣・苦手克服',
  `goal_name` VARCHAR(30) NOT NULL COMMENT '目標名：例: 看護・医療系の受験、定期テスト、英検',
  `sort_order` SMALLINT NOT NULL COMMENT '表示順',
  `is_active` BOOLEAN NOT NULL COMMENT '公開フラグ：プロフィールの選択肢に出すか',
  PRIMARY KEY (`goal_id`),
  INDEX `idx_goal_group` (`goal_group`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='目標マスタテーブル';

DROP TABLE IF EXISTS `user_goal_table`;
CREATE TABLE `user_goal_table` (
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照',
  `goal_id` INT NOT NULL COMMENT '目標ID：goal_table.goal_id を参照。1人でいくつでも選べる(複合主キー)',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '登録日時',
  PRIMARY KEY (`user_id`, `goal_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='ユーザー目標テーブル';

DROP TABLE IF EXISTS `friend_table`;
CREATE TABLE `friend_table` (
  `request_id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '申請ID：自動採番',
  `from_user_id` INT NOT NULL COMMENT '申請した人：user_table.user_id を参照',
  `to_user_id` INT NOT NULL COMMENT '申請された人：user_table.user_id を参照。ユーザー名の完全一致で探す',
  `status` TINYINT NOT NULL COMMENT '状態：1=申請中 2=友だち 3=削除・解除',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '申請日時',
  `responded_at` DATETIME COMMENT '承認日時：承認・削除した日時',
  PRIMARY KEY (`request_id`),
  INDEX `idx_from_user_id` (`from_user_id`),
  INDEX `idx_to_user_id` (`to_user_id`),
  INDEX `idx_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='友だちテーブル';

DROP TABLE IF EXISTS `room_table`;
CREATE TABLE `room_table` (
  `room_id` INT NOT NULL AUTO_INCREMENT COMMENT '部屋ID：自動採番',
  `room_name` VARCHAR(16) NOT NULL COMMENT '部屋名：ユーザーが作る部屋は NGワード・連絡先をチェック',
  `room_type` VARCHAR(10) NOT NULL COMMENT '部屋の種類：area(地域の部屋) / anonymous(全国) / friend(なかよし) / user(ユーザーが作った部屋)',
  `category` VARCHAR(20) COMMENT 'カテゴリ：【追加】地域 / 受験 / テスト前 / 資格 / 進路 / 生活 / クラス・部活',
  `visibility` VARCHAR(10) NOT NULL COMMENT '公開範囲：【追加】public(みんな) / friends(友だちだけ) / code(ルームコードを知っている人だけ)',
  `room_code` CHAR(6) UNIQUE COMMENT 'ルームコード：【変更】公開範囲が code のとき。英大文字と数字6桁、重複不可',
  `description` VARCHAR(40) COMMENT '説明：【追加】一覧に出す一言',
  `area_code` VARCHAR(11) COMMENT '地区コード：地域の部屋のときだけ入れる',
  `capacity` TINYINT NOT NULL COMMENT '定員：座席数',
  `owner_user_id` INT COMMENT '作成者ID：ユーザーが作った部屋の作成者',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '作成日時',
  `theme` VARCHAR(20) COMMENT '内装：【追加】部屋の見た目。classic / aizu / washitsu / library / cafe / attic / school / train / rooftop / spring。空なら classic',
  `floor_style` VARCHAR(20) COMMENT '床：【追加】床の柄。planks / parquet / stone / hex / checker / carpet / rug / concrete / grass。空なら内装のまま',
  PRIMARY KEY (`room_id`),
  INDEX `idx_room_type` (`room_type`),
  INDEX `idx_category` (`category`),
  INDEX `idx_visibility` (`visibility`),
  INDEX `idx_room_code` (`room_code`),
  INDEX `idx_area_code` (`area_code`),
  INDEX `idx_owner_user_id` (`owner_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='自習室テーブル';

DROP TABLE IF EXISTS `room_member_table`;
CREATE TABLE `room_member_table` (
  `room_id` INT NOT NULL COMMENT '部屋ID：room_table.room_id を参照',
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照(複合主キー)',
  `joined_at` DATETIME NOT NULL COMMENT '参加日時：「参加中の部屋」に出す。初めて入ったときに登録',
  PRIMARY KEY (`room_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='参加中の部屋テーブル';

DROP TABLE IF EXISTS `study_session_table`;
CREATE TABLE `study_session_table` (
  `session_id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '記録ID：自動採番',
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照',
  `room_id` INT COMMENT '部屋ID：オンラインの部屋で勉強したとき',
  `seat_no` TINYINT COMMENT '座席番号：座った席(部屋の中の番号)',
  `started_at` DATETIME NOT NULL COMMENT '開始日時：席に座った時刻',
  `ended_at` DATETIME COMMENT '終了日時：勉強中は NULL',
  `study_minutes` SMALLINT COMMENT '勉強時間(分)：座っていて、画面を開いていた時間だけを数える。1日の上限あり',
  `subject` VARCHAR(20) COMMENT '教科：【変更】えらんだ教科(国語・数学・英語・理科・社会・情報・小論文・面接・資格・検定・その他)。本人の記録とタイムラインにだけ出す。市町への集計には使わない',
  `memo` VARCHAR(100) COMMENT '勉強の内容：【追加】「二次関数」など、なにを勉強したか(100文字まで・任意。タイムラインに出る)。連絡先・NGワードは＊＊＊にして保存',
  `is_shared` BOOLEAN NOT NULL COMMENT 'タイムライン公開：【追加】記録した時点の user_table.share_timeline をコピー',
  `tickets_earned` TINYINT COMMENT '獲得チケット数：30分ごとに1枚',
  PRIMARY KEY (`session_id`),
  INDEX `idx_user_id` (`user_id`),
  INDEX `idx_room_id` (`room_id`),
  INDEX `idx_started_at` (`started_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='勉強記録テーブル';

DROP TABLE IF EXISTS `cheer_table`;
CREATE TABLE `cheer_table` (
  `cheer_id` BIGINT NOT NULL AUTO_INCREMENT COMMENT 'がんばれID：自動採番',
  `from_user_id` INT NOT NULL COMMENT '送った人：user_table.user_id を参照',
  `session_id` BIGINT NOT NULL COMMENT '勉強記録ID：study_session_table.session_id を参照。同じ記録には1人1回(取り消しで削除)',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '送信日時',
  PRIMARY KEY (`cheer_id`),
  INDEX `idx_from_user_id` (`from_user_id`),
  INDEX `idx_session_id` (`session_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='タイムラインがんばれテーブル';

DROP TABLE IF EXISTS `stamp_table`;
CREATE TABLE `stamp_table` (
  `stamp_id` BIGINT NOT NULL AUTO_INCREMENT COMMENT 'スタンプID：自動採番',
  `from_user_id` INT NOT NULL COMMENT '送信者ID：user_table.user_id を参照',
  `to_user_id` INT NOT NULL COMMENT '受信者ID：user_table.user_id を参照',
  `room_id` INT NOT NULL COMMENT '部屋ID：送った部屋。0 = 部屋の外（友だちの画面）から送った「もどってきて」',
  `stamp_type` TINYINT NOT NULL COMMENT 'スタンプの種類：1=がんばれ 2=おつかれ 3=いっしょにがんばろう 4=もどってきて（友だちが画面を閉じているときだけ送れる）',
  `sent_at` DATETIME NOT NULL COMMENT '送信日時',
  PRIMARY KEY (`stamp_id`),
  INDEX `idx_from_user_id` (`from_user_id`),
  INDEX `idx_to_user_id` (`to_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='スタンプテーブル';

DROP TABLE IF EXISTS `chat_message_table`;
CREATE TABLE `chat_message_table` (
  `message_id` BIGINT NOT NULL AUTO_INCREMENT COMMENT 'メッセージID：自動採番',
  `room_id` INT NOT NULL COMMENT '部屋ID：room_table.room_id を参照',
  `user_id` INT NOT NULL COMMENT '送信者ID：user_table.user_id を参照',
  `body` VARCHAR(40) NOT NULL COMMENT '本文：電話番号・SNSのID・NGワードは ＊＊＊ に置きかえてから保存',
  `sent_at` DATETIME NOT NULL COMMENT '送信日時：通報の確認のため一定期間だけ残す',
  PRIMARY KEY (`message_id`),
  INDEX `idx_room_id` (`room_id`),
  INDEX `idx_user_id` (`user_id`),
  INDEX `idx_sent_at` (`sent_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='チャットテーブル';

DROP TABLE IF EXISTS `block_table`;
CREATE TABLE `block_table` (
  `block_id` INT NOT NULL AUTO_INCREMENT COMMENT 'ブロックID：自動採番',
  `blocker_user_id` INT NOT NULL COMMENT 'ブロックした人：user_table.user_id を参照',
  `blocked_user_id` INT NOT NULL COMMENT 'ブロックされた人：スタンプや同じ部屋での表示を止める',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '登録日時',
  PRIMARY KEY (`block_id`),
  INDEX `idx_blocker_user_id` (`blocker_user_id`),
  INDEX `idx_blocked_user_id` (`blocked_user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='ブロックテーブル';

DROP TABLE IF EXISTS `report_table`;
CREATE TABLE `report_table` (
  `report_id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '通報ID：自動採番',
  `reporter_user_id` INT NOT NULL COMMENT '通報した人：user_table.user_id を参照。相手には知らせない',
  `target_user_id` INT NOT NULL COMMENT '通報された人：user_table.user_id を参照',
  `room_id` INT COMMENT '部屋ID：起きた部屋（写真アイコンの通報は空）',
  `reason` TINYINT NOT NULL COMMENT '理由：【変更】1=悪口・いやがらせ 2=連絡先・SNS 3=会おうと言われた 4=名前・アバター 5=なりすまし 6=写真アイコン 9=その他',
  `detail` VARCHAR(100) COMMENT 'くわしく：【追加】書かなくてもよい',
  `also_blocked` BOOLEAN NOT NULL COMMENT 'ブロックもした：【追加】TRUE なら同時に block_table にも登録した',
  `status` TINYINT NOT NULL COMMENT '対応状況：1=未対応 2=対応中 3=対応済み',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '通報日時',
  `handled_at` DATETIME COMMENT '対応日時',
  PRIMARY KEY (`report_id`),
  INDEX `idx_reporter_user_id` (`reporter_user_id`),
  INDEX `idx_target_user_id` (`target_user_id`),
  INDEX `idx_status` (`status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='通報テーブル';

DROP TABLE IF EXISTS `skin_table`;
CREATE TABLE `skin_table` (
  `skin_id` INT NOT NULL AUTO_INCREMENT COMMENT 'きせかえID：自動採番',
  `skin_name` VARCHAR(50) NOT NULL COMMENT 'きせかえ名：例: 図書館の魔法使い',
  `category` VARCHAR(20) NOT NULL COMMENT '種類：服 / 帽子 / アクセサリー',
  `rarity` TINYINT NOT NULL COMMENT 'レア度：【変更】1=N 2=R 3=SR 4=SSR',
  `is_study_limited` BOOLEAN NOT NULL COMMENT '勉強限定：【追加】TRUE ならチケットで引いたときだけ出る',
  `image_path` VARCHAR(255) NOT NULL COMMENT '画像パス',
  `is_active` BOOLEAN NOT NULL COMMENT '公開フラグ：ガチャのラインナップに出すか',
  PRIMARY KEY (`skin_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='きせかえマスタテーブル';

DROP TABLE IF EXISTS `user_skin_table`;
CREATE TABLE `user_skin_table` (
  `user_skin_id` INT NOT NULL AUTO_INCREMENT COMMENT '所持ID：自動採番',
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照',
  `skin_id` INT NOT NULL COMMENT 'きせかえID：skin_table.skin_id を参照',
  `is_equipped` BOOLEAN NOT NULL COMMENT '着用中フラグ：自習室のアバターに表示する',
  `obtained_at` DATETIME NOT NULL COMMENT '入手日時',
  PRIMARY KEY (`user_skin_id`),
  INDEX `idx_user_id` (`user_id`),
  INDEX `idx_skin_id` (`skin_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='所持きせかえテーブル';

DROP TABLE IF EXISTS `wallet_table`;
CREATE TABLE `wallet_table` (
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照。1人1件',
  `ticket_count` INT NOT NULL DEFAULT 0 COMMENT 'チケット数：勉強した時間でたまる。初期値 0',
  `gem_count` INT NOT NULL DEFAULT 0 COMMENT 'ジェム数：課金で買う。初期値 0',
  `updated_at` DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP COMMENT '更新日時：【変更】今月の課金額(monthly_spent)は削除。purchase_table のその月の合計で計算する',
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='ウォレットテーブル';

DROP TABLE IF EXISTS `purchase_table`;
CREATE TABLE `purchase_table` (
  `purchase_id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '購入ID：自動採番',
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照',
  `gem_amount` INT NOT NULL COMMENT '買ったジェム数：100 / 250 / 500（server/gems.js の PACKS）',
  `price_yen` INT NOT NULL COMMENT '金額(円)：月の上限（初期値500円、GEM_MONTHLY_LIMIT_YEN）は、この列のその月の合計で確認する',
  `store` VARCHAR(10) NOT NULL COMMENT 'ストア：web = Stripe（テストモードだけ） / demo = アプリの中のテスト用の支払い。apple / google は使っていない',
  `transaction_id` VARCHAR(100) NOT NULL UNIQUE COMMENT '取引ID：Stripe の Checkout Session ID（cs_test_…）か demo_購入ID。重複不可(同じ購入で2回ジェムをふやさない)',
  `status` TINYINT NOT NULL COMMENT '状態：0=手続き中 1=支払い済み 2=返金 3=取り消し',
  `purchased_at` DATETIME NOT NULL COMMENT '購入日時：手続きを始めた日時。支払い済みになったら、その日時にする。その月の合計を出すのに使う',
  PRIMARY KEY (`purchase_id`),
  INDEX `idx_user_id` (`user_id`),
  INDEX `idx_transaction_id` (`transaction_id`),
  INDEX `idx_purchased_at` (`purchased_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='ジェム購入テーブル';

DROP TABLE IF EXISTS `pickup_table`;
CREATE TABLE `pickup_table` (
  `pickup_id` INT NOT NULL AUTO_INCREMENT COMMENT 'ピックアップID：自動採番',
  `title` VARCHAR(30) NOT NULL COMMENT 'タイトル：例: 図書館の夜',
  `start_at` DATETIME NOT NULL COMMENT '開始日時：入れかえの時刻。予告は「開始まで」を表示',
  `end_at` DATETIME NOT NULL COMMENT '終了日時：いまの時刻が開始〜終了のものを抽選に使う',
  PRIMARY KEY (`pickup_id`),
  INDEX `idx_start_at` (`start_at`),
  INDEX `idx_end_at` (`end_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='ピックアップテーブル';

DROP TABLE IF EXISTS `pickup_item_table`;
CREATE TABLE `pickup_item_table` (
  `pickup_id` INT NOT NULL COMMENT 'ピックアップID：pickup_table.pickup_id を参照',
  `skin_id` INT NOT NULL COMMENT 'きせかえID：skin_table.skin_id を参照(複合主キー)',
  `item_type` TINYINT NOT NULL COMMENT '区分：1=目玉 2=当たり',
  `rate_multiplier` DECIMAL(3,1) NOT NULL COMMENT '出やすさ倍率：目玉 3.0 / 当たり 2.0',
  PRIMARY KEY (`pickup_id`, `skin_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='ピックアップ対象テーブル';

DROP TABLE IF EXISTS `gacha_log_table`;
CREATE TABLE `gacha_log_table` (
  `log_id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '履歴ID：自動採番',
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照',
  `pickup_id` INT COMMENT 'ピックアップID：引いたときに開催中だったもの',
  `pay_type` VARCHAR(6) NOT NULL COMMENT '支払い：ticket / gem',
  `skin_id` INT NOT NULL COMMENT '出たきせかえ：skin_table.skin_id を参照',
  `is_duplicate` BOOLEAN NOT NULL COMMENT 'ダブり：TRUE ならジェム20に変換',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '日時：確率どおりか確認するためにも使う',
  PRIMARY KEY (`log_id`),
  INDEX `idx_user_id` (`user_id`),
  INDEX `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='ガチャ履歴テーブル';

DROP TABLE IF EXISTS `survey_answer_table`;
CREATE TABLE `survey_answer_table` (
  `answer_id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '回答ID：自動採番',
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照(集計にだけ使い、公開しない)',
  `area_code` VARCHAR(11) NOT NULL COMMENT '地区コード：回答時点の area_table.area_code。地区ごとの集計に使う',
  `question_no` TINYINT NOT NULL COMMENT '質問番号：【変更】server/survey.js の番号。1=なぜ家で勉強(週1) 3=開いていたら行きたい場所 4=町が好きか 5=これからも暮らしたいか 6=卒業後の進路 7=何時まで開いていたら行くか 8=幸せ度0〜10(月1) 9=相談できる人。2=図書館まで何で何分 はもう聞かない。番号は使い回さない',
  `answer_no` TINYINT NOT NULL COMMENT '選んだ答え：選択肢の番号(自由入力はなし)',
  `session_id` BIGINT COMMENT '勉強記録ID：study_session_table を参照。座ったときに答えた記録',
  `answered_at` DATETIME NOT NULL COMMENT '回答日時：1日1問まで',
  PRIMARY KEY (`answer_id`),
  INDEX `idx_user_id` (`user_id`),
  INDEX `idx_area_code` (`area_code`),
  INDEX `idx_question_no` (`question_no`),
  INDEX `idx_answered_at` (`answered_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='調査回答テーブル';

DROP TABLE IF EXISTS `facility_table`;
CREATE TABLE `facility_table` (
  `facility_id` INT NOT NULL AUTO_INCREMENT COMMENT '施設ID：自動採番',
  `facility_name` VARCHAR(50) NOT NULL COMMENT '施設名：例: 會津稽古堂(会津図書館)',
  `facility_type` VARCHAR(20) NOT NULL COMMENT '種類：図書館 / 公民館 / 学習室',
  `address` VARCHAR(100) COMMENT '住所',
  `latitude` DECIMAL(9,6) NOT NULL COMMENT '緯度',
  `longitude` DECIMAL(9,6) NOT NULL COMMENT '経度',
  `open_time` TIME COMMENT '開館時刻',
  `close_time` TIME COMMENT '閉館時刻',
  `seat_count` SMALLINT COMMENT '自習席数',
  `city_code` CHAR(6) NOT NULL COMMENT '市町村コード：全国地方公共団体コード(例: 072028 会津若松市)',
  `source` VARCHAR(100) NOT NULL COMMENT '出典：例: DATA for CITIZEN 公共施設一覧、国土数値情報',
  `updated_at` DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP COMMENT '更新日時：オープンデータを取り込んだ日時',
  PRIMARY KEY (`facility_id`),
  INDEX `idx_city_code` (`city_code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='自習施設テーブル';

DROP TABLE IF EXISTS `area_table`;
CREATE TABLE `area_table` (
  `area_code` VARCHAR(11) NOT NULL COMMENT '地区コード：e-Stat の小地域コード',
  `area_name` VARCHAR(50) NOT NULL COMMENT '地区名：例: 会津坂下町○○',
  `city_code` CHAR(6) NOT NULL COMMENT '市町村コード：全国地方公共団体コード',
  `student_count` SMALLINT COMMENT '高校生の人数：e-Stat 国勢調査(15〜17歳人口)から集計。利用率の計算に使う',
  `latitude` DECIMAL(9,6) NOT NULL COMMENT '代表点の緯度：地区の中心',
  `longitude` DECIMAL(9,6) NOT NULL COMMENT '代表点の経度：地区の中心',
  `nearest_facility_id` INT COMMENT '最寄り施設ID：facility_table.facility_id を参照',
  `travel_minutes` SMALLINT COMMENT '片道の所要時間(分)：バスの GTFS と道路から計算。節約時間と課題の分析に使う',
  `is_target_area` BOOLEAN NOT NULL COMMENT '対象地区フラグ：片道30分以上なら TRUE(ターゲットの線。30分は仮)',
  `updated_at` DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP COMMENT '更新日時',
  PRIMARY KEY (`area_code`),
  INDEX `idx_city_code` (`city_code`),
  INDEX `idx_nearest_facility_id` (`nearest_facility_id`),
  INDEX `idx_is_target_area` (`is_target_area`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='地域マスタテーブル';

DROP TABLE IF EXISTS `area_stat_table`;
CREATE TABLE `area_stat_table` (
  `stat_id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '集計ID：自動採番',
  `area_code` VARCHAR(11) NOT NULL COMMENT '地区コード：area_table.area_code を参照',
  `stat_date` DATE NOT NULL COMMENT '集計日',
  `hour` TINYINT NOT NULL COMMENT '時間帯：0〜23',
  `user_count` SMALLINT NOT NULL COMMENT '人数：その時間帯に勉強した人数',
  `total_minutes` INT NOT NULL COMMENT '合計勉強時間(分)',
  `after_close_minutes` INT NOT NULL COMMENT '閉館後の勉強時間(分)：【変更】その地区の自習場所が閉まったあとに勉強した時間の合計(市町に返すデータ)',
  `answer_count` SMALLINT NOT NULL COMMENT '回答数：その日・その地区のワンタップ調査の回答数(理由ごとの内訳は survey_answer_table から集計)',
  `is_public` BOOLEAN NOT NULL COMMENT '公開フラグ：人数が5人未満なら FALSE(公開しない)',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '作成日時：1日1回、study_session_table から作る',
  PRIMARY KEY (`stat_id`),
  INDEX `idx_area_code` (`area_code`),
  INDEX `idx_stat_date` (`stat_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='地域集計テーブル';

DROP TABLE IF EXISTS `notice_table`;
CREATE TABLE `notice_table` (
  `notice_id` INT NOT NULL AUTO_INCREMENT COMMENT 'お知らせID：自動採番',
  `category` VARCHAR(10) NOT NULL COMMENT '種類：お知らせ / イベント / メンテナンス / アップデート',
  `title` VARCHAR(40) NOT NULL COMMENT 'タイトル：一覧とバナーに出す。40文字まで',
  `body` TEXT NOT NULL COMMENT '本文：くわしい画面に出す。1000文字まで。改行そのまま',
  `color` VARCHAR(10) NOT NULL COMMENT 'バナーの色：green / orange / red / blue / purple / pink',
  `link_to` VARCHAR(16) COMMENT 'ボタンの行き先：くわしい画面のボタンで開く画面。gacha / closet / friends / profile / log / settings。なしは NULL',
  `is_pinned` BOOLEAN NOT NULL DEFAULT FALSE COMMENT '上に固定：一覧のいちばん上に出す。初期値 FALSE',
  `is_important` BOOLEAN NOT NULL DEFAULT FALSE COMMENT '重要：まだ読んでいない人には、アプリを開いたときにポップアップで1回出す。初期値 FALSE',
  `start_at` DATETIME NOT NULL COMMENT '表示開始日時：この時刻から見える（予約配信）',
  `end_at` DATETIME COMMENT '表示終了日時：この時刻で見えなくなる。NULL は終わりなし',
  `created_by` INT NOT NULL COMMENT '書いた人：【変更】staff_table.staff_id を参照（管理画面の運営スタッフ）',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '作成日時',
  `updated_at` DATETIME NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP COMMENT '更新日時',
  PRIMARY KEY (`notice_id`),
  INDEX `idx_category` (`category`),
  INDEX `idx_start_at` (`start_at`),
  INDEX `idx_end_at` (`end_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='お知らせテーブル';

DROP TABLE IF EXISTS `notice_read_table`;
CREATE TABLE `notice_read_table` (
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照',
  `notice_id` INT NOT NULL COMMENT 'お知らせID：notice_table.notice_id を参照',
  `read_at` DATETIME NOT NULL COMMENT '読んだ日時：一覧で開いた・ポップアップを閉じた日時。この行がないお知らせが「未読」（赤い数字）',
  PRIMARY KEY (`user_id`, `notice_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='お知らせ既読テーブル';

DROP TABLE IF EXISTS `puzzle_table`;
CREATE TABLE `puzzle_table` (
  `puzzle_id` INT NOT NULL AUTO_INCREMENT COMMENT 'パズルID：自動採番',
  `owner_user_id` INT NOT NULL COMMENT 'はじめた人：user_table.user_id を参照。お題とピース数を決めた人',
  `topic` VARCHAR(20) NOT NULL COMMENT 'お題：はじめた人が入れたお題。20文字まで。連絡先・NGワードが入っていたら作れない。このお題から問題をつくる',
  `picture_key` VARCHAR(20) NOT NULL COMMENT '絵：どの絵か（public/js/puzzle-pics.js のキー）。ランダムに決める。完成するまで絵の名前は画面に出さない',
  `grid_cols` SMALLINT NOT NULL COMMENT 'よこのピース数：4 / 10 / 20 / 40',
  `grid_rows` SMALLINT NOT NULL COMMENT 'たてのピース数：4 / 10 / 15 / 25',
  `piece_count` SMALLINT NOT NULL COMMENT 'ピース数：16 / 100 / 300 / 1000。ピースの数＝正解する問題の数',
  `is_solo` BOOLEAN NOT NULL DEFAULT FALSE COMMENT 'ひとりで：TRUE=ひとりでパズル / FALSE=友だちとパズル。初期値 FALSE',
  `status` VARCHAR(10) NOT NULL COMMENT '状態：playing=とちゅう / done=完成 / expired=期限ぎれ',
  `question_source` VARCHAR(10) NOT NULL COMMENT '問題の出どころ：ai=AIが作った / sample=サンプル問題（APIキーがないとき・AIが失敗したとき）',
  `next_question_seq` INT NOT NULL DEFAULT 0 COMMENT '次に出す問題：次に出す puzzle_question_table.seq。出すたびに1ふやす。のこりが少なくなったらAIに追加でつくってもらう。初期値 0',
  `deadline_at` DATETIME COMMENT '期限：友だちとの16ピースだけ3日。ほかは NULL（期限なし）',
  `done_at` DATETIME COMMENT '完成日時：さいごのピースが開いた日時',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '作成日時',
  PRIMARY KEY (`puzzle_id`),
  INDEX `idx_owner_user_id` (`owner_user_id`),
  INDEX `idx_status` (`status`),
  INDEX `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='パズルテーブル';

DROP TABLE IF EXISTS `puzzle_member_table`;
CREATE TABLE `puzzle_member_table` (
  `puzzle_id` INT NOT NULL COMMENT 'パズルID：puzzle_table.puzzle_id を参照',
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照。はじめた人もここに入る',
  `status` VARCHAR(10) NOT NULL COMMENT '参加の状態：invited=さそわれた / joined=参加中 / declined=ことわった。さそえるのは友だちだけ、はじめた人とあわせて6人まで',
  `opened_count` INT NOT NULL DEFAULT 0 COMMENT '開けたピース数：この人が開けたピースの数（だれが何こ開けたかのバー）。初期値 0',
  `joined_at` DATETIME COMMENT '参加日時：参加した日時',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '作成日時：さそった日時',
  PRIMARY KEY (`puzzle_id`, `user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='パズル参加者テーブル';

DROP TABLE IF EXISTS `puzzle_piece_table`;
CREATE TABLE `puzzle_piece_table` (
  `puzzle_id` INT NOT NULL COMMENT 'パズルID：puzzle_table.puzzle_id を参照',
  `piece_no` SMALLINT NOT NULL COMMENT 'ピース番号：左上から 0, 1, 2 …（よこ grid_cols こずつ）。開いたピースだけ行がある',
  `opened_by` INT NOT NULL COMMENT '開けた人：user_table.user_id を参照',
  `question_id` INT COMMENT '正解した問題：puzzle_question_table.question_id を参照',
  `opened_at` DATETIME NOT NULL COMMENT '開いた日時',
  PRIMARY KEY (`puzzle_id`, `piece_no`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='パズルピーステーブル';

DROP TABLE IF EXISTS `puzzle_question_table`;
CREATE TABLE `puzzle_question_table` (
  `question_id` INT NOT NULL AUTO_INCREMENT COMMENT '問題ID：自動採番',
  `puzzle_id` INT NOT NULL COMMENT 'パズルID：puzzle_table.puzzle_id を参照',
  `seq` INT NOT NULL COMMENT '順番：0, 1, 2 …。この順に出す',
  `kind` VARCHAR(10) NOT NULL COMMENT '形式：choice=4択 / panel=文字パネル（答えを1文字ずつえらぶ）',
  `question` VARCHAR(200) NOT NULL COMMENT '問題文',
  `choices` VARCHAR(400) COMMENT '選択肢：4択の4つ（JSONの配列）。文字パネルは NULL',
  `answer` VARCHAR(40) NOT NULL COMMENT '答え：4択は正しい選択肢の文、文字パネルは答えの文字（ひらがな・カタカナ・英小文字・数字、8文字まで）。画面には答えたあとだけ送る',
  `explanation` VARCHAR(200) COMMENT '解説：答えのあとに出すひとこと',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '作成日時',
  PRIMARY KEY (`question_id`),
  INDEX `idx_puzzle_id` (`puzzle_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='パズル問題テーブル';

DROP TABLE IF EXISTS `quiz_match_table`;
CREATE TABLE `quiz_match_table` (
  `match_id` INT NOT NULL AUTO_INCREMENT COMMENT '対戦ID：自動採番',
  `topic` VARCHAR(20) NOT NULL COMMENT 'お題：1試合に1つ。申し込む人（CPU戦は本人）がきめる。NGワード・連絡先はだめ',
  `topic_user_id` INT NOT NULL COMMENT 'お題をきめた人：user_table.user_id を参照',
  `user_a_id` INT NOT NULL COMMENT '申し込んだ人：user_table.user_id を参照（CPU戦は本人）',
  `user_b_id` INT COMMENT '受けた人：user_table.user_id を参照。CPU戦は NULL',
  `room_id` INT COMMENT '部屋ID：room_table.room_id を参照（対戦をはじめた部屋）',
  `score_a` INT NOT NULL DEFAULT 0 COMMENT '申し込んだ人の点数：正解1問で10点。初期値 0',
  `score_b` INT NOT NULL DEFAULT 0 COMMENT '受けた人の点数：CPU戦は CPU の点数。初期値 0',
  `winner_user_id` INT COMMENT '勝った人：user_table.user_id を参照。ひきわけ・CPUの勝ち・とちゅうで終わりは NULL',
  `end_reason` VARCHAR(10) COMMENT '終わり方：win=50点先取 / out=問題がなくなり点数で決着 / leave=とちゅうで抜けた（抜けた人の負け） / report=おかしい問題が3問になり勝ち負けなし。試合中は NULL',
  `ticket_a` BOOLEAN NOT NULL DEFAULT FALSE COMMENT '申し込んだ人のチケット：この試合できせかえチケット+1をもらったか（人との対戦だけ・1日1枚まで）。初期値 FALSE',
  `ticket_b` BOOLEAN NOT NULL DEFAULT FALSE COMMENT '受けた人のチケット：初期値 FALSE',
  `question_source` VARCHAR(10) NOT NULL COMMENT '問題のつくり方：ai=AIがつくった / sample=サンプル問題（APIキーがない・AIが失敗）',
  `started_at` DATETIME NOT NULL COMMENT '開始日時',
  `ended_at` DATETIME COMMENT '終了日時：試合中は NULL',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '作成日時',
  PRIMARY KEY (`match_id`),
  INDEX `idx_user_a_id` (`user_a_id`),
  INDEX `idx_user_b_id` (`user_b_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='クイズ対戦テーブル';

DROP TABLE IF EXISTS `quiz_question_table`;
CREATE TABLE `quiz_question_table` (
  `question_id` INT NOT NULL AUTO_INCREMENT COMMENT '問題ID：自動採番',
  `match_id` INT NOT NULL COMMENT '対戦ID：quiz_match_table.match_id を参照',
  `seq` INT NOT NULL COMMENT '順番：0, 1, 2 …。この順に出す',
  `question` VARCHAR(200) NOT NULL COMMENT '問題文',
  `answer` VARCHAR(40) NOT NULL COMMENT '答え：文字パネルで1文字ずつ答える（ひらがな・カタカナ・英字・数字、8文字まで）。画面には答えが出たあとだけ送る',
  `explanation` VARCHAR(200) COMMENT '解説：答えのあとに出すひとこと',
  `is_asked` BOOLEAN NOT NULL DEFAULT FALSE COMMENT '出題した：試合で出したか（50点で終わると、のこりは出さない）。初期値 FALSE',
  `correct_user_id` INT COMMENT '正解した人：user_table.user_id を参照。0=CPU、NULL=だれも正解しなかった・出していない',
  `report_count` INT NOT NULL DEFAULT 0 COMMENT '報告の数：「この問題おかしい」の数。初期値 0',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '作成日時',
  PRIMARY KEY (`question_id`),
  INDEX `idx_match_id` (`match_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='クイズ問題テーブル';

DROP TABLE IF EXISTS `quiz_report_table`;
CREATE TABLE `quiz_report_table` (
  `report_id` INT NOT NULL AUTO_INCREMENT COMMENT '報告ID：自動採番',
  `question_id` INT NOT NULL COMMENT '問題ID：quiz_question_table.question_id を参照。1人1問1回まで',
  `user_id` INT NOT NULL COMMENT '報告した人：user_table.user_id を参照（その試合の対戦者だけ）',
  `reason` INT NOT NULL COMMENT '理由：1=答えがまちがっている 2=正解が2つ以上ある 3=問題文がへん・わかりにくい 4=お題と関係ない 5=いやな内容がふくまれている',
  `status` INT NOT NULL DEFAULT 1 COMMENT '状態：1=未確認 2=確認ずみ。初期値 1',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '作成日時',
  PRIMARY KEY (`report_id`),
  INDEX `idx_question_id` (`question_id`),
  INDEX `idx_user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='クイズ問題報告テーブル';

DROP TABLE IF EXISTS `user_icon_table`;
CREATE TABLE `user_icon_table` (
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照。アイコンを写真にしている人だけ行がある',
  `image` MEDIUMBLOB NOT NULL COMMENT '写真：ブラウザで正方形に切って 256×256 の JPEG にしてから送る。100KBまで',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '写真をえらんだ日時：画像のURLの版に使う。これより前の写真の通報は数えない',
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='ユーザーアイコン写真テーブル';

DROP TABLE IF EXISTS `password_reset_table`;
CREATE TABLE `password_reset_table` (
  `reset_id` INT NOT NULL AUTO_INCREMENT COMMENT '再発行ID：自動採番',
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照',
  `token_hash` CHAR(64) NOT NULL COMMENT 'トークンのハッシュ：メールのリンクにつけるランダムな文字列の SHA-256。リンクそのものは保存しない',
  `expires_at` DATETIME NOT NULL COMMENT '期限：送ってから30分。すぎたリンクは使えない',
  `used_at` DATETIME COMMENT '使った日時：新しいパスワードにした日時。1回使ったリンクは使えない。NULL はまだ',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '申請した日時：メールを送った日時',
  PRIMARY KEY (`reset_id`),
  INDEX `idx_user_id` (`user_id`),
  INDEX `idx_token_hash` (`token_hash`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='パスワード再発行テーブル';

DROP TABLE IF EXISTS `contact_table`;
CREATE TABLE `contact_table` (
  `contact_id` INT NOT NULL AUTO_INCREMENT COMMENT '問い合わせID：自動採番',
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照。送った人。0 = ログイン前（ログイン画面から送った人）。そのときは guest_email に返事を送る',
  `category` VARCHAR(16) NOT NULL COMMENT '種類：使い方 / 不具合 / アカウント / 安全 / ガチャ・きせかえ / 要望 / その他',
  `body` TEXT NOT NULL COMMENT '内容：送った人が書いた文。10〜1000文字。改行そのまま',
  `device` VARCHAR(255) COMMENT '端末の情報：送る人がチェックしたときだけ。ブラウザの種類・画面の大きさ・アプリの版。NULL は送らなかった',
  `mail_reply` BOOLEAN NOT NULL DEFAULT FALSE COMMENT '返事をメールでも送る：送った人がチェックしたら TRUE。返事を書いたとき、user_table.email（保護者のアドレスのこともある）に返事を送る。問い合わせの内容はメールに入れない。初期値 FALSE',
  `status` VARCHAR(8) NOT NULL COMMENT '状態：new=まだ / doing=対応中 / done=おわり。送ったときは new',
  `reply` TEXT COMMENT '返事：運営（管理者）からの返事。1000文字まで。NULL はまだ返事なし',
  `replied_by` INT COMMENT '返事をした人：【変更】staff_table.staff_id を参照（管理画面の運営スタッフ）',
  `replied_at` DATETIME COMMENT '返事の日時：返事を書いた・直した日時',
  `read_at` DATETIME COMMENT '返事を読んだ日時：送った人が返事を見た日時。返事があってこれが NULL（または返事の日時より前）なら「新しい返事」の赤い点を出す',
  `admin_note` VARCHAR(500) COMMENT '運営メモ：管理者だけが見るメモ。送った人には見えない',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '送った日時：送った日時。1日5件までの数えにも使う',
  `guest_email` VARCHAR(254) COMMENT '返事を送るメール（ログイン前）：ログイン画面から送った人だけ。返事はこのアドレスにメールで送る（アプリでは読めないため）。問い合わせの内容はメールに入れない。ログインして送った人は NULL',
  `guest_login_id` VARCHAR(64) COMMENT 'ログインID（ログイン前）：ログイン画面から送った人が「わかれば」入れたログインID。本人かどうかは分からないので、運営は本人確認をしてから使う。NULL は入れなかった',
  PRIMARY KEY (`contact_id`),
  INDEX `idx_user_id` (`user_id`),
  INDEX `idx_category` (`category`),
  INDEX `idx_status` (`status`),
  INDEX `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='お問い合わせテーブル';

DROP TABLE IF EXISTS `push_subscription_table`;
CREATE TABLE `push_subscription_table` (
  `subscription_id` INT NOT NULL AUTO_INCREMENT COMMENT '登録ID：自動採番',
  `user_id` INT NOT NULL COMMENT 'ユーザーID：user_table.user_id を参照。通知を受けとる人',
  `endpoint` VARCHAR(500) NOT NULL UNIQUE COMMENT '送り先：ブラウザが決める通知の送り先URL。重複不可（同じ端末を2回登録しない）',
  `p256dh` VARCHAR(255) NOT NULL COMMENT '公開鍵：通知を暗号化するための、ブラウザの公開鍵',
  `auth` VARCHAR(64) NOT NULL COMMENT '認証キー：通知を暗号化するための、ブラウザの認証キー',
  `device` VARCHAR(100) COMMENT '端末：どの端末か（例 iPhone Safari）。設定画面に出す',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '登録日時：この端末で「通知を受けとる」をおした日時',
  PRIMARY KEY (`subscription_id`),
  INDEX `idx_user_id` (`user_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='プッシュ通知の登録テーブル';

DROP TABLE IF EXISTS `app_setting_table`;
CREATE TABLE `app_setting_table` (
  `setting_key` VARCHAR(64) NOT NULL COMMENT '設定名：設定の名前（例 vapid_public_key）',
  `setting_value` TEXT NOT NULL COMMENT '値：設定の値。.env に書かなくても動くように、サーバーが最初に作って保存する（プッシュ通知の鍵など）',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '作成日時：作った日時',
  PRIMARY KEY (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='アプリ設定テーブル';

DROP TABLE IF EXISTS `staff_table`;
CREATE TABLE `staff_table` (
  `staff_id` INT NOT NULL AUTO_INCREMENT COMMENT 'スタッフID：自動採番',
  `login_id` VARCHAR(32) NOT NULL UNIQUE COMMENT 'ログインID：管理画面に入るときのID。アプリのアカウントとは別。重複不可',
  `display_name` VARCHAR(30) NOT NULL COMMENT '名前：管理画面と記録（だれがしたか）に出す名前',
  `password_hash` VARCHAR(255) NOT NULL COMMENT 'パスワード：bcrypt でハッシュ化したもの',
  `role` VARCHAR(16) NOT NULL COMMENT '役割：owner=すべて・スタッフの管理 / admin=スタッフの管理以外すべて / moderator=通報・写真アイコン・利用停止・部屋 / support=お問い合わせ・パスワードの作りなおし',
  `totp_secret` VARCHAR(64) COMMENT '二段階認証の鍵：認証アプリ（Google Authenticator など）の鍵（Base32）。使っていなければ NULL',
  `totp_enabled` BOOLEAN NOT NULL DEFAULT FALSE COMMENT '二段階認証：TRUE ならログインのとき6けたのコードもいる。初期値 FALSE',
  `must_change_password` BOOLEAN NOT NULL DEFAULT TRUE COMMENT 'パスワード変更が必要：作った直後・作りなおした直後は TRUE。初期値 TRUE',
  `is_active` BOOLEAN NOT NULL DEFAULT TRUE COMMENT '使えるか：FALSE にすると管理画面に入れない（消さずに止める）。初期値 TRUE',
  `failed_count` TINYINT NOT NULL DEFAULT 0 COMMENT 'ログイン失敗回数：5回まちがえると15分ロック。初期値 0',
  `locked_until` DATETIME COMMENT 'ロック期限：この時刻までログインできない',
  `last_login_at` DATETIME COMMENT '最後のログイン',
  `created_by` INT COMMENT '作った人：staff_table.staff_id を参照。最初の1人は NULL',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '作成日時',
  PRIMARY KEY (`staff_id`),
  INDEX `idx_login_id` (`login_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='運営スタッフテーブル';

DROP TABLE IF EXISTS `staff_audit_table`;
CREATE TABLE `staff_audit_table` (
  `audit_id` BIGINT NOT NULL AUTO_INCREMENT COMMENT '記録ID：自動採番',
  `staff_id` INT COMMENT 'スタッフID：staff_table.staff_id を参照。ログイン失敗などは NULL',
  `action` VARCHAR(40) NOT NULL COMMENT '操作：login / login_failed / user.suspend / report.status / contact.reply / staff.create など',
  `target_type` VARCHAR(20) COMMENT '対象の種類：user / report / contact / notice / icon / room / staff',
  `target_id` BIGINT COMMENT '対象のID',
  `detail` VARCHAR(500) COMMENT '内容：変えた内容・理由（パスワードなどは入れない）',
  `ip` VARCHAR(45) COMMENT 'IPアドレス',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP COMMENT '日時',
  PRIMARY KEY (`audit_id`),
  INDEX `idx_staff_id` (`staff_id`),
  INDEX `idx_action` (`action`),
  INDEX `idx_created_at` (`created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='運営の操作記録テーブル';

SET FOREIGN_KEY_CHECKS = 1;
