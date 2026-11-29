// Small runtime that loads the data files and hands them to the page scripts.
// It keeps the same shape the original dashboard used: dash.data, dash.onData, dash.calc, dash.colors.
(function () {
  const sources = {};   // id -> { status, data, meta }
  const calcs = {};     // id -> { inputs, fn, title, description }
  const cache = {};     // id -> computed calc state
  const listeners = [];
  let manifest = null;

  const css = getComputedStyle(document.documentElement);
  const colors = ['--series-1', '--series-2', '--series-3', '--series-4', '--series-5'].map((v) => css.getPropertyValue(v).trim() || '#2f6b45');

  function data(id) {
    if (sources[id]) return sources[id];
    if (calcs[id]) return runCalc(id);
    return { status: manifest ? 'missing' : 'loading', data: [] };
  }

  function runCalc(id) {
    if (cache[id]) return cache[id];
    const c = calcs[id];
    const ins = c.inputs.map((k) => data(k));
    const bad = ins.find((s) => s.status !== 'ok');
    if (bad) return { status: bad.status, data: null, message: bad.message };
    try {
      const out = c.fn(...ins.map((s) => s.data));
      cache[id] = { status: 'ok', data: out };
    } catch (e) {
      console.error('calc ' + id, e);
      cache[id] = { status: 'error', data: null, message: String(e) };
    }
    return cache[id];
  }

  function fire() {
    for (const fn of listeners) {
      try { fn(); } catch (e) { console.error(e); }
    }
  }

  function onData(fn) {
    listeners.push(fn);
    try { fn(); } catch (e) { console.error(e); }
  }

  function calc(id, spec) { calcs[id] = spec; }

  async function load() {
    try {
      manifest = await (await fetch('data/manifest.json', { cache: 'no-cache' })).json();
    } catch (e) {
      console.error('manifest', e);
      return;
    }
    for (const d of manifest.datasets) sources[d.id] = { status: 'loading', data: [], meta: d };
    await Promise.all(manifest.datasets.map(async (d) => {
      try {
        const res = await fetch('data/' + d.file, { cache: 'no-cache' });
        if (!res.ok) throw new Error(res.status + ' ' + res.statusText);
        const rows = d.format === 'json' ? await res.json() : d3.csvParse(await res.text());
        sources[d.id] = { status: 'ok', data: rows, meta: d };
      } catch (e) {
        console.error('load ' + d.id, e);
        sources[d.id] = { status: 'error', data: [], message: String(e), meta: d };
      }
    }));
    renderSources();
    fire();
    // Then swap in the live National Weather Service forecast when the browser can reach it.
    try {
      const live = await liveForecast();
      if (live && live.rows.length >= 24) {
        const meta = Object.assign({}, sources.forecast && sources.forecast.meta, { live: true, issued: live.issued });
        sources.forecast = { status: 'ok', data: live.rows, meta };
        for (const k of Object.keys(cache)) delete cache[k];
        renderSources();
        fire();
      }
    } catch (e) {
      console.warn('Live forecast not available, using the saved file', e);
    }
  }

  // Hourly forecast for the club from api.weather.gov, in the same columns as rvcc_forecast.csv.
  async function liveForecast() {
    const get = async (url) => {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
      try {
        const r = await fetch(url, { headers: { Accept: 'application/geo+json' }, signal: ctl.signal });
        if (!r.ok) throw new Error(r.status + ' ' + url);
        return await r.json();
      } finally { clearTimeout(t); }
    };
    const pt = await get('https://api.weather.gov/points/40.5797,-74.6335');
    const grid = await get(pt.properties.forecastGridData);
    const g = grid.properties;
    const hourKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
    const keyOf = (ms) => { const p = Object.fromEntries(hourKey.formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':00'; };
    const durH = (iso) => { const m = /P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(iso) || []; return (+(m[1] || 0)) * 24 + (+(m[2] || 0)) || 1; };
    const hours = {};
    const spread = (layer, col, conv, split) => {
      if (!layer || !layer.values) return;
      for (const v of layer.values) {
        if (v.value == null) continue;
        const [start, dur] = v.validTime.split('/');
        const n = durH(dur), t0 = Date.parse(start);
        for (let i = 0; i < n; i++) {
          const ms = t0 + i * 36e5;
          const row = hours[ms] = hours[ms] || { ms };
          row[col] = conv(split ? v.value / n : v.value);
        }
      }
    };
    const f = (c) => Math.round(c * 9 / 5 + 32), mph = (k) => Math.round(k / 1.609344), pct = (x) => Math.round(x);
    spread(g.temperature, 'temp_f', f);
    spread(g.dewpoint, 'dewpt_f', f);
    spread(g.relativeHumidity, 'rh_pct', pct);
    spread(g.windSpeed, 'wind_mph', mph);
    spread(g.windGust, 'gust_mph', mph);
    spread(g.skyCover, 'sky_pct', pct);
    spread(g.probabilityOfPrecipitation, 'pop_pct', pct);
    spread(g.quantitativePrecipitation, 'qpf_in', (mm) => Math.round(mm / 25.4 * 1000) / 1000, true);
    const now = Date.now() - 36e5;
    const cols = ['temp_f', 'dewpt_f', 'rh_pct', 'wind_mph', 'gust_mph', 'sky_pct', 'pop_pct', 'qpf_in'];
    const rows = Object.values(hours).filter((r) => r.ms >= now && r.temp_f != null).sort((a, b) => a.ms - b.ms).slice(0, 168).map((r) => {
      const o = { time: keyOf(r.ms) };
      for (const c of cols) o[c] = r[c] == null ? '' : String(r[c]);
      if (o.gust_mph !== '' && o.wind_mph !== '' && +o.gust_mph <= +o.wind_mph) o.gust_mph = '';
      return o;
    });
    return { rows, issued: g.updateTime || grid.properties.validTimes };
  }

  function renderSources() {
    const list = document.getElementById('source-list');
    const stamp = document.getElementById('data-stamp');
    if (!manifest) return;
    const fmt = (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
    if (stamp) {
      const latest = manifest.datasets.map((d) => d.updated).sort().pop();
      stamp.textContent = 'Data last updated ' + fmt(latest);
    }
    if (!list) return;
    list.replaceChildren();
    const fc = sources.forecast && sources.forecast.meta;
    const issuedText = fc && fc.live && fc.issued ? new Date(fc.issued).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) : '';
    const fcNote = document.getElementById('fc-issued');
    if (fcNote) fcNote.textContent = issuedText ? 'Live forecast, issued ' + issuedText + '.' : (fc && fc.updated ? 'Saved forecast from ' + fmt(fc.updated) + '; the live forecast could not be reached.' : '');
    for (const d of manifest.datasets) {
      const li = document.createElement('li');
      const b = document.createElement('b'); b.textContent = d.title;
      const a = document.createElement('a'); a.href = 'data/' + d.file; a.textContent = d.file;
      const when = d.id === 'forecast' && issuedText ? ' Shown live from api.weather.gov, issued ' + issuedText + '; saved copy from ' + fmt(d.updated) + ': ' : ' Updated ' + fmt(d.updated) + '. ';
      li.append(b, document.createTextNode('. ' + d.description + when), a);
      list.append(li);
    }
  }

  let lastW = window.innerWidth, t = 0;
  window.addEventListener('resize', () => {
    if (window.innerWidth === lastW) return;
    lastW = window.innerWidth;
    clearTimeout(t); t = setTimeout(fire, 150);
  });

  window.dash = { data, onData, calc, colors, refresh: () => {} };
  document.addEventListener('DOMContentLoaded', load);
})();
