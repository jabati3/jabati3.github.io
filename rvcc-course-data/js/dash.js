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
    for (const d of manifest.datasets) {
      const li = document.createElement('li');
      const b = document.createElement('b'); b.textContent = d.title;
      const a = document.createElement('a'); a.href = 'data/' + d.file; a.textContent = d.file;
      li.append(b, document.createTextNode('. ' + d.description + ' Updated ' + fmt(d.updated) + '. '), a);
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
