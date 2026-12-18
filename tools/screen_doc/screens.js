// 画面設計書（docs/画面設計書_StudyNest.xlsx）の中身。1画面 = 1つ
//  id, name, kind（画面 / ダイアログ / 管理画面）, from（どこから来る）, to（どこへ行く）, tables（使うテーブル）
//  go(t)  … その画面を出す（t.page = Playwright のページ、t.app = アプリ、t.admin = 管理画面）
//  parts  … [CSSセレクタ, 'コントロール名称（ID）', '処理概要']。セレクタの場所に赤い番号をつけて写真をとる（null なら番号なし）
//  h      … 写真の高さ（CSS px、初期値 844）。縦に長い画面だけ大きくする
//  w      … 写真の幅（CSS px、初期値 390 = スマホ）。管理画面はパソコンの幅（1024）
//  made   … シートの作成日（なければ、前からあるシートの作成日か、作った日）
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
      ['#scr-login h1.brand', 'ロゴ（imgLogo）', 'ホームの左メニューと同じ StudyNest のロゴ（public/img/logo.svg）。新規登録・忘れたときの画面の上も同じ。'],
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
    h: 960,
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
      ['#open-code', 'ルームIDで入るボタン（btnCode）', 'G33 ルームIDで入るへ。'],
      ['#open-find', '部屋をさがすボタン（btnFind）', 'G04 部屋をさがすへ。'],
      ['#room-list li.rl-card, #room-list li:not(.rl-head)', '部屋の一覧（lstRooms）', '公式の部屋（会津地域・全国）と参加中の部屋。人数・勉強中の席・ルームIDを出す。自分で作った部屋は、だれもいないときに消せる。押すと G06 自習室に入る。room_table・room_member_table。'],
    ],
  },
  {
    id: 'G03', name: '記録', kind: '画面', from: 'G02 記録ボタン', to: 'G02, G16, G25', tables: 'study_session_table, user_table',
    h: 1250,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-log'); await t.page.waitForSelector('#lg-list > *'); },
    parts: [
      ['#scr-log .lg-seg', '切りかえ（segLog）', '自分 / 同じ目標 / 友だち を切りかえる。同じ目標・友だちは G25。'],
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
      ['#find-form .find-go', '検索ボタン（btnSearch）', '公開範囲が「だれでも」の部屋を、えらんだカテゴリでさがす（プライベートの部屋は出ない）。room_table。'],
      ['#find-list', '見つかった部屋（lstFound）', '部屋の名前・説明・勉強中の席。押すと G06 に入る。'],
      ['#find-close', 'とじるボタン（btnClose）', 'G02 にもどる。'],
    ],
  },
  {
    id: 'G05', name: '部屋を作る', kind: 'ダイアログ', from: 'G02 部屋を作る', to: 'G06, G40', tables: 'room_table, room_member_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#open-create'); await t.page.waitForSelector('#create:not([hidden])'); await t.page.fill('#cr-name', '数学やる部屋'); },
    parts: [
      ['#cr-name', '部屋の名前（txtName）', '16文字まで。NGワード・連絡先は使えない。'],
      ['#cr-desc', 'ひとこと説明（txtDesc）', '40文字まで。なくてもよい。'],
      ['#cr-cat', 'カテゴリ（selCategory）', '受験・定期テスト などからえらぶ。'],
      ['.cr-vis', '公開範囲（rdoVisibility）', 'だれでも（「部屋をさがす」に出る）/ プライベート（ルームIDを知っている人だけ）。どちらの部屋にもルームID（6けた）がつく。'],
      ['#create-form button[type=submit]', '作るボタン（btnCreate）', 'room_table に登録し、作った人を room_member_table に入れる。だれでもの部屋はそのまま G06 に入る。プライベートの部屋は G40 でルームIDを見せる。作れるのは1人3部屋まで。'],
      ['#cr-cancel', 'やめるボタン（btnCancel）', 'G02 にもどる。'],
    ],
  },
  {
    id: 'G06', name: '自習室（部屋の中）', kind: '画面', from: 'G02, G04, G05, G33, G40, G43', to: 'G02, G07, G08, G16, G31, G32', tables: 'study_session_table, chat_message_table, stamp_table, room_member_table, wallet_table',
    go: async (t) => { await t.room(); await t.page.evaluate(() => socket.emit('sit', 2)); await t.page.waitForSelector('#timer-box:not([hidden])');
      await t.page.evaluate(() => socket.emit('chat', 'がんばろう！')); await t.page.waitForTimeout(800); },
    parts: [
      ['#back-lobby', '退出ボタン（btnExit）', '部屋を出て G02 にもどる。座っているときは先に記録を保存する。'],
      ['#room-switch', '部屋一覧ボタン（btnSwitch）', 'G32 部屋をうつるへ。'],
      ['#room-title', '部屋の名前・ルームID（btnRoomId）', 'いま入っている部屋の名前とルームID（6けた）。押すとルームIDをコピーする。'],
      ['#room-count', '人数（lblCount）', '部屋にいる人数と勉強中の人数。30人をこえると号室に分かれ、同じ号室の人数を出す（号室の番号は出さない）。'],
      ['#room-menu-btn', 'メニューボタン（btnMenu）', 'G31 自習室のメニュー（パズル・クイズ）へ。'],
      ['#room-canvas', '部屋の画面（cnvRoom）', '部屋とアバターを描く。床をタップで歩く。光っているイスで座るとタイマーが動く。人をタップすると G07。はじめての人には「光っているイスをタップして座ろう」を出す（一度座ったら出さない）。運営がお試し用のボットを出しているときは、ボットも座って勉強している（記録・集計には入らない）。'],
      ['#chat', 'チャット（pnlChat）', '40文字まで。電話番号・SNSのID・NGワードは ＊＊＊ にかえて送る。chat_message_table（1年で消す）。「−」でたたむと、右はしの「‹」で開ける。'],
      ['#timer', '勉強時間（lblTimer）', '座ってからの時間。画面を閉じているあいだは止まる。'],
      ['#timer-sub', '次のチケットまで（lblNext）', '30分ごとにチケット1枚。あと何分かを出す。'],
      ['#stand-btn', '立ち上がるボタン（btnStand）', '勉強をおえて study_session_table に保存し、G16 勉強おわりの結果へ。'],
    ],
  },
  {
    id: 'G07', name: 'この人にメニュー', kind: 'ダイアログ', from: 'G06 人をタップ', to: 'G06, G17, G35', tables: 'cheer_table, friend_table, block_table, report_table',
    go: async (t) => { await t.room(); await t.page.evaluate((u) => openAct(u.id, u.name), t.data.friend); await t.page.waitForSelector('#act:not([hidden])'); },
    parts: [
      ['#act-name', 'なまえ（lblName）', 'タップした人のなまえ。'],
      ['#act [data-stamp], #act .act-stamps button, #act button.btn:not(#act-quiz):not(#act-friend)', 'スタンプ（btnStamp）', '「がんばれ」「おつかれ」「いっしょにがんばろう」を送る。相手の頭の上に出る。stamp_table。'],
      ['#act-quiz', 'クイズ対戦にさそう（btnQuiz）', 'G35 クイズ対戦の申し込みを送る。'],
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
    id: 'G09', name: 'ガチャ', kind: '画面', from: 'G02 ガチャ / G13', to: 'G02, G22, G34', tables: 'pickup_table, pickup_item_table, skin_table, gacha_log_table, user_skin_table, wallet_table',
    h: 1000,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-gacha'); await t.page.waitForSelector('#pk-name:not(:empty)'); },
    parts: [
      ['#ga-rate-btn', '提供割合ボタン（btnRate）', 'G34 提供割合へ。'],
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
    id: 'G10', name: '友だち', kind: '画面', from: 'G02 友だち', to: 'G02, G06, G42', tables: 'friend_table, user_table, study_session_table',
    h: 1100,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-friends'); await t.page.waitForSelector('#fr-list > *'); },
    parts: [
      ['#fr-myid', 'あなたのユーザー名（lblMyId）', '自分の @ユーザー名。'],
      ['#fr-copy', 'コピー（btnCopy）', 'ユーザー名をコピーする。'],
      ['#fr-count', '友だちの数（lblCount）', '友だちの人数。'],
      ['#fr-q', 'ユーザー名で探す（txtSearch）', '@ユーザー名をぜんぶ入れて探す（名前の一部では探せない）。'],
      ['#fr-incoming', '届いた申請（lstIncoming）', '承認 / 削除。friend_table。'],
      ['#fr-suggest', '知り合いかもしれない人（lstSuggest）', 'この2週間に、地域の部屋で同じ時間に勉強した人。'],
      ['#fr-list', '友だちリスト（lstFriends）', 'いまどこで勉強しているか。さそう（G42。相手がアプリを開いているときだけ）・解除。'],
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
      ['#ch-presets', 'おまかせ（btnPreset）', 'おまかせで、かみ・かお・ふくをランダムに作る。'],
      ['#ch-tabs', '部位のタブ（tabParts）', 'かみ・目・口・はだ・服 などを切りかえる。'],
      ['#ch-opts', 'えらぶもの（lstOptions）', 'かたち と 色 をえらぶ。かみは15種類（12/18 にナチュラルショート・ウルフを足した）。avatar_table の hair_style。'],
      ['#ch-save', '決定ボタン（btnSave）', 'avatar_table を更新する。'],
      ['#ch-cancel', '変えずにもどる（btnCancel）', 'G11 にもどる。'],
    ],
  },
  {
    id: 'G13', name: 'きせかえ', kind: '画面', from: 'G02 きせかえ', to: 'G02, G09', tables: 'user_skin_table, skin_table, avatar_table',
    h: 980,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-closet'); await t.page.waitForSelector('#cl-grid > *'); await t.page.waitForTimeout(800);
      // 持っているきせかえを1つ着て、ひとことを出す（写真をとるまで出しておく）
      await t.page.locator('#cl-grid > button:not([disabled])').first().click();
      await t.page.evaluate(() => { const el = document.getElementById('cl-say'); new MutationObserver(() => { if (el.hidden && el.textContent) el.hidden = false; }).observe(el, { attributes: true }); }); },
    parts: [
      ['#cl-av', 'プレビュー（cnvAvatar）', 'いま着ているものを着たキャラ。まばたき・呼吸で少し動き、目はマウス・指のほうを見る。着がえると「やったー！」「にあうかな？」などのひとことと、表情・動き（はねる・首をかしげる）を出す。'],
      ['#cl-count', '持っている数（lblCount）', '持っているきせかえの数。'],
      ['#cl-tabs', 'ふく / こもの（tabCategory）', '種類を切りかえる。'],
      ['#cl-grid', 'きせかえの一覧（lstSkins）', 'タップで着る・もう一度でぬぐ。user_skin_table の is_equipped。持っていないものは「？」で、レア度だけ出す。'],
      ['#cl-to-gacha', 'ガチャへ（btnGacha）', 'G09 ガチャへ。'],
    ],
  },
  {
    id: 'G14', name: '新規登録（アカウント）', kind: '画面', from: 'G01 新規登録', to: 'G01, G37', tables: 'user_table',
    go: async (t) => { await t.page.route('**/api/signup-config', (r) => r.fulfill({ json: { codeRequired: true } })); // 合言葉があるとき
      await t.page.goto(t.base); await t.page.click('#to-signup'); await t.page.waitForSelector('#scr-signup:not([hidden])'); },
    parts: [
      ['#scr-signup .su-steps', 'ステップ（lblStep）', '1. アカウント → 2. プロフィール の2つに分けて入れる。いまどちらかを出す。※必須 の項目は必ず入れる。'],
      ['#su-code', '合言葉（txtCode）', '招待してくれた人に聞く。環境変数 SIGNUP_CODE があるときだけ出す。'],
      ['#su-id', 'ログインID（txtLoginId）', 'ほかの人には見えない。重複不可。'],
      ['#su-pw', 'パスワード（txtPassword）', '8文字以上・英字と数字をまぜる。bcrypt で保存。'],
      ['#su-mail', 'メールアドレス（txtMail）', 'なくてもよい。保護者のものでもよい。忘れたときとお問い合わせの返事に使う。'],
      ['#su-next', '次へボタン（btnNext）', '合言葉・ログインID（使われていないか）・パスワードを確かめて、G37 新規登録（プロフィール）へ。ここではまだ登録しない。'],
    ],
  },
  {
    id: 'G37', name: '新規登録（プロフィール）', kind: '画面', from: 'G14 次へ', to: 'G14, G15, G41', tables: 'user_table, area_table, wallet_table',
    made: '2026/12/18',
    go: async (t) => { await t.page.goto(t.base); await t.page.click('#to-signup'); await t.page.waitForSelector('#scr-signup:not([hidden])');
      await t.page.fill('#su-id', 'aoi_2026'); await t.page.fill('#su-pw', 'study2026a'); await t.page.click('#su-next'); await t.page.waitForSelector('#su-step2:not([hidden])'); },
    parts: [
      ['#su-user', 'ユーザー名（txtUsername）', '半角4〜15文字。友だち申請に使う。'],
      ['#su-nick', 'なまえ（txtNickname）', '8文字まで・本名はNG。'],
      ['#su-area', '住んでいる市町村（selArea）', 'area_table からえらぶ。'],
      ['#su-parent', '保護者の同意（chkParent）', 'チェックしないと登録できない。'],
      ['#su-terms', '規約に同意（chkTerms）', '利用規約・プライバシーポリシーへの同意。文字を押すと G41 で本文を出す。版（いまは 2026-12）と日時を user_table に残す。'],
      ['#su-btn', '登録するボタン（btnSignup）', 'user_table・wallet_table に入れて、G15 最初のキャラ作成へ。'],
      ['#su-back', 'もどる（btnBack）', 'G14 にもどる（入れたものは消えない）。'],
    ],
  },
  {
    id: 'G15', name: '最初のキャラ作成', kind: '画面', from: 'G37 登録する', to: 'G02', tables: 'avatar_table',
    h: 1000,
    go: async (t) => { await t.app('chara-first'); await t.page.waitForSelector('#scr-chara:not([hidden])'); },
    parts: [
      ['#ch-title', '見出し（lblTitle）', '「キャラをつくろう」。あとからいつでも変えられる。'],
      ['#ch-canvas', 'プレビュー（cnvPreview）', 'えらんだキャラを出す。'],
      ['#ch-presets', 'おまかせ（btnPreset）', 'おまかせで、かみ・かお・ふくをランダムに作る。'],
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
    go: async (t) => { await t.room(); await t.page.evaluate((u) => openAct(u.id, u.name), t.data.friend); await t.page.click('#act-report'); await t.page.waitForSelector('#report:not([hidden])');
      await t.page.check('#report-form input[name=reason][value="9"]'); },
    parts: [
      ['#report-form input[name=reason]', '理由（rdoReason）', 'いじめ・連絡先の交換・出会い目的・不適切な名前・なりすまし・その他 から1つ。'],
      ['#rep-detail', 'くわしく（txtDetail）', '「その他」をえらんだときだけ出す。100文字まで（その他のときは書かないと送れない）。'],
      ['#rep-block', 'ブロックもする（chkBlock）', 'チェックすると block_table にも入れる。'],
      ['#report-form button[type=submit]', '通報するボタン（btnReport）', 'report_table に入れる。前後のチャットも運営が見られる。相手には知らされない。対応済みで1年たった通報は自動で消す。'],
      ['#rep-cancel', 'キャンセル（btnCancel）', 'G06 にもどる。'],
    ],
  },
  {
    id: 'G18', name: '設定', kind: '画面', from: 'G11 設定', to: 'G01, G11, G19, G20, G21, G27, G30, G41', tables: 'user_table',
    h: 1110,
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-profile'); await t.page.click('#to-settings'); await t.page.waitForSelector('#st-login:not(:empty)'); },
    parts: [
      ['#st-login', 'ログインID（lblLoginId）', '自分のログインID（ほかの人には見えない）。'],
      ['#st-mail', 'メールアドレス（btnMail）', 'G30 メールアドレスへ。'],
      ['#st-pw', 'パスワードを変える（btnPassword）', 'G19 へ。'],
      ['#st-blocks', 'ブロックした人（btnBlocks）', 'G21 へ。'],
      ['#st-share', 'タイムラインに出す（chkShare）', '勉強おわりの「タイムラインに出す」をはじめからチェック。'],
      ['#scr-settings input[type=checkbox]:not(#st-share)', 'お知らせ（chkNotify）', '友だち申請・がんばれ・21時 を知らせるか。'],
      ['#scr-settings [data-doc=terms]', '利用規約・プライバシーポリシー（btnTerms）', 'G41 で本文を出す（public/legal/terms.html・privacy.html）。'],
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
    id: 'G24', name: 'お知らせ', kind: '画面', from: 'G02 お知らせ / G45', to: 'G02 ほか（お知らせのリンク先）', tables: 'notice_table, notice_read_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-notice'); await t.page.waitForSelector('#nt-list li'); },
    parts: [
      ['#nt-all', 'すべて既読（btnAllRead）', 'notice_read_table に入れて赤い数字を消す。'],
      ['#nt-tabs', '種類（tabCategory）', 'すべて・お知らせ・イベント・メンテナンス・アップデート。'],
      ['#nt-list', 'お知らせの一覧（lstNotices）', 'ピンどめが上。未読に印。押すとくわしく（本文・リンク先のボタン）。重要なものはログインしたときに G45 のポップアップで出す。'],
    ],
  },
  {
    id: 'G25', name: 'タイムライン', kind: '画面', from: 'G03 同じ目標・友だち', to: 'G03', tables: 'study_session_table, cheer_table, user_goal_table, friend_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-log'); await t.page.click('#scr-log .lg-seg button:nth-child(2)'); await t.page.waitForSelector('#tl-list > *'); },
    parts: [
      ['#scr-log .lg-seg', '切りかえ（segLog）', '同じ目標 / 友だち。'],
      ['#tl-filter', '目標でしぼりこむ（chkGoal）', '同じ目標のときだけ。自分の目標からえらぶ。'],
      ['#tl-list', 'タイムライン（lstTimeline）', 'なまえ・時間・教科・内容。住んでいる市町村は出さない。♡（がんばれ）を押せる。自分の投稿は消せる。cheer_table。'],
    ],
  },
  {
    id: 'G26', name: 'ログインできないときのお問い合わせ', kind: '画面', from: 'G01', to: 'G01', tables: 'contact_table',
    h: 900,
    go: async (t) => { await t.page.goto(t.base); await t.page.click('#to-gcontact'); await t.page.waitForSelector('#gc-cats button');
      await t.page.click('#gc-cats button'); await t.page.click('#gc-go').catch(() => {}); await t.page.waitForTimeout(300); },
    parts: [
      ['#gc-cats', 'どんなこと？（selCategory）', 'ログインできない・新規登録できない など。'],
      ['#gc-faq', 'まずはこちら（lstFaq）', '種類ごとのよくある質問を先に出す。解決しなければ「運営に送る」。'],
      ['#gc-mail', '返事を送るメール（txtMail）', '保護者のものでもよい。返事を送るためだけに使う。'],
      ['#gc-id', 'ログインID（txtLoginId）', 'わかれば入れる（なくても送れる）。ログイン画面に入れたIDがあれば、はじめから入っている。'],
      ['#gc-body', '内容（txtBody）', '10〜1000文字。パスワードは書かない。'],
      ['#gc-dev', '端末の情報（chkDevice）', 'ブラウザの種類・画面の大きさもいっしょに送る。'],
      ['#gc-send', '送るボタン（btnSend）', 'contact_table に入れて受付番号を出す。同じ端末から1日3件まで。'],
    ],
  },
  {
    id: 'G27', name: 'お問い合わせ', kind: '画面', from: 'G18 お問い合わせ', to: 'G18', tables: 'contact_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-profile'); await t.page.click('#to-settings'); await t.page.click('#st-contact'); await t.page.waitForSelector('#ct-list > *');
      await t.page.click('#ct-cats button'); await t.page.waitForSelector('#ct-faq:not([hidden])').catch(() => {}); },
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
    id: 'G31', name: '自習室のメニュー', kind: 'ダイアログ', from: 'G06 メニュー', to: 'G06, G35, G36', tables: '—',
    go: async (t) => { await t.room(); await t.page.click('#room-menu-btn'); await t.page.waitForSelector('#room-menu:not([hidden])'); },
    parts: [
      ['#to-puzzle', 'みんなでパズル（btnPuzzle）', 'G36 みんなでパズルへ。さそわれていたら赤い丸。'],
      ['#to-quiz', 'クイズ対戦（btnQuiz）', 'G35 クイズ対戦へ。'],
      ['#rm-close', 'とじる（btnClose）', 'G06 にもどる。勉強中の席はそのまま。'],
    ],
  },
  {
    id: 'G32', name: '部屋をうつる', kind: 'ダイアログ', from: 'G06 部屋一覧', to: 'G06', tables: 'room_table, room_member_table',
    go: async (t) => { await t.room(); await t.page.click('#room-switch'); await t.page.waitForSelector('#rp-list li'); },
    parts: [
      ['#rp-form', 'カテゴリで検索（selCategory, btnSearch）', 'カテゴリをえらんで「検索」で、部屋をしぼりこむ（G04 部屋をさがすと同じ）。'],
      ['#rp-list', '入れる部屋（lstRooms）', 'いま入れる部屋。ホームと同じカードで出す。いまいる部屋は「いまここ」で押せない。押すと移る。勉強中なら記録を保存してから移る。'],
      ['#rp-close', 'とじる（btnClose）', 'G06 にもどる。'],
    ],
  },
  {
    id: 'G33', name: 'ルームIDで入る', kind: 'ダイアログ', from: 'G02', to: 'G06', tables: 'room_table, room_member_table',
    go: async (t) => { await t.app('lobby'); await t.page.click('#open-code'); await t.page.waitForSelector('#code:not([hidden])'); },
    parts: [
      ['#code-in', 'ルームID（txtRoomId）', '6けた（英大文字と数字。I・O・0・1 は使わない）。どの部屋にもある。'],
      ['#code-form button[type=submit]', '入るボタン（btnEnter）', 'room_table の room_code でさがし、room_member_table に入れて G06 へ。プライベートの部屋もIDで入れる（運営がかくした部屋は入れない）。1分に5回まちがえると少し待つ。'],
      ['#code-cancel', 'やめる（btnCancel）', 'G02 にもどる。'],
    ],
  },
  {
    id: 'G34', name: '提供割合', kind: 'ダイアログ', from: 'G09 提供割合', to: 'G09', tables: 'skin_table, pickup_item_table',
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
    id: 'G35', name: 'クイズ対戦', kind: '画面', from: 'G31 / G07 さそう', to: 'G06', tables: 'quiz_match_table, quiz_question_table, wallet_table',
    go: async (t) => { await t.room(); await t.page.click('#room-menu-btn'); await t.page.click('#to-quiz'); await t.page.waitForSelector('#scr-quiz:not([hidden])'); await t.page.waitForTimeout(500); },
    parts: [
      ['#qz-back', 'もどる（btnBack）', 'G06 にもどる。勉強中の席はそのまま。'],
      ['#qz-snd', '音（btnSound）', '音のオン・オフ。'],
      ['#qz-view .card', '対戦相手（lstOpponent）', 'CPUと練習 / 同じ部屋の人に申し込む。早おしで正解10点、先に50点で勝ち。勝つとチケット。quiz_match_table。'],
      ['#qz-in', 'お題（txtTopic）', '相手をえらんだあとに入れる。英単語・日本史 など。NGワードは使えない。AI（なければサンプル）で問題を作る。quiz_question_table。'],
    ],
  },
  {
    id: 'G36', name: 'みんなでパズル', kind: '画面', from: 'G31', to: 'G06, G38', tables: 'puzzle_table, puzzle_member_table, puzzle_piece_table, puzzle_question_table',
    go: async (t) => { await t.room(); await t.page.click('#room-menu-btn'); await t.page.click('#to-puzzle'); await t.page.waitForSelector('#pz-view .pz-new'); await t.page.waitForTimeout(400); },
    parts: [
      ['#pz-back', 'もどる（btnBack）', 'G06 にもどる。'],
      ['#pz-view [data-join]', 'さそわれているパズル（btnJoin）', '友だちからのさそい。参加する / ことわる。さそわれると G31 のメニューに赤い丸。'],
      ['#pz-view .pz-open', 'とちゅうのパズル（lstPlaying）', 'お題・ピースの数・すすみぐあい・自分がはめた数。押すと G38 パズルのボードへ。絵は完成までひみつ。puzzle_table・puzzle_member_table。'],
      ['#pz-solo', 'ひとりでパズル（btnSolo）', 'お題とピースの数（16 / 100 / 300 / 1000）を決めてはじめる。期限なし。はじめられるのは1日10回まで（友だちとパズルとあわせて）。'],
      ['#pz-friends', '友だちとパズル（btnFriends）', 'お題・ピースの数・さそう友だち（5人まで）を決めてさそう。16ピースは3日の期限。'],
      ['#pz-view .pz-new + p', '完成のチケット（lblReward）', '完成すると、自分がはめたピースの数に合わせてチケットがもらえる（1〜20こで1枚、21〜40こで2枚…。サンプルの問題のときは1枚まで）。puzzle_member_table の opened_count。'],
    ],
  },
  {
    id: 'G38', name: 'パズルのボード', kind: '画面', from: 'G36 とちゅうのパズル', to: 'G36, G39', tables: 'puzzle_table, puzzle_member_table, puzzle_piece_table',
    made: '2026/12/18',
    go: async (t) => { await t.data.haru.post(`/api/puzzles/${t.data.puzzleId}/start`, { pieceNo: 10 }); // はるが挑戦中のピース
      await t.room(); await t.page.click('#room-menu-btn'); await t.page.click('#to-puzzle'); await t.page.waitForSelector('#pz-view .pz-open');
      await t.page.click('#pz-view .pz-open'); await t.page.waitForSelector('#pz-bd .pz-cv:not(.gone)'); await t.page.waitForTimeout(600); },
    parts: [
      ['#pz-tolist', 'パズル一覧へ（btnList）', 'G36 にもどる。'],
      ['#pz-view .pz-topic', 'お題（lblTopic）', 'はじめた人が決めたお題。このお題の問題が出る。'],
      ['#pz-mem', '参加している人（lstMembers）', 'だれが何こはめたか（人ごとの色）。さそい中・挑戦中も出す。puzzle_member_table。'],
      ['#pz-pb', 'すすみぐあい（lblProgress）', 'はめたピースの数 / ぜんぶの数。'],
      ['#pz-rw', '完成のチケット（lblReward）', 'いま完成したら、自分が何枚もらえるか。'],
      ['#pz-bd', 'ボード（cnvBoard）', '本物のジグソーパズルのような形のピース。はまっていないところをタップすると G39 の問題が出る。正解するとピースが飛んできてはまる（はめた人の色でふちどり）。ほかの人が挑戦中のピースは40秒、自分がまちがえたピースは30秒えらべない。puzzle_piece_table。'],
      ['#pz-zoom', '拡大する・おまかせで1ピース（btnZoom, btnAuto）', '100ピース以上のときだけ出す。'],
    ],
  },
  {
    id: 'G39', name: 'パズルの問題', kind: 'ダイアログ', from: 'G38 ピースをタップ', to: 'G38', tables: 'puzzle_question_table, puzzle_piece_table, puzzle_member_table',
    made: '2026/12/18',
    go: async (t) => { await t.room(); await t.page.click('#room-menu-btn'); await t.page.click('#to-puzzle'); await t.page.waitForSelector('#pz-view .pz-open');
      await t.page.click('#pz-view .pz-open'); await t.page.waitForSelector('#pz-bd .pz-cv:not(.gone)'); await t.page.waitForTimeout(400);
      await t.page.evaluate(() => document.querySelector('#pz-bd .pz-cv:not(.gone)').dispatchEvent(new MouseEvent('click', { bubbles: true })));
      await t.page.waitForSelector('#pz-q:not([hidden])'); },
    parts: [
      ['#pz-qno', 'ピースの番号・お題（lblPiece）', 'どのピースの問題か。'],
      ['#pz-qt', '問題（lblQuestion）', 'AI（なければサンプル）が作った問題。正解ずみの問題・同じ文の問題は出さない。puzzle_question_table。'],
      ['#pz-tb', 'のこり時間（barTime）', '4択は20秒、文字パネルは30秒。なくなるとまちがいと同じ。'],
      ['#pz-qa', '答え（btnChoice / btnPanel）', '4択か、1文字ずつえらぶ文字パネル。正解するとピースがはまり（puzzle_piece_table）、自分の opened_count が1ふえる。まちがえるとそのピースは30秒えらべない。'],
      ['#pz-qx', 'とじる（btnClose）', '答えずにとじる。'],
    ],
  },
  {
    id: 'G40', name: '部屋ができました', kind: 'ダイアログ', from: 'G05 作る（プライベート）', to: 'G06', tables: 'room_table',
    made: '2026/12/18',
    go: async (t) => { await t.app('lobby'); await t.page.click('#open-create'); await t.page.waitForSelector('#create:not([hidden])');
      await t.page.fill('#cr-name', '英語の部屋'); await t.page.selectOption('#cr-cat', '受験'); await t.page.check('#create-form input[name=cr-vis][value=private]'); await t.page.click('#create-form button[type=submit]');
      await t.page.waitForSelector('#made:not([hidden])'); },
    parts: [
      ['#made-note', '説明（lblNote）', 'プライベートの部屋は、このIDを教えた人だけが入れる。'],
      ['#made-code', 'ルームID（lblRoomId）', '6けた。部屋の上（G06）にも出ていて、あとから見られる。room_table の room_code。'],
      ['#made-copy', 'IDをコピー（btnCopy）', '友だちに教えるためにコピーする。'],
      ['#made-go', '部屋に入る（btnEnter）', 'G06 へ。'],
    ],
  },
  {
    id: 'G41', name: '利用規約・プライバシーポリシー', kind: 'ダイアログ', from: 'G18 / G37', to: 'もとの画面', tables: '—',
    made: '2026/12/18',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-profile'); await t.page.click('#to-settings'); await t.page.click('#scr-settings [data-doc=terms]');
      await t.page.waitForFunction(() => document.getElementById('doc-body').textContent.length > 200); },
    parts: [
      ['#doc-title', '見出し（lblTitle）', '利用規約 か プライバシーポリシー。'],
      ['#doc-body', '本文（lblBody）', 'public/legal/terms.html・privacy.html の本文（本規約の概要と条文）。いまの版は 2026-12。版を変えたら、ログインしたときにもう一度同意してもらう。'],
      ['#doc-close', 'とじる（btnClose）', 'もとの画面にもどる。'],
    ],
  },
  {
    id: 'G42', name: '友だちを部屋にさそう', kind: 'ダイアログ', from: 'G10 さそう', to: 'G10', tables: 'room_table, friend_table',
    made: '2026/12/18',
    go: async (t) => { await t.app('lobby'); await t.page.click('#to-friends'); await t.page.waitForSelector('#fr-list .fr-btn');
      await t.page.click('#fr-list .fr-btn:not([disabled])'); await t.page.waitForSelector('#inv-pick:not([hidden]) #inv-rooms button'); },
    parts: [
      ['#inv-name', 'さそう人（lblName）', '友だちのなまえ。'],
      ['#inv-rooms', '部屋（lstRooms）', '自分が入れる部屋。押すと、その部屋へのさそいを送る（相手がいまアプリを開いているときだけ届く。同じ人へは1分に1回まで。相手には G43 が出る）。'],
      ['#inv-cancel', 'やめる（btnCancel）', 'G10 にもどる。'],
    ],
  },
  {
    id: 'G43', name: 'さそわれた', kind: 'ダイアログ', from: '友だちのさそい（どの画面でも出る）', to: 'G06', tables: 'room_member_table',
    made: '2026/12/18',
    go: async (t) => { await t.app('lobby'); await t.page.evaluate(() => Friends.invited({ fromName: 'はる', roomName: '会津地域の部屋', roomId: 1 })); await t.page.waitForSelector('#inv-got:not([hidden])'); },
    parts: [
      ['#inv-text', 'さそい（lblText）', 'だれが、どの部屋にさそっているか。'],
      ['#inv-go', 'その部屋に入る（btnGo）', 'room_member_table に入れて G06 へ。ほかの部屋にいるときは、いまの部屋を出てから入る。'],
      ['#inv-later', 'あとで（btnLater）', 'とじる。'],
    ],
  },
  {
    id: 'G44', name: 'クイズ対戦の申し込み', kind: 'ダイアログ', from: '同じ部屋の人の申し込み（G07 / G35）', to: 'G35', tables: 'quiz_match_table',
    made: '2026/12/18',
    go: async (t) => { await t.room(); await t.page.evaluate(() => socket.listeners('quiz_invite')[0]({ inviteId: 1, from: { nickname: 'そら', avatar: null }, topic: '英単語', ms: 30000 }));
      await t.page.waitForSelector('#qz-recv:not([hidden])'); },
    parts: [
      ['#qz-rv-t', 'だれから（lblFrom）', '申し込んだ人のなまえとキャラ。'],
      ['#qz-rv-topic', 'お題（lblTopic）', '申し込んだ人が決めたお題。'],
      ['#qz-rv-ok', '承認する（btnOk）', 'G35 で対戦をはじめる。勉強中の席はそのまま。quiz_match_table。'],
      ['#qz-rv-no', 'ことわる（btnNo）', '相手には「いまは無理みたい」とだけ出る。'],
      ['#qz-rv-left', 'のこり時間（lblLeft）', '30秒で自動でことわったことになる。'],
    ],
  },
  {
    id: 'G45', name: 'お知らせのポップアップ', kind: 'ダイアログ', from: 'ログインしたとき（重要なお知らせがあるとき）', to: 'G24 ほか（お知らせのリンク先）', tables: 'notice_table, notice_read_table',
    made: '2026/12/18',
    go: async (t) => { await t.app('lobby', { keepPop: true }); await t.page.waitForSelector('#nt-pop:not([hidden])'); },
    parts: [
      ['#nt-p-banner', 'タイトル（lblTitle）', '運営が「重要」にしたお知らせのタイトル（色は管理画面でえらんだもの）。'],
      ['#nt-p-body', '本文（lblBody）', 'お知らせの本文。'],
      ['#nt-p-next', 'とじる / つぎへ（btnNext）', '読んだことにする（notice_read_table）。重要なお知らせが2つ以上あれば次を出す。'],
      ['#nt-p-go', 'リンク先へ（btnGo）', 'お知らせにリンク先があるときだけ出す。'],
    ],
  },

  // ───────── 管理画面（運営スタッフ専用。アプリとは別のアカウント・別のクッキー） ─────────
  {
    id: 'K01', name: '管理画面ログイン', kind: '管理画面', w: 1024, h: 900, from: '/admin/', to: 'K02', tables: 'staff_table, staff_audit_table',
    go: async (t) => { await t.page.goto(t.base + '/admin/login.html'); await t.page.waitForSelector('#lg-id'); },
    parts: [
      ['#lg-id', 'ログインID（txtLoginId）', 'スタッフのログインID（アプリのアカウントとは別）。'],
      ['#lg-pw', 'パスワード（txtPassword）', '10文字以上。5回まちがえると15分ロック。'],
      ['#lg button[type=submit]', 'ログインボタン（btnLogin）', 'staff_table で照合。二段階認証をつけていれば6けたのコードを聞く。30分なにもしないとログアウト。staff_audit_table に記録。'],
    ],
  },
  {
    id: 'K02', name: 'ダッシュボード', kind: '管理画面', w: 1024, h: 900, from: 'K01', to: 'K03〜K13', tables: 'report_table, contact_table, user_icon_table, user_table, study_session_table',
    go: async (t) => { await t.admin('/admin/'); await t.page.waitForSelector('.tiles'); },
    parts: [
      ['.con-nav', 'メニュー（navMenu）', '役割で使える画面だけ出す。PCでは左にいつも出す。スマホでは ☰ で開く。'],
      ['.tiles', 'いまの数（pnlTiles）', 'いま部屋にいる人・今日勉強した人・今日の新規登録・登録している人。'],
      ['.con-todo', 'やること（lstTodo）', 'まだの通報・確認待ちの写真アイコン・返事がおわっていないお問い合わせ・利用を止めている人の数。押すとその画面へ。'],
    ],
  },
  {
    id: 'K03', name: '通報', kind: '管理画面', w: 1024, h: 900, from: 'K02', to: 'K04', tables: 'report_table, chat_message_table, user_icon_table, staff_audit_table',
    go: async (t) => { await t.admin('/admin/reports.html'); await t.page.waitForSelector('.ca-item'); await t.page.waitForSelector('#ia-list li'); await t.page.click('[data-a=chat]').catch(() => {}); await t.page.waitForTimeout(500); },
    parts: [
      ['#ia-box', '写真アイコン（lstIcons）', '通報された写真アイコンを写真といっしょに出す（まだのものがあるときだけ）。「写真を消す」でキャラの顔にもどす、「問題なし」で一覧から消す。ちがう3人から通報されたら自動でもどる。'],
      ['.ca-item', '通報（lstReports）', 'だれが・だれを・理由・くわしく。まだ / 確認中 / おわり。'],
      ['[data-a=chat]', '前後のチャット（btnChat）', '通報の前後のチャットを出す（通報された人の発言に色）。見たことを記録に残す。'],
    ],
  },
  {
    id: 'K04', name: '利用者・利用停止', kind: '管理画面', w: 1024, h: 900, from: 'K02 / K03', to: '—', tables: 'user_table, staff_audit_table',
    go: async (t) => { await t.admin('/admin/users.html'); await t.page.waitForSelector('#us-list .ca-item'); },
    parts: [
      ['#us-find', 'さがす（txtSearch, btnAll, btnSuspended）', '@ユーザー名・ログインID・なまえでさがす。「全員」で全員の一覧、「止めている人」で利用停止中の人だけ。'],
      ['#us-head', '一覧の見出し（lblHead）', '開いたときは全員（人数・新しく登録した順）。'],
      ['#us-list', '利用者の一覧（lstUsers）', 'なまえ・市町村・学年・登録日・最後に勉強した日・通報した人の数。利用を止める（1・3・7・30日・無期限、本人に見せる理由が必要）/ 停止をやめる。止めると部屋から出され、ログインで理由が出る。user_table・staff_audit_table。多いときは「もっと見る」。'],
    ],
  },
  {
    id: 'K05', name: '部屋', kind: '管理画面', w: 1024, h: 900, from: 'K02', to: '—', tables: 'room_table',
    go: async (t) => { await t.admin('/admin/rooms.html'); await t.page.waitForSelector('#rm-table tr'); await t.page.waitForTimeout(300); },
    parts: [
      ['#rm-new', '公式の部屋を作る（frmOfficial）', '公式の部屋は管理画面からだけ作れる。カテゴリ・内装・床・説明もえらぶ。'],
      ['#bot-form', 'ボットを出す（frmBot）', '会津の部屋に、お試し用のボットを今だけ出す（5人まで・6時間まで）。ボットはサーバーのメモリの中だけにいて、DBには書かない（記録・集計に入らない）。時間がたつと自動でいなくなる。「しまう」ですぐ消す。'],
      ['#rm-table', '部屋の一覧（lstRooms）', 'ルームID・種類・公開範囲。消せる（地域・全国の部屋は消せない）。room_table。'],
    ],
  },
  {
    id: 'K06', name: 'お問い合わせ（管理）', kind: '管理画面', w: 1024, h: 900, from: 'K02', to: '—', tables: 'contact_table, user_table',
    go: async (t) => { await t.admin('/admin/contacts.html'); await t.page.waitForTimeout(500); await t.page.click('#ca-tabs button:last-child').catch(() => {}); await t.page.waitForTimeout(500); },
    parts: [
      ['#ca-list', 'お問い合わせ（lstContacts）', '返事・状態・運営メモ（本人には見えない）。返事はアプリにとどく（メールでもらうと選んだ人にはメールも）。仮パスワードを出せる。'],
    ],
  },
  {
    id: 'K07', name: 'お知らせ（管理）', kind: '管理画面', w: 1024, h: 980, from: 'K02', to: '—', tables: 'notice_table',
    go: async (t) => { await t.admin('/admin/notices.html'); await t.page.waitForTimeout(700); },
    parts: [
      ['form', 'お知らせを書く（frmNotice）', '種類・タイトル・本文・色・リンク先・ピンどめ・重要・表示する期間。'],
    ],
  },
  {
    id: 'K08', name: '市や町に返す集計', kind: '管理画面', w: 1024, h: 900, from: 'K02', to: 'K09', tables: 'area_stat_table, survey_answer_table, study_session_table, user_table',
    go: async (t) => { await t.admin('/admin/stats.html'); await t.page.waitForSelector('#tiles > *'); await t.page.waitForTimeout(900); },
    parts: [
      ['#adm-range', '期間（txtFrom, txtTo）', 'はじめ・おわり・直近7日・直近30日をえらんで「表示」。'],
      ['#to-report', 'PDFにする（btnReport）', 'K09 市や町に渡すレポートへ（同じ期間）。'],
      ['#rebuild', '集計を作りなおす（btnRebuild）', 'area_stat_table を作りなおす（ふだんは1時間ごとに自動）。'],
      ['#tiles', '期間の合計（pnlTiles）', '勉強した人・1人あたり1週間の時間・週3日以上勉強した人の割合・閉館後の時間・数字を出していない町。'],
      ['#q-tabs', '学生の声（tblSurvey）', 'ワンタップ調査の答えを、質問ごと・町×学生の種類（中学生・高校生・大学生・専門学生・浪人生）で出す。答え5件未満か5人未満は出さない。CSV。survey_answer_table。'],
      ['#t-study', '家での勉強時間（tblStudy）', '町×学生の種類ごとの、平日1日あたりの時間（30分・1時間・2時間・3時間で区切る）と2時間以上の人の割合。5人未満は出さない。CSV。'],
      ['#heat-week', '曜日と時間帯（cnvWeek）', '曜日×時間帯ごとの勉強時間のヒートマップ。'],
      ['#t-area', '夜の居場所（tblArea）', '地区ごとの、近くの自習場所が閉まったあとに勉強した時間（地区×時間帯）。CSV。area_stat_table。'],
    ],
  },
  {
    id: 'K09', name: '市や町に渡すレポート', kind: '管理画面', w: 1024, h: 900, from: 'K08 PDFにする', to: '—', tables: 'study_session_table, survey_answer_table, user_table, area_table',
    made: '2026/12/18',
    go: async (t) => { await t.admin('/admin/report.html'); await t.page.waitForSelector('#report h1'); await t.page.waitForTimeout(600); },
    parts: [
      ['#r-from', '期間（txtFrom, txtTo）', 'K08 と同じ期間ではじまる。'],
      ['#r-area', 'だれに渡す（selArea）', '会津地域ぜんぶ / 町ごと。'],
      ['#r-print', 'PDFにする（btnPrint）', 'ブラウザの印刷で A4 の PDF にする（上のボタンなどは印刷しない）。'],
      ['#report', 'レポート（pnlReport）', '「平日、家で2時間勉強できているか」を軸にまとめる（市の目標: 中3の平日2時間以上を50%に）。1 平日1日あたりの勉強時間（学力調査と同じ区切り）、2 続いているか・いつ止まるか（週ごとの線・曜日×時間帯）、3 勉強を支えるもの（相談・幸せ度）、参考 町への気持ちと卒業後・町ごとの数字。5人未満の数字は出さない（docs/市に返すデータ.md）。'],
    ],
  },
  {
    id: 'K10', name: 'ジェムの購入（管理）', kind: '管理画面', w: 1024, h: 900, from: 'K02', to: '—', tables: 'purchase_table',
    go: async (t) => { await t.admin('/admin/purchases.html'); await t.page.waitForSelector('#pu-table tr'); },
    parts: [
      ['#pu-sub', 'いまの状態（lblMode）', 'テスト用の支払いかどうかと、今月の件数・金額。'],
      ['#pu-q', 'さがす（txtSearch）', '@ユーザー名 か ログインID。'],
      ['#pu-table', '購入の一覧（tblPurchases）', '日時・利用者・ジェム・金額・状態・取引ID。'],
    ],
  },
  {
    id: 'K11', name: 'スタッフ', kind: '管理画面', w: 1024, h: 900, from: 'K02（オーナーだけ）', to: '—', tables: 'staff_table, staff_audit_table',
    go: async (t) => { await t.admin('/admin/staff.html'); await t.page.waitForTimeout(600); },
    parts: [
      ['#sf-new', 'スタッフを足す（frmNew）', 'ログインID・なまえ・役割（オーナー / 管理者 / 見まもり / サポート）。仮パスワードを1回だけ出す。'],
      ['table, .ca-item', 'スタッフの一覧（lstStaff）', '役割を変える・止める・仮パスワード・二段階認証を外す。最後のオーナーは変えられない。'],
    ],
  },
  {
    id: 'K12', name: '操作の記録', kind: '管理画面', w: 1024, h: 900, from: 'K02', to: '—', tables: 'staff_audit_table',
    go: async (t) => { await t.admin('/admin/audit.html'); await t.page.waitForSelector('#au-table tr:nth-child(2)'); },
    parts: [
      ['#au-action', '種類（selAction）', 'ログイン・利用者・通報 などでしぼる。'],
      ['#au-table', '記録（tblAudit）', 'だれが・いつ・何を・対象・IP。消せない。'],
    ],
  },
  {
    id: 'K13', name: '自分のアカウント', kind: '管理画面', w: 1024, h: 900, made: '2026/12/14', from: 'メニュー', to: '—', tables: 'staff_table',
    go: async (t) => { await t.admin('/admin/account.html'); await t.page.waitForTimeout(500); },
    parts: [
      ['form', 'パスワードを変える（frmPassword）', '10文字以上・英字と数字。仮パスワードのときは変えるまで何もできない。'],
      ['#tf-start', '二段階認証（btn2fa）', '認証アプリ（Google Authenticator など）で QR を読みこみ、6けたのコードでオンにする。'],
    ],
  },
];
