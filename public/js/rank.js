// 月ごとの地区ランキング（記録 →「町の順位」。app.js の $, api, toast, esc を使う）
// 1人あたりの勉強時間で町をならべる。5人未満の町は順位なし。個人の名前は出さない。
window.Rank = (() => {
  let month = null, data = null;
  const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)}時間${m % 60 ? (m % 60) + '分' : ''}` : `${m}分`);
  const medal = (r) => (r <= 3 ? `<span class="rk-medal m${r}">${r}</span>` : `<span class="rk-no">${r}</span>`);

  function render() {
    const d = data;
    $('rk-label').textContent = d.label + (d.final ? '（確定）' : '');
    $('rk-next').disabled = !d.next;
    const mine = $('rk-mine'), myName = d.mine.name;
    if (!d.mine.code || !myName) mine.hidden = true;
    else {
      mine.hidden = false;
      mine.innerHTML = d.mine.ranked
        ? `<div class="rk-me"><b>${esc(myName)}</b><span>${d.mine.rank}位 / ${d.mine.of}市町村</span></div>` +
          (d.mine.gap ? `<p>${esc(d.mine.aboveName)}まで、1人あたり <b>あと${hm(d.mine.gap)}</b></p>` : `<p>${d.final ? 'この月の1位でした！' : 'いま1位です！'}</p>`)
        : `<div class="rk-me"><b>${esc(myName)}</b><span>順位なし</span></div><p>この月に勉強した人が${d.minPeople}人になると、順位が出ます</p>`;
    }
    const list = $('rk-list');
    list.innerHTML = d.ranked.length
      ? d.ranked.map((r) => `<li class="${r.code === d.mine.code ? 'me' : ''}">${medal(r.rank)}<b>${esc(r.name)}</b>` +
          `<span class="rk-v"><b>${hm(r.perPerson)}</b><small>${r.people}人</small></span></li>`).join('')
      : `<li class="rk-empty">まだ順位の出ている町はありません</li>`;
    $('rk-hidden').textContent = d.hidden.length ? `${d.minPeople}人未満の町（順位なし）: ${d.hidden.map((h) => h.name).join('・')}` : '';
  }
  async function load(m) {
    try { data = await api('/ranking' + (m ? '?month=' + m : '')); month = data.month; render(); } catch (e) { toast(e.message); }
  }
  $('rk-prev').onclick = () => data && load(data.prev);
  $('rk-next').onclick = () => data && data.next && load(data.next);
  return { open: () => load(month) };
})();
