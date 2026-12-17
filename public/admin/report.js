// 市や町に渡すレポート（A4たて。印刷 →「PDFに保存」で PDF にする）
// 「市や町に返す集計」と同じデータ（/api/admin/summary）。5人（5件）未満の町・時間帯は数字を出さない
// 軸は「平日、家で2時間勉強できているか」（会津若松市の教育行政推進プランの指標「平日の家庭学習時間」と同じものさし）
(() => {
  const { $, api, esc, toast } = A;
  const ymd = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const jp = (s) => { const [y, m, d] = s.split('-').map(Number); return `${y}年${m}月${d}日`; };
  const hm = (min) => { const m = Math.round(min); return m < 60 ? `${m}分` : `${Math.floor(m / 60)}時間${m % 60 ? (m % 60) + '分' : ''}`; };
  // 色: 答えの種類（ならびに意味がない質問）と、ならびに意味がある質問（好き→好きではない・0〜10点）
  const CAT = ['#2E7DBA', '#00A86B', '#F2A33A', '#9C6ADE', '#E35D6A', '#6C8A99'];
  const SEQ5 = ['#00603F', '#3AAA7C', '#BFC9C4', '#F2A33A', '#D9534F'];
  const HEAT = ['#D5F0E3', '#A6DEC4', '#6FC7A0', '#3AAA7C', '#16875C', '#00603F'];
  const ORDINAL = { 4: SEQ5, 7: ['#A6DEC4', '#6FC7A0', '#3AAA7C', '#00603F', '#BFC9C4'] };
  const scaleColor = (i, n) => (i >= n - 1 ? '#BFC9C4' : `hsl(${8 + i * 13}, 62%, ${58 - i * 2}%)`); // 0点=赤 → 10点=緑、答えない=灰色
  const colorsFor = (q) => (q.options.length > 6 ? q.options.map((_, i) => scaleColor(i, q.options.length)) : ORDINAL[q.no] || CAT);

  function heatColor(v, max) {
    if (v == null) return null;
    return HEAT[Math.min(HEAT.length - 1, Math.floor(v / (max || 1) * HEAT.length))];
  }
  function heatRow(label, arr, max) {
    return `<div class="a">${esc(label)}</div>` + arr.map((v) => {
      const c = heatColor(v, max);
      return `<div class="c" style="${c ? 'background:' + c : ''}"></div>`;
    }).join('');
  }
  function bar(counts, colors, ink) {
    const t = counts.reduce((a, b) => a + b, 0);
    return `<div class="rpt-bar">${counts.map((n, i) => { const p = n / t * 100; return p ? `<span style="width:${p}%;background:${colors[i]}${ink ? ';color:' + ink[i] : ''}">${p >= 9 ? Math.round(p) + '%' : ''}</span>` : ''; }).join('')}</div>`;
  }

  // 平日1日あたりの区切りの色（2時間以上を緑にして目立たせる）と、文字の色
  const DAYC = ['#E4EAE7', '#CBD7D1', '#A7BAB1', '#3AAA7C', '#00603F'];
  const DAYINK = ['#444', '#444', '#333', '#fff', '#fff'];
  const KIND_COLOR = { jh: '#2E7DBA', hs: '#00A86B', un: '#E08A00', vc: '#9C6ADE', rn: '#E35D6A' };
  const pctOf = (counts, opts, labels) => { const t = counts.reduce((a, b) => a + b, 0); return t ? Math.round(labels.reduce((s, l) => s + (counts[opts.indexOf(l)] || 0), 0) / t * 100) : null; };
  const avgOf = (counts) => { const n = counts.slice(0, -1), t = n.reduce((a, b) => a + b, 0); return t ? Math.round(n.reduce((s, v, i) => s + v * i, 0) / t * 10) / 10 : null; };
  // 市の数字（会津若松市 教育行政推進プラン 令和7年度「主な指標及び目標値」）
  const CITY = '会津若松市は、平日に2時間以上家で勉強する中学3年生を、令和8年度に50%にする目標を立てています（令和6年度は21.5%）。';

  // 週ごと（月ごと）の折れ線。5人未満の点は出さず、そこで線を切る。線の名前は右はしに書く
  function trendChart(lines, labels) {
    const W = 640, H = 150, L = 34, R = 96, T = 8, B = 20;
    const vals = lines.flatMap((l) => l.v.filter((x) => x != null));
    const top = Math.max(20, Math.ceil(Math.max(...vals) / 10) * 10);
    const x = (i) => L + (labels.length === 1 ? (W - L - R) / 2 : i * (W - L - R) / (labels.length - 1));
    const y = (v) => T + (H - T - B) * (1 - v / top);
    let s = `<svg viewBox="0 0 ${W} ${H}" class="rpt-trend" role="img">`;
    [0, top / 2, top].forEach((g) => { s += `<line x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}" class="g"/><text x="${L - 5}" y="${y(g) + 3}" class="ya">${g}%</text>`; });
    labels.forEach((t, i) => { s += `<text x="${x(i)}" y="${H - 5}" class="xa">${esc(t)}</text>`; });
    const ends = [];
    lines.forEach((l) => {
      let path = '', pen = false;
      l.v.forEach((v, i) => { if (v == null) { pen = false; return; } path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
      s += `<path d="${path}" stroke="${l.color}" class="${l.cls || ''}"/>` + l.v.map((v, i) => (v == null ? '' : `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="${l.cls ? 3 : 2.2}" fill="${l.color}"/>`)).join('');
      const i = l.v.map((v, k) => (v == null ? -1 : k)).filter((k) => k >= 0).pop();
      ends.push({ l, i, ty: y(l.v[i]) });
    });
    ends.sort((a, b) => a.ty - b.ty).forEach((e, k, all) => { if (k && e.ty - all[k - 1].ty < 11) e.ty = all[k - 1].ty + 11; });
    ends.forEach((e) => { s += `<text x="${x(e.i) + 7}" y="${(e.ty + 3).toFixed(1)}" fill="${e.l.color}" class="lb">${esc(e.l.name)} ${e.l.v[e.i]}%</text>`; });
    return s + '</svg>';
  }

  async function load() {
    const from = $('r-from').value, to = $('r-to').value, area = $('r-area').value;
    let d;
    try { d = await api(`/admin/summary?from=${from}&to=${to}`); } catch (e) { return toast(e.message); }
    const sel = $('r-area');
    if (sel.options.length === 1) sel.insertAdjacentHTML('beforeend', d.areas.map((a) => `<option value="${a.code}">${esc(a.name)}</option>`).join(''));
    const me = area ? d.areas.find((a) => a.code === area) : null;
    const town = me && me.open ? me : null;
    const opened = d.areas.filter((a) => a.open);
    const hidden = d.areas.filter((a) => !a.open);
    const Q = (no) => d.questions.find((x) => x.no === no);
    const who = me ? `${me.name}のみなさまへ` : '会津地域の市町村のみなさまへ';
    const surveyOf = (sv, no, g) => { const r = sv?.[no]; return r ? (g ? r.grades?.[g] : r.all) : null; };
    const ST = d.total.study;
    // 学生の種類の行（会津地域全体）、全体、町（町の中の種類も5人以上なら）
    const kindRows = [
      ...Object.entries(d.grades).map(([g, name]) => ({ name, v: ST.grades?.[g], cls: '' })),
      { name: '全体', v: ST.all, cls: 'all' },
      ...(town ? [{ name: town.name, v: town.study.all, cls: 'me' },
        ...Object.entries(d.grades).map(([g, name]) => ({ name: `${town.name} ${name}`, v: town.study.grades?.[g], cls: 'me' }))] : []),
    ].filter((r) => r.v);

    let h = `<header class="rpt-head"><div><p class="muted">${esc(who)}</p><h1>平日、家で2時間勉強できているか</h1>
      <p>期間: ${jp(d.from)} 〜 ${jp(d.to)}（${d.days}日間）</p></div>
      <div class="meta">StudyNest 運営<br>作成: ${jp(ymd(new Date()))}</div></header>
      <p class="rpt-note">${CITY}このレポートは、StudyNest（地域みんなの自習室）を使う中学生・高校生・大学生などの毎日の記録を、同じ「平日2時間」のものさしでまとめたものです。アプリで勉強した時間だけを数えていて、塾や学校での時間は入りません。` +
      `だれのことか分からないように、<b>その期間に使った人が${d.minPeople}人未満の町・時間帯と、答えた人が${d.minPeople}人未満の数字は出していません</b>。名前や学校など一人ひとりの情報は入っていません。` +
      'アプリを使っている学生の数字で、町の学生全員に聞いた調査ではありません。</p>';

    // 1. 平日1日あたりの勉強時間（このレポートの中心）
    const dayRows = kindRows.filter((r) => r.v.day);
    const kinds = Object.entries(d.grades).filter(([g]) => ST.grades?.[g]?.day);
    h += `<section><div class="rpt-keep"><h2>平日1日あたりの勉強時間</h2>`;
    if (me && !me.open) h += `<p>${esc(me.name)}は、この期間に使った人が${d.minPeople}人未満のため、町の数字は出していません。会津地域全体の数字です。</p>`;
    if (ST.all?.day) {
      h += `<p class="rpt-hi">平日1日あたり2時間以上勉強している人は、全体で${ST.all.day.longPct}%です。${kinds.length > 1 ? kinds.map(([g, name]) => `${esc(name)} ${ST.grades[g].day.longPct}%`).join('、') + '。' : ''}${town?.study.all.day ? `${esc(town.name)}は${town.study.all.day.longPct}%。` : ''}</p>`;
    }
    h += dayRows.length ? `<div class="rpt-legend">${d.dayBins.map((o, i) => `<span><i style="background:${DAYC[i]}"></i>${esc(o)}</span>`).join('')}</div>
      <div class="rpt-bars d"><div></div><div></div><div class="th">2時間以上</div><div class="th">人数</div>
      ${dayRows.map((r) => `<div class="${r.cls}">${esc(r.name)}</div>${bar(r.v.day.counts, DAYC, DAYINK)}<div class="long ${r.cls}">${r.v.day.longPct}%</div><div class="tot">${r.v.day.people}人</div>`).join('')}</div>`
      : `<p class="muted">平日に勉強した人が${d.minPeople}人未満のため出していません。</p>`;
    h += `<p class="muted">1人ずつ、平日（月〜金）に勉強した日の平均で分けています。区切りは全国学力・学習状況調査の「平日の勉強時間」と同じです。人数 = 平日に勉強した学生。</p></div></section>`;

    // 2. 続いているか、いつ止まるか
    const lines = [
      ...Object.entries(d.grades).map(([g, name]) => ({ name, v: ST.grades?.[g]?.trend, color: KIND_COLOR[g] })),
      { name: '全体', v: ST.all?.trend, color: '#333', cls: 'all' },
      ...(town ? [{ name: town.name, v: town.study.all.trend, color: '#D9534F', cls: 'me' }] : []),
    ].filter((l) => l.v && l.v.some((v) => v != null));
    const unit = d.trend.unit === 'week' ? '週' : '月';
    const labels = d.trend.buckets.map((b) => (d.trend.unit === 'week' ? `${+b.slice(5, 7)}/${+b.slice(8)}〜` : `${+b.slice(5)}月`));
    const wmax = Math.max(1, ...d.weekday.flat().filter((v) => v != null));
    h += `<section><div class="rpt-keep"><h2>続いているか、いつ止まるか</h2>
      <table><tr><th></th><th>家で勉強した学生</th><th>1人あたり1週間</th><th>週3日以上 家で勉強した人</th></tr>
      ${kindRows.map((r) => `<tr class="${r.cls}"><td>${esc(r.name)}</td><td>${r.v.people}人</td><td>${hm(r.v.perWeek)}</td><td>${r.v.habitPct}%</td></tr>`).join('')}</table></div>`;
    if (lines.length && d.trend.buckets.length > 1) {
      h += `<div class="rpt-keep"><h3>${unit}ごとの、平日1日あたり2時間以上の人の割合</h3>${trendChart(lines, labels)}
        <p class="muted">テスト前や長い休みなど、時期による変化が分かります。${d.minPeople}人未満の${unit}は点を出していません。</p></div>`;
    }
    h += `<div class="rpt-keep"><h3>いつ勉強しているか（曜日×時間帯・会津地域全体）</h3><div class="rpt-sub"><p class="muted">1日あたりの勉強時間。${d.minPeople}人未満の時間帯は色なし。</p>
      <div class="rpt-legend">みじかい ${HEAT.map((c) => `<i style="background:${c}"></i>`).join('')} ながい</div></div>
      <div class="rpt-heat"><div></div>${Array.from({ length: 24 }, (_, i) => `<div class="n">${i % 3 ? '' : i}</div>`).join('')}
      ${[1, 2, 3, 4, 5, 6, 0].map((w) => heatRow(d.dow[w] + '曜日', d.weekday[w], wmax)).join('')}</div></div></section>`;

    // 3〜4. 質問ごとの答え（学生の種類の順。市の小・中学生と同じ聞き方の質問は、いちばん上に市の数字）
    const chart = (q) => {
      const colors = colorsFor(q), rows = [];
      if (q.ref) rows.push([q.ref.label, { total: q.ref.counts.reduce((a, b) => a + b, 0), counts: q.ref.counts, unit: '人' }, 'ref']);
      Object.entries(d.grades).forEach(([g, name]) => { const c = surveyOf(d.total.survey, q.no, g); if (c && c.counts) rows.push([name, c, '']); });
      const all = surveyOf(d.total.survey, q.no);
      if (all && all.counts) rows.push(['全体', all, 'all']);
      if (town) {
        const r = town.survey[q.no];
        if (r.all.counts) rows.push([town.name, r.all, 'me']);
        if (r.grades) Object.entries(r.grades).forEach(([g, c]) => c.counts && rows.push([`${town.name} ${d.grades[g]}`, c, 'me']));
      }
      const avg = q.options.length > 6 && all && all.counts ? avgOf(all.counts) : null;
      return `<div class="rpt-q"><h3>${esc(q.text)}${avg != null ? `　<span class="muted">全体の平均 ${avg.toFixed(1)}点</span>` : ''}</h3>` +
        (rows.length ? `<div class="rpt-legend">${q.options.map((o, i) => `<span><i style="background:${colors[i]}"></i>${esc(o)}</span>`).join('')}</div>
          <div class="rpt-bars">${rows.map(([name, c, cls]) => `<div class="${cls}">${esc(name)}</div>${bar(c.counts, colors)}<div class="tot">${c.total.toLocaleString()}${c.unit || '件'}</div>`).join('')}</div>`
          : `<p class="muted">答えた人が${d.minPeople}人未満のため出していません。</p>`) +
        (q.use ? `<p class="muted">使いみち: ${esc(q.use)}</p>` : '') + '</div>';
    };
    const section = (title, nos, note) => {
      const qs = nos.map(Q).filter(Boolean).map(chart);
      return qs.length ? `<section><div class="rpt-keep"><h2>${title}</h2>${note ? `<p class="muted">${note}</p>` : ''}${qs[0]}</div>${qs.slice(1).join('')}</section>` : '';
    };
    const REF_NOTE = '市の小・中学生 = 会津若松市 小・中学生まちづくりアンケート（小5〜中2・令和6年11〜12月・2,578人）。同じ聞き方の質問だけ、いちばん上にならべています。';
    h += section('勉強を支えるもの（相談と幸せ度）', [9, 8], REF_NOTE);
    h += section('参考: 町への気持ちと卒業後', [4, 5, 6]);

    // 5. 参考: 町ごとの数字
    const R = d.rest;
    const byPeople = [...opened].sort((a, b) => b.people - a.people);
    const longCell = (st) => `<td>${st.day ? st.day.longPct + '%' : `<span class="na">${d.minPeople}人未満</span>`}</td>`;
    h += `<section><div class="rpt-keep"><h2>参考: 町ごとの数字</h2><h3>町ごとの勉強</h3><table><tr><th>市町村</th><th>人数</th><th>平日2時間以上</th><th>1人あたり1週間</th><th>週3日以上</th></tr>` +
      byPeople.map((a) => `<tr class="${a.code === area ? 'me' : ''}"><td>${esc(a.name)}${a.target ? '<span class="tag">遠い地区</span>' : ''}</td>
        <td>${a.people}人</td>${longCell(a.study.all)}<td>${hm(a.study.all.perWeek)}</td><td>${a.study.all.habitPct}%</td></tr>`).join('') +
      (R.study ? `<tr class="rest"><td>その他の町（${R.names.length}市町村）</td><td>${R.study.people}人</td>${longCell(R.study)}<td>${hm(R.study.perWeek)}</td><td>${R.study.habitPct}%</td></tr>` : '') +
      `</table>${hidden.length ? `<p class="muted">${d.minPeople}人未満のため町ごとの数字を出していない市町村: ${hidden.map((a) => esc(a.name)).join('・')}${R.study ? '（合わせた数字は「その他の町」の行）' : ''}</p>` : ''}</div>`;
    // 町ごとの声
    const VOICE = [
      { label: '相談できる人がいない', q: 9, pick: ['いない'] },
      { label: '幸せ度の平均', q: 8, avg: true },
      { label: '町が好き', q: 4, pick: ['好き', 'どちらかといえば好き'] },
      { label: '戻ることは考えていない', q: 5, pick: ['離れたら、戻ることは考えていない'] },
    ].filter((row) => Q(row.q));
    const voiceVal = (row, c) => (!c || !c.counts ? null : row.avg ? avgOf(c.counts) : pctOf(c.counts, Q(row.q).options, row.pick));
    const voiceFmt = (row, v) => (v == null ? '<span class="na">—</span>' : row.avg ? v.toFixed(1) + '点' : v + '%');
    const voiceRows = [...byPeople.map((a) => [a.name, a.survey, a.code === area ? 'me' : '']), ['その他の町', R.survey, 'rest']]
      .filter(([, sv]) => VOICE.some((row) => voiceVal(row, surveyOf(sv, row.q)) != null));
    if (voiceRows.length) {
      h += `<div class="rpt-keep"><h3>町ごとの声</h3><table><tr><th>市町村</th>${VOICE.map((row) => `<th>${esc(row.label)}</th>`).join('')}</tr>
        ${voiceRows.map(([name, sv, cls]) => `<tr class="${cls}"><td>${esc(name)}</td>${VOICE.map((row) => `<td>${voiceFmt(row, voiceVal(row, surveyOf(sv, row.q)))}</td>`).join('')}</tr>`).join('')}</table>
        <p class="muted">「—」は答えた人が${d.minPeople}人未満。</p></div>`;
    }
    const towns = (town ? [town] : opened).filter((a) => a.hours && a.hours.some((v) => v != null)); // 5人以上いた時間帯がない町は行を出さない
    if (towns.length) {
      const amax = Math.max(1, ...towns.flatMap((a) => a.hours.filter((v) => v != null)));
      h += `<div class="rpt-keep"><h3>町ごとの時間帯（期間の合計）</h3><div class="rpt-heat"><div></div>${Array.from({ length: 24 }, (_, i) => `<div class="n">${i % 3 ? '' : i}</div>`).join('')}
        ${towns.map((a) => heatRow(a.name, a.hours, amax)).join('')}</div></div>`;
    }
    h += '</section>';

    h += '<footer class="rpt-foot">データの定義: 勉強時間 = アプリの自習室で席に座り、画面を開いていた時間（ほかのアプリを見ていた時間は数えない）。' +
      '平日1日あたり = 月〜金にアプリで勉強した日の、1人ずつの平均。人数 = 期間中に1回以上勉強した人。' +
      '学生の種類 = 本人が登録した学年を、中学生・高校生・大学生・専門学生・浪人生にまとめたもの。調査の答えは、勉強をはじめる前に1日1問だけ聞いたもの（任意）。' +
      `町 = 本人が登録した住んでいる市町村。その他の町 = ${d.minPeople}人未満で町ごとには出せない町を合わせたもの。遠い地区 = 夜まで使える自習場所まで片道30分以上の地区。` +
      'このレポートはだれでも自由に使えます（出典: StudyNest）。</footer>';
    $('report').innerHTML = h;
    history.replaceState(null, '', `?from=${from}&to=${to}${area ? '&area=' + area : ''}`);
  }

  const p = new URLSearchParams(location.search);
  const to = new Date();
  $('r-to').value = p.get('to') || ymd(to);
  $('r-from').value = p.get('from') || ymd(new Date(to.getTime() - 29 * 86400e3));
  $('rp-bar').onsubmit = (e) => { e.preventDefault(); load(); };
  $('r-print').onclick = () => window.print();
  window.STAFF.then(async () => {
    await load();
    if (p.get('area')) { $('r-area').value = p.get('area'); await load(); }
  });
})();
