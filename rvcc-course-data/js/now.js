// "Right now" band: live conditions from the Somerset Airport (KSMQ) observation and the cart status
// posted in the RVCC Cart Status Google Sheet.
(() => {
  const SHEET_ID = '1iE8fHFHSAU2u2EZkp41fvB0J2bLNj1_-sdi3a9kZv1Y';
  const SHEET_CSV = 'https://docs.google.com/spreadsheets/d/' + SHEET_ID + '/gviz/tq?tqx=out:csv&headers=1';
  const OBS = 'https://api.weather.gov/stations/KSMQ/observations/latest';
  const el = (id) => document.getElementById(id);
  const tz = 'America/New_York';
  const todayNY = () => new Date().toLocaleDateString('en-CA', { timeZone: tz });

  const getJSON = async (url) => {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
    try { const r = await fetch(url, { headers: { Accept: 'application/geo+json' }, signal: ctl.signal, cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return await r.json(); }
    finally { clearTimeout(t); }
  };
  const getText = async (url) => {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
    try { const r = await fetch(url, { signal: ctl.signal, cache: 'no-store' }); if (!r.ok) throw new Error(r.status); return await r.text(); }
    finally { clearTimeout(t); }
  };

  const F = (c) => (c == null ? null : Math.round(c * 9 / 5 + 32));
  const MPH = (k) => (k == null ? null : Math.round(k / 1.609344));
  const compass = (deg) => (deg == null ? '' : ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(deg / 22.5) % 16]);

  function line(parent, label, value) {
    if (value == null || value === '') return;
    const d = document.createElement('div'); d.className = 'rv-kv';
    const a = document.createElement('span'); a.textContent = label;
    const b = document.createElement('b'); b.textContent = value;
    d.append(a, b); parent.append(d);
  }

  async function conditions() {
    const box = el('now-wx'), body = el('now-wx-body'), big = el('now-temp'), sky = el('now-sky'), when = el('now-wx-time');
    try {
      const p = (await getJSON(OBS)).properties;
      const t = F(p.temperature && p.temperature.value);
      const feels = F((p.windChill && p.windChill.value) ?? (p.heatIndex && p.heatIndex.value));
      big.textContent = t == null ? '—' : t + '°F';
      sky.textContent = p.textDescription || '';
      body.replaceChildren();
      if (feels != null && t != null && Math.abs(feels - t) >= 2) line(body, 'Feels like', feels + '°F');
      const w = MPH(p.windSpeed && p.windSpeed.value), g = MPH(p.windGust && p.windGust.value);
      if (w != null) line(body, 'Wind', (w === 0 ? 'Calm' : compass(p.windDirection && p.windDirection.value) + ' ' + w + ' mph') + (g && g > w ? ', gusts ' + g : ''));
      const rh = p.relativeHumidity && p.relativeHumidity.value;
      if (rh != null) line(body, 'Humidity', Math.round(rh) + '%');
      const dp = F(p.dewpoint && p.dewpoint.value);
      if (dp != null) line(body, 'Dew point', dp + '°F');
      const pr = p.precipitationLastHour && p.precipitationLastHour.value;
      if (pr != null && pr > 0) line(body, 'Rain last hour', (pr / 25.4).toFixed(2) + ' in');
      if (t != null && t <= 34) line(body, 'Frost', 'Air is ' + t + '°F; turf may be frozen');
      when.textContent = 'Somerset Airport, observed ' + new Date(p.timestamp).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: tz }) + '.';
      box.classList.remove('dash-skeleton');
    } catch (e) {
      console.warn('Current conditions not available', e);
      big.textContent = '—'; sky.textContent = 'Current conditions could not be reached.';
      box.classList.remove('dash-skeleton');
    }
  }

  function parseDate(v) {
    if (!v) return null;
    const s = String(v).trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
    m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/.exec(s);
    if (m) { const y = m[3].length === 2 ? '20' + m[3] : m[3]; return y + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0'); }
    return null;
  }
  const cleanTime = (v) => String(v || '').trim().replace(/:00(\s?[AP]M)$/i, '$1').replace(/^(\d{1,2}:\d{2}):\d{2}/, '$1');

  async function carts() {
    const box = el('now-carts'), st = el('cart-status'), det = el('cart-detail'), meta = el('cart-meta');
    try {
      const rows = d3.csvParse(await getText(SHEET_CSV));
      const v = {};
      for (const r of rows) { const k = String(r.Item || r[rows.columns[0]] || '').trim().toLowerCase(); v[k] = String(r.Value ?? r[rows.columns[1]] ?? '').trim(); }
      const status = v['status'] || '';
      const stake = /blue|stake/i.test(status);
      box.dataset.state = stake ? 'stake' : /walk/i.test(status) ? 'walk' : /closed/i.test(status) ? 'closed' : /cart/i.test(status) ? 'carts' : 'none';
      st.textContent = status || 'Not posted yet';
      det.replaceChildren();
      if (stake) line(det, 'Where to drive', 'Follow the blue stakes on each hole');
      if (v['starting at']) line(det, 'Starting at', cleanTime(v['starting at']));
      if (v['then']) line(det, 'Then', v['then']);
      if (v['note']) line(det, 'Note', v['note']);
      const d = parseDate(v['date']);
      const fmt = (iso) => new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
      const who = v['posted by'] ? ' by ' + v['posted by'] : '';
      if (!status) meta.textContent = 'The pro shop or grounds crew posts the day’s cart status here.';
      else if (d === todayNY()) meta.textContent = 'Posted today' + who + '.';
      else if (d) { meta.textContent = 'Last posted ' + fmt(d) + who + '. Not updated yet today.'; box.dataset.state = 'stale'; }
      else meta.textContent = 'Posted' + who + ' (no date given).';
      box.classList.remove('dash-skeleton');
    } catch (e) {
      console.warn('Cart status not available', e);
      box.dataset.state = 'none';
      st.textContent = 'Not available';
      det.replaceChildren();
      meta.textContent = 'The cart status sheet could not be reached.';
      box.classList.remove('dash-skeleton');
    }
  }

  function run() { conditions(); carts(); }
  document.addEventListener('DOMContentLoaded', run);
  setInterval(carts, 5 * 60 * 1000);
  setInterval(conditions, 10 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') run(); });
})();
