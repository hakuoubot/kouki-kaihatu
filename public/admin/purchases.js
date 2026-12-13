// ジェムの購入（テスト用の支払いだけ）。お問い合わせの確認に使う
(() => {
  const { $, api, esc, when, toast } = A;
  const ST = ['手続き中', '支払い済み', '返金', '取り消し'];
  const MODE = { stripe_test: 'Stripe テストモード', demo: 'アプリの中のテスト用の支払い', off: '購入は止めています', live_refused: '本物のキーが入っているので止めています' };
  async function load() {
    const d = await api('/admin/purchases?q=' + encodeURIComponent($('pu-q').value));
    $('pu-sub').textContent = `いま: ${MODE[d.mode] || d.mode} ・ 今月の支払い済み ${d.month.count}件 ${d.month.yen.toLocaleString()}円（本物のお金は動いていません）`;
    $('pu-table').innerHTML = '<tr><th>日時</th><th>利用者</th><th>ジェム</th><th>金額</th><th>支払い</th><th>状態</th><th>取引ID</th></tr>' +
      d.items.map((p) => `<tr><td>${when(p.at)}</td><td>${esc(p.user)}</td><td>${p.gems}</td><td>${p.yen}円</td><td>${p.store === 'demo' ? 'テスト（アプリ内）' : 'Stripe テスト'}</td>
        <td>${ST[p.status] || p.status}</td><td class="wrap">${esc(p.ref)}</td></tr>`).join('');
  }
  $('pu-f').onsubmit = (e) => { e.preventDefault(); load().catch((x) => toast(x.message)); };
  load().catch((x) => toast(x.message));
})();
