// G18 設定 / G19 パスワード変更 / G20 退会 / G21 ブロック一覧（app.js の $, api, show, toast, esc を使う）
(function () {
  // 利用規約など（本番では正式な文書に差しかえる）
  const DOCS = {
    terms: ['利用規約（ようやく）', [
      'StudyNest は、地域の高校生がいっしょに勉強するためのアプリです。',
      'ほかの人の悪口、連絡先の交換、会う約束はしません。',
      '本名や学校名、住所は書きません。',
      'ルールを守らない人は、使えなくなることがあります。',
      '（本番では正式な規約を入れます）']],
    privacy: ['プライバシーポリシー（ようやく）', [
      '集めるもの: ログインID、ユーザー名、なまえ、学年、市町村、勉強した時間、チャット、ワンタップ調査の答え。',
      '市や町に返すのは、市町村ごとに集計した数だけで、5人未満の町は出しません。',
      '住所や学校名、位置情報は集めません。',
      '退会すると、ログインID・ユーザー名・なまえ・キャラ・きせかえ・友だちは消します。勉強した時間と調査の答えは、だれのものか分からない形で集計にだけ残します。',
      '（本番では正式な文書を入れます）']],
    contact: ['お問い合わせ', [
      'こまったこと、まちがい、パスワードを忘れたときは、招待してくれた人（運営）に連絡してください。',
      '（本番では問い合わせフォームを入れます）']],
  };
  function openDoc(key) {
    const d = DOCS[key]; if (!d) return;
    $('doc-title').textContent = d[0];
    $('doc-body').innerHTML = d[1].map((t) => `<p>${esc(t)}</p>`).join('');
    $('doc').hidden = false;
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-doc]');
    if (!b) return;
    e.preventDefault(); openDoc(b.dataset.doc);
  });
  $('doc-close').onclick = () => ($('doc').hidden = true);

  // ---------- G18 設定 ----------
  let st = null;
  async function openSettings() {
    try { st = await api('/settings'); } catch (e) { return toast(e.message); }
    show('settings');
    $('st-login').textContent = st.loginId;
    $('st-user').textContent = '@' + st.username;
    $('st-block-n').textContent = st.blockCount + '人';
    $('st-share').checked = st.shareTimeline;
    document.querySelectorAll('[data-notify]').forEach((c) => (c.checked = !!st.notify[c.dataset.notify]));
  }
  $('to-settings').onclick = openSettings;
  $('st-back').onclick = () => $('to-profile').onclick();
  $('st-share').onchange = async (e) => {
    const on = e.target.checked;
    try { await api('/records/share', { share: on }); toast(on ? '「タイムラインに出す」をはじめからチェックします' : '「タイムラインに出す」をはじめはチェックしません'); }
    catch (er) { e.target.checked = !on; toast(er.message); }
  };
  document.querySelectorAll('[data-notify]').forEach((c) => (c.onchange = async () => {
    try { await api('/settings/notify', { key: c.dataset.notify, on: c.checked }); toast(c.checked ? 'お知らせをオンにしました' : 'お知らせをオフにしました');
      if (c.dataset.notify === 'event' && window.EventTime) EventTime.setNotify(c.checked); }
    catch (er) { c.checked = !c.checked; toast(er.message); }
  }));
  $('st-logout').onclick = async () => { await api('/logout', {}).catch(() => {}); location.reload(); };

  // ---------- G19 パスワードを変える ----------
  const fail = (id, m) => { $(id).textContent = m; $(id).hidden = false; };
  $('st-pw').onclick = () => {
    $('pw-form').reset(); $('pw-err').hidden = true; $('pw-user').value = st?.loginId || '';
    $('pw').hidden = false; $('pw-old').focus();
  };
  $('pw-cancel').onclick = () => ($('pw').hidden = true);
  $('pw-form').onsubmit = async (e) => {
    e.preventDefault();
    const o = $('pw-old').value, n = $('pw-new').value;
    if (!o) return fail('pw-err', 'いまのパスワードを入れてください');
    if (n.length < 8 || !/[A-Za-z]/.test(n) || !/\d/.test(n)) return fail('pw-err', '新しいパスワードは8文字以上で、英字と数字をまぜてください');
    if (n !== $('pw-new2').value) return fail('pw-err', '新しいパスワードが一致しません');
    try { await api('/settings/password', { oldPassword: o, newPassword: n }); $('pw').hidden = true; toast('パスワードを変えました'); }
    catch (er) { fail('pw-err', er.message); }
  };

  // ---------- G20 退会する ----------
  $('st-delete').onclick = () => { $('del-form').reset(); $('del-err').hidden = true; $('del').hidden = false; };
  $('del-cancel').onclick = () => ($('del').hidden = true);
  $('del-form').onsubmit = async (e) => {
    e.preventDefault();
    if (!$('del-pw').value) return fail('del-err', 'パスワードを入れてください');
    if (!$('del-ok').checked) return fail('del-err', '確認のチェックを入れてください');
    try {
      await api('/settings/delete', { password: $('del-pw').value, confirm: true });
      $('del').hidden = true; toast('退会しました。いままでありがとう');
      setTimeout(() => location.reload(), 1600);
    } catch (er) { fail('del-err', er.message); }
  };

  // ---------- G21 ブロックした人 ----------
  function face(avatar) {
    const cv = document.createElement('canvas'), d = Math.min(2, window.devicePixelRatio || 1);
    cv.width = 44 * d; cv.height = 44 * d; cv.setAttribute('aria-hidden', 'true');
    if (avatar) {
      const c = cv.getContext('2d');
      c.setTransform(d, 0, 0, d, 0, 0);
      c.save(); c.beginPath(); c.arc(22, 22, 22, 0, 7); c.clip();
      c.translate(22, 66); c.scale(0.62, 0.62); Chara.drawChar(c, Chara.REST, avatar); c.restore();
    }
    return cv;
  }
  async function openBlocks() {
    let list;
    try { list = await api('/blocks'); } catch (e) { return toast(e.message); }
    show('blocks');
    const box = $('bk-list'); box.textContent = '';
    if (!list.length) { box.innerHTML = '<p class="small">ブロックしている人はいません</p>'; return; }
    list.forEach((p) => {
      const row = document.createElement('div'); row.className = 'fr-row';
      const who = document.createElement('div'); who.className = 'who';
      who.innerHTML = `<div class="nm">${esc(p.nickname)}</div><div class="meta">${esc([p.areaName, p.since + 'にブロック'].filter(Boolean).join(' ・ '))}</div>`;
      const bs = document.createElement('div'); bs.className = 'btns';
      const un = document.createElement('button'); un.type = 'button'; un.className = 'fr-btn sub'; un.textContent = '解除';
      un.onclick = async () => {
        if (un.dataset.sure !== '1') { un.dataset.sure = '1'; un.textContent = '本当に解除？'; return; } // 2回目のタップで実行
        try { await api(`/blocks/${p.userId}/unblock`, {}); toast(`${p.nickname}さんのブロックを解除しました`); openBlocks(); }
        catch (e) { toast(e.message); }
      };
      bs.append(un); row.append(face(p.avatar), who, bs); box.append(row);
    });
  }
  $('st-blocks').onclick = openBlocks;
  $('bk-back').onclick = openSettings;
})();
