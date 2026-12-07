// 勉強の記録につける「教科」の選択肢（画面とサーバーで同じものを使う）
// 教科と内容は、本人の記録とタイムラインにだけ出す。市町への集計（area_stat_table・管理者画面）には使わない
(function (root) {
  const Subjects = {
    LIST: ['国語', '数学', '英語', '理科', '社会', '情報', '小論文・面接', '資格・検定', 'その他'],
    MEMO_MAX: 100, // 「二次関数」など、なにを勉強したか（勉強おわりの画面で書く。部屋の中では20文字まで）
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Subjects;
  else root.Subjects = Subjects;
})(this);
