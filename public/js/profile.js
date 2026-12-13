// G12 プロフィール と G24 記録（app.js の $, api, show, toast, esc, me, openLobby, openChara を使う）
(function () {
  const GRADE_NAME = Grades.NAME; // public/js/grades.js

  // 学年: 区分（中学生・高校生・大学生・専門学生・浪人生・その他）をえらぶと、その学年が出る
  const kindSel = $('pf-kind'), yearSel = $('pf-year');
  kindSel.innerHTML = '<option value="">えらばない</option>' + Grades.KINDS.map((k) => `<option value="${k.id}">${k.name}</option>`).join('');
  function fillYears(kindId, code) {
    const k = Grades.KINDS.find((x) => x.id === kindId);
    yearSel.hidden = !(k && k.years);
    if (yearSel.hidden) { yearSel.innerHTML = ''; return; }
    yearSel.innerHTML = '<option value="">学年をえらぶ</option>' + k.years.map(([c, y]) => `<option value="${c}">${y}</option>`).join('');
    yearSel.value = code != null && k.years.some(([c]) => c === code) ? String(code) : '';
  }
  kindSel.onchange = () => fillYears(kindSel.value, null);
  function setGrade(code) {
    const kind = code == null ? '' : Grades.KIND_OF[code] || '';
    kindSel.value = kind; fillYears(kind, code);
  }
  // 保存する番号。中学生で学年をえらんでいなければ 4（前からある「中学生」）
  function gradeValue() {
    const k = Grades.KINDS.find((x) => x.id === kindSel.value);
    if (!k) return '';
    if (k.code) return k.code;
    if (yearSel.value) return Number(yearSel.value);
    return k.id === 'jh' ? 4 : undefined;
  }
  const WD = ['日', '月', '火', '水', '木', '金', '土'];
  let pf = null, draftGoals = new Set(), confirmAdmin = false;

  // 'YYYY-MM-DD'（日本の日付）の曜日。端末の時間帯に左右されないよう UTC で数える
  const weekday = (ymd) => new Date(ymd + 'T00:00:00Z').getUTCDay();
  function mins(m) {
    m = Math.round(m || 0);
    return m >= 60 ? Math.floor(m / 60) + '時間' + (m % 60 ? (m % 60) + '分' : '') : m + '分';
  }

  // ---------- G12 プロフィール ----------
  // 大きい丸アイコン（キャラは全身）と、キャラの顔・なし・写真のボタン
  function drawAvatar() {
    Icon.draw($('pf-av'), me.avatar, 120, { full: true });
    const t = Icon.kind(me.avatar);
    document.querySelectorAll('#pf-icon-btns button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.t === t)));
  }
  async function setIcon(type, image) {
    const btns = document.querySelectorAll('#pf-icon-btns button');
    btns.forEach((b) => (b.disabled = true));
    try {
      const r = await api('/me/icon', { type, image });
      me.avatar = Object.assign({}, me.avatar, { icon: r.icon });
      drawAvatar(); drawMeFace();
      toast(type === 'photo' ? '写真をアイコンにしました' : type === 'none' ? 'アイコンをなしにしました' : 'アイコンをキャラの顔にしました');
    } catch (e) { toast(e.message); }
    finally { btns.forEach((b) => (b.disabled = false)); }
  }
  // 大きい丸（右下のカメラ）を押すと、アイコンをかえるメニュー
  $('pf-av-btn').onclick = () => $('pf-icon-dlg').showModal();
  $('pf-icon-close').onclick = () => $('pf-icon-dlg').close();
  $('pf-icon-dlg').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  document.querySelectorAll('#pf-icon-btns button').forEach((b) => {
    b.onclick = () => {
      $('pf-icon-dlg').close();
      if (b.dataset.t === 'photo') $('pf-icon-file').click(); else setIcon(b.dataset.t);
    };
  });
  $('pf-icon-file').onchange = async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try { await setIcon('photo', await Icon.shrink(f)); } catch (er) { toast(er.message); }
  };
  function showHead() {
    $('pf-name-show').textContent = pf.nickname;
    $('pf-id-show').textContent = ['@' + pf.username, GRADE_NAME[pf.grade], pf.areaName].filter(Boolean).join(' ・ ');
    const names = pf.goalOptions.filter((g) => pf.goals.includes(g.id)).map((g) => g.name);
    const bio = $('pf-bio-show');
    bio.textContent = (pf.bio || '') + (names.length ? (pf.bio ? '\n' : '') + '目標: ' + names.join('・') : '');
    bio.hidden = !bio.textContent;
    $('pf-total').textContent = mins(pf.totalMinutes);
    $('pf-streak').textContent = pf.streakDays + '日';
  }
  function renderGoals() {
    const groups = [];
    pf.goalOptions.forEach((g) => {
      let gr = groups.find((x) => x.name === g.grp);
      if (!gr) groups.push((gr = { name: g.grp, items: [] }));
      gr.items.push(g);
    });
    const box = $('pf-goals'); box.textContent = '';
    groups.forEach((gr) => {
      const w = document.createElement('div'); w.className = 'gl-group';
      const h = document.createElement('div'); h.className = 'gl-h'; h.textContent = gr.name;
      const chips = document.createElement('div'); chips.className = 'gl-chips';
      gr.items.forEach((g) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = g.name;
        b.setAttribute('aria-pressed', String(draftGoals.has(g.id)));
        b.onclick = () => {
          if (draftGoals.has(g.id)) draftGoals.delete(g.id); else draftGoals.add(g.id);
          b.setAttribute('aria-pressed', String(draftGoals.has(g.id)));
          countGoals();
        };
        chips.append(b);
      });
      w.append(h, chips); box.append(w);
    });
    if (!groups.length) box.innerHTML = '<p class="small">目標の選択肢がまだありません</p>';
    countGoals();
  }
  function countGoals() { $('pf-goal-n').textContent = draftGoals.size ? `　${draftGoals.size}個えらんでいます` : ''; }
  function fillForm() {
    $('pf-nick').value = pf.nickname;
    $('pf-user').value = pf.username;
    setGrade(pf.grade);
    $('pf-area').value = pf.areaCode;
    $('pf-showtown').checked = pf.showTown;
    $('pf-bio').value = pf.bio;
    draftGoals = new Set(pf.goals);
    renderGoals();
    $('pf-err').hidden = true; confirmAdmin = false; $('pf-save').textContent = '保存する';
  }

  async function openProfile() {
    show('profile');
    drawAvatar();
    try {
      const [p, areas] = await Promise.all([api('/profile'), api('/areas')]);
      pf = p;
      $('pf-area').innerHTML = areas.map((a) => `<option value="${esc(a.area_code)}">${esc(a.area_name)}</option>`).join('');
      showHead(); fillForm();
    } catch (e) { toast(e.message); }
  }

  $('pf-form').oninput = () => {
    $('pf-err').hidden = true;
    if (confirmAdmin) { confirmAdmin = false; $('pf-save').textContent = '保存する'; }
  };
  $('pf-form').onsubmit = async (e) => {
    e.preventDefault();
    const err = $('pf-err');
    const fail = (m) => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
    if (gradeValue() === undefined) return fail('学年をえらんでください（区分だけでなく、何年かも）');
    const body = {
      nickname: $('pf-nick').value.trim(), username: $('pf-user').value.trim().replace(/^@/, ''),
      grade: gradeValue(), areaCode: $('pf-area').value, showTown: $('pf-showtown').checked,
      bio: $('pf-bio').value.trim(), goals: [...draftGoals], confirmAdmin,
    };
    if (!body.nickname) return fail('なまえを入れてください');
    if (!/^[A-Za-z0-9_]{4,15}$/.test(body.username)) return fail('ユーザー名は半角の英数字と _ で4〜15文字です');
    $('pf-save').disabled = true;
    try {
      const res = await fetch('/api/profile', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.needConfirm) { confirmAdmin = true; $('pf-save').textContent = 'それでも変える'; }
        return fail(data.error || 'エラーが起きました');
      }
      me.nickname = data.nickname; $('me-name').textContent = data.nickname;
      toast('プロフィールを保存しました');
      pf = await api('/profile');
      showHead(); fillForm();
    } catch (e2) { fail(e2.message); } finally { $('pf-save').disabled = false; }
  };
  $('to-profile').onclick = openProfile;
  $('pf-back').onclick = () => openLobby();
  $('pf-chara').onclick = () => openChara(false);

  // ---------- G24 記録 ----------
  async function openLog() {
    show('log');
    let r;
    try { r = await api('/records'); } catch (e) { return toast(e.message); }
    $('lg-total').textContent = mins(r.totalMinutes);
    $('lg-week').textContent = mins(r.weekMinutes);
    $('lg-streak').textContent = r.streakDays + '日';
    $('lg-best').textContent = mins(r.bestDayMinutes);
    $('lg-share').checked = r.shareTimeline;
    const max = Math.max(60, ...r.week.map((w) => w.minutes));
    const ch = $('lg-chart'); ch.textContent = '';
    r.week.forEach((w, i) => {
      const today = i === r.week.length - 1;
      const day = today ? '今日' : WD[weekday(w.date)];
      const col = document.createElement('div'); col.className = 'col' + (today ? ' today' : '');
      col.innerHTML = `<span class="v">${w.minutes ? (w.minutes / 60).toFixed(1) + 'h' : ''}</span>` +
        `<div class="bar2" style="height:${Math.round((w.minutes / max) * 80)}px"></div><span class="d">${day}</span>`;
      col.title = `${w.date} ${mins(w.minutes)}`;
      ch.append(col);
    });
    ch.setAttribute('aria-label', 'この7日間の日ごとの勉強時間: ' + r.week.map((w) => `${w.date.slice(5)} ${mins(w.minutes)}`).join('、'));
    // 教科ごと（この30日間）
    const sb = $('lg-subj'); sb.textContent = '';
    const smax = Math.max(1, ...r.bySubject.map((b) => b.minutes));
    if (!r.bySubject.length) sb.innerHTML = '<p class="small">この30日間の記録はまだありません</p>';
    r.bySubject.forEach((b) => {
      const row = document.createElement('div'); row.className = 'row' + (b.subject ? '' : ' none');
      const n = document.createElement('span'); n.textContent = b.subject || '教科なし';
      const bar = document.createElement('div'); bar.className = 'bar'; bar.style.width = Math.round((b.minutes / smax) * 100) + '%';
      const v = document.createElement('b'); v.textContent = mins(b.minutes);
      row.append(n, bar, v); sb.append(row);
    });
    if (r.bySubject.some((b) => !b.subject)) {
      const p = document.createElement('p'); p.className = 'small'; p.textContent = '教科はえらばなくても記録されます。席に座っている間に、タイマーの下のボタンからえらべます';
      sb.append(p);
    }
    // さいきんの記録: なにを勉強したか（教科・内容）を先に出す
    const list = $('lg-list'); list.textContent = '';
    if (!r.recent.length) list.innerHTML = '<p class="small">まだ記録がありません。部屋で席に座ると記録されます</p>';
    r.recent.forEach((s) => {
      const [, mo, da] = s.startedAt.slice(0, 10).split('-').map(Number);
      const row = document.createElement('div');
      const label = document.createElement('span');
      const what = document.createElement('span'); what.className = 'what';
      what.textContent = s.subject || '教科なし';
      if (s.memo) { const m = document.createElement('small'); m.textContent = ' ・ ' + s.memo; what.append(m); }
      label.append(what, document.createElement('br'),
        document.createTextNode(`${mo}月${da}日（${WD[weekday(s.startedAt.slice(0, 10))]}）${s.startedAt.slice(11)}`));
      if (s.cheers) { const c = document.createElement('span'); c.className = 'chr'; c.textContent = `♥ いいね ${s.cheers}`; label.append(c); }
      const b = document.createElement('b'); b.textContent = mins(s.minutes);
      row.append(label, b); list.append(row);
    });
  }

  // ---------- タイムライン（同じ目標の人・友だち） ----------
  let lseg = 'me', tlGoal = 0;
  function setSeg(seg) {
    lseg = seg;
    document.querySelectorAll('[data-lseg]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lseg === seg)));
    $('lg-me').hidden = seg !== 'me';
    $('lg-tl').hidden = seg === 'me';
    if (seg === 'me') openLog(); else loadTimeline();
  }
  document.querySelectorAll('[data-lseg]').forEach((b) => (b.onclick = () => setSeg(b.dataset.lseg)));
  function when(at) {
    const [, mo, da] = at.slice(0, 10).split('-').map(Number);
    const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
    const yest = new Date(Date.now() + 9 * 3600000 - 86400000).toISOString().slice(0, 10);
    const d = at.slice(0, 10) === today ? '今日' : at.slice(0, 10) === yest ? '昨日' : `${mo}月${da}日（${WD[weekday(at.slice(0, 10))]}）`;
    return `${d} ${at.slice(11)}`;
  }
  async function loadTimeline() {
    const seg = lseg, box = $('tl-list'), head = $('tl-head'), filter = $('tl-filter'), note = $('tl-note');
    box.innerHTML = '<p class="small">読みこみ中…</p>';
    let r;
    try { r = await api(`/timeline?kind=${seg}` + (seg === 'goal' && tlGoal ? `&goal=${tlGoal}` : '')); } catch (e) { box.textContent = ''; return toast(e.message); }
    if (seg !== lseg) return; // 読みこみ中に切りかえた
    box.textContent = ''; filter.textContent = '';
    if (seg === 'goal') {
      if (tlGoal && !r.goals.some((g) => g.id === tlGoal)) tlGoal = 0;
      head.textContent = 'あなたの目標: ' + (r.goals.length ? r.goals.length + '個' : 'まだ選んでいません');
      filter.hidden = !r.goals.length;
      [{ id: 0, name: 'すべて' }, ...r.goals].forEach((g) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = g.name;
        b.setAttribute('aria-pressed', String(g.id === tlGoal));
        b.onclick = () => { tlGoal = g.id; loadTimeline(); };
        filter.append(b);
      });
      note.textContent = '目標はプロフィールでいくつでも選べます。勉強おわりに「タイムラインに出す」をえらんだ、この7日間の記録だけが出ます（あなたの記録も出ます）。';
      if (!r.goals.length) {
        box.innerHTML = '<p class="fr-empty">プロフィールで目標を選ぶと、同じ目標の人の記録が見られます</p>';
        const go = document.createElement('button'); go.type = 'button'; go.className = 'btn'; go.textContent = 'プロフィールで目標をえらぶ';
        go.onclick = openProfile; box.append(go);
        return;
      }
    } else {
      head.textContent = '友だちの記録';
      filter.hidden = true;
      note.textContent = '友だちが「タイムラインに出す」をえらんだ、この7日間の記録が出ます（あなたの記録も出ます）。';
    }
    if (!r.items.length) {
      box.innerHTML = `<p class="fr-empty">${r.noFriends ? 'まだ友だちがいません。「友だち」から追加しよう' : 'この7日間の記録はまだありません'}</p>`;
      return;
    }
    r.items.forEach((it) => {
      const row = document.createElement('div'); row.className = 'tl-item';
      row.append(Friends.face(it.avatar, it.nickname));
      const body = document.createElement('div'); body.className = 'body';
      const top = document.createElement('div');
      const nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = it.nickname;
      const meta = document.createElement('span'); meta.className = 'meta'; meta.textContent = when(it.at);
      if (it.mine) { const t = document.createElement('span'); t.className = 'me-tag'; t.textContent = '（あなた）'; nm.append(t); }
      top.append(nm, meta);
      const txt = document.createElement('div'); txt.className = 'txt';
      txt.append(document.createTextNode(it.subject ? it.subject + 'を ' : ''));
      const m = document.createElement('b'); m.textContent = mins(it.minutes);
      txt.append(m, document.createTextNode(' 勉強しました'));
      body.append(top, txt);
      // 勉強おわりに書いた内容
      if (it.memo) { const p = document.createElement('div'); p.className = 'post'; p.textContent = it.memo; body.append(p); }
      if (it.goals.length) {
        const tags = document.createElement('div'); tags.className = 'tags';
        it.goals.forEach((g) => { const t = document.createElement('span'); t.className = 'tag'; t.textContent = g; tags.append(t); });
        body.append(tags);
      }
      if (it.mine) { // 自分の記録には「いいね」の数と、右上の × （消す）だけ出す
        if (it.cheers) { const c = document.createElement('span'); c.className = 'cheer-n'; c.textContent = `♥ いいね ${it.cheers}`; body.append(c); }
        const del = document.createElement('button'); del.type = 'button'; del.className = 'tl-del'; del.textContent = '×';
        del.setAttribute('aria-label', 'タイムラインから消す');
        del.onclick = () => {
          $('tl-del-dlg').hidden = false;
          $('tl-del-ok').onclick = async () => {
            $('tl-del-ok').disabled = true;
            try {
              await api(`/records/${it.id}/unshare`, {});
              row.remove();
              $('tl-del-dlg').hidden = true;
              toast('タイムラインから消しました');
            } catch (e) { toast(e.message); } finally { $('tl-del-ok').disabled = false; }
          };
        };
        row.classList.add('mine'); row.append(body, del); box.append(row); return;
      }
      const cb = document.createElement('button'); cb.type = 'button'; cb.className = 'cheer';
      const paint = () => { // いいね（♡ → 押すと ♥）。中身はいままでの「がんばれ」（cheer_table）
        cb.setAttribute('aria-pressed', String(it.cheered)); cb.setAttribute('aria-label', 'いいね');
        cb.innerHTML = `<span class="hrt">${it.cheered ? '♥' : '♡'}</span>${it.cheers}`;
      };
      paint();
      cb.onclick = async () => {
        cb.disabled = true;
        try {
          const res = await api(`/timeline/${it.id}/cheer`, {});
          it.cheered = res.cheered; it.cheers = res.cheers; paint();
          if (res.cheered) { cb.classList.remove('pop'); void cb.offsetWidth; cb.classList.add('pop'); }
        } catch (e) { toast(e.message); } finally { cb.disabled = false; }
      };
      body.append(cb);
      row.append(body); box.append(row);
    });
  }
  $('tl-del-no').onclick = () => ($('tl-del-dlg').hidden = true);
  $('tl-del-dlg').addEventListener('click', (e) => { if (e.target.id === 'tl-del-dlg') $('tl-del-dlg').hidden = true; });
  $('lg-share').onchange = async (e) => {
    try {
      const r = await api('/records/share', { share: e.target.checked });
      toast(r.shareTimeline ? '「タイムラインに出す」をはじめからチェックします' : '「タイムラインに出す」をはじめはチェックしません');
    } catch (err) { e.target.checked = !e.target.checked; toast(err.message); }
  };
  $('to-log').onclick = () => setSeg('me');
  $('lg-back').onclick = () => openLobby();
})();
