// 市や町に渡すレポート（A4たて。印刷 →「PDFに保存」で PDF にする）
// 「市や町に返す集計」と同じデータ（/api/admin/summary）。5人（5件）未満の町・時間帯は数字を出さない
(() => {
  const { $, api, esc, toast } = A;
  const ymd = (d) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const jp = (s) => { const [y, m, d] = s.split('-').map(Number); return `${y}年${m}月${d}日`; };
  const jt = (t) => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return m ? `${h}時${m}分` : `${h}時`; };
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
  function bar(counts, colors) {
    const t = counts.reduce((a, b) => a + b, 0);
    return `<div class="rpt-bar">${counts.map((n, i) => { const p = n / t * 100; return p ? `<span style="width:${p}%;background:${colors[i]}">${p >= 9 ? Math.round(p) + '%' : ''}</span>` : ''; }).join('')}</div>`;
  }

  // この期間で分かったこと（教育の中身: 家での勉強・町への気持ち・進路・幸せ度・相談）
  // town = えらんだ町（数字が出ている町だけ）。null なら会津地域全体。市の小・中学生アンケートと同じ質問は、その数字もならべる
  function findings(d, town) {
    const q = (no) => d.questions.find((x) => x.no === no);
    const cellOf = (no, g) => { const r = (town ? town.survey[no] : d.total.survey[no]); return r ? (g ? r.grades?.[g] : r.all) : null; };
    const pctIn = (counts, opts, labels) => {
      const t = counts.reduce((a, b) => a + b, 0);
      return t ? Math.round(labels.reduce((s, l) => s + (counts[opts.indexOf(l)] || 0), 0) / t * 100) : null;
    };
    // 答えのうち labels を選んだ人の割合。ref = 市の小・中学生の割合
    const share = (no, labels, g) => {
      const Q = q(no), c = cellOf(no, g);
      if (!Q || !c || !c.counts) return null;
      return { pct: pctIn(c.counts, Q.options, labels), ref: Q.ref ? pctIn(Q.ref.counts, Q.options, labels) : null };
    };
    const avg = (counts) => { const n = counts.slice(0, -1), t = n.reduce((a, b) => a + b, 0); return t ? (n.reduce((s, v, i) => s + v * i, 0) / t).toFixed(1) : null; };
    const refTxt = (v, unit = '%') => (v != null ? `（市の小・中学生は${v}${unit}）` : '');
    const L = [];
    const S = town ? town.study.all : d.total.study.all, G = (town ? town.study.grades : d.total.study.grades) || {};
    if (S) {
      let t = `家で勉強した学生は、1人あたり1週間<b>${hm(S.perWeek)}</b>。週3日以上勉強した人は${S.habitPct}%です。`;
      const gs = Object.entries(G).filter(([, v]) => v);
      if (gs.length >= 2) t += `${gs.map(([g, v]) => `${d.grades[g]} ${hm(v.perWeek)}`).join('・')}。`;
      L.push(t);
    }
    const like = share(4, ['好き', 'どちらかといえば好き']);
    if (like) L.push(`町が「好き」「どちらかといえば好き」は<b>${like.pct}%</b>${refTxt(like.ref)}。`);
    const stay = share(5, ['これからも暮らし続けたい', '離れても、いつか戻ってきたい']), away = share(5, ['離れたら、戻ることは考えていない']);
    if (stay) L.push(`「これからも暮らしたい」「いつか戻りたい」は<b>${stay.pct}%</b>、「戻ることは考えていない」は<b>${away.pct}%</b>${stay.ref != null ? `（市の小・中学生は${stay.ref}%・${away.ref}%）` : ''}。`);
    const byKind = Object.keys(d.grades).map((g) => [d.grades[g], share(5, ['離れたら、戻ることは考えていない'], g)]).filter(([, v]) => v);
    if (byKind.length >= 2) L.push(`「戻ることは考えていない」は、${byKind.map(([n, v]) => `${n} ${v.pct}%`).join('・')}です。`);
    const pq = q(6), hs = cellOf(6, 'hs'), pc = hs && hs.counts ? hs : cellOf(6), who = hs && hs.counts ? '高校生が' : '';
    if (pq && pc && pc.counts) {
      const i = pc.counts.reduce((b, v, j) => (pq.options[j] !== 'まだ決めていない' && (b < 0 || v > pc.counts[b]) ? j : b), -1);
      const local = pq.options[i] === '地元で就職' ? '' : `、「地元で就職」は${pctIn(pc.counts, pq.options, ['地元で就職'])}%`;
      L.push(`${who}今の学校を卒業したあとは「<b>${esc(pq.options[i])}</b>」がいちばん多く（${pctIn(pc.counts, pq.options, [pq.options[i]])}%）${local}です。`);
    }
    const hq = q(8), hc = cellOf(8);
    if (hq && hc && hc.counts) L.push(`幸せ度の平均は<b>${avg(hc.counts)}点</b>${refTxt(hq.ref ? avg(hq.ref.counts) : null, '点')}。`);
    const none = share(9, ['いない']);
    if (none) L.push(`勉強の悩みを相談できる人が「いない」は<b>${none.pct}%</b>です。`);
    if (!L.length) return '';
    return `<div class="rpt-find"><h3>${town ? esc(town.name) : '会津地域全体'}で分かったこと</h3><ul>${L.map((x) => `<li>${x}</li>`).join('')}</ul>
      ${L.some((x) => x.includes('市の小・中学生')) ? '<p class="muted">市の小・中学生 = 会津若松市 小・中学生まちづくりアンケート（小5〜中2・令和6年11〜12月）。同じ聞き方の質問だけくらべています。</p>' : ''}</div>`;
  }

  async function load() {
    const from = $('r-from').value, to = $('r-to').value, area = $('r-area').value;
    let d;
    try { d = await api(`/admin/summary?from=${from}&to=${to}`); } catch (e) { return toast(e.message); }
    const sel = $('r-area');
    if (sel.options.length === 1) sel.insertAdjacentHTML('beforeend', d.areas.map((a) => `<option value="${a.code}">${esc(a.name)}</option>`).join(''));
    const me = area ? d.areas.find((a) => a.code === area) : null;
    const opened = d.areas.filter((a) => a.open);
    const hidden = d.areas.filter((a) => !a.open);
    const T = d.total.study.all;
    const who = me ? `${me.name}のみなさまへ` : '会津地域の市町村のみなさまへ';

    let h = `<header class="rpt-head"><div><p class="muted">${esc(who)}</p><h1>学生の「家での勉強」と「声」のレポート</h1>
      <p>期間: ${jp(d.from)} 〜 ${jp(d.to)}（${d.days}日間）</p></div>
      <div class="meta">StudyNest 運営<br>作成: ${jp(ymd(new Date()))}</div></header>
      <p class="rpt-note">StudyNest（地域みんなの自習室）で、学生（中学生・高校生・大学生など）が家で勉強した時間と、勉強の前に1問だけ答えるアンケート（ワンタップ調査）をまとめました。
      だれのことか分からないように、<b>その期間に使った人が${d.minPeople}人未満の町・時間帯と、答えが${d.minPeople}件未満の町は数字を出していません</b>。名前や学校など一人ひとりの情報は入っていません。
      アプリを使っている学生の数字で、町の学生全員に聞いた調査ではありません。</p>`;

    // まとめ
    const S = me ? me.study.all : T;
    const E = d.nightEnd;
    h += `<section><h2>${me ? esc(me.name) + 'の' : ''}まとめ</h2>`;
    if (me && !me.open) h += `<p>${esc(me.name)}は、この期間に使った人が${d.minPeople}人未満のため、町の数字は出していません。会津地域全体の数字をごらんください。</p>`;
    else if (S) {
      const ans = (me ? me.answered : d.total.answered) ?? `${d.minPeople}人未満`;
      h += `<div class="rpt-tiles">
        <div class="rpt-tile"><div class="l">家で勉強した学生</div><div class="v">${S.people}<small>人</small></div></div>
        <div class="rpt-tile"><div class="l">1人あたり 1週間の勉強時間</div><div class="v">${hm(S.perWeek)}</div></div>
        <div class="rpt-tile"><div class="l">週3日以上 家で勉強した人</div><div class="v">${S.habitPct}<small>%</small></div></div>
        <div class="rpt-tile"><div class="l">調査に答えた学生</div><div class="v">${ans}${typeof ans === 'number' ? '<small>人</small>' : ''}</div></div></div>`;
    }
    h += findings(d, me && me.open ? me : null);
    h += '</section>';

    // 町ごとの表
    const nightCell = (a) => (a.nightNa ? '<td class="na">開いている</td>' : `<td>${a.night != null ? a.night + '人' : `<span class="na">${d.minPeople}人未満</span>`}</td>`);
    const R = d.rest;
    h += `<section><h2>町ごとの勉強</h2><table><tr><th>市町村</th><th>人数</th><th>1人あたり1週間</th><th>週3日以上</th><th>閉館後〜${E}時</th><th>いちばん近い自習場所（閉館）</th></tr>` +
      opened.sort((a, b) => b.people - a.people).map((a) => `<tr class="${a.code === area ? 'me' : ''}"><td>${esc(a.name)}${a.target ? '<span class="tag">遠い地区</span>' : ''}</td>
        <td>${a.people}人</td><td>${hm(a.study.all.perWeek)}</td><td>${a.study.all.habitPct}%</td>${nightCell(a)}<td>${esc(a.facility || '')}${a.closeTime ? '（' + jt(a.closeTime) + '）' : ''}</td></tr>`).join('') +
      (R.study ? `<tr class="rest"><td>その他の町（${R.names.length}市町村）</td><td>${R.study.people}人</td><td>${hm(R.study.perWeek)}</td><td>${R.study.habitPct}%</td>
        <td>${R.night != null ? R.night + '人' : `<span class="na">${d.minPeople}人未満</span>`}</td><td></td></tr>` : '') +
      `</table>${hidden.length ? `<p class="muted">${d.minPeople}人未満のため町ごとの数字を出していない市町村: ${hidden.map((a) => esc(a.name)).join('・')}${R.study ? '（合わせた数字は「その他の町」の行）' : ''}</p>` : ''}
      <p class="muted">閉館後〜${E}時 = 近くの自習場所が閉まってから${E}時までに家で勉強した人（「開いている」は${E}時まで開いている町）。「遠い地区」= 夜まで使える自習場所まで片道30分以上の地区。</p></section>`;

    // 時間帯
    const wmax = Math.max(1, ...d.weekday.flat().filter((v) => v != null));
    h += `<section><div class="rpt-keep"><h2>いつ勉強しているか（曜日×時間帯）</h2><div class="rpt-sub"><p class="muted">1日あたりの勉強時間（会津地域全体）。${d.minPeople}人未満の時間帯は色なし。</p>
      <div class="rpt-legend">みじかい ${HEAT.map((c) => `<i style="background:${c}"></i>`).join('')} ながい</div></div>
      <div class="rpt-heat"><div></div>${Array.from({ length: 24 }, (_, i) => `<div class="n">${i % 3 ? '' : i}</div>`).join('')}
      ${[1, 2, 3, 4, 5, 6, 0].map((w) => heatRow(d.dow[w] + '曜日', d.weekday[w], wmax)).join('')}</div></div>`;
    const towns = (me ? [me] : opened).filter((a) => a.open && a.hours && a.hours.some((v) => v != null)); // 5人以上いた時間帯がない町は行を出さない
    if (towns.length) {
      const amax = Math.max(1, ...towns.flatMap((a) => a.hours.filter((v) => v != null)));
      h += `<div class="rpt-keep"><h3>町ごとの時間帯（期間の合計）</h3><div class="rpt-heat"><div></div>${Array.from({ length: 24 }, (_, i) => `<div class="n">${i % 3 ? '' : i}</div>`).join('')}
        ${towns.map((a) => heatRow(a.name, a.hours, amax)).join('')}</div></div>`;
    }
    h += '</section>';

    // 学生の声
    // 見出しと最初の質問は同じページに（見出しだけページの下に残らないように）
    const qs = [];
    for (const q of d.questions) {
      const colors = colorsFor(q);
      const rows = [];
      const all = d.total.survey[q.no].all;
      if (all.counts) rows.push(['全体', all, false]);
      if (q.ref) rows.push([q.ref.label, { total: q.ref.counts.reduce((a, b) => a + b, 0), counts: q.ref.counts, unit: '人' }, false, 'ref']);
      if (me) {
        const r = me.survey[q.no];
        if (r.all.counts) rows.push([me.name, r.all, true]);
        if (r.grades) Object.entries(r.grades).forEach(([g, c]) => c.counts && rows.push([`${me.name} ${d.grades[g]}`, c, true]));
      } else {
        opened.forEach((a) => { const c = a.survey[q.no].all; if (c.counts) rows.push([a.name, c, false]); });
        const rc = d.rest.survey[q.no]?.all;
        if (rc && rc.counts) rows.push(['その他の町', rc, false]);
        if (q.byGrade) Object.entries(d.total.survey[q.no].grades || {}).forEach(([g, c]) => c.counts && rows.push([`全体 ${d.grades[g]}`, c, false]));
      }
      const avg = q.options.length > 6 && all.counts
        ? (() => { const n = all.counts.slice(0, -1); const t = n.reduce((a, b) => a + b, 0); return t ? (n.reduce((s, v, i) => s + v * i, 0) / t).toFixed(1) : null; })() : null;
      qs.push(`<div class="rpt-q"><h3><span class="rpt-th">${esc(q.theme)}</span>${esc(q.text)}${avg ? `　<span class="muted">全体の平均 ${avg}点</span>` : ''}</h3>` +
        (rows.length ? `<div class="rpt-legend">${q.options.map((o, i) => `<span><i style="background:${colors[i]}"></i>${esc(o)}</span>`).join('')}</div>
          <div class="rpt-bars">${rows.map(([name, c, mine, cls]) => `<div class="${mine ? 'me' : cls || ''}">${esc(name)}</div>${bar(c.counts, colors)}<div class="tot">${c.total.toLocaleString()}${c.unit || '件'}</div>`).join('')}</div>`
          : `<p class="muted">答えが${d.minPeople}件未満のため出していません。</p>`) +
        (q.use ? `<p class="muted">使いみち: ${esc(q.use)}</p>` : '') +
        (q.ref ? `<p class="muted">${esc(q.ref.label)} = ${esc(q.ref.note)}。同じ聞き方。</p>` : q.compare ? `<p class="muted">${esc(q.compare)}</p>` : '') + '</div>');
    }
    h += `<section><div class="rpt-keep"><h2>学生の声（ワンタップ調査）</h2><p class="muted">勉強をはじめる前に1日1問だけ聞いています。答えは任意です。${d.minPeople}件未満の町は出していません。</p>${qs[0] || ''}</div>${qs.slice(1).join('')}</section>`;
    h += `<footer class="rpt-foot">データの定義: 勉強時間 = アプリの自習室で席に座り、画面を開いていた時間（ほかのアプリを見ていた時間は数えない）。人数 = 期間中に1回以上勉強した人。
      閉館後〜${d.nightEnd}時に勉強した人 = 住んでいる町からいちばん近い自習場所が閉まってから${d.nightEnd}時までに、家で勉強した人（何日勉強しても1人）。
      町 = 本人が登録した住んでいる市町村。その他の町 = ${d.minPeople}人（${d.minPeople}件）未満で町ごとには出せない町を合わせたもの。このレポートはだれでも自由に使えます（出典: StudyNest）。</footer>`;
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
