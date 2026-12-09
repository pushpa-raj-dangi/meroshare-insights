/* MeroShare Insights – content script
 * 1. On "My Purchase Source > My WACC" it reads the WACC table and saves it locally.
 * 2. On "My Portfolio" it adds WACC, Investment, P/L, P/L %, Day % and Weight columns
 *    plus an insights panel above the table.
 * All data stays in this browser (chrome.storage.local). Nothing is sent anywhere.
 */
(() => {
  if (window.__msxLoaded) return;
  window.__msxLoaded = true;

  const KEY = 'msx_wacc';
  const SELL_FEE = 0.0040; // approx. broker commission + SEBON fee, used for break-even
  const hasExt = !!(window.chrome && chrome.storage && chrome.storage.local);

  const SNAP = 'msx_snap'; // last portfolio snapshot (for the dashboard)
  const HIST = 'msx_hist'; // one value point per day
  const store = {
    get: (k = KEY) => new Promise(res => {
      if (hasExt) chrome.storage.local.get(k, d => res(d[k] || null));
      else { try { res(JSON.parse(localStorage.getItem(k))); } catch { res(null); } }
    }),
    set: (v, k = KEY) => new Promise(res => {
      if (hasExt) chrome.storage.local.set({ [k]: v }, res);
      else { localStorage.setItem(k, JSON.stringify(v)); res(); }
    }),
  };

  /* ---------- helpers ---------- */
  const num = s => {
    const v = parseFloat(String(s ?? '').replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(v) ? v : NaN;
  };
  const rs = (v, d = 2) => Number.isFinite(v)
    ? v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d }) : '—';
  const pct = v => Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` : '—';
  const signRs = v => Number.isFinite(v) ? `${v >= 0 ? '+' : '−'}Rs ${rs(Math.abs(v))}` : '—';
  const tone = v => !Number.isFinite(v) || Math.abs(v) < 1e-9 ? 'flat' : v > 0 ? 'up' : 'down';
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const PALETTE = ['#4f46e5', '#0ea5e9', '#14b8a6', '#f59e0b', '#ec4899', '#8b5cf6', '#22c55e', '#ef4444', '#64748b', '#06b6d4', '#a855f7', '#84cc16'];

  function headersOf(table) {
    let cells = table.querySelectorAll('thead th');
    if (!cells.length) cells = table.querySelectorAll('tr:first-child > *');
    return [...cells].filter(c => !c.classList.contains('msx-th')).map(c => (c.dataset.msxFull || c.textContent).trim());
  }
  const findIdx = (h, re) => h.findIndex(x => re.test(x));
  const ownCells = tr => [...tr.children].filter(c => !c.classList.contains('msx-cell'));

  /* ---------- styles ---------- */
  function injectStyles() {
    if (document.getElementById('msx-style')) return;
    const st = document.createElement('style');
    st.id = 'msx-style';
    st.textContent = `
      .msx-panel{font-family:Inter,"Segoe UI",system-ui,sans-serif;margin:14px 0 18px;border-radius:16px;overflow:hidden;
        background:#fff;box-shadow:0 1px 2px rgba(15,23,42,.06),0 8px 24px rgba(15,23,42,.08);border:1px solid #e2e8f0;color:#0f172a}
      .msx-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:16px 20px;
        background:linear-gradient(120deg,#312e81 0%,#4f46e5 55%,#0ea5e9 100%);color:#fff}
      .msx-title{font-size:17px;font-weight:700;letter-spacing:.2px;display:flex;align-items:center;gap:10px}
      .msx-title small{font-weight:500;opacity:.8;font-size:12px}
      .msx-badge{font-size:12px;padding:5px 10px;border-radius:999px;background:rgba(255,255,255,.16);backdrop-filter:blur(4px);
        display:inline-flex;align-items:center;gap:6px}
      .msx-badge.warn{background:#fef3c7;color:#92400e}
      .msx-btn{border:0;cursor:pointer;font:600 12px Inter,"Segoe UI",sans-serif;padding:6px 12px;border-radius:8px;
        background:#fff;color:#312e81;margin-left:6px}
      .msx-btn.ghost{background:rgba(255,255,255,.16);color:#fff}
      .msx-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;padding:16px 20px}
      .msx-kpi{border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;background:#f8fafc}
      .msx-kpi .l{font-size:11px;text-transform:uppercase;letter-spacing:.6px;color:#64748b;font-weight:600}
      .msx-kpi .v{font-size:20px;font-weight:700;margin-top:4px;font-variant-numeric:tabular-nums}
      .msx-kpi .s{font-size:12px;margin-top:2px;color:#64748b;font-variant-numeric:tabular-nums}
      .msx-kpi.up{background:#f0fdf4;border-color:#bbf7d0}.msx-kpi.down{background:#fef2f2;border-color:#fecaca}
      .msx-kpi.up .v,.msx-kpi.up .s{color:#15803d}.msx-kpi.down .v,.msx-kpi.down .s{color:#b91c1c}
      .msx-sec{padding:0 20px 16px}
      .msx-sec h4{font-size:12px;text-transform:uppercase;letter-spacing:.6px;color:#64748b;margin:4px 0 8px;font-weight:700}
      .msx-alloc{display:flex;height:14px;border-radius:999px;overflow:hidden;background:#e2e8f0}
      .msx-alloc span{height:100%;transition:filter .15s}.msx-alloc span:hover{filter:brightness(1.15)}
      .msx-legend{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:10px;font-size:12px;color:#334155}
      .msx-legend i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:6px;vertical-align:middle}
      .msx-row2{display:grid;grid-template-columns:1fr 1fr;gap:12px}
      @media (max-width:760px){.msx-row2{grid-template-columns:1fr}}
      .msx-movers{display:flex;flex-direction:column;gap:6px}
      .msx-mover{display:flex;justify-content:space-between;align-items:center;font-size:13px;padding:7px 10px;border-radius:8px;background:#f8fafc}
      .msx-mover b{font-weight:700}
      .msx-alert{margin:0 20px 16px;padding:10px 12px;border-radius:10px;font-size:12.5px;background:#fff7ed;color:#9a3412;border:1px solid #fed7aa}
      .msx-foot{padding:10px 20px;font-size:11px;color:#94a3b8;border-top:1px solid #f1f5f9;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px}
      th.msx-th{background:#eef2ff!important;color:#312e81!important;white-space:nowrap;font-weight:700}
      td.msx-cell{white-space:nowrap;font-variant-numeric:tabular-nums;background:#fafaff}
      .msx-pill{display:inline-block;padding:2px 8px;border-radius:999px;font-weight:700;font-size:12px}
      .msx-pill.up{background:#dcfce7;color:#15803d}.msx-pill.down{background:#fee2e2;color:#b91c1c}.msx-pill.flat{background:#f1f5f9;color:#475569}
      .msx-txt.up{color:#15803d;font-weight:600}.msx-txt.down{color:#b91c1c;font-weight:600}
      .msx-w{display:flex;align-items:center;gap:6px}
      .msx-w .bar{width:46px;height:6px;border-radius:999px;background:#e2e8f0;overflow:hidden}
      .msx-w .bar b{display:block;height:100%;background:#4f46e5}
      .msx-muted{color:#94a3b8}
      .msx-private .msx-hide{filter:blur(7px);user-select:none}
      .msx-toast{position:fixed;right:20px;bottom:20px;z-index:99999;background:#0f172a;color:#fff;padding:12px 16px;border-radius:12px;
        font:500 13px Inter,"Segoe UI",sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25);animation:msxIn .25s ease-out}
      .msx-toast b{color:#86efac}
      @keyframes msxIn{from{transform:translateY(10px);opacity:0}to{transform:none;opacity:1}}
      /* header tooltips */
      th[data-tip]{position:relative;cursor:help}
      th.msx-short{white-space:nowrap;text-decoration:underline dotted #94a3b8;text-underline-offset:4px}
      th[data-tip]:hover::after{content:attr(data-tip);position:absolute;top:calc(100% + 6px);left:50%;transform:translateX(-50%);
        background:#0f172a;color:#fff;padding:7px 11px;border-radius:8px;font:500 12px/1.4 Inter,"Segoe UI",sans-serif;
        white-space:nowrap;z-index:1000;box-shadow:0 8px 24px rgba(15,23,42,.25);text-transform:none;letter-spacing:0;pointer-events:none}
      th[data-tip]:hover::before{content:"";position:absolute;top:calc(100% + 1px);left:50%;transform:translateX(-50%);
        border:5px solid transparent;border-bottom-color:#0f172a;z-index:1000}
      th.msx-th:nth-last-child(-n+3):hover::after,.msx-htable th:nth-last-child(-n+3):hover::after{left:auto;right:0;transform:none}
      .msx-htable th:first-child:hover::after{left:0;transform:none}
      /* dashboard */
      .msx-dash{padding-top:4px}
      .msx-dash .msx-panel{margin:0 0 18px}
      a.msx-btn{display:inline-block;text-decoration:none!important}
      .msx-badge.open{background:#dcfce7;color:#166534}
      .msx-head.light{background:#f8fafc;color:#0f172a;border-bottom:1px solid #e2e8f0}
      .msx-head.light .msx-title small{color:#64748b}
      .msx-empty{padding:14px;border:1px dashed #cbd5e1;border-radius:12px;color:#64748b;font-size:13px;background:#f8fafc}
      .msx-htable-wrap{overflow-x:auto;border:1px solid #e2e8f0;border-radius:12px}
      .msx-htable{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
      .msx-htable th{background:#f8fafc;color:#475569;font-size:11px;text-transform:uppercase;letter-spacing:.5px;font-weight:700;
        padding:10px 12px;text-align:right;white-space:nowrap;border-bottom:1px solid #e2e8f0;cursor:pointer;user-select:none}
      .msx-htable th:hover{color:#4f46e5}.msx-htable th.sorted{color:#4f46e5;background:#eef2ff}
      .msx-htable th:first-child,.msx-htable td:first-child{text-align:left}
      .msx-htable td{padding:9px 12px;text-align:right;white-space:nowrap;border-bottom:1px solid #f1f5f9;color:#1e293b;vertical-align:middle}
      .msx-htable tbody tr:hover td{background:#fafaff}
      .msx-htable td.sc{font-weight:700}.msx-htable td.sc i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:8px}
      .msx-htable .sub{font-size:11px;color:#94a3b8;margin-top:1px}
      .msx-htable tfoot td{background:#f8fafc;font-weight:700;border-bottom:0;border-top:2px solid #e2e8f0}
      .msx-htable .plcell{display:flex;flex-direction:column;align-items:flex-end;gap:4px}
      .msx-htable .plbar{width:72px;height:4px;border-radius:999px;background:#f1f5f9;overflow:hidden;display:flex;justify-content:flex-end}
      .msx-htable .plbar b{height:100%;border-radius:999px}.msx-htable .plbar b.up{background:#22c55e}.msx-htable .plbar b.down{background:#ef4444}
      .msx-htable .msx-w{justify-content:flex-end}
      .msx-ks{display:grid;grid-template-columns:1fr 1fr;gap:8px}
      .msx-ks .ks{display:flex;flex-direction:column;gap:3px;padding:10px 12px;border-radius:10px;background:#f8fafc;border:1px solid #f1f5f9}
      .msx-ks .ks > span{font-size:11px;text-transform:uppercase;letter-spacing:.5px;color:#64748b;font-weight:600}
      .msx-ks .ks b{font-size:14px;font-variant-numeric:tabular-nums}
      .msx-spark{width:100%;height:150px;display:block;background:#f8fafc;border-radius:12px}
      .msx-spark-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;margin-top:8px;color:#334155;align-items:center}
      .msx-spark-legend i{display:inline-block;width:10px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle}
      .msx-acts{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px}
      .msx-act{display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:12px;border:1px solid #e2e8f0;background:#fff;
        color:#1e293b!important;text-decoration:none!important;font-weight:600;font-size:13px;transition:all .15s}
      .msx-act span{font-size:18px}
      .msx-act:hover{border-color:#a5b4fc;background:#eef2ff;transform:translateY(-1px);box-shadow:0 4px 12px rgba(79,70,229,.12)}
      .msx-chips{display:flex;flex-wrap:wrap;gap:6px}
      .msx-chips button{border:1px solid #e2e8f0;background:#fff;border-radius:999px;padding:5px 11px;font:600 12px Inter,"Segoe UI",sans-serif;color:#475569;cursor:pointer}
      .msx-chips button.on{background:#4f46e5;border-color:#4f46e5;color:#fff}
      .msx-notices{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:12px;padding:16px 20px 20px}
      .msx-notice{border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;background:#fff;display:flex;flex-direction:column;gap:8px}
      .msx-notice.ipo{border-color:#c7d2fe;background:linear-gradient(180deg,#eef2ff,#fff 60%)}
      .msx-notice .tags{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
      .msx-notice .tags span{font-size:11px;font-weight:700;padding:3px 8px;border-radius:999px}
      .msx-notice .apply{margin-left:auto;font-size:12px;font-weight:700;color:#4f46e5!important}
      .msx-notice .txt{font-size:13px;line-height:1.6;color:#334155;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;cursor:pointer}
      .msx-notice .txt.open{display:block}
      .msx-notice .from{font-size:11px;color:#94a3b8;text-transform:uppercase;letter-spacing:.4px}
      .msx-on-dash.msx-hide-carousel app-broadcast-message{display:none!important}
    `;
    document.head.appendChild(st);
  }

  function toast(html) {
    document.querySelector('.msx-toast')?.remove();
    const t = document.createElement('div');
    t.className = 'msx-toast';
    t.innerHTML = html;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 4000);
  }

  /* ---------- WACC page: scrape and save ---------- */
  let lastWaccSig = '';
  async function syncWacc() {
    for (const table of document.querySelectorAll('table')) {
      const h = headersOf(table);
      const iS = findIdx(h, /scrip/i), iR = findIdx(h, /wacc rate/i);
      if (iS < 0 || iR < 0) continue;
      const iQ = findIdx(h, /quantity/i), iC = findIdx(h, /total cost/i), iD = findIdx(h, /modification/i);
      const rows = {};
      table.querySelectorAll('tbody tr').forEach(tr => {
        const c = tr.children;
        const scrip = c[iS]?.textContent.trim();
        const rate = num(c[iR]?.textContent);
        if (!scrip || !Number.isFinite(rate)) return;
        rows[scrip] = {
          rate,
          qty: iQ >= 0 ? num(c[iQ].textContent) : NaN,
          cost: iC >= 0 ? num(c[iC].textContent) : NaN,
          modified: iD >= 0 ? c[iD].textContent.trim() : '',
        };
      });
      const sig = JSON.stringify(rows);
      if (!Object.keys(rows).length || sig === lastWaccSig) return;
      lastWaccSig = sig;
      const prev = (await store.get()) || { scrips: {} };
      const data = { scrips: { ...prev.scrips, ...rows }, syncedAt: Date.now() };
      await store.set(data);
      toast(`✓ MeroShare Insights saved WACC for <b>${Object.keys(rows).length}</b> scrips. Open My Portfolio to see P/L.`);
      return;
    }
  }

  /* ---------- Portfolio page: enrich ---------- */
  function findPortfolioTable() {
    for (const table of document.querySelectorAll('table')) {
      const h = headersOf(table);
      const idx = {
        scrip: findIdx(h, /^scrip$/i),
        qty: findIdx(h, /current balance/i),
        lcp: findIdx(h, /^last closing price/i),
        ltp: findIdx(h, /^last transaction price/i),
        valLtp: findIdx(h, /value as of ltp/i),
      };
      if (idx.scrip >= 0 && idx.qty >= 0 && idx.ltp >= 0) return { table, idx };
    }
    return null;
  }

  // Short labels for MeroShare's long headers; the full text shows on hover.
  const SHORT = [
    [/^current balance/i, 'Qty'],
    [/^last closing price/i, 'LCP'],
    [/^value as of last closing/i, 'Value @ LCP'],
    [/^last transaction price/i, 'LTP'],
    [/^value as of ltp/i, 'Value @ LTP'],
  ];
  function shortenHeaders(table) {
    let cells = table.querySelectorAll('thead th');
    if (!cells.length) cells = table.querySelectorAll('tr:first-child > *');
    cells.forEach(th => {
      if (th.classList.contains('msx-th') || th.classList.contains('msx-short')) return;
      const full = th.textContent.replace(/\s+/g, ' ').trim();
      const s = SHORT.find(([re]) => re.test(full));
      if (!s) return;
      th.dataset.msxFull = full;
      th.dataset.tip = full;
      th.textContent = s[1];
      th.classList.add('msx-short');
    });
  }

  let rendering = false;
  async function enrichPortfolio() {
    const found = findPortfolioTable();
    if (!found) return;
    const { table, idx } = found;
    injectStyles();
    shortenHeaders(table);

    const bodyRows = [...table.querySelectorAll('tbody tr')];
    const holdingRows = [], totalRows = [];
    bodyRows.forEach(tr => {
      const cells = ownCells(tr);
      const scrip = cells[idx.scrip]?.textContent.trim();
      if (/total/i.test(tr.textContent) && (!scrip || /total/i.test(scrip) || cells.length < 5)) totalRows.push(tr);
      else if (scrip && cells.length >= 5) holdingRows.push({ tr, cells, scrip });
    });
    if (!holdingRows.length) return;

    const data = (await store.get()) || { scrips: {} };
    const sig = holdingRows.map(r => r.cells.map(c => c.textContent.trim()).join('|')).join('#') + '@' + (data.syncedAt || 0);
    if (table.dataset.msxSig === sig && document.querySelector('.msx-panel')) return;

    rendering = true;
    injectStyles();
    table.querySelectorAll('.msx-th,.msx-cell').forEach(e => e.remove());
    document.querySelectorAll('.msx-panel').forEach(e => e.remove());

    // compute
    const items = holdingRows.map(r => {
      const qty = num(r.cells[idx.qty]?.textContent);
      const ltp = num(r.cells[idx.ltp]?.textContent);
      const lcp = idx.lcp >= 0 ? num(r.cells[idx.lcp]?.textContent) : NaN;
      const value = idx.valLtp >= 0 ? num(r.cells[idx.valLtp]?.textContent) : qty * ltp;
      const w = data.scrips?.[r.scrip];
      const wacc = w ? w.rate : NaN;
      const cost = Number.isFinite(wacc) ? wacc * qty : NaN;
      const pl = value - cost;
      const plPct = cost > 0 ? (pl / cost) * 100 : NaN;
      const dayRs = Number.isFinite(lcp) ? (ltp - lcp) * qty : NaN;
      const dayPct = lcp > 0 ? ((ltp - lcp) / lcp) * 100 : NaN;
      const breakeven = Number.isFinite(wacc) ? wacc / (1 - SELL_FEE) : NaN;
      return { ...r, qty, ltp, lcp, value, wacc, cost, pl, plPct, dayRs, dayPct, breakeven, qtyMismatch: w && Number.isFinite(w.qty) && w.qty !== qty };
    });
    const totalValue = items.reduce((a, i) => a + (Number.isFinite(i.value) ? i.value : 0), 0);
    const withCost = items.filter(i => Number.isFinite(i.cost));
    const totalCost = withCost.reduce((a, i) => a + i.cost, 0);
    const valueWithCost = withCost.reduce((a, i) => a + i.value, 0);
    const totalPl = valueWithCost - totalCost;
    const totalPlPct = totalCost > 0 ? (totalPl / totalCost) * 100 : NaN;
    const dayRs = items.reduce((a, i) => a + (Number.isFinite(i.dayRs) ? i.dayRs : 0), 0);
    const prevValue = totalValue - dayRs;
    const dayPct = prevValue > 0 ? (dayRs / prevValue) * 100 : NaN;
    items.forEach(i => { i.weight = totalValue > 0 ? (i.value / totalValue) * 100 : NaN; });

    // header cells
    const headRow = table.querySelector('thead tr') || table.querySelector('tr');
    [
      ['WACC', 'Weighted Average Cost of Capital: your average buy price per share'],
      ['Investment', 'Total cost: WACC × quantity'],
      ['Break-even', 'Sell price needed to recover cost: WACC + ~0.4% selling fees'],
      ['P/L (Rs)', 'Unrealised profit/loss in rupees: Value @ LTP − Investment'],
      ['P/L %', 'Unrealised profit/loss as % of investment'],
      ['Day %', "Today's price change: LTP vs Last Closing Price"],
      ['Weight', 'Share of total portfolio value (at LTP)'],
    ].forEach(([t, tip]) => {
      const th = document.createElement('th');
      th.className = 'msx-th';
      th.textContent = t;
      th.dataset.tip = tip;
      headRow.appendChild(th);
    });

    // row cells
    const td = (html, cls = '') => {
      const c = document.createElement('td');
      c.className = 'msx-cell ' + cls;
      c.innerHTML = html;
      return c;
    };
    items.forEach(i => {
      const has = Number.isFinite(i.wacc);
      const mis = i.qtyMismatch ? ' <span title="Quantity in WACC differs from current balance – WACC may be outdated">⚠️</span>' : '';
      i.tr.append(
        td(has ? rs(i.wacc) + mis : '<span class="msx-muted" title="Not found in saved WACC">n/a</span>'),
        td(has ? rs(i.cost) : '—', 'msx-hide'),
        td(has ? rs(i.breakeven) : '—'),
        td(has ? `<span class="msx-txt ${tone(i.pl)}">${signRs(i.pl)}</span>` : '—', 'msx-hide'),
        td(has ? `<span class="msx-pill ${tone(i.plPct)}">${pct(i.plPct)}</span>` : '—'),
        td(`<span class="msx-txt ${tone(i.dayPct)}">${pct(i.dayPct)}</span>`),
        td(`<div class="msx-w"><div class="bar"><b style="width:${Math.min(100, i.weight || 0)}%"></b></div>${Number.isFinite(i.weight) ? i.weight.toFixed(1) + '%' : '—'}</div>`)
      );
    });
    totalRows.forEach(tr => tr.append(
      td(''),
      td(`<b>${rs(totalCost)}</b>`, 'msx-hide'),
      td(''),
      td(`<b class="msx-txt ${tone(totalPl)}">${signRs(totalPl)}</b>`, 'msx-hide'),
      td(`<span class="msx-pill ${tone(totalPlPct)}">${pct(totalPlPct)}</span>`),
      td(`<b class="msx-txt ${tone(dayPct)}">${pct(dayPct)}</b>`),
      td('<b>100%</b>')
    ));

    // panel
    const sorted = withCost.slice().sort((a, b) => b.plPct - a.plPct);
    const winners = withCost.filter(i => i.pl > 0).length;
    const losers = withCost.filter(i => i.pl < 0).length;
    const missing = items.filter(i => !Number.isFinite(i.wacc)).map(i => i.scrip);
    const top = items.slice().sort((a, b) => b.weight - a.weight)[0];
    const synced = data.syncedAt ? new Date(data.syncedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;

    const moverRow = i => `<div class="msx-mover"><span><b>${esc(i.scrip)}</b> <span class="msx-muted">@ ${rs(i.ltp)}</span></span>
      <span class="msx-txt ${tone(i.pl)} msx-hide">${signRs(i.pl)}</span><span class="msx-pill ${tone(i.plPct)}">${pct(i.plPct)}</span></div>`;

    const alerts = [];
    if (top && top.weight > 30) alerts.push(`<b>${esc(top.scrip)}</b> is ${top.weight.toFixed(1)}% of your portfolio. Concentration above ~20–25% in one stock is high risk.`);
    const deep = withCost.filter(i => i.plPct <= -30).map(i => esc(i.scrip));
    if (deep.length) alerts.push(`Down more than 30%: <b>${deep.join(', ')}</b>. Check whether bonus/right shares were adjusted in WACC.`);
    if (missing.length) alerts.push(`No saved WACC for <b>${missing.map(esc).join(', ')}</b>. Open My WACC to sync.`);

    const panel = document.createElement('div');
    panel.className = 'msx-panel';
    panel.innerHTML = `
      <div class="msx-head">
        <div class="msx-title">📈 Portfolio Insights <small>${items.length} holdings</small></div>
        <div>
          ${synced ? `<span class="msx-badge">● WACC synced ${esc(synced)}</span>` : `<span class="msx-badge warn">⚠ WACC not synced yet</span>`}
          <button class="msx-btn ghost" data-act="privacy" title="Blur rupee amounts">👁 Hide amounts</button>
          <button class="msx-btn" data-act="sync">Sync WACC</button>
        </div>
      </div>
      <div class="msx-kpis">
        <div class="msx-kpi"><div class="l">Total investment</div><div class="v msx-hide">Rs ${rs(totalCost, 0)}</div><div class="s">${withCost.length} of ${items.length} scrips with WACC</div></div>
        <div class="msx-kpi"><div class="l">Current value (LTP)</div><div class="v msx-hide">Rs ${rs(totalValue, 0)}</div><div class="s">Largest: ${top ? esc(top.scrip) + ' ' + top.weight.toFixed(1) + '%' : '—'}</div></div>
        <div class="msx-kpi ${tone(totalPl)}"><div class="l">Unrealised P/L</div><div class="v msx-hide">${signRs(totalPl)}</div><div class="s">${pct(totalPlPct)} on cost</div></div>
        <div class="msx-kpi ${tone(dayRs)}"><div class="l">Today's change</div><div class="v msx-hide">${signRs(dayRs)}</div><div class="s">${pct(dayPct)} vs last close</div></div>
        <div class="msx-kpi"><div class="l">Winners / Losers</div><div class="v"><span class="msx-txt up">${winners}</span> <span class="msx-muted">/</span> <span class="msx-txt down">${losers}</span></div><div class="s">by cost price</div></div>
      </div>
      <div class="msx-sec">
        <h4>Allocation</h4>
        <div class="msx-alloc">${items.map((i, k) => `<span title="${esc(i.scrip)} – ${i.weight.toFixed(1)}%" style="width:${i.weight}%;background:${PALETTE[k % PALETTE.length]}"></span>`).join('')}</div>
        <div class="msx-legend">${items.map((i, k) => `<span><i style="background:${PALETTE[k % PALETTE.length]}"></i>${esc(i.scrip)} ${i.weight.toFixed(1)}%</span>`).join('')}</div>
      </div>
      ${sorted.length ? `<div class="msx-sec msx-row2">
        <div><h4>Top gainers</h4><div class="msx-movers">${sorted.slice(0, 3).filter(i => i.pl > 0).map(moverRow).join('') || '<span class="msx-muted">None</span>'}</div></div>
        <div><h4>Top losers</h4><div class="msx-movers">${sorted.slice().reverse().slice(0, 3).filter(i => i.pl < 0).map(moverRow).join('') || '<span class="msx-muted">None</span>'}</div></div>
      </div>` : ''}
      ${alerts.map(a => `<div class="msx-alert">${a}</div>`).join('')}
      <div class="msx-foot"><span>Break-even = WACC + ~0.4% selling fees. P/L excludes capital gains tax.</span><span>MeroShare Insights · data stays in your browser</span></div>
    `;
    panel.querySelector('[data-act="sync"]').onclick = () => { location.hash = '#/purchase'; };
    panel.querySelector('[data-act="privacy"]').onclick = e => {
      const on = document.body.classList.toggle('msx-private');
      localStorage.setItem('msx_private', on ? '1' : '');
      e.currentTarget.textContent = on ? '👁 Show amounts' : '👁 Hide amounts';
    };
    if (localStorage.getItem('msx_private')) {
      document.body.classList.add('msx-private');
      panel.querySelector('[data-act="privacy"]').textContent = '👁 Show amounts';
    }

    const anchor = table.closest('.table-responsive') || table;
    anchor.parentNode.insertBefore(panel, anchor);
    table.dataset.msxSig = sig;
    setTimeout(() => { rendering = false; }, 0);

    // save snapshot + daily history for the dashboard
    const snap = {
      at: Date.now(), totalValue, totalCost, totalPl, totalPlPct, dayRs, dayPct,
      withCost: withCost.length,
      items: items.map(i => ({ scrip: i.scrip, qty: i.qty, ltp: i.ltp, lcp: i.lcp, value: i.value, wacc: i.wacc, cost: i.cost, breakeven: i.breakeven, pl: i.pl, plPct: i.plPct, dayRs: i.dayRs, dayPct: i.dayPct, weight: i.weight })),
    };
    await store.set(snap, SNAP);
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kathmandu' });
    const hist = ((await store.get(HIST)) || []).filter(p => p.d !== day);
    hist.push({ d: day, v: Math.round(totalValue), c: Math.round(totalCost) });
    await store.set(hist.sort((a, b) => a.d.localeCompare(b.d)).slice(-400), HIST);
  }

  /* ---------- Dashboard ---------- */
  const TAGS = [
    { id: 'ipo', label: 'IPO / Issue', color: '#4f46e5', re: /IPO|FPO|निष्काशन|हकप्रद|Right Share|Auction|लिलाम/i },
    { id: 'agm', label: 'AGM', color: '#0ea5e9', re: /साधारण\s*सभा|AGM|SGM/i },
    { id: 'div', label: 'Dividend / Bonus', color: '#16a34a', re: /लाभांश|बोनस|Dividend|Bonus/i },
    { id: 'book', label: 'Book closure', color: '#f59e0b', re: /दर्ता\s*किता[बव]|Book\s*Clos/i },
    { id: 'lock', label: 'Lock-in', color: '#ec4899', re: /lock.?in|लक.?इन/i },
  ];
  let dashFilter = 'all';
  let dashSort = { k: 'weight', d: -1 };

  const HOLD_COLS = [
    ['scrip', 'Scrip', 'Stock symbol'],
    ['qty', 'Qty', 'Shares held'],
    ['wacc', 'WACC', 'Average buy price per share'],
    ['ltp', 'LTP', 'Last traded price'],
    ['dayPct', 'Day', "Today's change vs last close (% and Rs)"],
    ['cost', 'Investment', 'WACC × quantity'],
    ['value', 'Value', 'Market value at LTP'],
    ['pl', 'P/L (Rs)', 'Unrealised profit / loss in rupees'],
    ['plPct', 'P/L %', 'Unrealised profit / loss as % of investment'],
    ['breakeven', 'Break-even', 'Sell price that recovers cost incl. ~0.4% fees; % = move needed from LTP'],
    ['weight', 'Weight', 'Share of portfolio value'],
  ];

  function holdingsTable(snap) {
    const items = snap.items.map((i, k) => {
      const cost = Number.isFinite(i.cost) ? i.cost : i.wacc * i.qty;
      const dayRs = Number.isFinite(i.dayRs) ? i.dayRs : (i.value * i.dayPct) / (100 + i.dayPct);
      const breakeven = Number.isFinite(i.breakeven) ? i.breakeven : i.wacc / (1 - SELL_FEE);
      return { ...i, cost, dayRs, breakeven, beMove: ((breakeven - i.ltp) / i.ltp) * 100, color: PALETTE[k % PALETTE.length] };
    });
    const { k, d } = dashSort;
    items.sort((a, b) => {
      const x = a[k], y = b[k];
      if (typeof x === 'string') return d * x.localeCompare(y);
      return d * ((Number.isFinite(x) ? x : -Infinity) - (Number.isFinite(y) ? y : -Infinity));
    });
    const maxAbs = Math.max(1, ...items.map(i => Math.abs(i.plPct) || 0));
    const head = HOLD_COLS.map(([key, label, tip]) =>
      `<th data-sort="${key}" data-tip="${esc(tip)}" class="${k === key ? 'sorted' : ''}">${label}${k === key ? (d > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('');
    const rows = items.map(i => {
      const has = Number.isFinite(i.wacc);
      const barW = has ? (Math.abs(i.plPct) / maxAbs) * 100 : 0;
      return `<tr>
        <td class="sc"><i style="background:${i.color}"></i>${esc(i.scrip)}</td>
        <td class="msx-hide">${rs(i.qty, 0)}</td>
        <td>${has ? rs(i.wacc) : '—'}</td>
        <td>${rs(i.ltp)}</td>
        <td><span class="msx-txt ${tone(i.dayPct)}">${pct(i.dayPct)}</span><div class="sub msx-hide">${signRs(i.dayRs)}</div></td>
        <td class="msx-hide">${has ? rs(i.cost, 0) : '—'}</td>
        <td class="msx-hide">${rs(i.value, 0)}</td>
        <td class="msx-hide"><span class="msx-txt ${tone(i.pl)}">${has ? signRs(i.pl) : '—'}</span></td>
        <td><div class="plcell"><span class="msx-pill ${tone(i.plPct)}">${pct(i.plPct)}</span>
          <span class="plbar"><b class="${tone(i.plPct)}" style="width:${barW}%"></b></span></div></td>
        <td>${has ? rs(i.breakeven) : '—'}<div class="sub">${has ? (i.beMove <= 0 ? '<span class="msx-txt up">above ✓</span>' : `needs ${pct(i.beMove)}`) : ''}</div></td>
        <td><div class="msx-w"><span class="bar"><b style="width:${Math.min(100, i.weight || 0)}%;background:${i.color}"></b></span>${Number.isFinite(i.weight) ? i.weight.toFixed(1) + '%' : '—'}</div></td>
      </tr>`;
    }).join('');
    const tDay = items.reduce((a, i) => a + (Number.isFinite(i.dayRs) ? i.dayRs : 0), 0);
    const foot = `<tr>
      <td>Total</td><td></td><td></td><td></td>
      <td><span class="msx-txt ${tone(snap.dayPct)}">${pct(snap.dayPct)}</span><div class="sub msx-hide">${signRs(tDay)}</div></td>
      <td class="msx-hide">${rs(snap.totalCost, 0)}</td>
      <td class="msx-hide">${rs(snap.totalValue, 0)}</td>
      <td class="msx-hide"><span class="msx-txt ${tone(snap.totalPl)}">${signRs(snap.totalPl)}</span></td>
      <td><span class="msx-pill ${tone(snap.totalPlPct)}">${pct(snap.totalPlPct)}</span></td>
      <td></td><td>100%</td></tr>`;
    return { html: `<div class="msx-htable-wrap"><table class="msx-htable"><thead><tr>${head}</tr></thead><tbody>${rows}</tbody><tfoot>${foot}</tfoot></table></div>`, items };
  }

  function keyStats(snap, items) {
    const wc = items.filter(i => Number.isFinite(i.plPct));
    if (!wc.length) return '';
    const gains = wc.filter(i => i.pl > 0), losses = wc.filter(i => i.pl < 0);
    const gp = gains.reduce((a, i) => a + i.pl, 0), gl = losses.reduce((a, i) => a + i.pl, 0);
    const best = wc.reduce((a, i) => (i.plPct > a.plPct ? i : a));
    const worst = wc.reduce((a, i) => (i.plPct < a.plPct ? i : a));
    const mover = items.filter(i => Number.isFinite(i.dayPct)).reduce((a, i) => (Math.abs(i.dayPct) > Math.abs(a.dayPct) ? i : a), items[0]);
    const top3 = items.slice().sort((a, b) => b.weight - a.weight).slice(0, 3).reduce((a, i) => a + i.weight, 0);
    const avg = wc.reduce((a, i) => a + i.plPct, 0) / wc.length;
    const be = snap.totalPl < 0 ? (-snap.totalPl / snap.totalValue) * 100 : 0;
    const row = (l, v, cls = '') => `<div class="ks"><span>${l}</span><b class="${cls}">${v}</b></div>`;
    return `<div class="msx-ks">
      ${row('Gross profit', `<span class="msx-hide">${signRs(gp)}</span> · ${gains.length} stocks`, 'msx-txt up')}
      ${row('Gross loss', `<span class="msx-hide">${signRs(gl)}</span> · ${losses.length} stocks`, 'msx-txt down')}
      ${row('Best performer', `${esc(best.scrip)} ${pct(best.plPct)}`, 'msx-txt ' + tone(best.plPct))}
      ${row('Worst performer', `${esc(worst.scrip)} ${pct(worst.plPct)}`, 'msx-txt ' + tone(worst.plPct))}
      ${row('Biggest move today', `${esc(mover.scrip)} ${pct(mover.dayPct)}`, 'msx-txt ' + tone(mover.dayPct))}
      ${row('Average return / stock', pct(avg), 'msx-txt ' + tone(avg))}
      ${row('Top-3 concentration', `${top3.toFixed(1)}%`, top3 > 60 ? 'msx-txt down' : '')}
      ${row('Portfolio break-even', be > 0 ? `needs ${pct(be)} rise` : 'in profit ✓', be > 0 ? 'msx-txt down' : 'msx-txt up')}
    </div>`;
  }

  function marketStatus() {
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kathmandu' }));
    const d = now.getDay(), m = now.getHours() * 60 + now.getMinutes();
    const tradingDay = d >= 0 && d <= 4; // Sun–Thu
    const open = tradingDay && m >= 660 && m < 900;
    let note;
    if (open) note = `closes in ${Math.floor((900 - m) / 60)}h ${(900 - m) % 60}m`;
    else if (tradingDay && m < 660) note = 'opens today at 11:00';
    else note = 'opens next trading day at 11:00';
    return { open, note, time: now.toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) };
  }

  function sparkline(hist) {
    if (!hist || hist.length < 2) return `<div class="msx-empty">The value history chart starts after you open My Portfolio on 2 different days.</div>`;
    const W = 520, H = 150, P = 8;
    const vals = hist.flatMap(p => [p.v, p.c].filter(Boolean));
    const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
    const x = i => P + (i * (W - 2 * P)) / (hist.length - 1);
    const y = v => H - P - ((v - min) / span) * (H - 2 * P);
    const line = k => hist.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join('');
    const area = `${line('v')}L${x(hist.length - 1)},${H - P}L${x(0)},${H - P}Z`;
    const first = hist[0], last = hist[hist.length - 1];
    const ch = ((last.v - first.v) / first.v) * 100;
    return `
      <svg viewBox="0 0 ${W} ${H}" class="msx-spark" preserveAspectRatio="none">
        <defs><linearGradient id="msxg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#4f46e5" stop-opacity=".28"/><stop offset="1" stop-color="#4f46e5" stop-opacity="0"/></linearGradient></defs>
        <path d="${area}" fill="url(#msxg)"/>
        ${hist.every(p => p.c) ? `<path d="${line('c')}" fill="none" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="4 4"/>` : ''}
        <path d="${line('v')}" fill="none" stroke="#4f46e5" stroke-width="2.5" stroke-linejoin="round"/>
        <circle cx="${x(hist.length - 1)}" cy="${y(last.v)}" r="4" fill="#4f46e5"/>
      </svg>
      <div class="msx-spark-legend"><span><i style="background:#4f46e5"></i>Value</span><span><i style="background:#94a3b8"></i>Investment</span>
        <span class="msx-muted">${esc(first.d)} → ${esc(last.d)}</span>
        <span class="msx-txt ${tone(ch)}">${pct(ch)}</span></div>`;
  }

  function readNotices() {
    const seen = new Set(), out = [];
    document.querySelectorAll('.card-broadcast__details:not(.swiper-slide-duplicate)').forEach(s => {
      const text = s.querySelector('.card-broadcast__message')?.textContent.trim();
      if (!text || seen.has(text)) return;
      seen.add(text);
      out.push({ text, sender: s.querySelector('.card-broadcast__sender')?.textContent.trim() || '', tags: TAGS.filter(t => t.re.test(text)).map(t => t.id) });
    });
    return out;
  }

  async function renderDashboard() {
    const main = document.querySelector('main#main') || document.querySelector('main');
    if (!main) return;
    const notices = readNotices();
    const snap = await store.get(SNAP);
    const hist = await store.get(HIST);
    const data = await store.get();
    const ms = marketStatus();
    const sig = [notices.length, snap?.at, hist?.length, data?.syncedAt, dashFilter, dashSort.k, dashSort.d, ms.open, ms.time].join('|');
    const existing = main.querySelector('.msx-dash');
    if (existing && existing.dataset.sig === sig) return;

    rendering = true;
    injectStyles();
    existing?.remove();

    const kpis = snap ? `
      <div class="msx-kpis">
        <div class="msx-kpi"><div class="l">Current value</div><div class="v msx-hide">Rs ${rs(snap.totalValue, 0)}</div><div class="s">${snap.items.length} holdings</div></div>
        <div class="msx-kpi"><div class="l">Investment</div><div class="v msx-hide">Rs ${rs(snap.totalCost, 0)}</div><div class="s">${snap.withCost} with WACC</div></div>
        <div class="msx-kpi ${tone(snap.totalPl)}"><div class="l">Unrealised P/L</div><div class="v msx-hide">${signRs(snap.totalPl)}</div><div class="s">${pct(snap.totalPlPct)} on cost</div></div>
        <div class="msx-kpi ${tone(snap.dayRs)}"><div class="l">Day change</div><div class="v msx-hide">${signRs(snap.dayRs)}</div><div class="s">${pct(snap.dayPct)}</div></div>
      </div>` : `<div class="msx-empty" style="margin:16px 20px">No portfolio snapshot yet. Open <a href="#/portfolio">My Portfolio</a> once and your summary will appear here.</div>`;

    const ht = snap ? holdingsTable(snap) : null;

    const alerts = [];
    if (snap) {
      const top = snap.items.slice().sort((a, b) => b.weight - a.weight)[0];
      if (top && top.weight > 30) alerts.push(`<b>${esc(top.scrip)}</b> is ${top.weight.toFixed(1)}% of your portfolio. Consider diversifying.`);
      const deep = snap.items.filter(i => i.plPct <= -30).map(i => esc(i.scrip));
      if (deep.length) alerts.push(`Down more than 30%: <b>${deep.join(', ')}</b>.`);
      const ageH = (Date.now() - snap.at) / 36e5;
      if (ageH > 24) alerts.push(`Snapshot is ${Math.floor(ageH / 24)} day(s) old. Open My Portfolio to refresh it.`);
    }
    if (!data?.syncedAt) alerts.push('WACC not synced yet. Open My Purchase Source → My WACC once.');
    else if ((Date.now() - data.syncedAt) / 864e5 > 30) alerts.push('WACC was synced over 30 days ago. Re-sync if you traded since.');

    const counts = Object.fromEntries(TAGS.map(t => [t.id, notices.filter(n => n.tags.includes(t.id)).length]));
    const shown = dashFilter === 'all' ? notices : notices.filter(n => n.tags.includes(dashFilter));
    const noticeHtml = shown.map(n => `
      <div class="msx-notice ${n.tags.includes('ipo') ? 'ipo' : ''}">
        <div class="tags">${n.tags.map(id => { const t = TAGS.find(x => x.id === id); return `<span style="background:${t.color}1a;color:${t.color}">${t.label}</span>`; }).join('') || '<span style="background:#f1f5f9;color:#475569">General</span>'}
          ${n.tags.includes('ipo') ? '<a class="apply" href="#/asba">Apply via ASBA →</a>' : ''}</div>
        <div class="txt">${esc(n.text)}</div>
        <div class="from">${esc(n.sender)}</div>
      </div>`).join('') || '<div class="msx-empty">No notices in this category.</div>';

    const actions = [
      ['📝', 'Apply IPO / FPO', '#/asba'], ['💼', 'My Portfolio', '#/portfolio'], ['🧮', 'Sync WACC', '#/purchase'],
      ['📊', 'My Shares', '#/shares'], ['🔁', 'Transactions', '#/transaction'], ['🧾', 'EDIS', '#/edis'],
    ].map(([ic, l, h]) => `<a class="msx-act" href="${h}"><span>${ic}</span>${l}</a>`).join('');

    const dash = document.createElement('div');
    dash.className = 'msx-dash';
    dash.dataset.sig = sig;
    dash.innerHTML = `
      <div class="msx-panel">
        <div class="msx-head">
          <div><div class="msx-title">🙏 Namaste! <small>${esc(ms.time)} (NPT)</small></div></div>
          <div>
            <span class="msx-badge ${ms.open ? 'open' : ''}">${ms.open ? '● Market open' : '○ Market closed'} · ${esc(ms.note)}</span>
            <button class="msx-btn ghost" data-act="privacy">👁 ${localStorage.getItem('msx_private') ? 'Show' : 'Hide'} amounts</button>
            <a class="msx-btn" href="#/portfolio">Refresh snapshot</a>
          </div>
        </div>
        ${kpis}
        ${snap ? `<div class="msx-sec"><h4>Holdings <span class="msx-muted" style="text-transform:none;letter-spacing:0;font-weight:500">· click a column to sort</span></h4>${ht.html}</div>
        <div class="msx-sec msx-row2">
          <div><h4>Portfolio value history</h4>${sparkline(hist)}</div>
          <div><h4>Key stats</h4>${keyStats(snap, ht.items)}</div>
        </div>` : ''}
        ${alerts.map(a => `<div class="msx-alert">${a}</div>`).join('')}
        <div class="msx-sec"><h4>Quick actions</h4><div class="msx-acts">${actions}</div></div>
        <div class="msx-foot"><span>Snapshot ${snap ? 'from ' + esc(new Date(snap.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })) : 'not available'} · trading hours Sun–Thu 11:00–15:00, excl. holidays</span><span>MeroShare Insights</span></div>
      </div>
      <div class="msx-panel">
        <div class="msx-head light"><div class="msx-title">📢 Notice board <small>${notices.length} notices</small></div>
          <div class="msx-chips">
            <button data-f="all" class="${dashFilter === 'all' ? 'on' : ''}">All ${notices.length}</button>
            ${TAGS.map(t => `<button data-f="${t.id}" class="${dashFilter === t.id ? 'on' : ''}">${t.label} ${counts[t.id]}</button>`).join('')}
          </div>
        </div>
        <div class="msx-notices">${noticeHtml}</div>
      </div>`;

    dash.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { dashFilter = b.dataset.f; renderDashboard(); });
    dash.querySelectorAll('[data-sort]').forEach(th => th.onclick = () => {
      const key = th.dataset.sort;
      dashSort = dashSort.k === key ? { k: key, d: -dashSort.d } : { k: key, d: key === 'scrip' ? 1 : -1 };
      renderDashboard();
    });
    dash.querySelectorAll('.msx-notice .txt').forEach(t => t.onclick = () => t.classList.toggle('open'));
    dash.querySelector('[data-act="privacy"]').onclick = e => {
      const on = document.body.classList.toggle('msx-private');
      localStorage.setItem('msx_private', on ? '1' : '');
      e.currentTarget.textContent = on ? '👁 Show amounts' : '👁 Hide amounts';
    };
    if (localStorage.getItem('msx_private')) document.body.classList.add('msx-private');

    const host = main.querySelector('.container-fluid') || main;
    host.insertBefore(dash, host.firstChild);
    document.body.classList.toggle('msx-hide-carousel', notices.length > 0);
    setTimeout(() => { rendering = false; }, 0);
  }

  /* ---------- run on SPA changes ---------- */
  let timer = null;
  function schedule() {
    if (rendering) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const h = location.hash;
      document.body.classList.toggle('msx-on-dash', /dashboard/i.test(h));
      if (!/dashboard/i.test(h)) document.querySelectorAll('.msx-dash').forEach(e => e.remove());
      if (/portfolio/i.test(h)) enrichPortfolio().catch(e => { rendering = false; console.warn('[MSX]', e); });
      else if (/purchase/i.test(h)) syncWacc().catch(e => console.warn('[MSX]', e));
      else if (/dashboard/i.test(h)) renderDashboard().catch(e => { rendering = false; console.warn('[MSX]', e); });
    }, 400);
  }
  setInterval(() => { if (/dashboard/i.test(location.hash)) schedule(); }, 60000); // keep market clock fresh
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('hashchange', schedule);
  if (hasExt) chrome.storage.onChanged.addListener(schedule);
  schedule();
})();
