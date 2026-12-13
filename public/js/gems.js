// ジェムを買う（app.js の $, api, toast, esc を使う）。テスト用の支払いだけ（server/gems.js）
//  stripe_test … Stripe のテスト用の支払い画面へ行って、もどってくる（テスト用カード 4242 4242 4242 4242）
//  demo        … この画面の中の「支払う（テスト）」で買える
const Gems = (function () {
  let info = null, pending = null;
  async function open() {
    try { info = await api('/gems'); } catch (e) { return toast(e.message); }
    $('gm-test').hidden = !info.test;
    $('gm-pay').hidden = true; pending = null; $('gm-packs').hidden = false; $('gm-left').hidden = false;
    if (info.mode === 'off') {
      $('gm-packs').innerHTML = '<li class="small">ジェムの購入はじゅんび中です。</li>';
      $('gm-left').textContent = '';
    } else {
      $('gm-packs').innerHTML = info.packs.map((p) => `<li><button type="button" class="gm-pack" data-pack="${p.id}" ${p.ok ? '' : 'disabled'}>
        <b>💎 ${p.gems}</b><span>${p.yen}円</span></button></li>`).join('');
      $('gm-left').textContent = `1か月に${info.limit}円まで（今月はあと${info.left}円）`;
      $('gm-packs').querySelectorAll('[data-pack]').forEach((b) => (b.onclick = () => buy(b.dataset.pack)));
    }
    $('gm-dlg').hidden = false;
  }
  async function buy(pack) {
    let r;
    try { r = await api('/gems/checkout', { pack }); } catch (e) { return toast(e.message); }
    if (r.url) { location.href = r.url; return; } // Stripe の支払い画面へ
    const p = info.packs.find((x) => x.id === pack);
    pending = r.purchaseId;
    $('gm-pay-what').textContent = `ジェム ${p.gems}（${p.yen}円）`;
    $('gm-packs').hidden = true; $('gm-left').hidden = true;
    $('gm-pay').hidden = false;
  }
  async function demo(cancel) {
    if (!pending) return;
    const id = pending; pending = null;
    try {
      const r = await api('/gems/demo-pay', { purchaseId: id, cancel });
      if (!cancel && r.gems) toast(`ジェムが ${r.gems} ふえました`);
    } catch (e) { toast(e.message); }
    $('gm-pay').hidden = true;
    done();
  }
  function done() { $('gm-dlg').hidden = true; if (!$('scr-gacha').hidden) Gacha.refresh(); }
  // Stripe の支払い画面からもどってきたとき（/?gems=done&sid=… か /?gems=cancel）
  async function returned() {
    const q = new URLSearchParams(location.search), st = q.get('gems');
    if (!st) return;
    history.replaceState(null, '', location.pathname);
    if (st === 'cancel') return toast('購入をやめました');
    try {
      const r = await api('/gems/confirm', { sid: q.get('sid') });
      toast(r.pending ? '支払いを確認しています。少したってからガチャの画面を見てください' : r.already ? 'ジェムはもうふえています' : `ジェムが ${r.gems} ふえました`);
    } catch (e) { toast(e.message); }
    Gacha.open();
  }
  $('gm-buy').onclick = open;
  $('gm-close').onclick = () => { if (pending) demo(true); $('gm-dlg').hidden = true; };
  $('gm-pay-ok').onclick = () => demo(false);
  $('gm-pay-no').onclick = () => demo(true);
  return { open, returned };
})();
