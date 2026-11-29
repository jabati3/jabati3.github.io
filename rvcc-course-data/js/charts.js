(() => {
  const P = d3.utcParse('%Y-%m-%d'), F = d3.utcFormat('%b %-d'), FD = d3.utcFormat('%a %b %-d');
  const PH = d3.utcParse('%Y-%m-%dT%H:%M'), FH = d3.utcFormat('%a %-I %p');
  const f2 = d3.format('.2f'), fs2 = d3.format('+.2f'), f0 = d3.format(',.0f'), f1 = d3.format('.1f');
  const fmtVal = { speed_ft: (v) => v, speed_date: (v) => v, speed_greens: f0, firmness: (v) => v, moisture: f1, moisture_date: (v) => v, moisture_greens: f0, soil_temp: f0, last_mow: (v) => v, last_roll: (v) => v, window: (v) => v, rain: f2, et: f2, balance: fs2, gdd_since_reset: f0, rh_avg: f0, wet_hours: f0, ds_latest: f0, ds_date: (v) => v, qpf: f2, frost_days: f0, best_spray: (v) => v };

  function failBox(box) { box.replaceChildren(); const d = document.createElement('div'); d.className = 'rw-fail'; d.textContent = 'Failed to load'; box.append(d); }
  const isFail = (s) => s === 'error' || s === 'connect' || s === 'declined';
  function tip(box) { let t = box.querySelector('.rw-tip'); if (!t) { t = document.createElement('div'); t.className = 'rw-tip'; box.append(t); } return t; }
  function showTip(box, x, y, head, lines) {
    const t = tip(box); t.replaceChildren();
    const h = document.createElement('div'); h.className = 'rw-tip-h'; h.textContent = head; t.append(h);
    for (const l of lines) {
      const div = document.createElement('div');
      if (l.color) { const s = document.createElement('i'); s.style.background = l.color; div.append(s); }
      div.append(document.createTextNode(l.text)); t.append(div);
    }
    t.style.display = 'block';
    const bw = box.clientWidth, tw = t.offsetWidth;
    t.style.left = Math.max(0, Math.min(bw - tw, x + 14)) + 'px';
    t.style.top = Math.max(0, y - 20) + 'px';
  }
  function hideTip(box) { const t = box.querySelector('.rw-tip'); if (t) t.style.display = 'none'; }
  function legend(box, series) {
    const lg = document.createElement('div'); lg.className = 'rw-legend';
    for (const s of series) { const span = document.createElement('span'); const i = document.createElement('i'); i.style.background = s.color; span.append(i, document.createTextNode(s.name)); lg.append(span); }
    box.append(lg);
  }

  function frame(box, rows, series, opts) {
    box.replaceChildren();
    const W = Math.max(280, box.clientWidth || 320), H = 210;
    const svg = d3.select(box).append('svg').attr('width', '100%').attr('height', H).attr('viewBox', `0 0 ${W} ${H}`);
    const all = series.flatMap((s) => rows.map((r) => r[s.key])).filter((v) => v != null);
    if (opts.ref != null) all.push(opts.ref);
    let lo = all.length ? d3.min(all) : 0, hi = all.length ? d3.max(all) : 1;
    if (opts.domain) [lo, hi] = opts.domain;
    else if (opts.zero) { lo = Math.min(0, lo); hi = Math.max(0, hi); } else { lo -= 4; hi += 4; }
    if (lo === hi) hi = lo + 1;
    const y = d3.scaleLinear([lo, hi], [H - 26, 8]); if (!opts.domain) y.nice(5);
    const ticks = y.ticks(5);
    const probe = svg.append('g').attr('font-size', 'var(--cds-font-size-caption)');
    let tw = 0;
    for (const t of ticks) { const el = probe.append('text').text(opts.yfmt(t)); tw = Math.max(tw, el.node().getComputedTextLength()); }
    probe.remove();
    const m = { l: Math.ceil(tw) + 10, r: 10, t: 8, b: 26 };
    svg.append('g').selectAll('line').data(ticks).join('line')
      .attr('x1', m.l).attr('x2', W - m.r).attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).attr('stroke', 'var(--cds-chart-grid)').attr('stroke-width', 1);
    svg.append('g').selectAll('text').data(ticks).join('text')
      .attr('x', m.l - 6).attr('y', (d) => y(d)).attr('dy', '0.32em').attr('text-anchor', 'end')
      .attr('fill', 'var(--color-fg-muted)').attr('font-size', 'var(--cds-font-size-caption)').text((d) => opts.yfmt(d));
    if (opts.ref != null) svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(opts.ref)).attr('y2', y(opts.ref))
      .attr('stroke', 'var(--cds-chart-reference)').attr('stroke-dasharray', '4 3');
    return { svg, W, H, m, y };
  }

  function xLabels(svg, xs, H, W, m, keys, fmt, filter) {
    let shown = filter ? keys.filter(filter) : keys;
    const every = Math.max(1, Math.ceil(shown.length / Math.max(2, Math.floor((W - m.l - m.r) / 60))));
    shown = shown.filter((d, i) => i % every === 0);
    svg.append('g').selectAll('text').data(shown).join('text')
      .attr('x', (d) => xs(d)).attr('y', H - 8).attr('text-anchor', 'middle')
      .attr('fill', 'var(--color-fg-muted)').attr('font-size', 'var(--cds-font-size-caption)').text(fmt);
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', H - m.b).attr('y2', H - m.b).attr('stroke', 'var(--cds-chart-axis)');
  }

  function lineChart(box, rows, series, opts) {
    const { svg, W, H, m, y } = frame(box, rows, series, opts);
    const xk = opts.xkey || 'date', keys = rows.map((r) => r[xk]);
    const x = d3.scalePoint(keys, [m.l + 8, W - m.r - 8]);
    xLabels(svg, x, H, W, m, keys, opts.xfmt || ((d) => F(P(d))), opts.tickFilter);
    const rule = svg.append('line').attr('y1', m.t).attr('y2', H - m.b).attr('stroke', 'var(--cds-chart-reference)').attr('opacity', 0);
    for (const s of series) {
      const line = d3.line().defined((r) => r[s.key] != null).x((r) => x(r[xk])).y((r) => y(r[s.key]));
      svg.append('path').datum(rows).attr('d', line).attr('fill', 'none').attr('stroke', s.color).attr('stroke-width', 2).attr('stroke-linecap', 'round').attr('stroke-linejoin', 'round');
      if (rows.length <= 40) svg.append('g').selectAll('circle').data(rows.filter((r) => r[s.key] != null)).join('circle')
        .attr('cx', (r) => x(r[xk])).attr('cy', (r) => y(r[s.key])).attr('r', 2.5).attr('fill', s.color);
    }
    svg.append('rect').attr('x', m.l).attr('y', m.t).attr('width', W - m.l - m.r).attr('height', H - m.t - m.b).attr('fill', 'transparent')
      .on('mousemove', (ev) => {
        const [px] = d3.pointer(ev);
        const r = d3.least(rows, (d) => Math.abs(x(d[xk]) - px));
        if (!r) return;
        rule.attr('x1', x(r[xk])).attr('x2', x(r[xk])).attr('opacity', 1);
        const scale = box.clientWidth / W;
        showTip(box, x(r[xk]) * scale, 20, opts.tipfmt ? opts.tipfmt(r[xk]) : F(P(r[xk])),
          series.map((s) => ({ color: series.length > 1 ? s.color : null, text: s.name + '  ' + (r[s.key] == null ? 'n/a' : (s.fmt || opts.yfmt)(r[s.key])) })));
      })
      .on('mouseleave', () => { rule.attr('opacity', 0); hideTip(box); });
    if (series.length > 1) legend(box, series);
  }

  function barChart(box, rows, series, opts) {
    const { svg, W, H, m, y } = frame(box, rows, series, { ...opts, zero: true });
    const dates = rows.map((r) => r.date);
    const x0 = d3.scaleBand(dates, [m.l, W - m.r]).paddingInner(0.25).paddingOuter(0.1);
    const x1 = d3.scaleBand(series.map((s) => s.key), [0, x0.bandwidth()]).padding(0.12);
    const bw = Math.min(x1.bandwidth(), 32), off = (x1.bandwidth() - bw) / 2;
    xLabels(svg, (d) => x0(d) + x0.bandwidth() / 2, H, W, m, dates, (d) => F(P(d)));
    for (const s of series) {
      svg.append('g').selectAll('rect').data(rows.filter((r) => r[s.key] != null && r[s.key] !== 0)).join('rect')
        .attr('x', (r) => x0(r.date) + x1(s.key) + off).attr('width', bw)
        .attr('y', (r) => y(Math.max(0, r[s.key]))).attr('height', (r) => Math.max(1, Math.abs(y(r[s.key]) - y(0)))).attr('rx', 3).attr('fill', s.color);
    }
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', 'var(--cds-chart-axis)');
    const hover = svg.append('rect').attr('fill', 'var(--cds-chart-grid)').attr('opacity', 0).attr('y', m.t).attr('height', H - m.t - m.b).lower();
    svg.append('g').selectAll('rect').data(rows).join('rect')
      .attr('x', (r) => x0(r.date) - x0.step() * x0.paddingInner() / 2).attr('width', x0.step()).attr('y', m.t).attr('height', H - m.t - m.b).attr('fill', 'transparent')
      .on('mousemove', (ev, r) => {
        hover.attr('x', x0(r.date)).attr('width', x0.bandwidth()).attr('opacity', 0.6);
        const scale = box.clientWidth / W;
        showTip(box, (x0(r.date) + x0.bandwidth()) * scale, m.t * scale + 10, F(P(r.date)),
          series.map((s) => ({ color: series.length > 1 ? s.color : null, text: s.name + '  ' + (r[s.key] == null ? 'n/a' : opts.yfmt(r[s.key])) })));
      })
      .on('mouseleave', () => { hover.attr('opacity', 0); hideTip(box); });
    if (series.length > 1) legend(box, series);
  }

  function gaugeChart(box, rows, colors) {
    const keys = [['g93', 'Bridgewater WSW'], ['g107', 'Bridgewater NE'], ['g68', 'Manville'], ['g84', 'Branchburg'], ['g5', 'Bridgewater NW']];
    const series = [{ key: 'rain' }, ...keys.map(([k]) => ({ key: k }))];
    const { svg, W, H, m, y } = frame(box, rows, series, { zero: true, yfmt: f2 });
    const dates = rows.map((r) => r.date);
    const x0 = d3.scaleBand(dates, [m.l, W - m.r]).paddingInner(0.35).paddingOuter(0.1);
    const bw = Math.min(x0.bandwidth(), 32), off = (x0.bandwidth() - bw) / 2;
    xLabels(svg, (d) => x0(d) + x0.bandwidth() / 2, H, W, m, dates, (d) => F(P(d)));
    svg.append('g').selectAll('rect').data(rows.filter((r) => r.rain)).join('rect')
      .attr('x', (r) => x0(r.date) + off).attr('width', bw).attr('y', (r) => y(r.rain)).attr('height', (r) => Math.max(1, y(0) - y(r.rain))).attr('rx', 3).attr('fill', colors[1]).attr('opacity', 0.55);
    const pts = rows.flatMap((r) => keys.filter(([k]) => r[k] != null).map(([k]) => ({ date: r.date, v: r[k] })));
    svg.append('g').selectAll('circle').data(pts).join('circle')
      .attr('cx', (p) => x0(p.date) + x0.bandwidth() / 2).attr('cy', (p) => y(p.v)).attr('r', 3)
      .attr('fill', 'var(--color-panel)').attr('stroke', 'var(--color-fg)').attr('stroke-width', 1.25);
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(0)).attr('y2', y(0)).attr('stroke', 'var(--cds-chart-axis)');
    const hover = svg.append('rect').attr('fill', 'var(--cds-chart-grid)').attr('opacity', 0).attr('y', m.t).attr('height', H - m.t - m.b).lower();
    svg.append('g').selectAll('rect').data(rows).join('rect')
      .attr('x', (r) => x0(r.date) - x0.step() * x0.paddingInner() / 2).attr('width', x0.step()).attr('y', m.t).attr('height', H - m.t - m.b).attr('fill', 'transparent')
      .on('mousemove', (ev, r) => {
        hover.attr('x', x0(r.date)).attr('width', x0.bandwidth()).attr('opacity', 0.6);
        const scale = box.clientWidth / W;
        showTip(box, (x0(r.date) + x0.bandwidth()) * scale, m.t * scale + 10, F(P(r.date)),
          [{ color: colors[1], text: 'Median  ' + (r.rain == null ? 'n/a' : f2(r.rain)) }, ...keys.map(([k, name]) => ({ text: name + '  ' + (r[k] == null ? 'no report' : f2(r[k])) }))]);
      })
      .on('mouseleave', () => { hover.attr('opacity', 0); hideTip(box); });
    const lg = document.createElement('div'); lg.className = 'rw-legend';
    const a = document.createElement('span'); const ai = document.createElement('i'); ai.style.background = colors[1]; ai.style.opacity = 0.55; a.append(ai, document.createTextNode('Median'));
    const b = document.createElement('span'); const bi = document.createElement('i'); bi.style.border = '1.25px solid var(--color-fg)'; bi.style.borderRadius = '50%'; bi.style.background = 'var(--color-panel)'; b.append(bi, document.createTextNode('Each gauge'));
    lg.append(a, b); box.append(lg);
  }

  const cell = (v, f) => (v == null || v === '' ? '' : f(v));
  function fillTable(sel, rows, cols) {
    const tb = document.querySelector(sel + ' tbody');
    tb.replaceChildren();
    for (const r of rows) {
      const tr = document.createElement('tr'); tr.dataset.key = r.date;
      cols.forEach(([k, f], i) => { const td = document.createElement('td'); const v = cell(r[k], f); td.textContent = v; if (k === 'alerts' && v) td.className = 'rw-flag'; tr.append(td); });
      tb.append(tr);
    }
  }
  const txt = (v) => v;

  function fillMarks(id, fmtMap) {
    const s = dash.data(id);
    document.querySelectorAll(`[data-source="${id}"][data-field]`).forEach((el) => {
      if (el.tagName === 'TH' || el.tagName === 'TABLE') return;
      if (s.status === 'ok' && s.data[0]) { const v = s.data[0][el.dataset.field]; el.textContent = v == null || v === '' ? '—' : (fmtMap[el.dataset.field] || txt)(v); el.classList.remove('dash-skeleton'); }
      else if (isFail(s.status)) { el.textContent = '—'; el.classList.remove('dash-skeleton'); }
    });
    return s;
  }

  dash.onData(() => {
    const c = dash.colors;
    const sum = fillMarks('week_summary', fmtVal);
    fillMarks('outlook', fmtVal);
    fillMarks('greens_summary', fmtVal);
    const ftin = (v) => { const i = Math.round(v * 12); return Math.floor(i / 12) + "'" + (i % 12) + '"'; };
    const gl = dash.data('greens_latest');
    if (gl.status === 'ok') {
      fillTable('#green-table', gl.data, [['green', f0], ['gs_date', (d) => F(P(d))], ['speed_ft', ftin], ['smoothness', d3.format('.2f')], ['trueness', d3.format('.2f')], ['firmness', d3.format('.3f')], ['soil_date', (d) => F(P(d))], ['moisture', f1], ['soil_temp', f0], ['salinity', d3.format('.2f')], ['note', txt]]);
      const cutoff = d3.utcFormat('%Y-%m-%d')(d3.utcDay.offset(new Date(), -30));
      document.querySelectorAll('#green-table tbody tr').forEach((tr, i) => {
        const r = gl.data[i]; if (!r) return;
        if (r.gs_date && r.gs_date < cutoff) [1, 2, 3, 4, 5].forEach((k) => (tr.children[k].style.color = 'var(--color-fg-muted)'));
        if (r.soil_date && r.soil_date < cutoff) [6, 7, 8, 9].forEach((k) => (tr.children[k].style.color = 'var(--color-fg-muted)'));
      });
    }
    const gd = dash.data('greens_daily');
    const gbox = [document.getElementById('chart-gs'), document.getElementById('chart-soil')];
    if (gd.status === 'ok' && gd.data.length) {
      const sp = gd.data.filter((r) => r.speed_ft != null), so = gd.data.filter((r) => r.moisture != null);
      if (sp.length) {
        lineChart(gbox[0], sp, [{ key: 'speed_ft', name: 'Green speed', color: c[0], fmt: ftin }], { domain: [7, 14], yfmt: (v) => f0(v) + ' ft' });
        const svg = d3.select(gbox[0]).select('svg'); const W = +svg.attr('viewBox').split(' ')[2];
        const y = d3.scaleLinear([7, 14], [184, 8]);
        [9, 143 / 12].forEach((v) => svg.append('line').attr('x1', 40).attr('x2', W - 10).attr('y1', y(v)).attr('y2', y(v)).attr('stroke', 'var(--cds-chart-reference)').attr('stroke-dasharray', '4 3'));
      }
      if (so.length) lineChart(gbox[1], so, [{ key: 'moisture', name: 'Soil moisture %', color: c[1], fmt: f1 }, { key: 'soil_temp', name: 'Soil temp F', color: c[0], fmt: f0 }], { zero: true, yfmt: f0 });
      gbox.forEach((b) => b.classList.remove('dash-skeleton'));
    } else if (isFail(gd.status)) gbox.forEach((b) => { failBox(b); b.classList.remove('dash-skeleton'); });
    const ok = sum.status === 'ok' && sum.data[0];
    document.getElementById('balance-num').classList.toggle('rw-warn', !!ok && sum.data[0].balance < 0);
    document.getElementById('ds-num').classList.toggle('rw-warn', !!ok && sum.data[0].ds_latest >= 20);

    const st = dash.data('settings');
    document.querySelectorAll('[data-source="settings"]').forEach((el) => {
      if (st.status === 'ok' && st.data[0]) { el.textContent = F(P(String(st.data[0].gdd_reset_date).slice(0, 10))); el.classList.remove('dash-skeleton'); }
      else if (isFail(st.status)) { el.textContent = '—'; el.classList.remove('dash-skeleton'); }
    });

    // forecast
    const fd = dash.data('forecast_daily');
    if (fd.status === 'ok') fillTable('#forecast-table', fd.data, [['date', (d) => FD(P(d))], ['high', f0], ['low', f0], ['pop_max', (v) => f0(v) + '%'], ['qpf', f2], ['rh_avg', (v) => f0(v) + '%'], ['wet_hours', f0], ['wind_max', f0], ['spray_hours', f0], ['et', f2], ['ds', (v) => f0(v) + '%'], ['alerts', txt]]);
    const fo = dash.data('frost_outlook');
    if (fo.status === 'ok') {
      fillTable('#frost-table', fo.data, [['date', (d) => FD(P(d))], ['risk', txt], ['turf_low', f0], ['air_low', f0], ['low_time', txt], ['sky', (v) => f0(v) + '%'], ['wind', f0], ['clears', txt]]);
      document.querySelectorAll('#frost-table tbody tr').forEach((tr) => { const r = tr.children[1]; if (r.textContent === 'Likely' || r.textContent === 'Possible') r.className = 'rw-flag'; });
    }
    const fh = dash.data('forecast');
    const fbox = [document.getElementById('chart-fc-temp'), document.getElementById('chart-fc-wind')];
    if (fh.status === 'ok' && fh.data.length) {
      const rows = fh.data.map((r) => ({ time: String(r.time).slice(0, 16), temp: r.temp_f === '' ? null : +r.temp_f, dew: r.dewpt_f === '' ? null : +r.dewpt_f, wind: r.wind_mph === '' ? null : +r.wind_mph, pop: r.pop_pct === '' ? null : +r.pop_pct }));
      const opt = { xkey: 'time', xfmt: (t) => FD(PH(t)).replace(/ \w+ \d+$/, ''), tickFilter: (t) => t.endsWith('T12:00'), tipfmt: (t) => FH(PH(t)) };
      lineChart(fbox[0], rows, [{ key: 'temp', name: 'Temperature', color: c[0], fmt: (v) => f0(v) + 'F' }, { key: 'dew', name: 'Dew point', color: c[1], fmt: (v) => f0(v) + 'F' }], { ...opt, ref: 32, yfmt: (v) => f0(v) + 'F' });
      lineChart(fbox[1], rows, [{ key: 'wind', name: 'Wind mph', color: c[2], fmt: f0 }, { key: 'pop', name: 'Rain chance %', color: c[1], fmt: (v) => f0(v) + '%' }], { ...opt, ref: 10, zero: true, yfmt: f0 });
      fbox.forEach((b) => b.classList.remove('dash-skeleton'));
    } else if (isFail(fh.status)) { fbox.forEach((b) => { failBox(b); b.classList.remove('dash-skeleton'); }); }

    // history
    const d = dash.data('rvcc_daily');
    const ids = ['chart-temp', 'chart-humidity', 'chart-wet', 'chart-ds', 'chart-water', 'chart-stations', 'chart-gdd'];
    const boxes = ids.map((id) => document.getElementById(id));
    if (d.status === 'ok' && d.data.length) {
      const rows = d.data.slice(-30);
      lineChart(boxes[0], rows, [{ key: 'high', name: 'High', color: c[0] }, { key: 'low', name: 'Low', color: c[1] }], { yfmt: (v) => f0(v) + 'F' });
      lineChart(boxes[1], rows, [{ key: 'rh_max', name: 'High', color: c[1] }, { key: 'rh_avg', name: 'Average', color: c[0] }, { key: 'rh_min', name: 'Low', color: c[2] }], { domain: [0, 100], yfmt: (v) => f0(v) + '%' });
      barChart(boxes[2], rows, [{ key: 'wet_hours', name: 'Wet hours', color: c[1] }], { yfmt: f0 });
      const dsr = rows.filter((r) => r.ds != null);
      if (dsr.length) lineChart(boxes[3], dsr, [{ key: 'ds', name: 'Dollar spot', color: c[3] }], { ref: 20, zero: true, yfmt: (v) => f0(v) + '%' }); else boxes[3].replaceChildren();
      barChart(boxes[4], rows, [{ key: 'rain', name: 'Rain', color: c[1] }, { key: 'et', name: 'Estimated ET', color: c[2] }], { yfmt: f2 });
      gaugeChart(boxes[5], rows, c);
      const gr = rows.filter((r) => r.gdd_since_reset != null);
      if (gr.length) lineChart(boxes[6], gr, [{ key: 'gdd_since_reset', name: 'GDD since reset', color: c[0] }], { zero: true, yfmt: f0 }); else boxes[6].replaceChildren();
      fillTable('#daily-table', rows.slice().reverse(), [['date', (v) => F(P(v))], ['high', f0], ['low', f0], ['rain', f2], ['et', f2], ['balance', fs2], ['rh_min', (v) => f0(v) + '%'], ['rh_avg', (v) => f0(v) + '%'], ['rh_max', (v) => f0(v) + '%'], ['dew_avg', (v) => f0(v) + 'F'], ['wet_hours', f0], ['wind_avg', f1], ['gust_max', f0], ['ds', (v) => f0(v) + '%'], ['gdd32', f1], ['gdd_since_reset', (v) => d3.format(',.1f')(v)], ['gauges', f0], ['alerts', txt]]);
      boxes.forEach((b) => b.classList.remove('dash-skeleton'));
    } else if (isFail(d.status)) {
      boxes.forEach((b) => { failBox(b); b.classList.remove('dash-skeleton'); });
    }
  });
})();
