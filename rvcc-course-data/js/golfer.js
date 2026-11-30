// Member-facing "Today on the course" tiles and the 7-day golf forecast.
(() => {
  const tz = 'America/New_York';
  const el = (id) => document.getElementById(id);
  const todayNY = () => new Date().toLocaleDateString('en-CA', { timeZone: tz });
  const hourNY = () => +new Date().toLocaleString('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' });
  const day = (iso, opts) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', Object.assign({ timeZone: 'UTC' }, opts));
  const r0 = (v) => (v == null ? '—' : Math.round(v));
  const set = (id, num, sub) => { el(id + '-num').textContent = num; el(id + '-sub').textContent = sub || ''; };

  // Sunrise and sunset for the club (NOAA solar position approximation).
  function sun(dateISO) {
    const lat = 40.5797, lon = -74.6335, rad = Math.PI / 180;
    const d = new Date(dateISO + 'T12:00:00Z');
    const n = Math.round((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5) + 1;
    const g = 2 * Math.PI / 365 * (n - 1);
    const eqt = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
    const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
    const ha = Math.acos(Math.cos(90.833 * rad) / (Math.cos(lat * rad) * Math.cos(decl)) - Math.tan(lat * rad) * Math.tan(decl)) / rad;
    const toLocal = (minUTC) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + minUTC * 6e4)
      .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz });
    return { rise: toLocal(720 - 4 * (lon + ha) - eqt), set: toLocal(720 - 4 * (lon - ha) - eqt) };
  }

  function draw() {
    const today = todayNY();
    const fd = dash.data('forecast_daily'), fo = dash.data('frost_outlook'), wx = dash.data('rvcc_daily');
    const fc = fd.status === 'ok' ? fd.data : [];
    const t = fc.find((r) => r.date === today);

    // Today
    if (t) set('g-today', r0(t.high) + '° / ' + r0(t.low) + '°', (t.pop_max != null ? r0(t.pop_max) + '% chance of rain' : '') + (t.qpf ? ', about ' + t.qpf.toFixed(2) + ' in' : ''));
    else if (fd.status === 'ok' || fd.status === 'error') set('g-today', '—', 'Today’s forecast is not available.');
    if (t) set('g-wind', t.wind_max == null ? '—' : r0(t.wind_max) + ' mph', t.wind_max == null ? '' : t.wind_max <= 8 ? 'Light wind' : t.wind_max <= 15 ? 'Breezy at times' : 'Windy; club up into it');

    // Recent rain (gauges near the club, through yesterday)
    if (wx.status === 'ok' && wx.data.length) {
      const rows = wx.data.filter((r) => r.rain != null);
      const last3 = rows.slice(-3), sum3 = last3.reduce((a, r) => a + r.rain, 0);
      const lastRain = rows.slice().reverse().find((r) => r.rain >= 0.05);
      set('g-rain', sum3.toFixed(2) + ' in', 'Last 3 days. ' + (lastRain ? 'Last rain ' + day(lastRain.date, { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + lastRain.rain.toFixed(2) + ' in.' : 'No measurable rain lately.'));
    }

    // Frost: this morning until 10 AM, then tomorrow morning
    if (fo.status === 'ok') {
      const tomorrow = new Date(Date.parse(today + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
      let target = hourNY() < 10 ? today : tomorrow;
      let f = fo.data.find((r) => r.date === target);
      if (!f && target === today) { target = tomorrow; f = fo.data.find((r) => r.date === target); }
      el('g-frost-lbl').textContent = 'Frost, ' + (target === today ? 'this morning' : day(target, { weekday: 'long' }) + ' morning');
      if (!f) set('g-frost', '—', 'No forecast for that morning yet.');
      else if (f.risk === 'Likely' || f.risk === 'Possible') set('g-frost', f.risk, 'Frost delay possible; turf should clear about ' + (f.clears || 'mid morning') + '.');
      else set('g-frost', f.risk === 'Slight' ? 'Unlikely' : 'None expected', 'Low about ' + r0(f.air_low) + '°F.');
    }

    // Daylight
    const s = sun(today);
    set('g-sun', s.set, 'Sunset today. Sunrise ' + s.rise + '.');

    // Best golf weather: comfortable high, low rain chance, light wind
    const week = fc.filter((r) => r.date >= today).slice(0, 7);
    let best = null;
    if (week.length) {
      const score = (r) => -Math.abs((r.high ?? 50) - 70) - 0.6 * (r.pop_max ?? 0) - 2 * Math.max(0, (r.wind_max ?? 0) - 8);
      best = week.reduce((a, r) => (score(r) > score(a) ? r : a), week[0]);
      set('g-best', day(best.date, { weekday: 'short', month: 'short', day: 'numeric' }), r0(best.high) + '°F, ' + r0(best.pop_max) + '% rain, wind up to ' + r0(best.wind_max) + ' mph.');
    } else if (fd.status === 'ok' || fd.status === 'error') set('g-best', '—', 'Forecast not available.');

    // 7-day strip
    const box = el('golf-week-days');
    if (!week.length) { if (fd.status === 'ok' || fd.status === 'error') box.textContent = 'Forecast not available right now.'; return; }
    box.replaceChildren();
    const frost = {}; if (fo.status === 'ok') for (const r of fo.data) frost[r.date] = r;
    for (const r of week) {
      const c = document.createElement('div'); c.className = 'rv-day' + (best && r.date === best.date ? ' best' : '');
      const d = document.createElement('div'); d.className = 'd'; d.textContent = r.date === today ? 'Today' : day(r.date, { weekday: 'short', month: 'numeric', day: 'numeric' });
      const tt = document.createElement('div'); tt.className = 't'; tt.textContent = r0(r.high) + '°';
      const lo = document.createElement('span'); lo.textContent = ' / ' + r0(r.low) + '°'; tt.append(lo);
      const sub = document.createElement('div'); sub.className = 's';
      sub.textContent = r0(r.pop_max) + '% rain' + (r.qpf >= 0.1 ? ' (' + r.qpf.toFixed(2) + ' in)' : '') + ', wind ' + r0(r.wind_max) + ' mph';
      c.append(d, tt, sub);
      const f = frost[r.date];
      if (f && (f.risk === 'Likely' || f.risk === 'Possible')) { const g = document.createElement('span'); g.className = 'rv-tag'; g.textContent = 'Frost, clears ~' + (f.clears || 'mid AM'); c.append(g); }
      if (r.pop_max >= 60) { const g = document.createElement('span'); g.className = 'rv-tag warn'; g.textContent = 'Rain likely'; c.append(g); }
      if (best && r.date === best.date) { const g = document.createElement('span'); g.className = 'rv-tag'; g.style.background = '#e6f2ea'; g.style.color = 'var(--color-ok)'; g.textContent = 'Best day'; c.append(g); }
      box.append(c);
    }
  }
  dash.onData(draw);
  setInterval(draw, 10 * 60 * 1000);
})();
