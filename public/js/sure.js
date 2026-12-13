// 「本当に〜しますか？」の確認を、画面の真ん中に出す（ボタンの文字を変える2回タップ式のかわり）
// 使い方: if (await Sure.ask({ title: '本当に消しますか？', text: '…', ok: '消す' })) { … }
// <dialog> の showModal で出すので、ほかのダイアログの上にも重なる
const Sure = (() => {
  let dlg;
  function build() {
    dlg = document.createElement('dialog');
    dlg.className = 'sure-dlg';
    dlg.setAttribute('role', 'alertdialog');
    dlg.innerHTML = '<h2></h2><p class="small"></p><div class="res-btns">'
      + '<button type="button" class="btn danger" data-v="1"></button>'
      + '<button type="button" class="btn sub" data-v="0">キャンセル</button></div>';
    document.body.append(dlg);
  }
  function ask({ title, text = '', ok = 'はい', danger = true }) {
    if (!dlg) build();
    if (dlg.open) dlg.close('0');
    dlg.querySelector('h2').textContent = title;
    const p = dlg.querySelector('p'); p.textContent = text; p.hidden = !text;
    const okb = dlg.querySelector('[data-v="1"]'); okb.textContent = ok; okb.classList.toggle('danger', danger);
    return new Promise((resolve) => {
      dlg.querySelectorAll('button').forEach((b) => (b.onclick = () => dlg.close(b.dataset.v)));
      // まわり（暗いところ）をタップしたら「やめる」
      dlg.onclick = (e) => { if (e.target === dlg) dlg.close('0'); };
      dlg.onclose = () => resolve(dlg.returnValue === '1');
      dlg.returnValue = '0';
      dlg.showModal();
      dlg.querySelector('[data-v="0"]').focus();
    });
  }
  return { ask };
})();
