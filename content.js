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

  const store = {
    get: () => new Promise(res => {
      if (hasExt) chrome.storage.local.get(KEY, d => res(d[KEY] || null));
      else { try { res(JSON.parse(localStorage.getItem(KEY))); } catch { res(null); } }
    }),
    set: v => new Promise(res => {
      if (hasExt) chrome.storage.local.set({ [KEY]: v }, res);
      else { localStorage.setItem(KEY, JSON.stringify(v)); res(); }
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
    return [...cells].filter(c => !c.classList.contains('msx-th')).map(c => c.textContent.trim());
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

  let rendering = false;
  async function enrichPortfolio() {
    const found = findPortfolioTable();
    if (!found) return;
    const { table, idx } = found;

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
    ['WACC', 'Investment', 'Break-even', 'P/L (Rs)', 'P/L %', 'Day %', 'Weight'].forEach(t => {
      const th = document.createElement('th');
      th.className = 'msx-th';
      th.textContent = t;
      if (t === 'Break-even') th.title = 'WACC + ~0.4% selling commission & fees';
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
  }

  /* ---------- run on SPA changes ---------- */
  let timer = null;
  function schedule() {
    if (rendering) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const h = location.hash;
      if (/portfolio/i.test(h)) enrichPortfolio().catch(e => { rendering = false; console.warn('[MSX]', e); });
      else if (/purchase/i.test(h)) syncWacc().catch(e => console.warn('[MSX]', e));
    }, 400);
  }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('hashchange', schedule);
  if (hasExt) chrome.storage.onChanged.addListener(schedule);
  schedule();
})();
