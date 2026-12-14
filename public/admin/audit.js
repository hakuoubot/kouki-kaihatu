// 操作の記録（だれが・いつ・何をしたか）
(() => {
  const { $, api, esc, when, toast } = A;
  const NAME = { login: 'ログイン', login_failed: 'ログイン失敗', logout: 'ログアウト', setup_failed: '最初の管理者づくり失敗',
    'staff.setup_owner': '最初のオーナーを作った', 'staff.create': 'スタッフを足した', 'staff.role': '役割を変えた', 'staff.activate': 'スタッフをもどした',
    'staff.deactivate': 'スタッフを止めた', 'staff.reset_password': '仮パスワードを出した', 'staff.reset_2fa': '二段階認証を外した',
    'self.password': '自分のパスワードを変えた', 'self.2fa_on': '二段階認証をつけた', 'self.2fa_off': '二段階認証を外した',
    'user.suspend': '利用を止めた', 'user.unsuspend': '停止をやめた', 'user.temp_password': '利用者の仮パスワードを出した',
    'report.status': '通報の状態', 'report.view_chat': '通報のチャットを見た', 'contact.update': 'お問い合わせ',
    'notice.create': 'お知らせを書いた', 'notice.update': 'お知らせを直した', 'notice.delete': 'お知らせを消した',
    'icon.remove': '写真を外した', 'icon.ok': '写真を問題なしにした', 'room.create': '公式の部屋を作った', 'room.delete': '部屋を消した' };
  let page = 0;
  async function load(more) {
    page = more ? page + 1 : 0;
    const d = await api(`/admin/audit?page=${page}&action=${encodeURIComponent($('au-action').value)}`);
    const rows = d.items.map((a) => `<tr><td>${when(a.at)}</td><td>${esc(a.staff || '—')}</td><td>${esc(NAME[a.action] || a.action)}</td><td>${esc(a.target || '')}</td><td class="wrap">${esc(a.detail || '')}</td><td>${esc(a.ip || '')}</td></tr>`).join('');
    if (!more) $('au-table').innerHTML = '<tr><th>日時</th><th>だれが</th><th>何を</th><th>対象</th><th>内容</th><th>IP</th></tr>';
    $('au-table').insertAdjacentHTML('beforeend', rows);
    $('au-more').hidden = d.items.length < 100;
  }
  $('au-action').onchange = () => load().catch((x) => toast(x.message));
  $('au-more').onclick = () => load(true).catch((x) => toast(x.message));
  load().catch((x) => toast(x.message));
})();
