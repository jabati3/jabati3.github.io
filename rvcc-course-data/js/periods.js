(() => {
  const P = d3.utcParse('%Y-%m-%d'), F = d3.utcFormat('%b %-d'), ISO = d3.utcFormat('%Y-%m-%d');
  const ft = (v) => { const i = Math.round(v * 12); return Math.floor(i / 12) + "'" + (i % 12) + '"'; };
  const G = [
    ['speed_ft', 'Green speed', ft], ['firmness', 'Firmness', d3.format('.3f')], ['smoothness', 'Smoothness (lower is better)', d3.format('.2f')], ['trueness', 'Trueness (lower is better)', d3.format('.2f')],
    ['moisture', 'Soil moisture %', d3.format('.1f')], ['soil_temp', 'Soil temp F', d3.format('.1f')], ['salinity', 'Salinity', d3.format('.2f')],
  ];
  const Wx = [
    ['rain', 'Rain per day (in)', d3.format('.2f')], ['rain_total', 'Rain total (in)', d3.format('.2f')], ['et', 'Estimated ET per day (in)', d3.format('.2f')],
    ['avg', 'Air temp, daily average F', d3.format('.1f')], ['rh_avg', 'Humidity, daily average %', d3.format('.0f')], ['wet_hours', 'Wet hours per day', d3.format('.1f')],
    ['wind_avg', 'Wind, daily average mph', d3.format('.1f')], ['ds', 'Dollar spot probability %', d3.format('.0f')], ['gdd32', 'GDD base 32F per day', d3.format('.1f')],
  ];
  const el = (id) => document.getElementById(id);
  const paMode = el('pa-mode'), paDays = el('pa-days'), paFrom = el('pa-from'), paTo = el('pa-to'), pbMode = el('pb-mode'), pbFrom = el('pb-from'), pbTo = el('pb-to');
  el('tag-a').style.background = dash.colors[0]; el('tag-b').style.background = dash.colors[1];
  const today = () => ISO(new Date(Date.now() - new Date().getTimezoneOffset() * 6e4));
  const add = (d, k) => ISO(d3.utcDay.offset(P(d), k));
  let seasonStart = '2026-04-01';
  function periods() {
    const end = add(today(), -1);
    let a, b;
    if (paMode.value === 'custom' && paFrom.value && paTo.value && paFrom.value <= paTo.value) a = { from: paFrom.value, to: paTo.value };
    else { const n = Math.max(1, Math.min(365, Math.round(+paDays.value || 20))); a = { from: add(end, -(n - 1)), to: end }; }
    const len = Math.round((P(a.to) - P(a.from)) / 864e5) + 1;
    if (pbMode.value === 'prior') b = { from: add(a.from, -len), to: add(a.from, -1) };
    else if (pbMode.value === 'custom' && pbFrom.value && pbTo.value && pbFrom.value <= pbTo.value) b = { from: pbFrom.value, to: pbTo.value };
    else b = { from: seasonStart, to: add(a.from, -1) };
    return { a, b };
  }
  const label = (p) => F(P(p.from)) + ' to ' + F(P(p.to));
  function sync() {
    el('pa-last').hidden = paMode.value !== 'last'; el('pa-custom').hidden = paMode.value !== 'custom'; el('pb-custom').hidden = pbMode.value !== 'custom';
    const pr = periods(); window.__rvPeriods = pr;
    if (paMode.value !== 'custom') { paFrom.value = pr.a.from; paTo.value = pr.a.to; }
    if (pbMode.value !== 'custom') { pbFrom.value = pr.b.from; pbTo.value = pr.b.to; }
    el('period-desc').textContent = 'A: ' + label(pr.a) + '   B: ' + label(pr.b);
    draw(); window.dispatchEvent(new Event('rv-periods'));
  }
  [paMode, pbMode].forEach((e) => e.addEventListener('change', sync));
  paDays.addEventListener('change', sync);
  [paFrom, paTo, pbFrom, pbTo].forEach((e) => e.addEventListener('change', () => { if (e.value && e.validity.valid) sync(); }));

  const cm = el('cg-metric'); for (const [k, l] of G) cm.append(new Option(l, k)); cm.value = 'speed_ft'; cm.addEventListener('change', () => draw());
  const inP = (d, p) => d >= p.from && d <= p.to;
  const mean = (rows, k) => { const v = rows.map((r) => r[k]).filter((x) => x != null); return v.length ? { v: d3.mean(v), n: v.length } : { v: null, n: 0 }; };

  function bar(td, pct, maxAbs) {
    if (pct == null || !isFinite(pct)) return;
    const W = 160, H = 16, x = d3.scaleLinear([-maxAbs, maxAbs], [2, W - 2]);
    const svg = d3.select(td).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).attr('preserveAspectRatio', 'none');
    svg.append('line').attr('x1', x(0)).attr('x2', x(0)).attr('y1', 0).attr('y2', H).attr('stroke', 'var(--cds-chart-axis)');
    const c = Math.max(-maxAbs, Math.min(maxAbs, pct));
    svg.append('rect').attr('x', Math.min(x(0), x(c))).attr('width', Math.max(1, Math.abs(x(c) - x(0)))).attr('y', 3).attr('height', H - 6).attr('rx', 3).attr('fill', dash.colors[0]).attr('opacity', 0.8);
  }

  function draw() {
    const gw = dash.data('green_weather'), wd = dash.data('rvcc_daily'), box = el('compare-table'), cbox = el('chart-compare-greens');
    if (gw.status !== 'ok' || wd.status !== 'ok') {
      if ([gw.status, wd.status].some((s) => s === 'error' || s === 'connect' || s === 'declined')) { box.replaceChildren(); const e = document.createElement('div'); e.className = 'rw-fail'; e.textContent = 'Failed to load'; box.append(e); }
      return;
    }
    const pr = window.__rvPeriods; if (!pr) return;
    const ga = gw.data.filter((r) => inP(r.date, pr.a)), gb = gw.data.filter((r) => inP(r.date, pr.b));
    const wa = wd.data.filter((r) => inP(r.date, pr.a)), wb = wd.data.filter((r) => inP(r.date, pr.b));
    const rows = [];
    rows.push({ grp: 'Greens (Deacon readings)' });
    for (const [k, l, f] of G) { const A = mean(ga, k), B = mean(gb, k); rows.push({ k, l, f, A, B, unit: 'readings' }); }
    rows.push({ grp: 'Weather' });
    for (const [k, l, f] of Wx) {
      let A, B;
      if (k === 'rain_total') { const s = (w) => { const v = w.map((r) => r.rain).filter((x) => x != null); return { v: v.length ? d3.sum(v) : null, n: v.length }; }; A = s(wa); B = s(wb); }
      else { A = mean(wa, k); B = mean(wb, k); }
      rows.push({ l, f, A, B, unit: 'days' });
    }
    rows.forEach((r) => { if (!r.grp && r.A.v != null && r.B.v != null) { r.d = r.A.v - r.B.v; r.p = r.B.v ? (r.d / Math.abs(r.B.v)) * 100 : null; } });
    const maxAbs = Math.max(10, d3.max(rows, (r) => (r.p != null && isFinite(r.p) ? Math.min(100, Math.abs(r.p)) : 0)) || 10);
    box.replaceChildren();
    const t = document.createElement('table'); t.className = 'rw-table rw-cmp';
    const th = document.createElement('thead'); const hr = document.createElement('tr');
    ['Measure', 'Period A', 'Period B', 'Change', 'Change % of B', 'Readings or days (A / B)'].forEach((h) => { const e = document.createElement('th'); e.textContent = h; hr.append(e); });
    th.append(hr); t.append(th); const tb = document.createElement('tbody'); t.append(tb);
    for (const r of rows) {
      const tr = document.createElement('tr'); tb.append(tr);
      if (r.grp) { tr.className = 'rw-grp'; const td = document.createElement('td'); td.colSpan = 6; td.textContent = r.grp; tr.append(td); continue; }
      const cells = [r.l, r.A.v == null ? '' : r.f(r.A.v), r.B.v == null ? '' : r.f(r.B.v),
        r.d == null ? '' : (r.l === 'Green speed' ? (r.d >= 0 ? '+' : '-') + Math.abs(r.d * 12).toFixed(1) + ' in' : d3.format('+.3~f')(r.d)), '', r.A.n + ' / ' + r.B.n + ' ' + r.unit];
      const lowerBetter = r.k === 'smoothness' || r.k === 'trueness';
      if (lowerBetter && r.d != null && r.d !== 0) cells[3] += r.d < 0 ? ' (better)' : ' (worse)';
      cells.forEach((c, i) => { const td = document.createElement('td'); if (i === 3 && lowerBetter && r.d) td.style.color = r.d < 0 ? 'var(--color-ok)' : 'var(--color-warn)'; if (i === 4) { td.className = 'rw-bar'; td.title = r.p == null ? '' : d3.format('+.1f')(r.p) + '%'; const sp = document.createElement('div'); sp.style.display = 'flex'; sp.style.alignItems = 'center'; sp.style.gap = '6px'; const lab = document.createElement('span'); lab.style.minWidth = '3.2rem'; lab.style.textAlign = 'right'; lab.textContent = r.p == null || !isFinite(r.p) ? '' : d3.format('+.0f')(r.p) + '%'; const bx = document.createElement('div'); bx.style.flex = '1'; sp.append(lab, bx); td.append(sp); bar(bx, r.p, maxAbs); } else td.textContent = c; tr.append(td); });
    }
    box.append(t);

    // per-green comparison (dumbbell)
    const k = cm.value, fmt = G.find((g) => g[0] === k)[2];
    const per = [];
    for (let g = 1; g <= 18; g++) { const A = mean(ga.filter((r) => r.green === g), k), B = mean(gb.filter((r) => r.green === g), k); if (A.n || B.n) per.push({ g, A, B }); }
    cbox.replaceChildren();
    if (!per.length) { const e = document.createElement('div'); e.className = 'rw-fail'; e.style.minHeight = '120px'; e.textContent = 'No readings of this measure in either period.'; cbox.append(e); return; }
    const rowH = 24, m = { l: 70, r: 16, t: 8, b: 28 }, Wd = Math.max(300, cbox.clientWidth), H = m.t + m.b + per.length * rowH;
    const vals = per.flatMap((p) => [p.A.v, p.B.v]).filter((v) => v != null);
    const xs = d3.scaleLinear(d3.extent(vals), [m.l, Wd - m.r]).nice();
    const svg = d3.select(cbox).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${Wd} ${H}`);
    xs.ticks(Math.max(3, Math.floor(Wd / 100))).forEach((tk) => { svg.append('line').attr('x1', xs(tk)).attr('x2', xs(tk)).attr('y1', m.t).attr('y2', H - m.b).attr('stroke', 'var(--cds-chart-grid)'); svg.append('text').attr('x', xs(tk)).attr('y', H - m.b + 16).attr('text-anchor', 'middle').attr('font-size', 'var(--cds-font-size-caption)').attr('fill', 'var(--color-fg-muted)').text(fmt(tk)); });
    per.forEach((p, i) => {
      const y = m.t + i * rowH + rowH / 2;
      svg.append('text').attr('x', m.l - 8).attr('y', y).attr('dy', '0.32em').attr('text-anchor', 'end').attr('font-size', 'var(--cds-font-size-caption)').attr('fill', 'var(--color-fg-muted)').text('Green ' + p.g);
      if (p.A.v != null && p.B.v != null) svg.append('line').attr('x1', xs(p.B.v)).attr('x2', xs(p.A.v)).attr('y1', y).attr('y2', y).attr('stroke', 'var(--cds-chart-muted)').attr('stroke-width', 2);
      [['B', p.B, dash.colors[1]], ['A', p.A, dash.colors[0]]].forEach(([nm, o, c]) => {
        if (o.v == null) return;
        svg.append('circle').attr('cx', xs(o.v)).attr('cy', y).attr('r', 5.5).attr('fill', c).attr('stroke', 'var(--color-panel)').attr('stroke-width', 2)
          .on('mousemove', (ev) => { const [mx, my] = d3.pointer(ev, cbox); let t = cbox.querySelector('.rw-tip'); if (!t) { t = document.createElement('div'); t.className = 'rw-tip'; cbox.append(t); } t.replaceChildren(); const h = document.createElement('div'); h.className = 'rw-tip-h'; h.textContent = 'Green ' + p.g + ', Period ' + nm; const b = document.createElement('div'); b.textContent = fmt(o.v) + ' average of ' + o.n + (o.n === 1 ? ' reading' : ' readings'); t.append(h, b); t.style.display = 'block'; t.style.left = Math.min(cbox.clientWidth - t.offsetWidth, mx + 12) + 'px'; t.style.top = (my - 10) + 'px'; })
          .on('mouseleave', () => { const t = cbox.querySelector('.rw-tip'); if (t) t.style.display = 'none'; });
      });
    });
    const lg = document.createElement('div'); lg.className = 'rw-legend';
    [['Period A', dash.colors[0]], ['Period B', dash.colors[1]]].forEach(([tx, c]) => { const sp = document.createElement('span'); const i = document.createElement('i'); i.style.background = c; i.style.borderRadius = '50%'; sp.append(i, document.createTextNode(tx)); lg.append(sp); });
    cbox.append(lg);
  }

  dash.onData(() => {
    const wd = dash.data('rvcc_daily'), gw = dash.data('green_weather');
    const firsts = [wd, gw].filter((x) => x.status === 'ok' && x.data.length).map((x) => d3.min(x.data, (r) => r.date));
    if (firsts.length) seasonStart = d3.min(firsts);
    if (!window.__rvPeriods && firsts.length) sync(); else draw();
  });
})();
