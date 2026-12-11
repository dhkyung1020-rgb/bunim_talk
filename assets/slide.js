const SLIDE = (() => {
  const PAL = [
    {band: '#0F3D47', bandInk: '#fff', soft: '#E6EFF1', accent: '#1F6B7A', bar: '#E39B2F'},
    {band: '#E39B2F', bandInk: '#2a1a04', soft: '#FBF1E2', accent: '#9A5608', bar: '#0F3D47', hl: '#7A4204'},
    {band: '#2F4F8F', bandInk: '#fff', soft: '#E8EDF7', accent: '#2F4F8F', bar: '#E39B2F'},
    {band: '#2F7A54', bandInk: '#fff', soft: '#E6F2EB', accent: '#22603F', bar: '#E39B2F'},
    {band: '#6B4A8C', bandInk: '#fff', soft: '#EFE9F5', accent: '#5A3B7A', bar: '#E39B2F'}
  ];
  const pal = i => PAL[i % PAL.length];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const palStyle = p => `--hl:${p.hl || p.band};--band:${p.band};--bandInk:${p.bandInk};--soft:${p.soft};--accent:${p.accent};--bar:${p.bar}`;

  /* 안건(a)의 항목 순서대로 칸을 만들고 내용(data)만 채웁니다. */
  function html(a, idx, data, label, opt = {}) {
    data = data || {};
    const ed = opt.editable ? ' contenteditable="true"' : '';
    const n = a.items.length;
    const cells = a.items.map((it, i) => {
      const pts = ((data.sections || {})[it.id] || []).filter(Boolean);
      const lis = pts.length ? pts.map(p => `<li${ed}>${esc(p)}</li>`).join('')
        : opt.editable ? `<li${ed}></li>` : '<li class="none">논의 내용 없음</li>';
      const wide = it.wide || (i === n - 1 && countCols(a.items) % 2 === 1);
      return `<div class="c${wide ? ' w' : ''}" data-s="${esc(it.id)}"><h3>${esc(it.title)}</h3><ul>${lis}</ul></div>`;
    }).join('');
    return `<div class="sw"><article class="slide${opt.zoom ? ' zoomable' : ''}" data-no="${a.no}" style="${palStyle(pal(idx))}">
      <header class="sh"><span class="k">안건 ${a.no}</span><h2>${esc(a.title)}</h2><span class="g">${esc(label)}</span></header>
      <p class="hl"${ed}>${esc(data.headline || '')}</p>
      <div class="bd">${cells}</div>
      <footer class="ft"><span>${esc(opt.meta || '')}</span><span>${esc(opt.foot || '')}</span></footer>
    </article></div>`;
  }
  // 넓은 칸은 2칸으로 세어, 마지막 칸이 혼자 남으면 넓게 채움
  function countCols(items) { return items.reduce((s, it, i) => s + (it.wide ? 2 : 1), 0); }

  const ro = new ResizeObserver(es => es.forEach(e => scale(e.target)));
  function scale(sw, w) { const s = sw.querySelector('.slide'); if (s) s.style.transform = `scale(${(w || sw.clientWidth) / 1280})`; }
  /* 글이 넘치면 27px → 20px까지 줄이고, 그래도 넘치면 칸 안에서 스크롤 + "더 보기" 표시 */
  function fit(root) {
    root.querySelectorAll('.sw').forEach(sw => {
      ro.observe(sw); scale(sw);
      sw.querySelectorAll('.c').forEach(c => {
        const ul = c.querySelector('ul'); c.querySelector('.more')?.remove(); ul.classList.remove('scroll');
        let f = 27; ul.style.fontSize = f + 'px';
        while (ul.scrollHeight > ul.clientHeight + 1 && f > 20) ul.style.fontSize = (--f) + 'px';
        if (ul.scrollHeight > ul.clientHeight + 1) {
          ul.classList.add('scroll');
          if (!ul.querySelector('[contenteditable]')) c.insertAdjacentHTML('beforeend', '<span class="more">▼ 더 보기</span>');
        }
      });
    });
  }
  /* 칸을 누르면 그 칸만 크게 */
  function zoomCell(cell) {
    const slide = cell.closest('.slide');
    slide.querySelector('.zoom')?.remove();
    const z = document.createElement('div'); z.className = 'zoom';
    z.innerHTML = `<div class="zc"><h3></h3><ul>${cell.querySelector('ul').innerHTML}</ul><span class="x">닫기 (클릭 또는 Esc)</span></div>`;
    z.querySelector('h3').textContent = cell.querySelector('h3').textContent;
    z.addEventListener('click', e => { if (!e.target.closest('ul')) z.remove(); });
    slide.appendChild(z);
  }
  function read(root) {
    const out = {};
    root.querySelectorAll('.slide').forEach(el => {
      const o = {headline: el.querySelector('.hl').textContent.trim(), sections: {}};
      el.querySelectorAll('.c').forEach(c => o.sections[c.dataset.s] = [...c.querySelectorAll('li')].map(l => l.textContent.trim()).filter(Boolean));
      out[el.dataset.no] = o;
    });
    return out;
  }
  function text(a, d, label) {
    const L = [`[${label}] ${d.headline || ''}`];
    a.items.forEach(it => { const p = (d.sections || {})[it.id] || []; if (p.length) L.push(`■ ${it.title}`, ...p.map(x => `  - ${x}`)); });
    return L.join('\n');
  }
  const metaLine = m => [m.event, m.school, '분임 토의'].filter(Boolean).join(' · ');
  /* 서버 호출: Apps Script 안에서 열리면 google.script.run, GitHub Pages에서 열리면 BUNIM_API 주소로 POST */
  const run = (fn, ...a) => {
    if (window.google && google.script && google.script.run)
      return new Promise((res, rej) => google.script.run.withSuccessHandler(res).withFailureHandler(e => rej(e && e.message ? e : new Error(String(e))))[fn](...a));
    return fetch(window.BUNIM_API, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({fn, args: a})})
      .then(r => { if (!r.ok) throw new Error('서버에 연결하지 못했습니다 (' + r.status + ').'); return r.json(); })
      .then(j => { if (!j.ok) throw new Error(j.error || '서버 오류'); return j.result; });
  };
  return {pal, esc, html, fit, scale, zoomCell, read, text, metaLine, run};
})();
