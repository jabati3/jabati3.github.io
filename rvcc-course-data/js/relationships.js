(() => {
  const VARS = [
    ['speed_ft', 'Green speed (ft)', (v) => { const i = Math.round(v * 12); return Math.floor(i / 12) + "'" + (i % 12) + '"'; }],
    ['firmness', 'Firmness', d3.format('.3f')], ['smoothness', 'Smoothness (lower is better)', d3.format('.2f')], ['trueness', 'Trueness (lower is better)', d3.format('.2f')],
    ['moisture', 'Soil moisture %', d3.format('.1f')], ['soil_temp', 'Soil temp F', d3.format('.0f')], ['salinity', 'Salinity', d3.format('.2f')],
    ['rain_3d', 'Rain, 3 days before (in)', d3.format('.2f')], ['rain_7d', 'Rain, 7 days before (in)', d3.format('.2f')],
    ['air_temp', 'Air temp, 3 days before (F)', d3.format('.0f')], ['rh', 'Humidity, 3 days before (%)', d3.format('.0f')],
    ['days_mow', 'Days since mow', d3.format('.0f')], ['days_roll', 'Days since roll', d3.format('.0f')],
  ];
  const LBL = Object.fromEntries(VARS.map((v) => [v[0], v[1]])), FMT = Object.fromEntries(VARS.map((v) => [v[0], v[2]]));
  const SHORT = { speed_ft: 'Speed', firmness: 'Firmness', smoothness: 'Smooth ↓', trueness: 'True ↓', moisture: 'Moisture', soil_temp: 'Soil temp', salinity: 'Salinity', rain_3d: 'Rain 3d', rain_7d: 'Rain 7d', air_temp: 'Air temp', rh: 'Humidity', days_mow: 'Since mow', days_roll: 'Since roll' };
  const P = d3.utcParse('%Y-%m-%d'), F = d3.utcFormat('%b %-d');
  // Smoothness and trueness are GS3 scores where lower is better, so a rise means a worse roll.
  const LOWER_BETTER = { smoothness: ['rougher', 'smoother'], trueness: ['less true', 'truer'] };
  const NAME = { speed_ft: 'green speed', firmness: 'firmness reading', smoothness: 'smoothness score', trueness: 'trueness score', moisture: 'soil moisture', soil_temp: 'soil temperature', salinity: 'salinity', rain_3d: 'rain in the 3 days before', rain_7d: 'rain in the 7 days before', air_temp: 'air temperature', rh: 'humidity', days_mow: 'days since mowing', days_roll: 'days since rolling' };
  function plain(x, y, r) {
    if (r == null || Math.abs(r) < 0.2) return 'Little or no link between ' + NAME[x] + ' and ' + NAME[y] + '.';
    const up = r > 0;
    let s = 'When ' + NAME[x] + ' is higher, the ' + NAME[y] + ' tends to be ' + (up ? 'higher' : 'lower');
    if (LOWER_BETTER[x] && LOWER_BETTER[y]) s = 'Greens that roll ' + LOWER_BETTER[x][0] + ' also tend to roll ' + LOWER_BETTER[y][up ? 0 : 1];
    else if (LOWER_BETTER[y]) s += ', so greens roll ' + LOWER_BETTER[y][up ? 0 : 1];
    else if (LOWER_BETTER[x]) s = 'Greens that roll ' + LOWER_BETTER[x][0] + ' (higher ' + NAME[x] + ') tend to have ' + (up ? 'higher' : 'lower') + ' ' + NAME[y];
    return s + '.';
  }
  const isFail = (s) => s === 'error' || s === 'connect' || s === 'declined';
  const fit = (rows, x, y) => {
    const p = rows.filter((r) => r[x] != null && r[y] != null); const nn = p.length;
    if (nn < 3) return { n: nn };
    const mx = d3.mean(p, (r) => r[x]), my = d3.mean(p, (r) => r[y]);
    let sxy = 0, sxx = 0, syy = 0; for (const r of p) { sxy += (r[x] - mx) * (r[y] - my); sxx += (r[x] - mx) ** 2; syy += (r[y] - my) ** 2; }
    if (!sxx || !syy) return { n: nn };
    return { n: nn, r: sxy / Math.sqrt(sxx * syy), slope: sxy / sxx, icept: my - (sxy / sxx) * mx };
  };
  const resolve = (tok) => { const e = document.createElement('span'); e.style.color = tok; document.body.append(e); const c = getComputedStyle(e).color; e.remove(); return c; };
  function tipEl(box) { let t = box.querySelector('.rw-tip'); if (!t) { t = document.createElement('div'); t.className = 'rw-tip'; box.append(t); } return t; }
  function tip(box, x, y, head, lines) {
    const t = tipEl(box); t.replaceChildren(); const h = document.createElement('div'); h.className = 'rw-tip-h'; h.textContent = head; t.append(h);
    for (const l of lines) { const d = document.createElement('div'); d.textContent = l; t.append(d); }
    t.style.display = 'block'; t.style.left = Math.max(0, Math.min(box.clientWidth - t.offsetWidth, x + 14)) + 'px'; t.style.top = Math.max(0, y - 10) + 'px';
  }
  const untip = (box) => { const t = box.querySelector('.rw-tip'); if (t) t.style.display = 'none'; };

  const selX = document.getElementById('sel-x'), selY = document.getElementById('sel-y'), selG = document.getElementById('sel-g');
  for (const [k, l] of VARS) { selX.append(new Option(l, k)); selY.append(new Option(l, k)); }
  selG.append(new Option('All greens', 'all'));
  for (let g = 1; g <= 18; g++) selG.append(new Option('Green ' + g, String(g)));
  selX.value = 'moisture'; selY.value = 'firmness';
  let lastRows = [];
  const selC = document.getElementById('sel-c'), relScope = document.getElementById('rel-scope');
  [selX, selY, selG, selC].forEach((s) => s.addEventListener('change', () => drawScatter(lastRows)));
  relScope.addEventListener('change', () => drawHeat(lastRows));
  window.addEventListener('rv-periods', () => { if (lastRows.length) { drawHeat(lastRows); drawScatter(lastRows); } });
  const inP = (d, p) => p && d >= p.from && d <= p.to;
  const scoped = (rows, sc) => { const pr = window.__rvPeriods; if (sc === 'all' || !pr) return rows; return rows.filter((r) => inP(r.date, sc === 'a' ? pr.a : pr.b)); };

  function drawHeat(allRows) {
    const rows = scoped(allRows, relScope.value);
    const box = document.getElementById('chart-corr'); box.replaceChildren();
    const keys = VARS.map((v) => v[0]);
    const neg = d3.color(resolve(dash.colors[1])), pos = d3.color(resolve(dash.colors[0])), mid = d3.color(resolve('var(--color-panel)'));
    const color = (r) => (r < 0 ? d3.interpolateRgb(mid, neg)(Math.min(1, -r)) : d3.interpolateRgb(mid, pos)(Math.min(1, r)));
    const cell = Math.max(30, Math.min(52, Math.floor((box.clientWidth - 90) / keys.length)));
    const L = 84, T = 70, W = L + cell * keys.length + 4, H = T + cell * keys.length + 4;
    const svg = d3.select(box).append('svg').attr('width', W).attr('height', H).attr('viewBox', `0 0 ${W} ${H}`).style('max-width', 'none');
    keys.forEach((k, i) => {
      svg.append('text').attr('x', L - 6).attr('y', T + i * cell + cell / 2).attr('dy', '0.32em').attr('text-anchor', 'end').attr('font-size', 'var(--cds-font-size-caption)').attr('fill', 'var(--color-fg-muted)').text(SHORT[k]);
      svg.append('text').attr('transform', `translate(${L + i * cell + cell / 2},${T - 6}) rotate(-45)`).attr('font-size', 'var(--cds-font-size-caption)').attr('fill', 'var(--color-fg-muted)').text(SHORT[k]);
    });
    keys.forEach((a, i) => keys.forEach((b, j) => {
      const g = svg.append('g').attr('transform', `translate(${L + j * cell},${T + i * cell})`).style('cursor', i === j ? 'default' : 'pointer');
      const f = i === j ? { n: 0 } : fit(rows, b, a), ok = f.r != null && f.n >= 8;
      g.append('rect').attr('x', 1).attr('y', 1).attr('width', cell - 2).attr('height', cell - 2).attr('rx', 3)
        .attr('fill', i === j ? 'var(--cds-chart-grid)' : ok ? color(f.r) : 'transparent').attr('stroke', ok || i === j ? 'none' : 'var(--cds-chart-grid)');
      if (ok) g.append('text').attr('x', cell / 2).attr('y', cell / 2).attr('dy', '0.32em').attr('text-anchor', 'middle').attr('font-size', 'var(--cds-font-size-caption)').attr('fill', 'var(--color-fg)').style('font-variant-numeric', 'tabular-nums').text(d3.format('.2f')(f.r).replace('0.', '.'));
      if (i !== j) g.on('mousemove', (ev) => { const [mx, my] = d3.pointer(ev, box); tip(box, mx, my, LBL[a] + ' vs ' + LBL[b], ok ? ['r = ' + d3.format('.2f')(f.r) + ', ' + f.n + ' readings', plain(b, a, f.r)] : ['Fewer than 8 readings (' + (f.n || 0) + ')']); })
        .on('mouseleave', () => untip(box))
        .on('click', () => { if (!ok) return; selX.value = b; selY.value = a; drawScatter(lastRows); document.getElementById('card-scatter').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
    }));
    const lg = document.createElement('div'); lg.className = 'rw-legend';
    [['-1, move opposite', color(-1)], ['0, no link', color(0)], ['+1, move together', color(1)]].forEach(([t, c]) => { const sp = document.createElement('span'); const i = document.createElement('i'); i.style.background = c; i.style.border = '1px solid var(--cds-chart-grid)'; sp.append(i, document.createTextNode(t)); lg.append(sp); });
    const lb = document.createElement('span'); lb.textContent = '↓ lower is better: a positive r with Smooth or True means a rougher, less true roll'; lg.append(lb);
    box.append(lg);
  }

  function drawScatter(rows) {
    const box = document.getElementById('chart-scatter'), stat = document.getElementById('scatter-stat');
    box.replaceChildren(); stat.textContent = '';
    const x = selX.value, y = selY.value, g = selG.value;
    const pts = rows.filter((r) => r[x] != null && r[y] != null && (g === 'all' || String(r.green) === g));
    if (pts.length < 3) { const d = document.createElement('div'); d.className = 'rw-fail'; d.style.minHeight = '300px'; d.textContent = 'Fewer than 3 readings have both of these measures.'; box.append(d); return; }
    const Wd = Math.max(300, box.clientWidth), H = 300, m = { l: 52, r: 12, t: 10, b: 40 };
    const svg = d3.select(box).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${Wd} ${H}`);
    const xs = d3.scaleLinear(d3.extent(pts, (r) => r[x]), [m.l, Wd - m.r]).nice(), ys = d3.scaleLinear(d3.extent(pts, (r) => r[y]), [H - m.b, m.t]).nice();
    ys.ticks(5).forEach((t) => { svg.append('line').attr('x1', m.l).attr('x2', Wd - m.r).attr('y1', ys(t)).attr('y2', ys(t)).attr('stroke', 'var(--cds-chart-grid)'); svg.append('text').attr('x', m.l - 6).attr('y', ys(t)).attr('dy', '0.32em').attr('text-anchor', 'end').attr('font-size', 'var(--cds-font-size-caption)').attr('fill', 'var(--color-fg-muted)').text(FMT[y](t)); });
    xs.ticks(Math.max(3, Math.floor(Wd / 90))).forEach((t) => svg.append('text').attr('x', xs(t)).attr('y', H - m.b + 16).attr('text-anchor', 'middle').attr('font-size', 'var(--cds-font-size-caption)').attr('fill', 'var(--color-fg-muted)').text(FMT[x](t)));
    svg.append('line').attr('x1', m.l).attr('x2', Wd - m.r).attr('y1', H - m.b).attr('y2', H - m.b).attr('stroke', 'var(--cds-chart-axis)');
    svg.append('text').attr('x', (m.l + Wd - m.r) / 2).attr('y', H - 4).attr('text-anchor', 'middle').attr('font-size', 'var(--cds-font-size-caption)').attr('fill', 'var(--color-fg-muted)').text(LBL[x]);
    const f = fit(pts, x, y);
    if (f.r != null) { const [a, b] = xs.domain(); svg.append('line').attr('x1', xs(a)).attr('x2', xs(b)).attr('y1', ys(f.icept + f.slope * a)).attr('y2', ys(f.icept + f.slope * b)).attr('stroke', 'var(--cds-chart-reference)').attr('stroke-width', 2).attr('stroke-dasharray', '5 4'); }
    const pr = window.__rvPeriods, byP = selC.value === 'period' && pr;
    const pcol = (r) => (!byP ? dash.colors[0] : inP(r.date, pr.a) ? dash.colors[0] : inP(r.date, pr.b) ? dash.colors[1] : 'var(--cds-chart-muted)');
    svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', (r) => xs(r[x])).attr('cy', (r) => ys(r[y])).attr('r', 4.5)
      .attr('fill', pcol).attr('fill-opacity', 0.75).attr('stroke', 'var(--color-panel)').attr('stroke-width', 1.5)
      .on('mousemove', (ev, r) => { const [mx, my] = d3.pointer(ev, box); tip(box, mx, my, F(P(r.date)) + ', Green ' + r.green, [LBL[x] + '  ' + FMT[x](r[x]), LBL[y] + '  ' + FMT[y](r[y])]); })
      .on('mouseleave', () => untip(box));
    const strength = (r) => { const a = Math.abs(r); return a < 0.2 ? 'very weak' : a < 0.4 ? 'weak' : a < 0.6 ? 'moderate' : a < 0.8 ? 'strong' : 'very strong'; };
    stat.replaceChildren();
    const parts = [['Readings ', String(f.n)]];
    if (f.r != null) { parts.push(['  |  r ', d3.format('.2f')(f.r) + ' (' + strength(f.r) + ', ' + (f.r >= 0 ? 'positive' : 'negative') + ')']); parts.push(['  |  Fit: each 1 unit across changes up by ', d3.format('+.3~f')(f.slope)]); }
    for (const [a, b] of parts) { stat.append(document.createTextNode(a)); const e = document.createElement('b'); e.textContent = b; stat.append(e); }
    const yl = document.createElement('div'); yl.className = 'rw-legend'; yl.textContent = 'Up: ' + LBL[y]; box.prepend(yl);
    if (f.r != null) { const pl = document.createElement('div'); pl.style.marginTop = '4px'; pl.textContent = plain(x, y, f.r); stat.append(pl); }
    if (byP) {
      const lg = document.createElement('div'); lg.className = 'rw-legend';
      const fa = fit(pts.filter((r) => inP(r.date, pr.a)), x, y), fb = fit(pts.filter((r) => inP(r.date, pr.b)), x, y);
      [['Period A', dash.colors[0], fa], ['Period B', dash.colors[1], fb], ['Other dates', 'var(--cds-chart-muted)', null]].forEach(([t, c, f]) => { const sp = document.createElement('span'); const i = document.createElement('i'); i.style.background = c; i.style.borderRadius = '50%'; sp.append(i, document.createTextNode(t + (f ? ' (' + f.n + ' readings' + (f.r != null ? ', r ' + d3.format('.2f')(f.r) : '') + ')' : ''))); lg.append(sp); });
      box.append(lg);
    }
  }

  function drawTrends(rows) {
    const box = document.getElementById('chart-trends'); box.replaceChildren();
    const mets = ['speed_ft', 'firmness', 'smoothness', 'trueness', 'moisture', 'soil_temp', 'salinity'];
    const dates = rows.map((r) => P(r.date)); const xdom = d3.extent(dates);
    for (const k of mets) {
      const pts = rows.filter((r) => r[k] != null); if (!pts.length) continue;
      const wrap = document.createElement('div'); const h = document.createElement('h3'); h.textContent = LBL[k]; wrap.append(h);
      const mini = document.createElement('div'); mini.className = 'rw-mini'; wrap.append(mini); box.append(wrap);
      const Wd = Math.max(240, mini.clientWidth || 260), H = 150, m = { l: 40, r: 8, t: 6, b: 20 };
      const svg = d3.select(mini).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${Wd} ${H}`);
      const xs = d3.scaleUtc(xdom, [m.l, Wd - m.r]), ys = d3.scaleLinear(d3.extent(pts, (r) => r[k]), [H - m.b, m.t]).nice();
      ys.ticks(3).forEach((t) => { svg.append('line').attr('x1', m.l).attr('x2', Wd - m.r).attr('y1', ys(t)).attr('y2', ys(t)).attr('stroke', 'var(--cds-chart-grid)'); svg.append('text').attr('x', m.l - 5).attr('y', ys(t)).attr('dy', '0.32em').attr('text-anchor', 'end').attr('font-size', 'var(--cds-font-size-caption)').attr('fill', 'var(--color-fg-muted)').text(FMT[k](t)); });
      xs.ticks(4).forEach((t) => svg.append('text').attr('x', xs(t)).attr('y', H - 4).attr('text-anchor', 'middle').attr('font-size', 'var(--cds-font-size-caption)').attr('fill', 'var(--color-fg-muted)').text(d3.utcFormat('%b')(t)));
      svg.append('g').selectAll('circle').data(pts).join('circle').attr('cx', (r) => xs(P(r.date))).attr('cy', (r) => ys(r[k])).attr('r', 2.5).attr('fill', 'var(--cds-chart-muted)');
      const avg = d3.rollups(pts, (v) => d3.mean(v, (r) => r[k]), (r) => r.date).sort((a, b) => a[0].localeCompare(b[0]));
      svg.append('path').datum(avg).attr('d', d3.line().x((d) => xs(P(d[0]))).y((d) => ys(d[1]))).attr('fill', 'none').attr('stroke', dash.colors[0]).attr('stroke-width', 2).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round');
      svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', Wd - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
        .on('mousemove', (ev) => { const [px] = d3.pointer(ev); const d = d3.least(avg, (a) => Math.abs(xs(P(a[0])) - px)); if (!d) return; const n = pts.filter((r) => r.date === d[0]).length; tip(mini, xs(P(d[0])) * (mini.clientWidth / Wd), 10, F(P(d[0])), ['Course average  ' + FMT[k](d[1]), n + (n === 1 ? ' green' : ' greens')]); })
        .on('mouseleave', () => untip(mini));
    }
  }

  dash.onData(() => {
    const d = dash.data('green_weather');
    const boxes = ['chart-corr', 'chart-scatter', 'chart-trends'].map((id) => document.getElementById(id));
    if (d.status === 'ok' && d.data.length) {
      lastRows = d.data;
      drawHeat(lastRows); drawScatter(lastRows); drawTrends(lastRows);
      boxes.forEach((b) => b.classList.remove('dash-skeleton'));
    } else if (isFail(d.status)) {
      boxes.forEach((b) => { b.replaceChildren(); const e = document.createElement('div'); e.className = 'rw-fail'; e.textContent = 'Failed to load'; b.append(e); b.classList.remove('dash-skeleton'); });
    }
  });
})();
