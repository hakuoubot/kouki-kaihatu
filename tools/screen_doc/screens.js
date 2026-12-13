// 画面設計書（docs/画面設計書_StudyNest.xlsx）の中身。1画面 = 1つ
//  id, name, kind（画面 / ダイアログ / 管理画面）, from（どこから来る）, to（どこへ行く）, tables（使うテーブル）
//  go(t)  … その画面を出す（t.page = Playwright のページ、t.app = アプリ、t.admin = 管理画面）
//  parts  … [CSSセレクタ, 'コントロール名称（ID）', '処理概要']。セレクタの場所に赤い番号をつけて写真をとる（null なら番号なし）
//  h      … 写真の高さ（CSS px、初期値 844）。縦に長い画面だけ大きくする
// 動かし方は tools/screen_doc/README.md
const open = (id) => `document.getElementById('${id}').hidden = false`;

module.exports = [
  {
    id: 'G00', name: '共通部品', kind: '共通', from: '全画面', to: '—', tables: '—',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-profile'); await t.page.waitForSelector('#scr-profile:not([hidden])');
      await t.page.evaluate(() => toast('保存しました')); },
    parts: [
      ['#pf-back', 'もどるボタン（btnBack）', '1つ前の画面（ほとんどはホーム）にもどる。どの画面も左上の同じ場所にある。'],
      ['#toast', 'トースト（lblToast）', '「保存しました」などの短い知らせを、画面の下に2.4秒だけ出す。'],
      [null, 'PCの左メニュー（navPc）', '横幅960px以上のときだけ、左にホーム・プロフィール・記録・友だち・ガチャ・きせかえのメニューを出す。スマホでは出さない。'],
    ],
  },
  {
    id: 'G01', name: 'ログイン', kind: '画面', from: 'アプリを開いたとき / G18 ログアウト', to: 'G02, G14, G26, G28', tables: 'user_table',
    go: async (t) => { await t.page.goto(t.base); await t.page.waitForSelector('#scr-login:not([hidden])'); },
    parts: [
      ['#li-id', 'ログインID（txtLoginId）', 'ログインIDを入力する。ほかの人には見えない。'],
      ['#li-pw', 'パスワード（txtPassword）', 'パスワードを入力する。●で表示する。'],
      ['#li-btn', 'ログインボタン（btnLogin）', 'user_table の login_id と password_hash（bcrypt）を照合する。合えば G02 ホームへ。5回まちがえると15分ロック。利用停止中の人は理由を出して入れない。運営が出した仮パスワードのときは G19 で新しいパスワードにさせる。'],
      ['#to-signup', '新規登録へ（lnkSignup）', 'G14 新規登録へ。'],
      ['#to-forgot', '忘れたとき（lnkForgot）', 'G28 ID・パスワードを忘れたとき へ。'],
      ['#to-gcontact', 'ログインできないときのお問い合わせ（lnkGuestContact）', 'G26 ログインできないときのお問い合わせ へ。'],
    ],
  },
  {
    id: 'G02', name: 'ホーム', kind: '画面', from: 'ログイン後 / もどるボタン', to: 'G03, G04, G05, G06, G09, G10, G11, G13, G24, G33', tables: 'study_session_table, wallet_table, room_table, room_member_table, notice_table',
    h: 1250,
    go: async (t) => { await t.app('lobby'); await t.page.waitForSelector('#room-list li'); },
    parts: [
      ['.me-btn', '自分のなまえ（lblMe）', '自分のキャラの顔と、なまえを出す。'],
      ['#today-min', '今日の勉強時間（lblToday）', '今日勉強した分数と、持っているチケットの枚数を出す。study_session_table・wallet_table。'],
      ['#to-notice', 'お知らせボタン（btnNotice）', 'G24 お知らせへ。まだ読んでいないお知らせの数を赤い丸で出す。'],
      ['#to-profile', 'プロフィールボタン（btnProfile）', 'G11 プロフィールへ。'],
      ['#to-log', '記録ボタン（btnLog）', 'G03 記録へ。'],
      ['#to-friends', '友だちボタン（btnFriends）', 'G10 友だちへ。届いた申請の数を赤い丸で出す。'],
      ['#to-gacha', 'ガチャボタン（btnGacha）', 'G09 ガチャへ。'],
      ['#to-closet', 'きせかえボタン（btnCloset）', 'G13 きせかえへ。'],
      ['#ha-canvas', '自分のアバター（cnvAvatar）', '自分のキャラを大きく出す。タップすると手をふる。'],
      ['#ev-card', '21時のみんなで勉強タイム（btnEvent）', '21時〜22時のあいだだけ出す。押すと入れる部屋をえらぶ。'],
      ['#open-create', '部屋を作るボタン（btnCreate）', 'G05 部屋を作るへ。'],
      ['#open-code', 'ルームコードで入るボタン（btnCode）', 'G33 ルームコードで入るへ。'],
      ['#open-find', '部屋をさがすボタン（btnFind）', 'G04 部屋をさがすへ。'],
      ['#room-list li.rl-card, #room-list li:not(.rl-head)', '部屋の一覧（lstRooms）', '参加中の部屋・みんなの部屋を出す。人数と勉強中の席。押すと G06 自習室に入る。room_table・room_member_table。'],
    ],
  },
  {
    id: 'G03', name: '記録', kind: '画面', from: 'G02 記録ボタン', to: 'G02, G16, G25', tables: 'study_session_table, user_table',
    h: 1250,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-log'); await t.page.waitForSelector('#lg-list > *'); },
    parts: [
      ['#scr-log .lg-seg', '切りかえ（segLog）', '自分 / 同じ目標 / 友だち / 町の順位 を切りかえる。同じ目標・友だちは G25、町の順位は G34。'],
      ['#lg-total', 'これまで（lblTotal）', 'これまでの勉強時間の合計。'],
      ['#lg-week', 'この7日間（lblWeek）', 'この7日間の勉強時間。'],
      ['#lg-streak', '連続（lblStreak）', '何日続けて勉強したか。'],
      ['#lg-best', 'いちばん長い日（lblBest）', 'いちばん長く勉強した日の時間。'],
      ['#lg-chart', '7日間のグラフ（cnvWeek）', '日ごとの勉強時間を棒グラフで出す。'],
      ['#lg-subj', '教科ごと（lstSubject）', 'この30日間の教科ごとの時間。教科は本人とタイムラインだけで、市や町への集計には入れない。'],
      ['#lg-list', 'さいきんの記録（lstRecent）', '日時・時間・教科・内容。押すと教科と内容を直せる。'],
      ['#lg-share', 'タイムラインに出す（chkShare）', '勉強おわりの「タイムラインに出す」を、はじめからチェックしておくか。user_table。'],
    ],
  },
  {
    id: 'G04', name: '部屋をさがす', kind: 'ダイアログ', from: 'G02 部屋をさがす', to: 'G06', tables: 'room_table, room_member_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#open-find'); await t.page.waitForSelector('#find:not([hidden])');
      await t.page.click('#find-form button[type=submit]'); await t.page.waitForTimeout(500); },
    parts: [
      ['#find-cat', 'カテゴリ（selCategory）', 'さがす部屋のカテゴリ（受験・定期テスト など）をえらぶ。'],
      ['#find-form .find-go', '検索ボタン（btnSearch）', '「みんな」に公開している部屋を、えらんだカテゴリでさがす。room_table。'],
      ['#find-list', '見つかった部屋（lstFound）', '部屋の名前・説明・勉強中の席。押すと G06 に入る。'],
      ['#find-close', 'とじるボタン（btnClose）', 'G02 にもどる。'],
    ],
  },
  {
    id: 'G05', name: '部屋を作る', kind: 'ダイアログ', from: 'G02 部屋を作る', to: 'G02, G06', tables: 'room_table, room_member_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#open-create'); await t.page.waitForSelector('#create:not([hidden])'); await t.page.fill('#cr-name', '数学やる部屋'); },
    parts: [
      ['#cr-name', '部屋の名前（txtName）', '16文字まで。NGワード・連絡先は使えない。'],
      ['#cr-desc', 'ひとこと説明（txtDesc）', '40文字まで。なくてもよい。'],
      ['#cr-cat', 'カテゴリ（selCategory）', '受験・定期テスト などからえらぶ。'],
      ['.cr-vis', 'だれが入れる？（rdoVisibility）', 'みんな / ルームコードを知っている人だけ / 友だちだけ。ルームコードのときは6けたのコードを作って出す。'],
      ['#create-form button[type=submit]', '作るボタン（btnCreate）', 'room_table に登録し、作った人を room_member_table に入れる。1人10部屋まで。'],
      ['#cr-cancel', 'やめるボタン（btnCancel）', 'G02 にもどる。'],
    ],
  },
  {
    id: 'G06', name: '自習室（部屋の中）', kind: '画面', from: 'G02, G04, G05, G33', to: 'G02, G07, G08, G16, G31, G32', tables: 'study_session_table, chat_message_table, stamp_table, room_member_table, wallet_table',
    go: async (t) => { await t.room(); await t.page.evaluate(() => socket.emit('sit', 2)); await t.page.waitForSelector('#timer-box:not([hidden])');
      await t.page.evaluate(() => socket.emit('chat', 'がんばろう！')); await t.page.waitForTimeout(800); },
    parts: [
      ['#back-lobby', '退出ボタン（btnExit）', '部屋を出て G02 にもどる。座っているときは先に記録を保存する。'],
      ['#room-switch', '部屋一覧ボタン（btnSwitch）', 'G32 部屋をうつるへ。'],
      ['#room-title', '部屋の名前（lblRoom）', 'いま入っている部屋の名前。'],
      ['#room-count', '人数（lblCount）', '部屋にいる人数と勉強中の人数。30人をこえると「2号室」のように分かれ、号室も出す。'],
      ['#room-menu-btn', 'メニューボタン（btnMenu）', 'G31 自習室のメニュー（パズル・クイズ）へ。'],
      ['#room-canvas', '部屋の画面（cnvRoom）', '部屋とアバターを描く。床をタップで歩く。光っているイスで座るとタイマーが動く。人をタップすると G07。はじめての人には「光っているイスをタップして座ろう」を出す（一度座ったら出さない）。'],
      ['#chat-open', 'チャットを開く（btnChatOpen）', 'スマホでチャットとメンバーの一覧を開く。'],
      ['#timer', '勉強時間（lblTimer）', '座ってからの時間。画面を閉じているあいだは止まる。'],
      ['#timer-sub', '次のチケットまで（lblNext）', '30分ごとにチケット1枚。あと何分かを出す。'],
      ['#stand-btn', '立ち上がるボタン（btnStand）', '勉強をおえて study_session_table に保存し、G16 勉強おわりの結果へ。'],
    ],
  },
  {
    id: 'G07', name: 'この人にメニュー', kind: 'ダイアログ', from: 'G06 人をタップ', to: 'G06, G17, G36', tables: 'cheer_table, friend_table, block_table, report_table, push_subscription_table',
    go: async (t) => { await t.room(); await t.page.evaluate((u) => openAct(u.id, u.name), t.data.friend); await t.page.waitForSelector('#act:not([hidden])'); },
    parts: [
      ['#act-name', 'なまえ（lblName）', 'タップした人のなまえ。'],
      ['#act-comeback', '「もどってきて」を送る（btnComeback）', '友だちが画面を閉じているときだけ出る。プッシュ通知で知らせる（1人に1時間1回まで）。push_subscription_table。'],
      ['#act [data-stamp], #act .act-stamps button, #act button.btn:not(#act-comeback):not(#act-quiz):not(#act-friend)', 'スタンプ（btnStamp）', '「がんばれ」「おつかれ」「いっしょにがんばろう」を送る。相手の頭の上に出る。stamp_table。'],
      ['#act-quiz', 'クイズ対戦にさそう（btnQuiz）', 'G36 クイズ対戦の申し込みを送る。'],
      ['#act-friend', '友だち申請する（btnFriend）', 'friend_table に申請を入れる。全国の部屋（名前を出さない部屋）では出さない。'],
      ['#act-block', 'ブロック（btnBlock）', 'block_table に入れる。おたがいに見えなくなる。'],
      ['#act-report', '通報（btnReport）', 'G17 通報するへ。'],
      ['#act-close', 'とじるボタン（btnClose）', 'G06 にもどる。'],
    ],
  },
  {
    id: 'G08', name: 'ワンタップ調査', kind: 'ダイアログ', from: 'G06 座ったとき（1日1回）', to: 'G06', tables: 'survey_answer_table, wallet_table',
    go: async (t) => { await t.room(); await t.page.evaluate(() => socket.listeners('survey')[0]({ questionNo: 1, text: '今日、家で勉強しているのはどうして？', options: ['近くに勉強できる場所がない', '場所はあるが閉まっている', '家のほうが集中できる', 'その他'] }));
      await t.page.waitForSelector('#survey:not([hidden])'); },
    parts: [
      ['#sv-skip', 'スキップ（btnSkip）', '答えずにとじる。その日はもう出さない。'],
      ['#sv-q', '質問（lblQuestion）', '1日1問。市や町に返す質問（docs/市に返すデータ.md）。'],
      ['#sv-opts', '答え（btnAnswer）', 'タップで答える。survey_answer_table に入れて、チケット+1（wallet_table）。答えは町ごとにまとめ、5件未満は出さない。'],
    ],
  },
  {
    id: 'G09', name: 'ガチャ', kind: '画面', from: 'G02 ガチャ / G13', to: 'G02, G22, G35', tables: 'pickup_table, pickup_item_table, skin_table, gacha_log_table, user_skin_table, wallet_table',
    h: 1000,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-gacha'); await t.page.waitForSelector('#pk-name:not(:empty)'); },
    parts: [
      ['#ga-rate-btn', '提供割合ボタン（btnRate）', 'G35 提供割合へ。'],
      ['#ga-tk', 'チケット（lblTickets）', '持っているチケットの枚数。wallet_table。'],
      ['#ga-gem', 'ジェム（lblGems）', '持っているジェムの数。wallet_table。'],
      ['#gm-buy', 'ジェムを買う（btnBuy）', 'G22 ジェムを買うへ。'],
      ['#pk', 'ピックアップ（pnlPickup）', 'いまのピックアップの目玉と当たり。3時間ごとに入れかわる。のこり時間を出す。pickup_table・pickup_item_table。'],
      ['#pk-next', '次のピックアップを見る（btnNext）', '次のピックアップの予告を出す（まだ引けない）。'],
      ['#ga-pull-t', 'チケットで引く（btnPullTicket）', 'チケット1枚で1回。「勉強限定」も出る。gacha_log_table・user_skin_table。持っていたらジェム20に変わる。'],
      ['#ga-pull-g', 'ジェムで引く（btnPullGem）', 'ジェム150で1回。「勉強限定」は出ない。'],
    ],
  },
  {
    id: 'G10', name: '友だち', kind: '画面', from: 'G02 友だち', to: 'G02, G06', tables: 'friend_table, user_table, study_session_table',
    h: 1100,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-friends'); await t.page.waitForSelector('#fr-list > *'); },
    parts: [
      ['#fr-myid', 'あなたのユーザー名（lblMyId）', '自分の @ユーザー名。'],
      ['#fr-copy', 'コピー（btnCopy）', 'ユーザー名をコピーする。'],
      ['#fr-count', '友だちの数（lblCount）', '友だちの人数。'],
      ['#fr-q', 'ユーザー名で探す（txtSearch）', '@ユーザー名をぜんぶ入れて探す（名前の一部では探せない）。'],
      ['#fr-incoming', '届いた申請（lstIncoming）', '承認 / 削除。friend_table。'],
      ['#fr-suggest', '知り合いかもしれない人（lstSuggest）', 'この2週間に、地域の部屋で同じ時間に勉強した人。'],
      ['#fr-list', '友だちリスト（lstFriends）', 'いまどこで勉強しているか。さそう（部屋にさそう）・解除。'],
    ],
  },
  {
    id: 'G11', name: 'プロフィール', kind: '画面', from: 'G02 プロフィール', to: 'G02, G12, G18', tables: 'user_table, user_goal_table, goal_table, area_table, user_icon_table',
    h: 1500,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-profile'); await t.page.waitForSelector('#pf-name-show:not(:empty)'); },
    parts: [
      ['#to-settings', '設定ボタン（btnSettings）', 'G18 設定へ。運営から返事が来ていたら赤い点。'],
      ['#pf-av-btn', 'アイコン（btnIcon）', '丸いアイコンを、写真 / キャラの顔 / なし から変える。写真はほかの人に見えるので、顔・制服・名札は出さないよう注意を出す。user_icon_table。'],
      ['#pf-name-show', 'なまえ・ユーザー名（lblName）', 'なまえと @ユーザー名とひとこと。'],
      ['#pf-total', 'これまでの勉強（lblTotal）', 'これまでの合計と、連続で勉強した日数。'],
      ['#pf-chara', 'キャラをかえる（btnChara）', 'G12 キャラ作成へ。'],
      ['#pf-nick', 'なまえ（txtNickname）', '8文字まで。本名はNG。部屋で頭の上に出る。'],
      ['#pf-user', 'ユーザー名（txtUsername）', '半角英数字と _ で4〜15文字。ほかの人と同じ名前は使えない。'],
      ['#pf-kind', '学年（selGrade）', '区分（中学生・高校生・大学生…）→ 何年 でえらぶ。'],
      ['#pf-area', '住んでいる市町村（selArea）', '陣取りマップと市や町への集計に使う。area_table。'],
      ['#pf-showtown', '市町村を出す（chkShowTown）', '地域の部屋で、名前のあとに市町村を出すか。'],
      ['#pf-bio', 'ひとこと（txtBio）', '40文字まで。NGワード・連絡先は使えない。'],
      ['#pf-goals', '目標（chkGoals）', '3つまで。同じ目標の人のタイムラインに使う。user_goal_table。'],
      ['#pf-save', '保存ボタン（btnSave）', 'user_table・user_goal_table を更新する。'],
    ],
  },
  {
    id: 'G12', name: 'キャラ作成', kind: '画面', from: 'G11 キャラをかえる', to: 'G11', tables: 'avatar_table',
    h: 1000,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-profile'); await t.page.click('#pf-chara'); await t.page.waitForSelector('#scr-chara:not([hidden])'); },
    parts: [
      ['#ch-canvas', 'プレビュー（cnvPreview）', 'えらんだキャラを出す。タップすると手をふる。'],
      ['#ch-presets', 'おまかせ（btnPreset）', 'できあがったキャラからえらぶ・おまかせで作る。'],
      ['#ch-tabs', '部位のタブ（tabParts）', 'かみ・目・口・はだ・服 などを切りかえる。'],
      ['#ch-opts', 'えらぶもの（lstOptions）', 'かたち と 色 をえらぶ。'],
      ['#ch-save', '決定ボタン（btnSave）', 'avatar_table を更新する。'],
      ['#ch-cancel', '変えずにもどる（btnCancel）', 'G11 にもどる。'],
    ],
  },
  {
    id: 'G13', name: 'きせかえ', kind: '画面', from: 'G02 きせかえ', to: 'G02, G09', tables: 'user_skin_table, skin_table, avatar_table',
    h: 1250,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-closet'); await t.page.waitForSelector('#cl-grid > *'); await t.page.waitForTimeout(800); },
    parts: [
      ['#cl-av', 'プレビュー（cnvAvatar）', 'いま着ているものを着たキャラ。'],
      ['#cl-count', '持っている数（lblCount）', '持っているきせかえの数。'],
      ['#cl-tabs', 'ふく / こもの（tabCategory）', '種類を切りかえる。'],
      ['#cl-grid', 'きせかえの一覧（lstSkins）', 'タップで着る・もう一度でぬぐ。user_skin_table の is_equipped。持っていないものは「？」で、レア度だけ出す。'],
      ['#cl-to-gacha', 'ガチャへ（btnGacha）', 'G09 ガチャへ。'],
    ],
  },
  {
    id: 'G14', name: '新規登録', kind: '画面', from: 'G01 新規登録', to: 'G15', tables: 'user_table, area_table, wallet_table',
    h: 1150,
    go: async (t) => { await t.page.goto(t.base); await t.page.click('#to-signup'); await t.page.waitForSelector('#scr-signup:not([hidden])'); },
    parts: [
      ['#su-code', '合言葉（txtCode）', '招待してくれた人に聞く。環境変数 SIGNUP_CODE があるときだけ出す。'],
      ['#su-id', 'ログインID（txtLoginId）', 'ほかの人には見えない。重複不可。'],
      ['#su-pw', 'パスワード（txtPassword）', '8文字以上・英字と数字をまぜる。bcrypt で保存。'],
      ['#su-mail', 'メールアドレス（txtMail）', 'なくてもよい。保護者のものでもよい。忘れたときとお問い合わせの返事に使う。'],
      ['#su-user', 'ユーザー名（txtUsername）', '半角4〜15文字。友だち申請に使う。'],
      ['#su-nick', 'なまえ（txtNickname）', '8文字まで・本名はNG。'],
      ['#su-area', '住んでいる市町村（selArea）', 'area_table からえらぶ。'],
      ['#su-parent', '保護者の同意（chkParent）', 'チェックしないと登録できない。'],
      ['#su-terms', '規約に同意（chkTerms）', '利用規約・プライバシーポリシーへの同意。版と日時を user_table に残す。'],
      ['#su-btn', '登録するボタン（btnSignup）', 'user_table・wallet_table に入れて、G15 最初のキャラ作成へ。'],
    ],
  },
  {
    id: 'G15', name: '最初のキャラ作成', kind: '画面', from: 'G14 登録する', to: 'G02', tables: 'avatar_table',
    h: 1000,
    go: async (t) => { await t.app('chara-first'); await t.page.waitForSelector('#scr-chara:not([hidden])'); },
    parts: [
      ['#ch-title', '見出し（lblTitle）', '「キャラをつくろう」。あとからいつでも変えられる。'],
      ['#ch-canvas', 'プレビュー（cnvPreview）', 'えらんだキャラを出す。'],
      ['#ch-presets', 'おまかせ（btnPreset）', 'できあがったキャラからえらぶ。'],
      ['#ch-opts', 'えらぶもの（lstOptions）', '部位ごとに、かたちと色。'],
      ['#ch-save', '決定ボタン（btnSave）', 'avatar_table に入れて G02 ホームへ。'],
    ],
  },
  {
    id: 'G16', name: '勉強おわりの結果', kind: 'ダイアログ', from: 'G06 立ち上がる', to: 'G06', tables: 'study_session_table, wallet_table, cheer_table',
    h: 1000,
    go: async (t) => { await t.room(); await t.page.evaluate(() => socket.listeners('result')[0]({ minutes: 52, sessionId: 1 })); await t.page.click('#res-keep'); await t.page.waitForSelector('#res-form:not([hidden])'); },
    parts: [
      ['#res-edit-min', '勉強した時間（lblMinutes）', '−10 / −1 / ＋1 / ＋10 で直せる。席にいた時間より長くはできない。'],
      ['#res-chips', '教科（chkSubject）', '国語・数学・英語 など。えらばなくてもよい。'],
      ['#res-memo', '内容（txtMemo）', '100文字まで。なくてもよい。'],
      ['#res-share', 'タイムラインに出す（chkShare）', '友だちと同じ目標の人のタイムラインに出す。'],
      ['#res-save', '記録するボタン（btnSave）', 'study_session_table を更新する。「残さない」なら記録を消し、もらったチケットも返す。'],
      ['#res-back', 'もどるボタン（btnBack）', '「記録に残しますか？」にもどる。'],
    ],
  },
  {
    id: 'G17', name: '通報する', kind: 'ダイアログ', from: 'G07 通報', to: 'G06', tables: 'report_table, block_table',
    go: async (t) => { await t.room(); await t.page.evaluate((u) => openAct(u.id, u.name), t.data.friend); await t.page.click('#act-report'); await t.page.waitForSelector('#report:not([hidden])'); },
    parts: [
      ['#report-form input[name=reason]', '理由（rdoReason）', 'いじめ・連絡先の交換・出会い目的・不適切な名前・なりすまし・その他 から1つ。'],
      ['#rep-detail', 'くわしく（txtDetail）', '100文字まで。'],
      ['#rep-block', 'ブロックもする（chkBlock）', 'チェックすると block_table にも入れる。'],
      ['#report-form button[type=submit]', '通報するボタン（btnReport）', 'report_table に入れる。前後のチャットも運営が見られる。相手には知らされない。'],
      ['#rep-cancel', 'キャンセル（btnCancel）', 'G06 にもどる。'],
    ],
  },
  {
    id: 'G18', name: '設定', kind: '画面', from: 'G11 設定', to: 'G01, G11, G19, G20, G21, G27, G30', tables: 'user_table, push_subscription_table',
    h: 1400,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-profile'); await t.page.click('#to-settings'); await t.page.waitForSelector('#st-login:not(:empty)'); },
    parts: [
      ['#st-login', 'ログインID（lblLoginId）', '自分のログインID（ほかの人には見えない）。'],
      ['#st-mail', 'メールアドレス（btnMail）', 'G30 メールアドレスへ。'],
      ['#st-pw', 'パスワードを変える（btnPassword）', 'G19 へ。'],
      ['#st-blocks', 'ブロックした人（btnBlocks）', 'G21 へ。'],
      ['#st-share', 'タイムラインに出す（chkShare）', '勉強おわりの「タイムラインに出す」をはじめからチェック。'],
      ['#scr-settings input[type=checkbox]:not(#st-share)', 'お知らせ（chkNotify）', '友だち申請・がんばれ・21時・もどってきて を知らせるか。'],
      ['#st-push', 'この端末に通知を送る（btnPush）', 'プッシュ通知をオンにする。push_subscription_table。iPhone はホーム画面に追加してから。'],
      ['#st-contact', 'お問い合わせ（btnContact）', 'G27 お問い合わせへ。返事が来ていたら赤い点。'],
      ['#st-logout', 'ログアウト（btnLogout）', 'G01 にもどる。'],
      ['#st-delete', '退会する（btnDelete）', 'G20 へ。'],
    ],
  },
  {
    id: 'G19', name: 'パスワードを変える', kind: 'ダイアログ', from: 'G18 / 仮パスワードでログインしたとき', to: 'G18', tables: 'user_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-profile'); await t.page.click('#to-settings'); await t.page.click('#st-pw'); await t.page.waitForSelector('#pw:not([hidden])'); },
    parts: [
      ['#pw-old', 'いまのパスワード（txtOld）', '本人か確かめる。5回まちがえると15分は変えられない。'],
      ['#pw-new', '新しいパスワード（txtNew）', '8文字以上・英字と数字をまぜる。'],
      ['#pw-new2', 'もう一度（txtNew2）', '同じものを入れる。'],
      ['#pw-form button[type=submit]', '変えるボタン（btnChange）', 'user_table を更新し、ほかの端末のログインを切る。'],
      ['#pw-cancel', 'やめる（btnCancel）', 'G18 にもどる。仮パスワードのときは出さない。'],
    ],
  },
  {
    id: 'G20', name: '退会する', kind: 'ダイアログ', from: 'G18', to: 'G01', tables: 'user_table（ほか本人のデータ）',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-profile'); await t.page.click('#to-settings'); await t.page.click('#st-delete'); await t.page.waitForSelector('#del:not([hidden])'); },
    parts: [
      ['#del-pw', 'パスワード（txtPassword）', '本人か確かめる。'],
      ['#del-ok', '確認（chkOk）', '「消えることを分かったうえで退会します」。'],
      ['#del-form button[type=submit]', '退会するボタン（btnDelete）', 'user_table を退会にして、キャラ・きせかえ・友だちなどを消す。勉強時間は名前を消して集計に残す。'],
      ['#del-cancel', 'やめる（btnCancel）', 'G18 にもどる。'],
    ],
  },
  {
    id: 'G21', name: 'ブロックした人', kind: '画面', from: 'G18', to: 'G18', tables: 'block_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-profile'); await t.page.click('#to-settings'); await t.page.click('#st-blocks'); await t.page.waitForSelector('#bk-list > *'); },
    parts: [
      ['#bk-back', 'もどる（btnBack）', 'G18 にもどる。'],
      ['#bk-list', 'ブロックした人（lstBlocks）', 'なまえ・市町村・いつから。解除できる。解除しても相手には知らされない。'],
    ],
  },
  {
    id: 'G22', name: 'ジェムを買う', kind: 'ダイアログ', from: 'G09 ＋', to: 'G09, G23', tables: 'purchase_table, wallet_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-gacha'); await t.page.click('#gm-buy'); await t.page.waitForSelector('#gm-packs .gm-pack'); },
    parts: [
      ['#gm-test', 'テスト用の表示（lblTest）', '「テスト用です。本物のお金は動きません」。いまはテスト用の支払いだけ（docs/ジェムの購入.md）。'],
      ['#gm-packs', 'ジェムの商品（lstPacks）', '100ジェム100円・250ジェム240円・500ジェム480円。上限をこえるものは押せない。押すと G23（Stripe テストモードのときは Stripe の支払い画面）。'],
      ['#gm-left', '今月の上限（lblLimit）', '1か月500円まで。今月あといくら買えるか。purchase_table の合計。'],
      ['#gm-close', 'とじる（btnClose）', 'G09 にもどる。'],
    ],
  },
  {
    id: 'G23', name: 'テスト用の支払い', kind: 'ダイアログ', from: 'G22', to: 'G09', tables: 'purchase_table, wallet_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-gacha'); await t.page.click('#gm-buy'); await t.page.click('[data-pack=g250]'); await t.page.waitForSelector('#gm-pay:not([hidden])'); },
    parts: [
      ['#gm-pay-what', '買うもの（lblWhat）', 'えらんだジェムと値段。'],
      ['#gm-pay-ok', '支払うボタン（btnPay）', 'テスト用の支払い。purchase_table を支払い済みにして、wallet_table のジェムをふやす（2回押しても1回分）。'],
      ['#gm-pay-no', 'やめる（btnCancel）', 'purchase_table を取り消しにする。'],
    ],
  },
  {
    id: 'G24', name: 'お知らせ', kind: '画面', from: 'G02 お知らせ', to: 'G02 ほか（お知らせのリンク先）', tables: 'notice_table, notice_read_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-notice'); await t.page.waitForSelector('#nt-list li'); },
    parts: [
      ['#nt-all', 'すべて既読（btnAllRead）', 'notice_read_table に入れて赤い数字を消す。'],
      ['#nt-tabs', '種類（tabCategory）', 'すべて・お知らせ・イベント・メンテナンス・アップデート。'],
      ['#nt-list', 'お知らせの一覧（lstNotices）', 'ピンどめが上。未読に印。押すとくわしく（本文・リンク先のボタン）。重要なものはログインしたときにポップアップで出す。'],
    ],
  },
  {
    id: 'G25', name: 'タイムライン', kind: '画面', from: 'G03 同じ目標・友だち', to: 'G03', tables: 'study_session_table, cheer_table, user_goal_table, friend_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-log'); await t.page.click('#scr-log .lg-seg button:nth-child(3)'); await t.page.waitForSelector('#tl-list > *'); },
    parts: [
      ['#scr-log .lg-seg', '切りかえ（segLog）', '同じ目標 / 友だち。'],
      ['#tl-filter', '目標でしぼりこむ（chkGoal）', '同じ目標のときだけ。自分の目標からえらぶ。'],
      ['#tl-list', 'タイムライン（lstTimeline）', 'なまえ・時間・教科・内容。住んでいる市町村は出さない。♡（がんばれ）を押せる。自分の投稿は消せる。cheer_table。'],
    ],
  },
  {
    id: 'G26', name: 'ログインできないときのお問い合わせ', kind: '画面', from: 'G01', to: 'G01', tables: 'contact_table',
    h: 1300,
    go: async (t) => { await t.page.goto(t.base); await t.page.click('#to-gcontact'); await t.page.waitForSelector('#gc-cats button');
      await t.page.click('#gc-cats button'); await t.page.click('#gc-go').catch(() => {}); await t.page.waitForTimeout(300); },
    parts: [
      ['#gc-cats', 'どんなこと？（selCategory）', 'ログインできない・新規登録できない など。'],
      ['#gc-faq', 'まずはこちら（lstFaq）', '種類ごとのよくある質問を先に出す。解決しなければ「運営に送る」。'],
      ['#gc-mail', '返事を送るメール（txtMail）', '保護者のものでもよい。返事を送るためだけに使う。'],
      ['#gc-id', 'ログインID（txtLoginId）', 'わかれば。'],
      ['#gc-body', '内容（txtBody）', '10〜1000文字。パスワードは書かない。'],
      ['#gc-dev', '端末の情報（chkDevice）', 'ブラウザの種類・画面の大きさもいっしょに送る。'],
      ['#gc-send', '送るボタン（btnSend）', 'contact_table に入れて受付番号を出す。同じ端末から1日3件まで。'],
    ],
  },
  {
    id: 'G27', name: 'お問い合わせ', kind: '画面', from: 'G18 お問い合わせ', to: 'G18', tables: 'contact_table',
    h: 1300,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-profile'); await t.page.click('#to-settings'); await t.page.click('#st-contact'); await t.page.waitForSelector('#ct-list > *'); },
    parts: [
      ['#ct-cats', 'どんなこと？（selCategory）', '使い方・不具合・アカウント・安全・ガチャ/きせかえ・要望・その他。'],
      ['#ct-faq', 'よくある質問（lstFaq）', '種類ごとに先に出す。解決しなければ「運営に送る」で書く欄を出す。'],
      ['#ct-list', '送ったお問い合わせ（lstContacts）', '受付番号・状態・運営の返事。返事が来たら赤い点とトースト。contact_table。'],
    ],
  },
  {
    id: 'G28', name: 'ID・パスワードを忘れたとき', kind: '画面', from: 'G01', to: 'G01', tables: 'user_table, password_reset_table',
    go: async (t) => { await t.page.goto(t.base); await t.page.click('#to-forgot'); await t.page.waitForSelector('#scr-forgot:not([hidden])'); },
    parts: [
      ['#fg-mail', '登録したメール（txtMail）', '新規登録・設定で登録したメールアドレス。'],
      ['#fg-btn', 'メールを送るボタン（btnSend）', 'ログインIDと、パスワードを作りなおすリンク（30分・1回だけ）を送る。登録があるかどうかは画面に出さない。password_reset_table。'],
    ],
  },
  {
    id: 'G29', name: 'パスワードを作りなおす', kind: '画面', from: 'メールのリンク', to: 'G01', tables: 'password_reset_table, user_table',
    go: async (t) => { await t.page.goto(t.base + '/?reset=' + t.data.resetToken); await t.page.waitForSelector('#rs-form:not([hidden])'); },
    parts: [
      ['#rs-id', 'ログインID（lblLoginId）', 'リンクの人のログインID。'],
      ['#rs-pw', '新しいパスワード（txtNew）', '8文字以上・英字と数字をまぜる。'],
      ['#rs-pw2', 'もう一度（txtNew2）', '同じものを入れる。'],
      ['#rs-form button[type=submit]', '決めるボタン（btnSave）', 'user_table を更新し、リンクを使えなくして、ほかの端末のログインを切る。'],
    ],
  },
  {
    id: 'G30', name: 'メールアドレス', kind: 'ダイアログ', from: 'G18', to: 'G18', tables: 'user_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-profile'); await t.page.click('#to-settings'); await t.page.click('#st-mail'); await t.page.waitForSelector('#ml:not([hidden])'); },
    parts: [
      ['#ml-mail', 'メールアドレス（txtMail）', '保護者のものでもよい。ほかの人には見えない。空で保存すると消える。'],
      ['#ml-pw', 'いまのパスワード（txtPassword）', '本人か確かめる。'],
      ['#ml-form button[type=submit]', '保存ボタン（btnSave）', 'user_table の email を更新する。'],
    ],
  },
  {
    id: 'G31', name: '自習室のメニュー', kind: 'ダイアログ', from: 'G06 メニュー', to: 'G06, G36, G37', tables: '—',
    go: async (t) => { await t.room(); await t.page.click('#room-menu-btn'); await t.page.waitForSelector('#room-menu:not([hidden])'); },
    parts: [
      ['#to-puzzle', 'みんなでパズル（btnPuzzle）', 'G37 みんなでパズルへ。さそわれていたら赤い丸。'],
      ['#to-quiz', 'クイズ対戦（btnQuiz）', 'G36 クイズ対戦へ。'],
      ['#rm-close', 'とじる（btnClose）', 'G06 にもどる。勉強中の席はそのまま。'],
    ],
  },
  {
    id: 'G32', name: '部屋をうつる', kind: 'ダイアログ', from: 'G06 部屋一覧', to: 'G06', tables: 'room_table, room_member_table',
    go: async (t) => { await t.room(); await t.page.click('#room-switch'); await t.page.waitForSelector('#rp-list li'); },
    parts: [
      ['#rp-list', '入れる部屋（lstRooms）', 'いま入れる部屋と人数。押すと移る。勉強中なら記録を保存してから移る。'],
      ['#rp-close', 'とじる（btnClose）', 'G06 にもどる。'],
    ],
  },
  {
    id: 'G33', name: 'ルームコードで入る', kind: 'ダイアログ', from: 'G02', to: 'G06', tables: 'room_table, room_member_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#open-code'); await t.page.waitForSelector('#code:not([hidden])'); },
    parts: [
      ['#code-in', 'ルームコード（txtCode）', '6けた（英大文字と数字）。'],
      ['#code-form button[type=submit]', '入るボタン（btnEnter）', 'room_table の room_code でさがし、room_member_table に入れて G06 へ。'],
      ['#code-cancel', 'やめる（btnCancel）', 'G02 にもどる。'],
    ],
  },
  {
    id: 'G34', name: '町の順位', kind: '画面', from: 'G03 町の順位', to: 'G03', tables: 'study_session_table, user_table, area_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-log'); await t.page.click('#scr-log .lg-seg button:nth-child(4)'); await t.page.waitForSelector('#rk-list li'); },
    parts: [
      ['#rk-label', '月（lblMonth）', '‹ › で前の月・次の月。'],
      ['#rk-mine', '自分の町（pnlMine）', '自分の町の順位と、1つ上の町まであと何分か。'],
      ['#rk-list', '町の順位（lstRanking）', '1人あたりの勉強時間（町の合計 ÷ その月に勉強した人数）でならべる。5人未満の町は順位に入れない。'],
    ],
  },
  {
    id: 'G35', name: '提供割合', kind: 'ダイアログ', from: 'G09 提供割合', to: 'G09', tables: 'skin_table, pickup_item_table',
    h: 1100,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-gacha'); await t.page.waitForSelector('#pk-name:not(:empty)'); await t.page.click('#ga-rate-btn'); await t.page.waitForSelector('#ga-rate-dlg:not([hidden])'); },
    parts: [
      ['#ga-rate-dlg .seg, #ga-rate-dlg [data-pay]', 'チケット / ジェム（segPay）', '引きかたで確率がかわるので、切りかえて出す。'],
      ['#ga-rate-rar', 'レア度ごとの確率（tblRarity）', 'N・R・SR・SSR の確率。'],
      ['#ga-lineup', 'きせかえごとの確率（lstLineup）', 'ラインナップぜんぶと確率。★は勉強限定（チケットのときだけ出る）。'],
      ['#ga-rate-x', 'とじる（btnClose）', 'G09 にもどる。'],
    ],
  },
  {
    id: 'G36', name: 'クイズ対戦', kind: '画面', from: 'G31 / G07 さそう', to: 'G06', tables: 'quiz_match_table, quiz_question_table, wallet_table',
    go: async (t) => { await t.room(); await t.page.click('#room-menu-btn'); await t.page.click('#to-quiz'); await t.page.waitForSelector('#scr-quiz:not([hidden])'); await t.page.waitForTimeout(500); },
    parts: [
      ['#qz-back', 'もどる（btnBack）', 'G06 にもどる。勉強中の席はそのまま。'],
      ['#qz-snd', '音（btnSound）', '音のオン・オフ。'],
      ['#qz-view .card', '対戦相手（lstOpponent）', 'CPUと練習 / 同じ部屋の人に申し込む。早おしで正解10点、先に50点で勝ち。勝つとチケット。quiz_match_table。'],
      ['#qz-in', 'お題（txtTopic）', '相手をえらんだあとに入れる。英単語・日本史 など。NGワードは使えない。AI（なければサンプル）で問題を作る。quiz_question_table。'],
    ],
  },
  {
    id: 'G37', name: 'みんなでパズル', kind: '画面', from: 'G31', to: 'G06', tables: 'puzzle_table, puzzle_member_table, puzzle_piece_table, puzzle_question_table',
    go: async (t) => { await t.room(); await t.page.click('#room-menu-btn'); await t.page.click('#to-puzzle'); await t.page.waitForSelector('#pz-view > *'); await t.page.waitForTimeout(400); },
    parts: [
      ['#pz-back', 'もどる（btnBack）', 'G06 にもどる。'],
      ['#pz-view .pz-h1 + p', '説明（lblLead）', '1問正解で1ピース開く。'],
      ['#pz-view .btn', 'パズル（lstPuzzles）', 'さそわれているパズル・参加中のパズル・新しく作る（お題・ピースの数・友だちをさそう / ひとりで）。完成したら全員にチケット1枚。puzzle_table。'],
    ],
  },

  // ───────── 管理画面（運営スタッフ専用。アプリとは別のアカウント・別のクッキー） ─────────
  {
    id: 'K01', name: '管理画面ログイン', kind: '管理画面', from: '/admin/', to: 'K02', tables: 'staff_table, staff_audit_table',
    go: async (t) => { await t.page.goto(t.base + '/admin/login.html'); await t.page.waitForSelector('#lg-id'); },
    parts: [
      ['#lg-id', 'ログインID（txtLoginId）', 'スタッフのログインID（アプリのアカウントとは別）。'],
      ['#lg-pw', 'パスワード（txtPassword）', '10文字以上。5回まちがえると15分ロック。'],
      ['#lg button[type=submit]', 'ログインボタン（btnLogin）', 'staff_table で照合。二段階認証をつけていれば6けたのコードを聞く。30分なにもしないとログアウト。staff_audit_table に記録。'],
    ],
  },
  {
    id: 'K02', name: 'ダッシュボード', kind: '管理画面', from: 'K01', to: 'K03〜K13', tables: 'report_table, contact_table, user_icon_table, user_table, study_session_table',
    go: async (t) => { await t.admin('/admin/'); await t.page.waitForSelector('.tiles'); },
    parts: [
      ['.con-burger', 'メニュー（btnMenu）', 'スマホでは ☰ で開く。PCでは左にいつも出す。役割で使える画面だけ出す。'],
      ['.tiles', 'いまの数（pnlTiles）', 'まだの通報・お問い合わせ・写真、今日の利用者など。押すとその画面へ。'],
    ],
  },
  {
    id: 'K03', name: '通報', kind: '管理画面', from: 'K02', to: 'K04', tables: 'report_table, chat_message_table, staff_audit_table',
    go: async (t) => { await t.admin('/admin/reports.html'); await t.page.waitForSelector('.ca-item'); await t.page.click('[data-a=chat]').catch(() => {}); await t.page.waitForTimeout(500); },
    parts: [
      ['.ca-item', '通報（lstReports）', 'だれが・だれを・理由・くわしく。まだ / 確認中 / おわり。'],
      ['[data-a=chat]', '前後のチャット（btnChat）', '通報の前後のチャットを出す（通報された人の発言に色）。見たことを記録に残す。'],
    ],
  },
  {
    id: 'K04', name: '利用者・利用停止', kind: '管理画面', from: 'K02 / K03', to: '—', tables: 'user_table, staff_audit_table',
    go: async (t) => { await t.admin('/admin/users.html?q=' + t.data.reported); await t.page.waitForSelector('.us-susp, .ca-item'); },
    parts: [
      ['#us-q, form input', 'さがす（txtSearch）', '@ユーザー名・ログインID・なまえでさがす。'],
      ['.us-susp, .ca-item', '利用者（lstUsers）', '利用を止める（1・3・7・30日・ずっと、理由が必要）/ やめる。止めると部屋から出され、ログインで理由が出る。'],
    ],
  },
  {
    id: 'K05', name: '部屋', kind: '管理画面', from: 'K02', to: '—', tables: 'room_table',
    go: async (t) => { await t.admin('/admin/rooms.html'); await t.page.waitForTimeout(600); },
    parts: [
      ['form', '公式の部屋を作る（frmOfficial）', '公式の部屋は管理画面からだけ作れる。内装・床もえらぶ。'],
      ['table, .ca-item', '部屋の一覧（lstRooms）', '消せる（地域・全国の部屋は消せない）。'],
    ],
  },
  {
    id: 'K06', name: 'お問い合わせ（管理）', kind: '管理画面', from: 'K02', to: '—', tables: 'contact_table, user_table',
    go: async (t) => { await t.admin('/admin/contacts.html'); await t.page.waitForTimeout(500); await t.page.click('#ca-tabs button:last-child').catch(() => {}); await t.page.waitForTimeout(500); },
    parts: [
      ['#ca-list', 'お問い合わせ（lstContacts）', '返事・状態・運営メモ（本人には見えない）。返事はアプリにとどく（メールでもらうと選んだ人にはメールも）。仮パスワードを出せる。'],
    ],
  },
  {
    id: 'K07', name: 'お知らせ（管理）', kind: '管理画面', from: 'K02', to: '—', tables: 'notice_table',
    go: async (t) => { await t.admin('/admin/notices.html'); await t.page.waitForTimeout(700); },
    parts: [
      ['form', 'お知らせを書く（frmNotice）', '種類・タイトル・本文・色・リンク先・ピンどめ・重要・表示する期間。'],
    ],
  },
  {
    id: 'K08', name: '市や町に返す集計', kind: '管理画面', from: 'K02', to: 'K09', tables: 'area_stat_table, survey_answer_table, study_session_table',
    go: async (t) => { await t.admin('/admin/stats.html'); await t.page.waitForTimeout(900); },
    parts: [
      ['#to-report', 'レポートにする（lnkReport）', 'K09 へ。'],
      ['.heat-wrap, .tbl-wrap', '集計（tblStats）', '町×時間帯・町×学年・ワンタップ調査。5人（5件）未満は出さない。CSV でも出せる。'],
    ],
  },
  {
    id: 'K09', name: '市や町に渡すレポート', kind: '管理画面', from: 'K08', to: 'PDF', tables: 'area_stat_table, survey_answer_table',
    go: async (t) => { await t.admin('/admin/report.html'); await t.page.waitForTimeout(1200); },
    parts: [
      ['select', '期間・だれに渡す（selArea）', '会津地域ぜんぶ か 1つの町。'],
      ['button', 'PDFにする（btnPrint）', 'A4たてで印刷・PDF保存。色もそのまま出る。'],
    ],
  },
  {
    id: 'K10', name: 'ジェムの購入（管理）', kind: '管理画面', from: 'K02', to: '—', tables: 'purchase_table',
    go: async (t) => { await t.admin('/admin/purchases.html'); await t.page.waitForSelector('#pu-table tr'); },
    parts: [
      ['#pu-sub', 'いまの状態（lblMode）', 'テスト用の支払いかどうかと、今月の件数・金額。'],
      ['#pu-q', 'さがす（txtSearch）', '@ユーザー名 か ログインID。'],
      ['#pu-table', '購入の一覧（tblPurchases）', '日時・利用者・ジェム・金額・状態・取引ID。'],
    ],
  },
  {
    id: 'K11', name: 'スタッフ', kind: '管理画面', from: 'K02（オーナーだけ）', to: '—', tables: 'staff_table, staff_audit_table',
    go: async (t) => { await t.admin('/admin/staff.html'); await t.page.waitForTimeout(600); },
    parts: [
      ['#sf-new', 'スタッフを足す（frmNew）', 'ログインID・なまえ・役割（オーナー / 管理者 / 見まもり / サポート）。仮パスワードを1回だけ出す。'],
      ['table, .ca-item', 'スタッフの一覧（lstStaff）', '役割を変える・止める・仮パスワード・二段階認証を外す。最後のオーナーは変えられない。'],
    ],
  },
  {
    id: 'K12', name: '操作の記録', kind: '管理画面', from: 'K02', to: '—', tables: 'staff_audit_table',
    go: async (t) => { await t.admin('/admin/audit.html'); await t.page.waitForSelector('#au-table tr:nth-child(2)'); },
    parts: [
      ['#au-action', '種類（selAction）', 'ログイン・利用者・通報 などでしぼる。'],
      ['#au-table', '記録（tblAudit）', 'だれが・いつ・何を・対象・IP。消せない。'],
    ],
  },
  {
    id: 'K13', name: '自分のアカウント', kind: '管理画面', from: 'メニュー', to: '—', tables: 'staff_table',
    go: async (t) => { await t.admin('/admin/account.html'); await t.page.waitForTimeout(500); },
    parts: [
      ['form', 'パスワードを変える（frmPassword）', '10文字以上・英字と数字。仮パスワードのときは変えるまで何もできない。'],
      ['#tf-start', '二段階認証（btn2fa）', '認証アプリ（Google Authenticator など）で QR を読みこみ、6けたのコードでオンにする。'],
    ],
  },
];
