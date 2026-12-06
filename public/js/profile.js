// G12 プロフィール と G24 記録（app.js の $, api, show, toast, esc, me, openLobby, openChara を使う）
(function () {
  const GRADE_NAME = { 1: '高校1年', 2: '高校2年', 3: '高校3年', 4: '中学生', 9: 'その他' };
  const WD = ['日', '月', '火', '水', '木', '金', '土'];
  let pf = null, draftGoals = new Set(), confirmAdmin = false;

  // 'YYYY-MM-DD'（日本の日付）の曜日。端末の時間帯に左右されないよう UTC で数える
  const weekday = (ymd) => new Date(ymd + 'T00:00:00Z').getUTCDay();
  function mins(m) {
    m = Math.round(m || 0);
    return m >= 60 ? Math.floor(m / 60) + '時間' + (m % 60 ? (m % 60) + '分' : '') : m + '分';
  }

  // ---------- G12 プロフィール ----------
  function drawAvatar() {
    const cv = $('pf-av'), d = Math.min(2, window.devicePixelRatio || 1), S = 120;
    cv.width = S * d; cv.height = S * d;
    const c = cv.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, S, S);
    if (!me.avatar) return;
    const sc = (S - 16) / 92;
    c.save(); c.translate(S / 2, S - 6); c.scale(sc, sc);
    Chara.drawChar(c, Chara.REST, me.avatar);
    c.restore();
  }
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
    $('pf-grade').value = pf.grade == null ? '' : String(pf.grade);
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
    const body = {
      nickname: $('pf-nick').value.trim(), username: $('pf-user').value.trim().replace(/^@/, ''),
      grade: $('pf-grade').value, areaCode: $('pf-area').value, showTown: $('pf-showtown').checked,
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
    const list = $('lg-list'); list.textContent = '';
    if (!r.recent.length) list.innerHTML = '<p class="small">まだ記録がありません。部屋で席に座ると記録されます</p>';
    r.recent.forEach((s) => {
      const [, mo, da] = s.startedAt.slice(0, 10).split('-').map(Number);
      const row = document.createElement('div');
      const label = document.createElement('span');
      label.textContent = `${mo}月${da}日（${WD[weekday(s.startedAt.slice(0, 10))]}）${s.startedAt.slice(11)} ・ ${s.roomName || '部屋'}`;
      const b = document.createElement('b'); b.textContent = mins(s.minutes);
      row.append(label, b); list.append(row);
    });
  }
  $('lg-share').onchange = async (e) => {
    try {
      const r = await api('/records/share', { share: e.target.checked });
      toast(r.shareTimeline ? '記録をタイムラインに出します' : '記録をタイムラインに出さないようにしました');
    } catch (err) { e.target.checked = !e.target.checked; toast(err.message); }
  };
  $('to-log').onclick = openLog;
  $('lg-back').onclick = () => openLobby();
})();
