dash.calc('rvcc_daily', {
  title: 'RVCC daily weather',
  description: 'Somerset Airport temperature, humidity, dew point and wind (temperature backed up by Morristown and Linden), rain as the median of five nearby gauges, GDD, ET estimate, Smith-Kerns dollar spot probability and watch flags.',
  inputs: ['stations', 'settings', 'rain', 'humidity', 'deacon_station'],
  fn: (stations, settings, rain, humidity, deacon_station) => {
    const reset = settings[0] ? String(settings[0].gdd_reset_date).slice(0, 10) : '';
    const n = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
    const byDate = {}, ensure = (d) => (byDate[d] = byDate[d] || { st: {}, g: {}, h: null });
    for (const r of stations) ensure(String(r.date).slice(0, 10)).st[String(r.station).trim().toUpperCase()] = r;
    for (const r of rain) { const v = n(r.precip_in); if (v != null) ensure(String(r.rain_date).slice(0, 10)).g[String(r.station).trim()] = v; }
    for (const r of humidity) if (String(r.station).trim().toUpperCase() === 'KSMQ') ensure(String(r.date).slice(0, 10)).h = r;
    for (const r of deacon_station) if (n(r.rh_hours) >= 20) ensure(String(r.date).slice(0, 10)).s = r;
    const from = (o, k, list) => { for (const s of list) { const v = o.st[s] ? n(o.st[s][k]) : null; if (v != null) return v; } return null; };
    const avgOf = (o, k, list) => { const v = list.map((s) => (o.st[s] ? n(o.st[s][k]) : null)).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const spread = (o, k) => { const v = ['KSMQ', 'KMMU', 'KLDJ'].map((s) => (o.st[s] ? n(o.st[s][k]) : null)).filter((x) => x != null); return v.length > 1 ? Math.max(...v) - Math.min(...v) : 0; };
    const median = (a) => { const v = a.slice().sort((x, y) => x - y), m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; };
    const lat = 40.5797 * Math.PI / 180;
    const ra = (d) => {
      const j = Math.round((Date.parse(d) - Date.UTC(+d.slice(0, 4), 0, 0)) / 864e5);
      const dr = 1 + 0.033 * Math.cos(2 * Math.PI * j / 365), dec = 0.409 * Math.sin(2 * Math.PI * j / 365 - 1.39);
      const ws = Math.acos(-Math.tan(lat) * Math.tan(dec));
      return 24 * 60 / Math.PI * 0.082 * dr * (ws * Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.sin(ws));
    };
    let run = 0;
    const out = Object.keys(byDate).sort().map((d) => {
      const o = byDate[d];
      const hi = n(o.st.KSMQ && o.st.KSMQ.high_f) ?? avgOf(o, 'high_f', ['KMMU', 'KLDJ']);
      const lo = n(o.st.KSMQ && o.st.KSMQ.low_f) ?? avgOf(o, 'low_f', ['KMMU', 'KLDJ']);
      const gv = Object.values(o.g), rainv = gv.length ? median(gv) : null;
      const avg = hi != null && lo != null ? (hi + lo) / 2 : (o.s ? n(o.s.avg_temp_f) : null);
      const et = avg == null || hi == null || lo == null ? null : 0.0023 * ra(d) * 0.408 * ((avg - 32) / 1.8 + 17.8) * Math.sqrt(Math.max(0, (hi - lo) / 1.8)) / 25.4;
      const gdd32 = avg == null ? null : Math.max(0, avg - 32);
      if (reset && d >= reset && gdd32 != null) run += gdd32;
      const h = o.h, sx = o.s;
      return {
        date: d, high: hi, low: lo, rain: rainv, gauges: gv.length, avg, gdd32, gdd50: avg == null ? null : Math.max(0, avg - 50), et,
        balance: rainv != null && et != null ? rainv - et : null, gdd_since_reset: reset && d >= reset ? run : null,
        g93: o.g['NJ-SM-93'] ?? null, g107: o.g['NJ-SM-107'] ?? null, g68: o.g['NJ-SM-68'] ?? null, g84: o.g['NJ-SM-84'] ?? null, g5: o.g['NJ-SM-5'] ?? null,
        rh_min: sx ? n(sx.rh_min_pct) : from(o, 'humidity_min_pct', ['KSMQ', 'KMMU']), rh_max: sx ? Math.min(100, n(sx.rh_max_pct)) : from(o, 'humidity_max_pct', ['KSMQ', 'KMMU']),
        rh_source: sx ? 'Club station' : (h ? 'Somerset Airport' : ''),
        dew_max: from(o, 'dewpt_high_f', ['KSMQ', 'KMMU']), dew_min: from(o, 'dewpt_low_f', ['KSMQ', 'KMMU']),
        wind_max: from(o, 'max_wind_mph', ['KSMQ', 'KMMU']), gust_max: from(o, 'max_gust_mph', ['KSMQ', 'KMMU']),
        t_mean: sx ? n(sx.avg_temp_f) : (h ? n(h.avg_temp_f) : null), dew_avg: h ? n(h.avg_dewpt_f) : null,
        rh_avg: sx ? n(sx.rh_avg_pct) : (h ? n(h.avg_humidity_pct) : null),
        wet_hours: sx ? n(sx.hours_rh90) : (h ? n(h.hours_rh90) : null), wind_avg: sx ? n(sx.wind_mph) : (h ? n(h.avg_wind_mph) : null),
        check: spread(o, 'high_f') > 12 || spread(o, 'low_f') > 12 || (gv.length > 1 && Math.max(...gv) - Math.min(...gv) > 0.5),
      };
    });
    out.forEach((r, i) => {
      const w = out.slice(Math.max(0, i - 4), i + 1).map((x) => ({ t: x.t_mean ?? x.avg, h: x.rh_avg })).filter((x) => x.t != null && x.h != null);
      r.ds = null;
      if (w.length === 5) {
        const tc = (w.reduce((a, x) => a + x.t, 0) / 5 - 32) / 1.8, rh = w.reduce((a, x) => a + x.h, 0) / 5;
        if (tc >= 10 && tc <= 35) { const lg = -11.4041 + 0.0894 * rh + 0.1932 * tc; r.ds = 100 / (1 + Math.exp(-lg)); }
      }
      const a = [];
      if (r.low != null && r.low <= 32) a.push('Freeze'); else if (r.low != null && r.low <= 34) a.push('Frost risk');
      if (r.high >= 85 && r.low >= 70) a.push('Heat stress');
      if (r.high != null && r.rh_min != null && r.high + r.rh_min >= 150 && r.low >= 65) a.push('Pythium');
      if (r.low >= 60 && r.wet_hours >= 10) a.push('Brown patch');
      if (r.ds != null && r.ds >= 20) a.push('Dollar spot');
      if (r.check) a.push('Sources disagree');
      r.alerts = a.join(', ');
      delete r.check;
    });
    return out;
  },
});

dash.calc('forecast_daily', {
  title: 'Forecast by day',
  description: 'National Weather Service hourly forecast rolled up by day: high, low, rain chance and amount, humidity, wet hours, wind, spray hours, ET estimate, dollar spot outlook and watch flags.',
  inputs: ['forecast', 'rvcc_daily'],
  fn: (forecast, rvcc_daily) => {
    const n = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
    const days = {};
    for (const r of forecast) { const t = String(r.time); (days[t.slice(0, 10)] = days[t.slice(0, 10)] || []).push({ hr: +t.slice(11, 13), t: n(r.temp_f), dp: n(r.dewpt_f), rh: n(r.rh_pct), w: n(r.wind_mph), g: n(r.gust_mph), pop: n(r.pop_pct), q: n(r.qpf_in) }); }
    const lat = 40.5797 * Math.PI / 180;
    const ra = (d) => {
      const j = Math.round((Date.parse(d) - Date.UTC(+d.slice(0, 4), 0, 0)) / 864e5);
      const dr = 1 + 0.033 * Math.cos(2 * Math.PI * j / 365), dec = 0.409 * Math.sin(2 * Math.PI * j / 365 - 1.39);
      const ws = Math.acos(-Math.tan(lat) * Math.tan(dec));
      return 24 * 60 / Math.PI * 0.082 * dr * (ws * Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.sin(ws));
    };
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const vals = (hs, k) => hs.map((h) => h[k]).filter((v) => v != null);
    const seq = rvcc_daily.filter((r) => r.rh_avg != null && (r.t_mean ?? r.avg) != null).slice(-4).map((r) => ({ t: r.t_mean ?? r.avg, h: r.rh_avg }));
    return Object.keys(days).sort().filter((d) => days[d].length >= 12).map((d) => {
      const hs = days[d], temps = vals(hs, 't'), rhs = vals(hs, 'rh'), qs = vals(hs, 'q');
      const high = temps.length ? Math.max(...temps) : null, low = temps.length ? Math.min(...temps) : null;
      const tmean = mean(temps), rh_avg = mean(rhs);
      const spray = hs.filter((h) => h.hr >= 7 && h.hr <= 18 && h.w != null && h.w <= 10 && (h.g == null || h.g <= 15) && (h.pop ?? 0) <= 20 && h.t >= 40 && h.t <= 85).length;
      const et = high == null ? null : 0.0023 * ra(d) * 0.408 * (((high + low) / 2 - 32) / 1.8 + 17.8) * Math.sqrt(Math.max(0, (high - low) / 1.8)) / 25.4;
      seq.push({ t: tmean, h: rh_avg });
      const w = seq.slice(-5); let ds = null;
      if (w.length === 5 && w.every((x) => x.t != null && x.h != null)) {
        const tc = (mean(w.map((x) => x.t)) - 32) / 1.8, rh = mean(w.map((x) => x.h));
        if (tc >= 10 && tc <= 35) ds = 100 / (1 + Math.exp(-(-11.4041 + 0.0894 * rh + 0.1932 * tc)));
      }
      const rh_min = rhs.length ? Math.min(...rhs) : null, wet = rhs.filter((v) => v >= 90).length;
      const a = [];
      if (low != null && low <= 32) a.push('Freeze'); else if (low != null && low <= 34) a.push('Frost risk');
      if (high >= 85 && low >= 70) a.push('Heat stress');
      if (high != null && rh_min != null && high + rh_min >= 150 && low >= 65) a.push('Pythium');
      if (low >= 60 && wet >= 10) a.push('Brown patch');
      if (ds != null && ds >= 20) a.push('Dollar spot');
      return {
        date: d, high, low, pop_max: vals(hs, 'pop').length ? Math.max(...vals(hs, 'pop')) : null,
        qpf: qs.length ? qs.reduce((x, y) => x + y, 0) : null, rh_avg, rh_min, wet_hours: wet,
        wind_max: vals(hs, 'w').length ? Math.max(...vals(hs, 'w')) : null, spray_hours: spray, et, ds, alerts: a.join(', '),
      };
    });
  },
});

dash.calc('greens_daily', {
  title: 'Greens by reading day',
  description: 'Course averages from Deacon on each day greens were measured.',
  inputs: ['deacon_greens'],
  fn: (deacon_greens) => {
    const n = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
    const by = {};
    for (const r of deacon_greens) { const d = String(r.date).slice(0, 10); (by[d] = by[d] || []).push(r); }
    const avg = (rows, k) => { const v = rows.map((r) => n(r[k])).filter((x) => x != null); return v.length ? { v: v.reduce((a, b) => a + b, 0) / v.length, c: v.length } : { v: null, c: 0 }; };
    return Object.keys(by).sort().map((d) => {
      const rows = by[d], gs = avg(rows, 'green_speed_in'), sm = avg(rows, 'soil_moisture_pct');
      return { date: d, speed_ft: gs.v == null ? null : gs.v / 12, speed_greens: gs.c, smoothness: avg(rows, 'smoothness').v, trueness: avg(rows, 'trueness').v, firmness: avg(rows, 'firmness').v,
        moisture: sm.v, moisture_greens: sm.c, soil_temp: avg(rows, 'soil_temp_f').v, salinity: avg(rows, 'soil_salinity_dsm').v };
    });
  },
});

dash.calc('greens_latest', {
  title: 'Latest reading per green',
  description: 'For each of the 18 greens, the most recent GS3 reading and the most recent moisture meter reading, with their dates.',
  inputs: ['deacon_greens'],
  fn: (deacon_greens) => {
    const n = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
    const out = [];
    for (let g = 1; g <= 18; g++) {
      const rows = deacon_greens.filter((r) => Number(r.green) === g).sort((a, b) => String(b.date).localeCompare(String(a.date)));
      const gs = rows.find((r) => n(r.green_speed_in) != null), sm = rows.find((r) => n(r.soil_moisture_pct) != null);
      const fi = rows.find((r) => n(r.firmness) != null);
      out.push({ green: g, gs_date: gs ? String(gs.date).slice(0, 10) : null, speed_ft: gs ? n(gs.green_speed_in) / 12 : null, smoothness: gs ? n(gs.smoothness) : null, trueness: gs ? n(gs.trueness) : null,
        firmness: fi ? n(fi.firmness) : null, soil_date: sm ? String(sm.date).slice(0, 10) : null, moisture: sm ? n(sm.soil_moisture_pct) : null, soil_temp: sm ? n(sm.soil_temp_f) : null, salinity: sm ? n(sm.soil_salinity_dsm) : null,
        note: [4, 5, 14, 15, 17].includes(g) ? 'XGD drainage (Apr 2026)' : '' });
    }
    return out;
  },
});

dash.calc('greens_summary', {
  title: 'Latest greens summary',
  description: 'Course averages on the most recent day with GS3 readings and the most recent day with moisture meter readings, plus the last mow and roll dates logged in Deacon.',
  inputs: ['greens_daily', 'deacon_ops'],
  fn: (greens_daily, deacon_ops) => {
    const fmt = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const gs = greens_daily.slice().reverse().find((r) => r.speed_ft != null), sm = greens_daily.slice().reverse().find((r) => r.moisture != null);
    const fi = greens_daily.slice().reverse().find((r) => r.firmness != null);
    const ops = deacon_ops.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const mow = ops.find((r) => Number(r.mow) > 0), roll = ops.find((r) => Number(r.roll) > 0);
    const ft = (v) => { const i = Math.round(v * 12); return Math.floor(i / 12) + "'" + (i % 12) + '"'; };
    return [{
      speed_ft: gs ? ft(gs.speed_ft) : null, speed_date: gs ? fmt(gs.date) : null, speed_greens: gs ? gs.speed_greens : null,
      firmness: fi ? fi.firmness.toFixed(3) : null,
      moisture: sm ? sm.moisture : null, moisture_date: sm ? fmt(sm.date) : null, moisture_greens: sm ? sm.moisture_greens : null, soil_temp: sm ? sm.soil_temp : null,
      last_mow: mow ? fmt(String(mow.date).slice(0, 10)) : null, last_roll: roll ? fmt(String(roll.date).slice(0, 10)) : null,
    }];
  },
});

dash.calc('green_weather', {
  title: 'Green readings with weather and maintenance',
  description: 'Each Deacon reading joined to rain in the 3 and 7 days before, average air temperature and humidity over the 3 days before, and days since greens were last mowed and rolled.',
  inputs: ['deacon_greens', 'rvcc_daily', 'deacon_ops'],
  fn: (deacon_greens, rvcc_daily, deacon_ops) => {
    const n = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
    const W = {}; for (const r of rvcc_daily) W[r.date] = r;
    const shift = (d, k) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + k); return t.toISOString().slice(0, 10); };
    const sumBack = (d, k, f) => { let s = 0, c = 0; for (let i = 1; i <= k; i++) { const w = W[shift(d, -i)]; if (w && w[f] != null) { s += w[f]; c++; } } return c === k ? s : null; };
    const avgBack = (d, k, f) => { let s = 0, c = 0; for (let i = 1; i <= k; i++) { const w = W[shift(d, -i)]; if (w && w[f] != null) { s += w[f]; c++; } } return c >= 2 ? s / c : null; };
    const opsDates = (k) => deacon_ops.filter((r) => Number(r[k]) > 0).map((r) => String(r.date).slice(0, 10)).sort();
    const mows = opsDates('mow'), rolls = opsDates('roll');
    const since = (list, d) => { let last = null; for (const x of list) if (x <= d) last = x; return last ? Math.round((Date.parse(d) - Date.parse(last)) / 864e5) : null; };
    return deacon_greens.map((r) => {
      const d = String(r.date).slice(0, 10);
      const ds = since(mows, d), dr = since(rolls, d);
      return {
        key: d + ' G' + r.green, date: d, green: Number(r.green),
        speed_ft: n(r.green_speed_in) == null ? null : n(r.green_speed_in) / 12, firmness: n(r.firmness), smoothness: n(r.smoothness), trueness: n(r.trueness),
        moisture: n(r.soil_moisture_pct), soil_temp: n(r.soil_temp_f), salinity: n(r.soil_salinity_dsm),
        rain_3d: sumBack(d, 3, 'rain'), rain_7d: sumBack(d, 7, 'rain'), air_temp: avgBack(d, 3, 't_mean'), rh: avgBack(d, 3, 'rh_avg'),
        days_mow: ds != null && ds <= 14 ? ds : null, days_roll: dr != null && dr <= 14 ? dr : null,
      };
    });
  },
});

