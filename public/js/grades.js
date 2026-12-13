// 学年の選択肢（画面とサーバーで同じものを使う）。user_table.grade に入る番号
//   高校は 1〜3（市や町に返す集計で使うので番号はそのまま）、4=中学生（学年なし・前の選択肢）、9=その他
//   中学 11〜13、大学 21〜24、大学院 25、専門学校 31〜33、浪人生 41
(function (root) {
  const KINDS = [
    { id: 'jh', name: '中学生', years: [[11, '1年'], [12, '2年'], [13, '3年']] },
    { id: 'hs', name: '高校生', years: [[1, '1年'], [2, '2年'], [3, '3年']] },
    { id: 'un', name: '大学生', years: [[21, '1年'], [22, '2年'], [23, '3年'], [24, '4年'], [25, '大学院']] },
    { id: 'vc', name: '専門学生', years: [[31, '1年'], [32, '2年'], [33, '3年']] },
    { id: 'rn', name: '浪人生', code: 41 },
    { id: 'ot', name: 'その他', code: 9 },
  ];
  const NAME = { 4: '中学生' };
  const KIND_OF = { 4: 'jh' };
  for (const k of KINDS) {
    if (k.code) { NAME[k.code] = k.name; KIND_OF[k.code] = k.id; }
    for (const [c, y] of k.years || []) {
      NAME[c] = k.id === 'hs' ? '高校' + y : k.id === 'jh' ? '中学' + y : k.id === 'vc' ? '専門' + y : y === '大学院' ? '大学院生' : '大学' + y;
      KIND_OF[c] = k.id;
    }
  }
  const Grades = { KINDS, NAME, KIND_OF, CODES: Object.keys(NAME).map(Number) };
  if (typeof module !== 'undefined' && module.exports) module.exports = Grades;
  else root.Grades = Grades;
})(this);
