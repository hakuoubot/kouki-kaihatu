// 丸アイコン（キャラの顔 / なし / 写真）。avatar.icon（server/icon.js）を見て canvas に描く。
//   Icon.draw(canvas, avatar, size, {full})  … full: キャラは顔だけでなく全身（プロフィールの大きい丸）
//   Icon.el(avatar, {size, report, name})    … 描いた canvas を作る。report: ほかの人の写真ならタップで大きく見る・通報
// （app.js の api, toast, me を使う）
window.Icon = (function () {
  const imgs = new Map(); // URL -> Image（同じ写真は1回だけ読む）
  const url = (ic) => `/api/icon/${ic.u}?v=${ic.v}`;
  const kind = (avatar) => (avatar && avatar.icon && avatar.icon.t) || (avatar ? 'chara' : 'none');

  function image(ic, onload) {
    const u = url(ic);
    let im = imgs.get(u);
    if (!im) { im = new Image(); im.decoding = 'async'; im.src = u; imgs.set(u, im); }
    if (!(im.complete && im.naturalWidth)) im.addEventListener('load', onload, { once: true });
    return im;
  }
  // 「なし」: 人の形だけ
  function silhouette(c, s) {
    c.fillStyle = '#E3EEE8'; c.fillRect(0, 0, s, s);
    c.fillStyle = '#A9C4B6';
    c.beginPath(); c.arc(s / 2, s * 0.4, s * 0.19, 0, 7); c.fill();
    c.beginPath(); c.ellipse(s / 2, s * 0.98, s * 0.36, s * 0.3, 0, 0, 7); c.fill();
  }
  function draw(cv, avatar, size, opt) {
    size = size || 44;
    const d = Math.min(2, window.devicePixelRatio || 1);
    cv.width = size * d; cv.height = size * d;
    const c = cv.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, size, size);
    const t = kind(avatar);
    c.save(); c.beginPath(); c.arc(size / 2, size / 2, size / 2, 0, 7); c.clip();
    if (t === 'photo') {
      const im = image(avatar.icon, () => draw(cv, avatar, size, opt));
      if (im.complete && im.naturalWidth) c.drawImage(im, 0, 0, size, size);
      else { c.fillStyle = '#E3EEE8'; c.fillRect(0, 0, size, size); }
    } else if (t === 'none') {
      silhouette(c, size);
    } else if (opt && opt.full) {
      const sc = (size - 16) / 92; // 全身（プロフィール）
      c.translate(size / 2, size - 6); c.scale(sc, sc);
      Chara.drawChar(c, Chara.REST, avatar);
    } else {
      const k = size / 44; // 顔のあたり
      c.translate(22 * k, 66 * k); c.scale(0.62 * k, 0.62 * k);
      Chara.drawChar(c, Chara.REST, avatar);
    }
    c.restore();
  }

  function el(avatar, opt) {
    opt = opt || {};
    const cv = document.createElement('canvas');
    draw(cv, avatar, opt.size || 44);
    const ic = avatar && avatar.icon;
    const mine = typeof me !== 'undefined' && me && ic && ic.u === me.userId;
    if (opt.report && ic && ic.t === 'photo' && !mine) {
      cv.className = 'ic-tap'; cv.tabIndex = 0; cv.setAttribute('role', 'button');
      cv.setAttribute('aria-label', `${opt.name || ''}さんの写真を大きく見る`);
      const open = () => view(ic, opt.name || '');
      cv.onclick = (e) => { e.stopPropagation(); open(); };
      cv.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
    } else cv.setAttribute('aria-hidden', 'true');
    return cv;
  }

  // 写真を通報する理由をえらぶ。その他は書きこみ（必須）。えらんだ理由は report_table.detail に入る
  const REASONS = ['本人ではない人の写真（なりすまし）', 'はずかしい・こわい写真', '住所や学校など個人情報が写っている',
    '悪口・いやがらせ', '宣伝・連絡先が写っている'];
  function askReason(name) {
    let d = document.getElementById('ic-report');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'ic-report'; d.className = 'ic-report';
      d.innerHTML = `<form class="report" method="dialog">
        <h2></h2><p class="small">通報したことは相手に知らされません。</p>
        ${REASONS.map((r) => `<label><input type="radio" name="reason" value="${r}"> ${r}</label>`).join('')}
        <label><input type="radio" name="reason" value="その他"> その他</label>
        <textarea name="other" maxlength="80" placeholder="どんなところがよくないか書いてください（80文字まで）" hidden></textarea>
        <button class="btn" type="submit">通報する</button>
        <button class="btn ghost-s" type="button" data-act="cancel">やめる</button></form>`;
      d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
      document.body.append(d);
    }
    const f = d.querySelector('form'), other = f.elements.other;
    f.reset(); other.hidden = true;
    d.querySelector('h2').textContent = name ? `${name}さんの写真を通報` : '写真を通報';
    f.onchange = () => { other.hidden = f.elements.reason.value !== 'その他'; if (!other.hidden) other.focus(); };
    return new Promise((resolve) => {
      let out = null;
      f.onsubmit = (e) => {
        const v = f.elements.reason.value, t = other.value.trim();
        if (!v) { e.preventDefault(); return toast('理由をえらんでください'); }
        if (v === 'その他' && !t) { e.preventDefault(); other.focus(); return toast('その他の理由を書いてください'); }
        out = v === 'その他' ? `その他：${t}` : v;
      };
      d.querySelector('[data-act=cancel]').onclick = () => d.close();
      d.onclose = () => resolve(out);
      d.showModal();
    });
  }

  // ほかの人の写真を大きく見る。いやな写真なら通報できる（ちがう3人から通報されると自動ではずれる）
  function view(ic, name) {
    let dlg = document.getElementById('ic-view');
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.id = 'ic-view'; dlg.className = 'ic-view';
      dlg.innerHTML = `<img alt=""><p class="nm"></p>
        <button type="button" class="btn ghost-s" data-act="report">この写真を通報する</button>
        <button type="button" class="btn" data-act="close">とじる</button>`;
      dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
      document.body.append(dlg);
    }
    dlg.querySelector('img').src = url(ic);
    dlg.querySelector('img').alt = `${name}さんの写真`;
    dlg.querySelector('.nm').textContent = name ? `${name}さん` : '';
    const rp = dlg.querySelector('[data-act=report]');
    rp.disabled = false; rp.textContent = 'この写真を通報する';
    rp.onclick = async () => {
      const detail = await askReason(name);
      if (detail == null) return;
      rp.disabled = true;
      try { await api(`/icon/${ic.u}/report`, { detail }); toast('通報しました。運営が確認します'); dlg.close(); }
      catch (e) { rp.disabled = false; toast(e.message); }
    };
    dlg.querySelector('[data-act=close]').onclick = () => dlg.close();
    dlg.showModal();
  }

  // えらんだ写真を、まん中で正方形に切って 256×256 の JPEG にする（100KB をこえないように）
  async function shrink(file) {
    const src = URL.createObjectURL(file);
    try {
      const im = new Image(); im.src = src;
      await im.decode();
      const s = Math.min(im.naturalWidth, im.naturalHeight);
      if (!s) throw new Error();
      const cv = document.createElement('canvas'); cv.width = cv.height = 256;
      const c = cv.getContext('2d');
      c.fillStyle = '#fff'; c.fillRect(0, 0, 256, 256);
      c.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, 256, 256);
      for (const q of [0.85, 0.7, 0.5]) {
        const data = cv.toDataURL('image/jpeg', q);
        if (data.length * 0.75 < 95 * 1024) return data;
      }
      throw new Error();
    } catch (e) { throw new Error('この写真は使えませんでした。べつの写真をえらんでください'); }
    finally { URL.revokeObjectURL(src); }
  }

  return { draw, el, kind, shrink };
})();