dash.calc('week_summary', {
  title: 'Last 7 days at RVCC',
  description: 'Rain, ET, balance, average humidity, wet hours and the latest dollar spot probability over the most recent 7 days, plus GDD since the reset date.',
  inputs: ['rvcc_daily'],
  fn: (rvcc_daily) => {
    const w = rvcc_daily.slice(-7);
    if (!w.length) return [];
    const sum = (k) => w.reduce((a, r) => a + (r[k] || 0), 0);
    const fmt = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const rh = w.map((r) => r.rh_avg).filter((v) => v != null);
    const dsRow = rvcc_daily.slice().reverse().find((r) => r.ds != null);
    return [{
      window: fmt(w[0].date) + ' to ' + fmt(w[w.length - 1].date),
      rain: sum('rain'), et: sum('et'), balance: sum('rain') - sum('et'),
      rh_avg: rh.length ? rh.reduce((a, b) => a + b, 0) / rh.length : null, wet_hours: sum('wet_hours'),
      ds_latest: dsRow ? dsRow.ds : null, ds_date: dsRow ? fmt(dsRow.date) : null,
      gdd_since_reset: rvcc_daily[rvcc_daily.length - 1].gdd_since_reset,
    }];
  },
});

dash.calc('frost_outlook', {
  title: 'Frost outlook',
  description: 'For each morning: the coldest forecast hour from 6 PM the evening before to 10 AM, lowered by up to 5F for clear skies and calm wind to estimate the turf low, a frost rating, and the first hour after 7 AM at 40F or warmer.',
  inputs: ['forecast'],
  fn: (forecast) => {
    const n = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
    const hrs = forecast.map((r) => ({ time: String(r.time).slice(0, 16), t: n(r.temp_f), w: n(r.wind_mph), sky: n(r.sky_pct) })).filter((h) => h.t != null && h.time.length === 16).sort((a, b) => (a.time < b.time ? -1 : 1));
    const hr = (h) => +h.time.slice(11, 13), day = (h) => h.time.slice(0, 10);
    const prev = (d) => new Date(Date.parse(d + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
    const lbl = (x) => (x % 12 || 12) + (x < 12 ? ' AM' : ' PM');
    const out = [];
    for (const d of [...new Set(hrs.map(day))]) {
      const win = hrs.filter((h) => (day(h) === prev(d) && hr(h) >= 18) || (day(h) === d && hr(h) <= 10));
      if (win.filter((h) => day(h) === d && hr(h) <= 6).length < 5) continue;
      const m = win.reduce((a, h) => (h.t < a.t ? h : a), win[0]);
      const skyF = m.sky == null ? 3 : m.sky <= 30 ? 5 : m.sky <= 60 ? 3 : m.sky <= 85 ? 1.5 : 0.5;
      const windF = m.w == null ? 0.7 : m.w <= 3 ? 1 : m.w <= 6 ? 0.7 : m.w <= 10 ? 0.4 : 0.15;
      const turf = Math.round((m.t - skyF * windF) * 10) / 10;
      const risk = turf <= 31 ? 'Likely' : turf <= 34 ? 'Possible' : turf <= 37 ? 'Slight' : 'None';
      const warm = hrs.find((h) => day(h) === d && hr(h) >= 7 && h.t >= 40);
      out.push({ date: d, risk, turf_low: turf, air_low: m.t, low_time: lbl(hr(m)), sky: m.sky, wind: m.w, clears: risk === 'Likely' || risk === 'Possible' ? (warm ? lbl(hr(warm)) : 'after 10 AM') : '' });
    }
    return out.slice(0, 7);
  },
});

dash.calc('outlook', {
  title: 'Next 7 days summary',
  description: 'Total forecast rain, mornings the frost outlook rates Likely or Possible, and the day with the most spray hours.',
  inputs: ['forecast_daily', 'frost_outlook'],
  fn: (forecast_daily, frost_outlook) => {
    if (!forecast_daily.length) return [];
    const best = forecast_daily.reduce((a, r) => (r.spray_hours > a.spray_hours ? r : a), forecast_daily[0]);
    const day = new Date(best.date + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' });
    return [{
      qpf: forecast_daily.reduce((a, r) => a + (r.qpf || 0), 0),
      frost_days: frost_outlook.filter((r) => r.risk === 'Likely' || r.risk === 'Possible').length,
      best_spray: best.spray_hours ? day + ' (' + best.spray_hours + ' hours)' : 'not in sight',
    }];
  },
});
