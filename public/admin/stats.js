// 管理者の集計画面（市や町に返すデータ）。5人未満の地区・時間帯は数字を出さない。
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = (n) => Number(n).toLocaleString('ja-JP');
  const hm = (min) => { const m = Math.round(min); return m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60 ? (m % 60) + '分' : ''}`; };
  const ymd = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  // 濃さ（緑ひと色、うすい→こい）
  const STEPS = ['#D5F0E3', '#A6DEC4', '#6FC7A0', '#3AAA7C', '#16875C', '#00603F'];
  let data = null, qNo = null, grade = 'all';

  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2500); }

  function setDays(days) {
    const to = new Date();
    $('f-to').value = ymd(to);
    $('f-from').value = ymd(new Date(to.getTime() - (days - 1) * 86400e3));
  }
  const q = () => `from=${$('f-from').value}&to=${$('f-to').value}`;

  async function load() {
    const r = await fetch('/api/admin/summary?' + q());
    if (r.status === 403) return deny();
    const j = await r.json();
    if (!r.ok) return toast(j.error || '読みこめませんでした');
    data = j;
    $('csv-stat').href = '/api/admin/area_stat.csv?' + q();
    $('to-report').href = '/admin/report.html?' + q();
    $('csv-survey').href = '/api/admin/survey.csv?' + q();
    $('csv-study').href = '/api/admin/study.csv?' + q();
    if (!data.questions.some((x) => String(x.no) === qNo)) qNo = String(data.questions[0].no);
    renderTiles(); renderQTabs(); renderSurvey(); renderStudy(); renderWeek(); renderArea(); renderHeat();
  }
  function deny() { $('adm-deny').hidden = false; $('adm-body').hidden = true; }

  function renderTiles() {
    const open = data.areas.filter((a) => a.open);
    const t = data.total.study.all;
    const min = open.reduce((s, a) => s + a.minutes, 0);
    const after = open.reduce((s, a) => s + a.afterClose, 0);
    const hidden = data.areas.length - open.length;
    const tile = (lbl, val, unit, note) => `<div class="tile"><div class="lbl">${lbl}</div><div class="val">${val}<small>${unit}</small></div><div class="note">${note}</div></div>`;
    $('tiles').innerHTML =
      tile('勉強した人', t ? num(t.people) : '—', '人', `${data.days}日間`) +
      tile('1人あたり1週間', t ? hm(t.perWeek) : '—', '', '家での勉強時間') +
      tile('週3日以上勉強した人', t ? t.habitPct : '—', '%', '家で勉強する習慣の目安') +
      tile('閉館後の勉強時間', num(Math.round(after / 60)), '時間', min ? `勉強時間の ${Math.round(after / min * 100)}%` : '—') +
      tile('数字を出していない町', num(hidden), '', `勉強した人が${data.minPeople}人未満`);
  }

  // 家での勉強時間（町×学生の種類）
  function renderStudy() {
    const G = Object.entries(data.grades);
    const cellOf = (v) => (v ? `${hm(v.perWeek)}` : '<span class="hide">—</span>');
    const row = (name, st, cls = '') => {
      if (!st.all) return `<tr class="${cls}"><td>${name}</td><td class="hide" colspan="${3 + G.length}">${data.minPeople}人未満のため非表示</td></tr>`;
      return `<tr class="${cls}"><td>${name}</td><td>${num(st.all.people)}人</td><td>${hm(st.all.perWeek)}</td><td>${st.all.habitPct}%</td>` +
        G.map(([g]) => `<td>${cellOf(st.grades[g])}</td>`).join('') + '</tr>';
    };
    const areas = [...data.areas].sort((a, b) => (b.study.all?.perWeek ?? -1) - (a.study.all?.perWeek ?? -1));
    $('t-study').innerHTML = `<thead><tr><th>町</th><th>人数</th><th>1人あたり1週間</th><th>週3日以上</th>${G.map(([, l]) => `<th>${l}（1人1週間）</th>`).join('')}</tr></thead>
      <tbody>${row('全体', data.total.study, 'total')}${areas.map((a) => row(esc(a.name) + (a.target ? '<span class="tag">遠い地区</span>' : ''), a.study)).join('')}</tbody>`;
  }

  // 曜日×時間帯
  function renderWeek() {
    const vals = data.weekday.flat().filter((v) => v != null);
    const max = Math.max(1, ...vals);
    const color = (v) => STEPS[Math.min(STEPS.length - 1, Math.floor(v / max * STEPS.length))];
    let h = '<div></div>' + Array.from({ length: 24 }, (_, i) => `<div class="hn">${i % 3 === 0 ? i : ''}</div>`).join('');
    [1, 2, 3, 4, 5, 6, 0].forEach((d) => {
      h += `<div class="an">${data.dow[d]}曜日</div>`;
      data.weekday[d].forEach((v, i) => {
        const tip = `${data.dow[d]}曜日 ${i}時台：${v == null ? `${data.minPeople}人未満かデータなし` : '1日あたり ' + hm(v)}`;
        h += v == null ? `<div class="c off" data-tip="${esc(tip)}"></div>` : `<div class="c" style="background:${color(v)}" data-tip="${esc(tip)}"></div>`;
      });
    });
    $('heat-week').innerHTML = h;
  }

  function renderArea() {
    const max = Math.max(1, ...data.areas.filter((a) => a.open).map((a) => a.minutes));
    const rows = [...data.areas].sort((a, b) => (b.minutes ?? -1) - (a.minutes ?? -1)).map((a) => {
      const name = `${esc(a.name)}${a.target ? '<span class="tag">遠い地区</span>' : ''}`;
      const fac = a.facility ? `${esc(a.facility)}（${a.closeTime}閉館）` : '—';
      if (!a.open) return `<tr><td>${name}</td><td class="hide" colspan="3">${data.minPeople}人未満のため非表示</td><td>${fac}</td></tr>`;
      const pct = a.minutes ? Math.round(a.afterClose / a.minutes * 100) : 0;
      return `<tr><td>${name}</td><td>${num(a.people)}人</td>
        <td class="bar-cell"><span class="bar" style="width:${Math.max(2, a.minutes / max * 110)}px"></span>${hm(a.minutes)}</td>
        <td>${hm(a.afterClose)}（${pct}%）</td><td>${fac}</td></tr>`;
    });
    $('t-area').innerHTML = `<thead><tr><th>地区</th><th>人数</th><th>勉強時間</th><th>閉館後</th><th>いちばん近い自習場所</th></tr></thead><tbody>${rows.join('')}</tbody>`;
  }

  function renderHeat() {
    const areas = data.areas.filter((a) => a.open);
    const vals = areas.flatMap((a) => a.hours.filter((v) => v != null));
    const max = Math.max(1, ...vals);
    const color = (v) => STEPS[Math.min(STEPS.length - 1, Math.floor(v / max * STEPS.length))];
    let h = '<div></div>' + Array.from({ length: 24 }, (_, i) => `<div class="hn">${i % 3 === 0 ? i : ''}</div>`).join('');
    if (!areas.length) h += `<div class="an" style="grid-column:1/-1">5人以上の地区がまだありません</div>`;
    areas.forEach((a) => {
      h += `<div class="an" title="${esc(a.name)}">${esc(a.name)}</div>`;
      const close = a.closeTime ? parseInt(a.closeTime, 10) : 99;
      a.hours.forEach((v, i) => {
        const tip = `${a.name} ${i}時台：${v == null ? `${data.minPeople}人未満かデータなし` : hm(v)}${i >= close ? '（閉館後）' : ''}`;
        h += v == null ? `<div class="c off" data-tip="${esc(tip)}"></div>`
          : `<div class="c" style="background:${color(v)}" data-tip="${esc(tip)}"></div>`;
      });
    });
    $('heat').innerHTML = h;
    $('heat-legend').innerHTML = 'みじかい ' + STEPS.map((c) => `<i style="background:${c}"></i>`).join('') +
      ' ながい　<i style="background:repeating-linear-gradient(45deg,#F1F4F2 0 4px,#E4E8E6 4px 6px)"></i> 5人未満・データなし';
  }

  function renderQTabs() {
    $('q-tabs').innerHTML = data.questions.map((x) =>
      `<button type="button" role="tab" data-q="${x.no}" aria-selected="${String(x.no) === qNo}"><b>${esc(x.rank)}</b> ${esc(x.text)}</button>`).join('');
    const Q = data.questions.find((x) => String(x.no) === qNo);
    const FREQ = { week: '週1回', month: '月1回', term: '学期ごと（4月・9月・1月）' };
    $('q-note').textContent = `テーマ：${Q.theme}　聞く間隔：${FREQ[Q.freq] || ''}${Q.compare ? '　' + Q.compare + '（小中学生とくらべられます）' : ''}`;
    if (!Q.byGrade) grade = 'all';
    const gs = [['all', '全体'], ...Object.entries(data.grades)];
    $('g-tabs').innerHTML = Q.byGrade
      ? gs.map(([g, l]) => `<button type="button" role="tab" data-g="${g}" aria-selected="${g === grade}">${l}</button>`).join('')
      : '<span class="small">この質問は学生の種類で分けません</span>';
  }
  function renderSurvey() {
    const Q = data.questions.find((x) => String(x.no) === qNo);
    const pick = (sv) => (grade === 'all' || !sv.grades ? sv.all : sv.grades[grade]);
    const row = (name, s, cls = '') => {
      if (!s || !s.counts) return `<tr class="${cls}"><td>${name}</td><td class="hide" colspan="${Q.options.length + 1}">回答${data.minPeople}件未満のため非表示</td></tr>`;
      const top = Math.max(...s.counts);
      return `<tr class="${cls}"><td>${name}</td><td>${num(s.total)}件</td>` + s.counts.map((n) => {
        const p = Math.round(n / s.total * 100);
        return `<td><span class="pct"><span class="bar" style="width:${p * 0.5}px;${n === top ? '' : 'opacity:.45'}"></span>${p}%</span></td>`;
      }).join('') + '</tr>';
    };
    const areas = [...data.areas].sort((a, b) => (pick(b.survey[qNo])?.total ?? -1) - (pick(a.survey[qNo])?.total ?? -1));
    $('t-survey').innerHTML = `<thead><tr><th>町</th><th>回答</th>${Q.options.map((o) => `<th>${esc(o)}</th>`).join('')}</tr></thead>
      <tbody>${row('全体', pick(data.total.survey[qNo]), 'total')}${areas.map((a) => row(esc(a.name), pick(a.survey[qNo]))).join('')}</tbody>`;
  }

  // ふれたときの吹き出し
  document.addEventListener('pointermove', (e) => {
    const t = $('tip'), el = e.target.closest?.('[data-tip]');
    if (!el) return (t.hidden = true);
    t.textContent = el.dataset.tip; t.hidden = false;
    t.style.left = Math.min(e.clientX + 12, innerWidth - t.offsetWidth - 8) + 'px';
    t.style.top = e.clientY + 14 + 'px';
  });

  $('q-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (!b) return; qNo = b.dataset.q; renderQTabs(); renderSurvey(); });
  $('g-tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (!b) return; grade = b.dataset.g; renderQTabs(); renderSurvey(); });
  document.querySelectorAll('[data-days]').forEach((b) => b.addEventListener('click', () => { setDays(+b.dataset.days); load(); }));
  $('adm-range').addEventListener('submit', (e) => { e.preventDefault(); load(); });
  $('rebuild').addEventListener('click', async () => {
    $('rebuild').disabled = true;
    try {
      const r = await fetch('/api/admin/rebuild', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: $('f-from').value, to: $('f-to').value }) });
      const j = await r.json();
      if (!r.ok) return toast(j.error || '作りなおせませんでした');
      toast(`集計を作りなおしました（${num(j.rows)}行）`);
      await load();
    } finally { $('rebuild').disabled = false; }
  });

  (async () => {
    const me = await window.STAFF; // 管理画面のログイン（/admin/shell.js）
    if (!me || !me.can.includes('stats')) return deny();
    $('adm-body').hidden = false;
    setDays(7);
    load();
  })();
})();
