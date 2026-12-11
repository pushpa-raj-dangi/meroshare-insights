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
  // Number format rule: per-share prices 2 decimals, rupee totals/changes 0 decimals; sign only on changes.
  const signRs = (v, d = 0) => Number.isFinite(v) ? `${v >= 0 ? '+' : '−'}Rs ${rs(Math.abs(v), d)}` : '—';
  // Decorative line icons (Lucide-style, 24px grid), hidden from screen readers.
  const ICONS = {
    trend: '<path d="M22 7l-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M9.9 9.9a3 3 0 1 0 4.2 4.2"/><path d="M10.7 5.1A10.4 10.4 0 0 1 12 5c7 0 10 7 10 7a13 13 0 0 1-1.7 2.7"/><path d="M6.6 6.6A13.5 13.5 0 0 0 2 12s3 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M2 2l20 20"/>',
    sync: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
    alert: '<path d="M21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7z"/>',
    arrow: '<path d="M5 12h14"/><path d="M12 5l7 7-7 7"/>',
    grid: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    megaphone: '<path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    filePlus: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M12 18v-6"/><path d="M9 15h6"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>',
    calc: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8"/><path d="M16 14v4"/><path d="M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M8 18h.01M12 18h.01"/>',
    chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    swap: '<path d="M8 3L4 7l4 4"/><path d="M4 7h16"/><path d="M16 21l4-4-4-4"/><path d="M20 17H4"/>',
    receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1z"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  };
  const svg = (n, fill = false) => `<svg class="msx-ic" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[n]}</svg>`;
  const logo = (n = 'trend', soft = false) => `<span class="msx-logo${soft ? ' soft' : ''}" aria-hidden="true">${svg(n)}</span>`;
  const dot = () => '<span class="dot" aria-hidden="true"></span>';
  const SUPPORT_URL = 'https://www.patreon.com/cw/CodeWithPushpa25';
  const supportLink = () => `<a class="msx-support" href="${SUPPORT_URL}" target="_blank" rel="noopener noreferrer" title="Support MeroShare Insights on Patreon (opens in a new tab)">${svg('heart', true)} Support this project</a>`;
  const FONT = 'Roboto,"Segoe UI",system-ui,-apple-system,sans-serif'; // match MeroShare's own font (table cells)
  const UIFONT = 'Inter,"Segoe UI Variable Text","Segoe UI",Roboto,system-ui,-apple-system,sans-serif'; // panels
  const fmtTime = t => new Date(t).toLocaleString('en-GB', { timeZone: 'Asia/Kathmandu', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const alertHtml = a => `<div class="msx-alert ${a.sev}" role="${a.sev === 'risk' ? 'alert' : 'status'}"><span class="dot" aria-hidden="true"></span><span><b class="lvl">${a.sev === 'risk' ? 'Risk' : 'Note'}:</b> ${a.html}</span></div>`;
  function togglePrivacy(btn) {
    const on = document.body.classList.toggle('msx-private');
    localStorage.setItem('msx_private', on ? '1' : '');
    document.querySelectorAll('[data-act="privacy"]').forEach(b => {
      b.setAttribute('aria-pressed', on);
      b.innerHTML = `${svg(on ? 'eye' : 'eyeOff')} ${on ? 'Show' : 'Hide'} amounts`;
    });
  }
  const privacyBtn = () => {
    const on = !!localStorage.getItem('msx_private');
    if (on) document.body.classList.add('msx-private');
    return `<button type="button" class="msx-btn ghost" data-act="privacy" aria-pressed="${on}" title="Blur all amounts and quantities (for screen-sharing)">${svg(on ? 'eye' : 'eyeOff')} ${on ? 'Show' : 'Hide'} amounts</button>`;
  };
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
      /* design tokens: neutral surfaces, one accent, semantic up/down */
      .msx-panel,.msx-dash,.msx-toast{--a:#4f46e5;--a-d:#4338ca;--a-s:#eef2ff;--a-b:#c7d2fe;--tx:#0f172a;--tx2:#475569;--tx3:#64748b;
        --bd:#e5e7eb;--bd2:#f1f5f9;--sf:#f8fafc;--up:#047857;--up-s:#ecfdf5;--up-b:#a7f3d0;--dn:#b91c1c;--dn-s:#fef2f2;--dn-b:#fecaca;
        --sh:0 1px 2px rgba(16,24,40,.05);--r:12px}
      .msx-panel,.msx-panel button,.msx-panel select,.msx-toast{font-family:${UIFONT}}
      td.msx-cell,th.msx-th{font-family:${FONT}}
      .msx-ic{width:15px;height:15px;flex:none;display:block}
      .msx-panel{margin:16px 0 20px;border-radius:16px;overflow:hidden;background:#fff;color:var(--tx);font-size:13px;line-height:1.5;
        border:1px solid var(--bd);box-shadow:0 1px 3px rgba(16,24,40,.06),0 12px 32px -12px rgba(16,24,40,.12);-webkit-font-smoothing:antialiased}
      .msx-panel :focus-visible,th.msx-th:focus-visible,th.msx-short:focus-visible{outline:2px solid #4f46e5;outline-offset:2px;border-radius:6px}
      .msx-panel a{color:var(--a-d)}
      /* header */
      .msx-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:14px 20px;
        background:linear-gradient(180deg,#fff,#fbfcfe);border-bottom:1px solid var(--bd);color:var(--tx)}
      .msx-head-r{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      .msx-title{font-size:15px;font-weight:650;letter-spacing:-.01em;display:flex;align-items:center;gap:10px;margin:0;color:var(--tx)}
      .msx-title small{font-weight:500;font-size:12.5px;color:var(--tx3);padding-left:10px;border-left:1px solid var(--bd);letter-spacing:0}
      .msx-logo{width:30px;height:30px;border-radius:9px;flex:none;display:inline-grid;place-items:center;color:#fff;
        background:linear-gradient(145deg,#6366f1,#4338ca);box-shadow:inset 0 1px 0 rgba(255,255,255,.25),0 2px 6px -1px rgba(67,56,202,.45)}
      .msx-logo .msx-ic{width:16px;height:16px}
      .msx-logo.soft{background:var(--a-s);color:var(--a);box-shadow:inset 0 0 0 1px var(--a-b)}
      .msx-badge{font-size:12px;font-weight:500;height:30px;padding:0 11px;border-radius:999px;background:#fff;border:1px solid var(--bd);color:var(--tx2);
        display:inline-flex;align-items:center;gap:7px;white-space:nowrap}
      .msx-badge .dot{width:7px;height:7px;border-radius:50%;background:#10b981;box-shadow:0 0 0 3px #d1fae5;flex:none}
      .msx-badge.off .dot{background:#94a3b8;box-shadow:0 0 0 3px #f1f5f9}
      .msx-badge.open{background:var(--up-s);border-color:var(--up-b);color:#065f46}
      .msx-badge.open .dot{animation:msxPulse 2s ease-in-out infinite}
      @keyframes msxPulse{0%,100%{box-shadow:0 0 0 3px #d1fae5}50%{box-shadow:0 0 0 5px rgba(16,185,129,.15)}}
      .msx-badge.warn{background:#fffbeb;border-color:#fde68a;color:#92400e}
      /* buttons */
      .msx-btn{border:1px solid var(--bd);cursor:pointer;font:inherit;font-size:12.5px;font-weight:600;padding:0 12px;height:32px;border-radius:8px;
        background:#fff;color:var(--tx);display:inline-flex;align-items:center;gap:7px;white-space:nowrap;box-shadow:var(--sh);
        transition:background .15s,border-color .15s,color .15s}
      .msx-btn:hover{background:var(--sf);border-color:#d1d5db}
      .msx-btn.primary{background:#0f172a;border-color:#0f172a;color:#fff}
      .msx-btn.primary:hover{background:#1e293b;border-color:#1e293b}
      .msx-btn.ghost[aria-pressed="true"]{background:var(--a-s);border-color:var(--a-b);color:var(--a-d)}
      a.msx-btn{text-decoration:none!important}
      a.msx-btn.primary{color:#fff!important}
      /* as-of + alerts */
      .msx-asof{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:14px 20px 0;font-size:12.5px;color:var(--tx3)}
      .msx-asof b{color:var(--tx);font-weight:600}
      .msx-stale,.msx-fresh{font-weight:600;font-size:11.5px;padding:2px 8px;border-radius:6px;border:1px solid}
      .msx-stale{background:#fffbeb;color:#92400e;border-color:#fde68a}
      .msx-fresh{background:var(--up-s);color:#065f46;border-color:var(--up-b)}
      .msx-alerts{display:flex;flex-direction:column;gap:8px;padding:0 20px 16px}
      .msx-alert{display:flex;gap:10px;align-items:flex-start;padding:10px 14px;border-radius:10px;font-size:13px;line-height:1.55;border:1px solid;border-left-width:3px}
      .msx-alert .dot{display:none}
      .msx-alert.risk{background:#fef2f2;color:#7f1d1d;border-color:#fecaca;border-left-color:#dc2626}
      .msx-alert.info{background:#fffbeb;color:#78350f;border-color:#fde68a;border-left-color:#d97706}
      .msx-alert .lvl{font-weight:650}
      .msx-stick{position:sticky;z-index:2;background:#fff}
      thead .msx-stick{z-index:3}
      /* KPI cards */
      .msx-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;padding:18px 20px}
      .msx-kpi{position:relative;border:1px solid var(--bd);border-radius:var(--r);padding:14px 16px;background:#fff;box-shadow:var(--sh);overflow:hidden}
      .msx-kpi .l{font-size:12.5px;color:var(--tx3);font-weight:500}
      .msx-kpi .v{font-size:22px;font-weight:650;letter-spacing:-.02em;margin-top:6px;line-height:1.2;color:var(--tx);font-variant-numeric:tabular-nums}
      .msx-kpi .s{font-size:12px;margin-top:4px;color:var(--tx3);font-variant-numeric:tabular-nums}
      .msx-kpi.up::before,.msx-kpi.down::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px}
      .msx-kpi.up::before{background:#10b981}.msx-kpi.down::before{background:#ef4444}
      .msx-kpi.up .v,.msx-kpi.up .s{color:var(--up)}.msx-kpi.down .v,.msx-kpi.down .s{color:var(--dn)}
      /* sections */
      .msx-sec{padding:4px 20px 18px}
      .msx-sec h4,.msx-h{font-size:13px;color:var(--tx);margin:6px 0 10px;font-weight:600;line-height:1.4;letter-spacing:-.005em}
      .msx-alloc{display:flex;gap:2px;height:10px;border-radius:999px;overflow:hidden}
      .msx-alloc span{height:100%;border-radius:2px;transition:opacity .15s}.msx-alloc:hover span{opacity:.55}.msx-alloc span:hover{opacity:1}
      .msx-legend{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:12px;font-size:12px;color:var(--tx2);font-variant-numeric:tabular-nums}
      .msx-legend i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:6px;vertical-align:middle}
      .msx-row2{display:grid;grid-template-columns:1fr 1fr;gap:16px}
      @media (max-width:760px){.msx-row2{grid-template-columns:1fr}}
      .msx-movers{display:flex;flex-direction:column;border:1px solid var(--bd);border-radius:var(--r);overflow:hidden}
      .msx-movers > .msx-muted{padding:10px 14px}
      .msx-mover{display:grid;grid-template-columns:1fr auto 76px;justify-items:end;align-items:center;gap:14px;font-size:13px;padding:9px 14px;background:#fff;border-bottom:1px solid var(--bd2);font-variant-numeric:tabular-nums}
      .msx-mover:last-child{border-bottom:0}
      .msx-mover:hover{background:var(--sf)}
      .msx-mover b{font-weight:650}.msx-mover > :first-child{justify-self:start}
      .msx-foot{padding:11px 20px;font-size:12px;color:var(--tx3);background:var(--sf);border-top:1px solid var(--bd);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}
      .msx-foot-r{display:inline-flex;align-items:center;gap:10px;flex-wrap:wrap}
      .msx-support{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 10px;border-radius:999px;font-size:12px;font-weight:600;
        color:#be123c!important;text-decoration:none!important;background:#fff;border:1px solid #fecdd3;transition:background .15s,border-color .15s}
      .msx-support .msx-ic{width:13px;height:13px}
      .msx-support:hover{background:#fff1f2;border-color:#fda4af}
      @media (prefers-reduced-motion:reduce){.msx-badge.open .dot{animation:none}.msx-btn,.msx-support,.msx-act,.msx-alloc span{transition:none}}
      /* columns added to MeroShare's portfolio table */
      th.msx-th{background:#f8fafc!important;color:#334155!important;white-space:nowrap;font-weight:600;box-shadow:inset 0 2px 0 #6366f1}
      td.msx-cell{white-space:nowrap;font-variant-numeric:tabular-nums;background:#fcfcfe}
      .msx-pill{display:inline-block;padding:2px 8px;border-radius:6px;font-weight:600;font-size:12px;font-variant-numeric:tabular-nums}
      .msx-pill.up{background:#ecfdf5;color:#047857;box-shadow:inset 0 0 0 1px #a7f3d0}
      .msx-pill.down{background:#fef2f2;color:#b91c1c;box-shadow:inset 0 0 0 1px #fecaca}
      .msx-pill.flat{background:#f8fafc;color:#475569;box-shadow:inset 0 0 0 1px #e2e8f0}
      .msx-txt.up{color:#047857;font-weight:600}.msx-txt.down{color:#b91c1c;font-weight:600}
      .msx-w{display:flex;align-items:center;gap:8px}
      .msx-w .bar{width:46px;height:5px;border-radius:999px;background:#eef0f4;overflow:hidden}
      .msx-w .bar b{display:block;height:100%;border-radius:999px;background:#6366f1}
      .msx-muted{color:#64748b}
      .msx-private .msx-hide{filter:blur(7px);user-select:none}
      .msx-toast{position:fixed;right:20px;bottom:20px;z-index:99999;background:#0f172a;color:#f8fafc;padding:12px 16px;border-radius:12px;
        border:1px solid rgba(255,255,255,.08);font-size:13px;font-weight:500;box-shadow:0 16px 40px -8px rgba(15,23,42,.45);animation:msxIn .25s ease-out}
      @media (prefers-reduced-motion:reduce){.msx-toast{animation:none}}
      .msx-toast b{color:#6ee7b7}
      @keyframes msxIn{from{transform:translateY(10px);opacity:0}to{transform:none;opacity:1}}
      /* header tooltips */
      th[data-tip]{position:relative;cursor:help}
      th.msx-short{white-space:nowrap;text-decoration:underline dotted #94a3b8;text-underline-offset:4px}
      th[data-tip]:is(:hover,:focus,:focus-within)::after{content:attr(data-tip);position:absolute;top:calc(100% + 6px);left:50%;transform:translateX(-50%);
        background:#0f172a;color:#fff;padding:7px 11px;border-radius:8px;font:500 12px/1.4 ${UIFONT};
        white-space:nowrap;z-index:1000;box-shadow:0 8px 24px rgba(15,23,42,.25);text-transform:none;letter-spacing:0;pointer-events:none}
      th[data-tip]:is(:hover,:focus,:focus-within)::before{content:"";position:absolute;top:calc(100% + 1px);left:50%;transform:translateX(-50%);
        border:5px solid transparent;border-bottom-color:#0f172a;z-index:1000}
      th.msx-th:nth-last-child(-n+3):is(:hover,:focus,:focus-within)::after,.msx-htable th:nth-last-child(-n+3):is(:hover,:focus,:focus-within)::after{left:auto;right:0;transform:none}
      .msx-htable th:first-child:is(:hover,:focus,:focus-within)::after{left:0;transform:none}
      /* dashboard */
      .msx-dash{padding-top:4px}
      .msx-dash .msx-panel{margin:0 0 20px}
      .msx-head.light{background:#fff}
      .msx-empty{padding:16px;border:1px dashed #cbd5e1;border-radius:var(--r);color:var(--tx3);font-size:13px;background:var(--sf)}
      .msx-htable-wrap{overflow-x:auto;border:1px solid var(--bd);border-radius:var(--r);box-shadow:var(--sh)}
      .msx-htable{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
      .msx-htable thead th{background:var(--sf);color:var(--tx3);font-size:12px;font-weight:500;padding:0;text-align:right;white-space:nowrap;border-bottom:1px solid var(--bd)}
      .msx-htable th button{all:unset;box-sizing:border-box;display:block;width:100%;padding:10px 14px;cursor:pointer;text-align:inherit;border-radius:6px}
      .msx-htable th button:hover{color:var(--tx)}
      .msx-htable th[aria-sort="ascending"],.msx-htable th[aria-sort="descending"]{color:var(--a-d);font-weight:600;background:var(--a-s)}
      .msx-htable th:first-child,.msx-htable td:first-child{text-align:left;position:sticky;left:0;z-index:2}
      .msx-htable td:first-child{background:#fff}
      .msx-htable td{padding:10px 14px;text-align:right;white-space:nowrap;border-bottom:1px solid var(--bd2);color:#1e293b;vertical-align:middle}
      .msx-htable tbody th,.msx-htable tfoot th{font-weight:650;text-align:left;background:#fff;padding:10px 14px;border-bottom:1px solid var(--bd2);color:var(--tx);white-space:nowrap}
      .msx-htable tfoot th{background:var(--sf);border-top:1px solid var(--bd);border-bottom:0}
      .msx-htable tbody tr:hover td,.msx-htable tbody tr:hover th{background:#f8fafc}
      .msx-sr{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
      .msx-htable .sc i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:9px}
      .msx-htable .sub{font-size:12px;color:var(--tx3);margin-top:1px}
      .msx-htable tfoot td{background:var(--sf)!important;font-weight:650;border-bottom:0;border-top:1px solid var(--bd)}
      .msx-htable .plcell{display:flex;flex-direction:column;align-items:flex-end;gap:5px}
      .msx-htable .plbar{width:72px;height:4px;border-radius:999px;background:#eef0f4;overflow:hidden;display:flex;justify-content:flex-end}
      .msx-htable .plbar b{height:100%;border-radius:999px}.msx-htable .plbar b.up{background:#10b981}.msx-htable .plbar b.down{background:#ef4444}
      .msx-htable .msx-w{justify-content:flex-end}
      .msx-ks{display:grid;grid-template-columns:1fr 1fr;gap:8px}
      .msx-ks .ks{display:flex;flex-direction:column;gap:3px;padding:11px 14px;border-radius:10px;background:#fff;border:1px solid var(--bd)}
      .msx-ks .ks > span{font-size:12px;color:var(--tx3);font-weight:500}
      .msx-ks .ks b{font-size:14px;font-weight:650;font-variant-numeric:tabular-nums}
      .msx-spark{width:100%;height:150px;display:block;background:#fff;border:1px solid var(--bd);border-radius:var(--r);box-sizing:border-box}
      .msx-spark-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px;margin-top:10px;color:var(--tx2);align-items:center}
      .msx-spark-legend i{display:inline-block;width:12px;height:3px;border-radius:2px;margin-right:6px;vertical-align:middle}
      .msx-acts{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}
      .msx-act{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:var(--r);border:1px solid var(--bd);background:#fff;box-shadow:var(--sh);
        color:var(--tx)!important;text-decoration:none!important;font-weight:600;font-size:13px;transition:border-color .15s,box-shadow .15s,background .15s}
      .msx-act .ic{width:32px;height:32px;border-radius:9px;display:grid;place-items:center;background:var(--a-s);color:var(--a);flex:none;transition:background .15s,color .15s}
      .msx-act .ic .msx-ic{width:16px;height:16px}
      .msx-act:hover{border-color:var(--a-b);box-shadow:0 6px 16px -6px rgba(79,70,229,.3)}
      .msx-act:hover .ic{background:var(--a);color:#fff}
      .msx-chips{display:flex;flex-wrap:wrap;gap:6px}
      .msx-chips button{border:1px solid var(--bd);background:#fff;border-radius:999px;padding:0 12px;height:30px;font-size:12.5px;font-weight:500;color:var(--tx2);cursor:pointer;
        transition:background .15s,border-color .15s}
      .msx-chips button:hover{border-color:#cbd5e1;background:var(--sf)}
      .msx-chips button[aria-pressed="true"]{background:#0f172a;border-color:#0f172a;color:#fff}
      .msx-notices{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:12px;padding:18px 20px 20px}
      .msx-notice{border:1px solid var(--bd);border-radius:var(--r);padding:14px 16px;background:#fff;display:flex;flex-direction:column;gap:9px;box-shadow:var(--sh);transition:border-color .15s}
      .msx-notice:hover{border-color:#cbd5e1}
      .msx-notice.ipo{border-color:var(--a-b);box-shadow:inset 3px 0 0 var(--a),var(--sh)}
      .msx-notice .tags{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
      .msx-notice .tags span{font-size:11.5px;font-weight:600;padding:2px 8px;border-radius:6px}
      .msx-notice .apply{margin-left:auto;font-size:12.5px;font-weight:600;color:var(--a-d)!important;padding:4px 2px;text-decoration:none!important}
      .msx-notice .apply:hover{text-decoration:underline!important}
      .msx-notice .txt{font-size:13px;line-height:1.6;color:#334155;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;cursor:pointer;border-radius:6px}
      .msx-notice .txt[aria-expanded="true"]{display:block}
      .msx-notice .more{font-size:12px;font-weight:600;color:var(--a-d)}
      .msx-notice .from{font-size:12px;color:var(--tx3);padding-top:9px;border-top:1px solid var(--bd2)}
      .msx-on-dash.msx-hide-carousel app-broadcast-message{display:none!important}
      /* sector donut */
      .msx-sechead{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}
      .msx-sechead .msx-h{margin:0}
      .msx-seg{display:inline-flex;gap:2px;padding:3px;background:#f1f5f9;border-radius:10px}
      .msx-seg button{border:0;background:transparent;color:var(--tx2);font-size:12.5px;font-weight:500;padding:0 12px;height:28px;border-radius:7px;cursor:pointer}
      .msx-seg button:hover{color:var(--tx)}
      .msx-seg button[aria-pressed="true"]{background:#fff;color:var(--tx);font-weight:600;box-shadow:0 1px 2px rgba(16,24,40,.12)}
      .msx-donutwrap{display:grid;grid-template-columns:240px 1fr;gap:24px;align-items:center;border:1px solid var(--bd);border-radius:var(--r);padding:20px;box-shadow:var(--sh)}
      @media (max-width:760px){.msx-donutwrap{grid-template-columns:1fr;justify-items:center}}
      .msx-donut{position:relative;width:220px;height:220px;margin:0}
      .msx-donut svg{width:100%;height:100%;display:block}
      .msx-donut .seg{transition:opacity .15s,stroke-width .15s;cursor:default}
      .msx-donut.hl .seg{opacity:.3}.msx-donut.hl .seg.on{opacity:1;stroke-width:32}
      .msx-donut .center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;pointer-events:none}
      .msx-donut .center .l{font-size:12px;color:var(--tx3);font-weight:500}
      .msx-donut .center b{font-size:19px;font-weight:650;letter-spacing:-.02em;font-variant-numeric:tabular-nums;color:var(--tx);margin:2px 0}
      .msx-donut .center .s{font-size:12px;color:var(--tx3)}
      .msx-sectable{display:flex;flex-direction:column;gap:10px;min-width:0;width:100%}
      .msx-legtable{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
      .msx-legtable th,.msx-legtable td{padding:9px 10px;border-bottom:1px solid var(--bd2);text-align:right;white-space:nowrap}
      .msx-legtable thead th{font-size:12px;color:var(--tx3);font-weight:500;border-bottom:1px solid var(--bd)}
      .msx-legtable th:first-child{text-align:left;white-space:normal}
      .msx-legtable tbody th{font-weight:600;color:var(--tx)}
      .msx-legtable tbody th i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:9px;vertical-align:0}
      .msx-legtable tbody th .sub{font-weight:400;font-size:12px;color:var(--tx3);margin:2px 0 0 18px}
      .msx-legtable tbody tr.on{background:var(--a-s)}
      .msx-secedit{margin-top:14px;border:1px dashed #cbd5e1;border-radius:var(--r);padding:10px 14px;font-size:13px;background:var(--sf)}
      .msx-secedit summary{cursor:pointer;font-weight:600;color:var(--a-d);padding:4px 0}
      .msx-secedit summary .msx-ic{display:inline-block;vertical-align:-2px;margin-right:5px}
      .msx-secedit .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px 14px;margin-top:10px}
      .msx-secedit label{display:flex;align-items:center;gap:8px;justify-content:space-between}
      .msx-secedit label span{font-weight:600}
      .msx-secedit select{flex:1;max-width:170px;height:32px;padding:0 8px;border:1px solid var(--bd);border-radius:8px;background:#fff;font-size:12.5px;color:var(--tx);box-shadow:var(--sh)}
      .msx-secedit .sub{font-size:12px;color:var(--tx3);margin:10px 0 0}
      @media (prefers-reduced-motion:reduce){.msx-donut .seg{transition:none}}
    `;
    document.head.appendChild(st);
  }

  function toast(html) {
    injectStyles(); // the WACC page may be the first page visited, before any panel added the styles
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
        valLcp: findIdx(h, /value as of last closing/i),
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
      th.setAttribute('aria-label', full);
      th.tabIndex = 0; // keyboard users can focus the header to see its tooltip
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

    // privacy: MeroShare's own quantity/value cells must blur too
    const privIdx = [idx.qty, idx.valLcp, idx.valLtp].filter(i => i >= 0);
    holdingRows.forEach(r => privIdx.forEach(i => r.cells[i]?.classList.add('msx-hide')));
    totalRows.forEach(tr => ownCells(tr).forEach(c => { if (/\d/.test(c.textContent)) c.classList.add('msx-hide'); }));

    // header cells (same order as the dashboard table: WACC, Day, Investment, P/L, P/L %, Break-even, Weight)
    const headRow = table.querySelector('thead tr') || table.querySelector('tr');
    [
      ['WACC', 'Weighted Average Cost of Capital: your average buy price per share'],
      ['Day %', "Today's price change: LTP vs Last Closing Price"],
      ['Investment', 'Total cost: WACC × quantity'],
      ['P/L (Rs)', 'Unrealised profit/loss in rupees: Value @ LTP − Investment'],
      ['P/L %', 'Unrealised profit/loss as % of investment'],
      ['Break-even', 'Sell price needed to recover cost: WACC + ~0.4% selling fees'],
      ['Weight', 'Share of total portfolio value (at LTP)'],
    ].forEach(([t, tip]) => {
      const th = document.createElement('th');
      th.className = 'msx-th';
      th.textContent = t;
      th.dataset.tip = tip;
      th.tabIndex = 0;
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
      const mis = i.qtyMismatch ? ' <span role="img" aria-label="Warning: WACC quantity differs from current balance" title="Quantity in WACC differs from current balance – WACC may be outdated">⚠️</span>' : '';
      i.tr.append(
        td(has ? rs(i.wacc) + mis : '<span class="msx-muted" title="Not found in saved WACC">n/a</span>', 'msx-hide'),
        td(`<span class="msx-txt ${tone(i.dayPct)}">${pct(i.dayPct)}</span>`),
        td(has ? rs(i.cost, 0) : '—', 'msx-hide'),
        td(has ? `<span class="msx-txt ${tone(i.pl)}">${signRs(i.pl)}</span>` : '—', 'msx-hide'),
        td(has ? `<span class="msx-pill ${tone(i.plPct)}">${pct(i.plPct)}</span>` : '—'),
        td(has ? rs(i.breakeven) : '—', 'msx-hide'),
        td(`<div class="msx-w"><div class="bar" aria-hidden="true"><b style="width:${Math.min(100, i.weight || 0)}%"></b></div>${Number.isFinite(i.weight) ? i.weight.toFixed(1) + '%' : '—'}</div>`)
      );
    });
    totalRows.forEach(tr => tr.append(
      td(''),
      td(`<b class="msx-txt ${tone(dayPct)}">${pct(dayPct)}</b>`),
      td(`<b>${rs(totalCost, 0)}</b>`, 'msx-hide'),
      td(`<b class="msx-txt ${tone(totalPl)}">${signRs(totalPl)}</b>`, 'msx-hide'),
      td(`<span class="msx-pill ${tone(totalPlPct)}">${pct(totalPlPct)}</span>`),
      td(''),
      td('<b>100%</b>')
    ));

    // keep "#" and "Scrip" visible when the wide table scrolls sideways
    const stick = [0, idx.scrip].filter((v, i, a) => v >= 0 && a.indexOf(v) === i);
    let left = 0;
    stick.forEach(ci => {
      const head = ownCells(headRow)[ci];
      if (!head) return;
      [head, ...holdingRows.map(r => r.cells[ci])].forEach(c => { if (c) { c.classList.add('msx-stick'); c.style.left = left + 'px'; } });
      left += head.offsetWidth;
    });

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
    if (top && top.weight > 30) alerts.push({ sev: 'risk', html: `<b>${esc(top.scrip)}</b> is ${top.weight.toFixed(1)}% of your portfolio. More than ~20–25% in one stock is high risk.` });
    const deep = withCost.filter(i => i.plPct <= -30).map(i => esc(i.scrip));
    if (deep.length) alerts.push({ sev: 'risk', html: `Down more than 30%: <b>${deep.join(', ')}</b>. Check whether bonus/right shares were adjusted in WACC.` });
    if (missing.length) alerts.push({ sev: 'info', html: `No saved WACC for <b>${missing.map(esc).join(', ')}</b>. Open My WACC to sync.` });

    const panel = document.createElement('section');
    panel.className = 'msx-panel';
    panel.setAttribute('aria-label', 'Portfolio insights');
    panel.innerHTML = `
      <div class="msx-head">
        <h2 class="msx-title">${logo()} Portfolio Insights <small>${items.length} holdings</small></h2>
        <div class="msx-head-r">
          ${synced ? `<span class="msx-badge">${dot()} WACC synced ${esc(synced)}</span>` : `<span class="msx-badge warn">${svg('alert')} WACC not synced yet</span>`}
          ${privacyBtn()}
          <button type="button" class="msx-btn primary" data-act="sync">${svg('sync')} Sync WACC</button>
        </div>
      </div>
      <div class="msx-kpis">
        <div class="msx-kpi"><div class="l">Total investment</div><div class="v msx-hide">Rs ${rs(totalCost, 0)}</div><div class="s">${missing.length ? `${missing.length} holding(s) missing WACC` : `across ${items.length} holdings`}</div></div>
        <div class="msx-kpi"><div class="l">Current value (LTP)</div><div class="v msx-hide">Rs ${rs(totalValue, 0)}</div><div class="s">Largest: ${top ? esc(top.scrip) + ' ' + top.weight.toFixed(1) + '%' : '—'}</div></div>
        <div class="msx-kpi ${tone(totalPl)}"><div class="l">Unrealised P/L</div><div class="v msx-hide">${signRs(totalPl)}</div><div class="s">${pct(totalPlPct)} on cost</div></div>
        <div class="msx-kpi ${tone(dayRs)}"><div class="l">Today's change</div><div class="v msx-hide">${signRs(dayRs)}</div><div class="s">${pct(dayPct)} vs last close</div></div>
        <div class="msx-kpi"><div class="l">In profit / In loss</div><div class="v"><span class="msx-txt up">${winners}</span> <span class="msx-muted">/</span> <span class="msx-txt down">${losers}</span></div><div class="s">compared with your WACC</div></div>
      </div>
      ${alerts.length ? `<div class="msx-alerts">${alerts.map(alertHtml).join('')}</div>` : ''}
      <div class="msx-sec">
        <h3 class="msx-h">Allocation</h3>
        <div class="msx-alloc" aria-hidden="true">${items.map((i, k) => `<span title="${esc(i.scrip)} – ${i.weight.toFixed(1)}%" style="width:${i.weight}%;background:${PALETTE[k % PALETTE.length]}"></span>`).join('')}</div>
        <div class="msx-legend">${items.map((i, k) => `<span><i aria-hidden="true" style="background:${PALETTE[k % PALETTE.length]}"></i>${esc(i.scrip)} ${i.weight.toFixed(1)}%</span>`).join('')}</div>
      </div>
      ${sorted.length ? `<div class="msx-sec msx-row2">
        <div><h3 class="msx-h">Top gainers</h3><div class="msx-movers">${sorted.slice(0, 3).filter(i => i.pl > 0).map(moverRow).join('') || '<span class="msx-muted">None</span>'}</div></div>
        <div><h3 class="msx-h">Top losers</h3><div class="msx-movers">${sorted.slice().reverse().slice(0, 3).filter(i => i.pl < 0).map(moverRow).join('') || '<span class="msx-muted">None</span>'}</div></div>
      </div>` : ''}
      <div class="msx-foot"><span>Break-even = WACC + ~0.4% selling fees. P/L excludes capital gains tax.</span><span class="msx-foot-r">MeroShare Insights · data stays in your browser ${supportLink()}</span></div>
    `;
    panel.querySelector('[data-act="sync"]').onclick = () => { location.hash = '#/purchase'; };
    panel.querySelector('[data-act="privacy"]').onclick = togglePrivacy;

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
    // fg = dark text (≥4.5:1 on bg), bg = light tint
    { id: 'ipo', label: 'IPO / Issue', fg: '#3730a3', bg: '#e0e7ff', re: /IPO|FPO|निष्काशन|हकप्रद|Right Share|Auction|लिलाम/i },
    { id: 'agm', label: 'AGM', fg: '#075985', bg: '#e0f2fe', re: /साधारण\s*सभा|AGM|SGM/i },
    { id: 'div', label: 'Dividend / Bonus', fg: '#166534', bg: '#dcfce7', re: /लाभांश|बोनस|Dividend|Bonus/i },
    { id: 'book', label: 'Book closure', fg: '#92400e', bg: '#fef3c7', re: /दर्ता\s*किता[बव]|Book\s*Clos/i },
    { id: 'lock', label: 'Lock-in', fg: '#9d174d', bg: '#fce7f3', re: /lock.?in|लक.?इन/i },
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
    const head = HOLD_COLS.map(([key, label, tip]) => {
      const sorted = k === key;
      const aria = sorted ? (d > 0 ? 'ascending' : 'descending') : 'none';
      return `<th scope="col" aria-sort="${aria}" data-tip="${esc(tip)}"><button type="button" data-sort="${key}"
        aria-label="${esc(label)}: ${esc(tip)}. Sort${sorted ? (d > 0 ? ', currently ascending' : ', currently descending') : ''}">${label}${sorted ? `<span aria-hidden="true">${d > 0 ? ' ▲' : ' ▼'}</span>` : ''}</button></th>`;
    }).join('');
    const rows = items.map(i => {
      const has = Number.isFinite(i.wacc);
      const barW = has ? (Math.abs(i.plPct) / maxAbs) * 100 : 0;
      return `<tr>
        <th scope="row" class="sc"><i aria-hidden="true" style="background:${i.color}"></i>${esc(i.scrip)}</th>
        <td class="msx-hide">${rs(i.qty, 0)}</td>
        <td class="msx-hide">${has ? rs(i.wacc) : '—'}</td>
        <td>${rs(i.ltp)}</td>
        <td><span class="msx-txt ${tone(i.dayPct)}">${pct(i.dayPct)}</span><div class="sub msx-hide">${signRs(i.dayRs)}</div></td>
        <td class="msx-hide">${has ? rs(i.cost, 0) : '—'}</td>
        <td class="msx-hide">${rs(i.value, 0)}</td>
        <td class="msx-hide"><span class="msx-txt ${tone(i.pl)}">${has ? signRs(i.pl) : '—'}</span></td>
        <td><div class="plcell"><span class="msx-pill ${tone(i.plPct)}">${pct(i.plPct)}</span>
          <span class="plbar" aria-hidden="true"><b class="${tone(i.plPct)}" style="width:${barW}%"></b></span></div></td>
        <td><span class="msx-hide">${has ? rs(i.breakeven) : '—'}</span><div class="sub">${has ? (i.beMove <= 0 ? '<span class="msx-txt up">above ✓</span>' : `needs ${pct(i.beMove)}`) : ''}</div></td>
        <td><div class="msx-w"><span class="bar" aria-hidden="true"><b style="width:${Math.min(100, i.weight || 0)}%;background:${i.color}"></b></span>${Number.isFinite(i.weight) ? i.weight.toFixed(1) + '%' : '—'}</div></td>
      </tr>`;
    }).join('');
    const tDay = items.reduce((a, i) => a + (Number.isFinite(i.dayRs) ? i.dayRs : 0), 0);
    const foot = `<tr>
      <th scope="row">Total</th><td></td><td></td><td></td>
      <td><span class="msx-txt ${tone(snap.dayPct)}">${pct(snap.dayPct)}</span><div class="sub msx-hide">${signRs(tDay)}</div></td>
      <td class="msx-hide">${rs(snap.totalCost, 0)}</td>
      <td class="msx-hide">${rs(snap.totalValue, 0)}</td>
      <td class="msx-hide"><span class="msx-txt ${tone(snap.totalPl)}">${signRs(snap.totalPl)}</span></td>
      <td><span class="msx-pill ${tone(snap.totalPlPct)}">${pct(snap.totalPlPct)}</span></td>
      <td></td><td>100%</td></tr>`;
    return { html: `<div class="msx-htable-wrap" tabindex="0" role="region" aria-label="Holdings table, scrolls horizontally"><table class="msx-htable"><caption class="msx-sr">Your holdings from the last portfolio snapshot</caption><thead><tr>${head}</tr></thead><tbody>${rows}</tbody><tfoot>${foot}</tfoot></table></div>`, items };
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
      <svg viewBox="0 0 ${W} ${H}" class="msx-spark" preserveAspectRatio="none" role="img"
        aria-label="Portfolio value from ${esc(first.d)} to ${esc(last.d)}: ${pct(ch)} change over ${hist.length} recorded days">
        <title>Portfolio value vs investment</title>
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

  /* ---------- Sectors ---------- */
  const SECTORS_KEY = 'msx_sectors'; // user overrides { SCRIP: 'Sector' }
  const SECTOR_COLORS = {
    'Commercial Banks': '#4338ca', 'Development Banks': '#6366f1', 'Finance': '#7c3aed', 'Microfinance': '#c026d3',
    'Life Insurance': '#db2777', 'Non-Life Insurance': '#e11d48', 'Reinsurance': '#9f1239', 'Hydropower': '#0284c7',
    'Investment': '#0d9488', 'Manufacturing & Processing': '#d97706', 'Hotels & Tourism': '#a16207', 'Trading': '#65a30d',
    'Mutual Fund': '#059669', 'Others': '#475569', 'Unassigned': '#cbd5e1',
  };
  const SECTOR_LIST = Object.keys(SECTOR_COLORS).filter(s => s !== 'Unassigned');
  // Built-in map for common NEPSE symbols. Anything missing can be set from the dashboard.
  const SECTOR_MAP = (() => {
    const m = {};
    const add = (sector, list) => list.split(/\s+/).forEach(s => { if (s) m[s] = sector; });
    add('Commercial Banks', 'ADBL CZBIL EBL GBIME HBL KBL LSL MBL NABIL NBL NICA NIMB NMB PCBL PRVU SANIMA SBI SBL SCB');
    add('Development Banks', 'CORBL EDBL GBBL GRDBL JBBL KSBBL LBBL MDB MLBL MNBBL SADBL SAPDBL SHINE SINDU');
    add('Finance', 'BFC CFCL GFCL GMFIL GUFL ICFC JFL MFIL MPFL NFS PFL PROFL RLFL SFCL SIFC');
    add('Microfinance', 'CBBL DDBL FOWAD GBLBS JSLBB KMCDB LLBS MLBBL NUBL SKBBL SMATA SWBBL NICLBSL');
    add('Life Insurance', 'ALICL CLI HLI ILI LICN NLIC NLICL PMLI RNLI SJLIC SNLI SRLI');
    add('Non-Life Insurance', 'HEI IGI NICL NIL NLG PRIN RBCL SALICO SGIC SICL SPIL');
    add('Reinsurance', 'NRIC HRL');
    add('Hydropower', 'AHPC AKJCL AKPL API BARUN BPCL CHCL CHL DHPL DORDI GHL GLH GVL HDHPC HIMSTAR HPPL HURJA KBSH KKHC KPCL LEC MEL MEN MHNL MKJC NGPL NHDL NHPC NYADI PMHPL RADHI RHPL RURU SAHAS SHEL SHPC SJCL SPC SPDL SSHL SYPNL UMHL UMRH UNHPL UPCL UPPER USHEC USHL');
    add('Investment', 'CIT ENL HATHY HIDCL NIFRA NRN');
    add('Manufacturing & Processing', 'BNL BNT GCIL HDL NLO SARBTM SHIVM SONA UNL');
    add('Hotels & Tourism', 'CGH CITY KDL OHL SHL TRH');
    add('Trading', 'BBC STC');
    add('Others', 'MKCL NRM NTC NWCL');
    return m;
  })();
  const sectorOf = (scrip, overrides) => (overrides && overrides[scrip]) || SECTOR_MAP[scrip] || 'Unassigned';
  let donutMode = localStorage.getItem('msx_donut') || 'cost';
  let secEditOpen = false;

  function sectorSection(snap, overrides) {
    const rows = {};
    snap.items.forEach(i => {
      const cost = Number.isFinite(i.cost) ? i.cost : i.wacc * i.qty;
      const sec = sectorOf(i.scrip, overrides);
      const r = rows[sec] || (rows[sec] = { sector: sec, cost: 0, value: 0, n: 0, scrips: [] });
      r.cost += Number.isFinite(cost) ? cost : 0;
      r.value += Number.isFinite(i.value) ? i.value : 0;
      r.n++; r.scrips.push(i.scrip);
    });
    const key = donutMode === 'value' ? 'value' : 'cost';
    const list = Object.values(rows).filter(r => r[key] > 0).sort((a, b) => b[key] - a[key]);
    const total = list.reduce((a, r) => a + r[key], 0);
    if (!total) return '';
    list.forEach(r => { r.share = (r[key] / total) * 100; r.plPct = r.cost > 0 ? ((r.value - r.cost) / r.cost) * 100 : NaN; });

    // donut: one circle per sector, drawn with stroke-dasharray
    const R = 70, C = 2 * Math.PI * R, GAP = list.length > 1 ? 2 : 0;
    let off = 0;
    const segs = list.map((r, i) => {
      const len = Math.max(0, (r.share / 100) * C - GAP);
      const s = `<circle class="seg" data-i="${i}" r="${R}" cx="90" cy="90" fill="none" stroke="${SECTOR_COLORS[r.sector]}" stroke-width="26"
        stroke-dasharray="${len.toFixed(2)} ${(C - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"><title>${esc(r.sector)}: ${r.share.toFixed(1)}%</title></circle>`;
      off += (r.share / 100) * C;
      return s;
    }).join('');
    const label = key === 'cost' ? 'Investment' : 'Current value';
    const summary = list.map(r => `${r.sector} ${r.share.toFixed(1)}%`).join(', ');
    const unassigned = snap.items.filter(i => sectorOf(i.scrip, overrides) === 'Unassigned');
    const top = list[0];

    const legend = list.map((r, i) => `<tr data-i="${i}">
        <th scope="row"><i aria-hidden="true" style="background:${SECTOR_COLORS[r.sector]}"></i>${esc(r.sector)}
          <div class="sub">${r.scrips.map(esc).join(', ')}</div></th>
        <td><b>${r.share.toFixed(1)}%</b></td>
        <td class="msx-hide">Rs ${rs(r[key], 0)}</td>
        <td><span class="msx-pill ${tone(r.plPct)}">${pct(r.plPct)}</span></td>
      </tr>`).join('');

    const editor = `<details class="msx-secedit"${unassigned.length || secEditOpen ? ' open' : ''}>
        <summary>${unassigned.length ? `${svg('alert')} ${unassigned.length} holding(s) need a sector, set it here` : 'Edit sectors'}</summary>
        <div class="grid">${snap.items.map(i => {
          const cur = sectorOf(i.scrip, overrides);
          return `<label><span>${esc(i.scrip)}</span><select data-scrip="${esc(i.scrip)}">
            ${cur === 'Unassigned' ? '<option value="" selected>Choose…</option>' : ''}
            ${SECTOR_LIST.map(s => `<option${s === cur ? ' selected' : ''}>${esc(s)}</option>`).join('')}
          </select></label>`;
        }).join('')}</div>
        <p class="sub">Sectors come from a built-in list of NEPSE symbols. Your changes are saved in this browser.</p>
      </details>`;

    return `<div class="msx-sec">
      <div class="msx-sechead">
        <h3 class="msx-h">Sector allocation</h3>
        <div class="msx-seg" role="group" aria-label="Measure sector share by">
          <button type="button" data-donut="cost" aria-pressed="${key === 'cost'}">By investment</button>
          <button type="button" data-donut="value" aria-pressed="${key === 'value'}">By current value</button>
        </div>
      </div>
      <div class="msx-donutwrap">
        <figure class="msx-donut">
          <svg viewBox="0 0 180 180" role="img" aria-label="Sector allocation by ${label.toLowerCase()}: ${esc(summary)}">
            <circle r="${R}" cx="90" cy="90" fill="none" stroke="#f1f5f9" stroke-width="26"/>
            <g transform="rotate(-90 90 90)">${segs}</g>
          </svg>
          <figcaption class="center" aria-hidden="true">
            <span class="l">${label}</span>
            <b class="msx-hide">Rs ${rs(total, 0)}</b>
            <span class="s">${list.length} sector${list.length > 1 ? 's' : ''}</span>
          </figcaption>
        </figure>
        <div class="msx-sectable">
          <table class="msx-legtable">
            <caption class="msx-sr">Sector allocation by ${label.toLowerCase()}</caption>
            <thead><tr><th scope="col">Sector</th><th scope="col">Share</th><th scope="col">${label}</th><th scope="col">P/L %</th></tr></thead>
            <tbody>${legend}</tbody>
          </table>
          ${top && top.share > 40 && top.sector !== 'Unassigned' ? alertHtml({ sev: 'risk', html: `<b>${esc(top.sector)}</b> is ${top.share.toFixed(1)}% of your ${label.toLowerCase()}. Consider spreading across more sectors.` }) : ''}
        </div>
      </div>
      ${editor}
    </div>`;
  }

  let pendingFocus = null;
  // A snapshot is stale if a trading session has run (or finished) since it was taken.
  function isStale(at) {
    const npt = t => new Date(new Date(t).toLocaleString('en-US', { timeZone: 'Asia/Kathmandu' }));
    const s = npt(at), n = npt(Date.now());
    const sm = s.getHours() * 60 + s.getMinutes(), nm = n.getHours() * 60 + n.getMinutes();
    if (s.toDateString() !== n.toDateString()) {
      for (let d = new Date(s); d <= n; d.setDate(d.getDate() + 1)) {
        const day = d.getDay(), first = d.toDateString() === s.toDateString(), last = d.toDateString() === n.toDateString();
        if (day > 4) continue; // Fri/Sat closed
        if (first && sm >= 900) continue; // snapshot after close that day
        if (last && nm < 660) continue; // today's session not started
        return true;
      }
      return false;
    }
    return n.getDay() <= 4 && sm < 900 && nm >= 660 && nm - sm > 15;
  }

  async function renderDashboard() {
    const main = document.querySelector('main#main') || document.querySelector('main');
    if (!main) return;
    const notices = readNotices();
    const snap = await store.get(SNAP);
    const hist = await store.get(HIST);
    const data = await store.get();
    const overrides = (await store.get(SECTORS_KEY)) || {};
    const ms = marketStatus();
    const sig = [notices.length, snap?.at, hist?.length, data?.syncedAt, dashFilter, dashSort.k, dashSort.d, ms.open, ms.time, donutMode, JSON.stringify(overrides)].join('|');
    const existing = main.querySelector('.msx-dash');
    if (existing && existing.dataset.sig === sig) return;

    rendering = true;
    injectStyles();
    existing?.remove();

    const stale = snap ? isStale(snap.at) : false;
    const asof = snap ? `<div class="msx-asof">Prices as of <b>${esc(fmtTime(snap.at))}</b> (NPT)
        ${stale ? `<span class="msx-stale">Out of date</span> <a href="#/portfolio">Update from Portfolio →</a>` : '<span class="msx-fresh">Up to date</span>'}</div>` : '';
    const kpis = snap ? `
      <div class="msx-kpis">
        <div class="msx-kpi"><div class="l">Current value</div><div class="v msx-hide">Rs ${rs(snap.totalValue, 0)}</div><div class="s">${snap.items.length} holdings</div></div>
        <div class="msx-kpi"><div class="l">Investment</div><div class="v msx-hide">Rs ${rs(snap.totalCost, 0)}</div><div class="s">${snap.withCost < snap.items.length ? `${snap.items.length - snap.withCost} holding(s) missing WACC` : 'all holdings have WACC'}</div></div>
        <div class="msx-kpi ${tone(snap.totalPl)}"><div class="l">Unrealised P/L</div><div class="v msx-hide">${signRs(snap.totalPl)}</div><div class="s">${pct(snap.totalPlPct)} on cost</div></div>
        <div class="msx-kpi ${tone(snap.dayRs)}"><div class="l">Day change</div><div class="v msx-hide">${signRs(snap.dayRs)}</div><div class="s">${pct(snap.dayPct)} vs last close</div></div>
      </div>` : `<div class="msx-empty" style="margin:16px 20px">No portfolio snapshot yet. Open <a href="#/portfolio">My Portfolio</a> once and your summary will appear here.</div>`;

    const ht = snap ? holdingsTable(snap) : null;

    const alerts = [];
    if (snap) {
      const top = snap.items.slice().sort((a, b) => b.weight - a.weight)[0];
      if (top && top.weight > 30) alerts.push({ sev: 'risk', html: `<b>${esc(top.scrip)}</b> is ${top.weight.toFixed(1)}% of your portfolio. Consider diversifying.` });
      const deep = snap.items.filter(i => i.plPct <= -30).map(i => esc(i.scrip));
      if (deep.length) alerts.push({ sev: 'risk', html: `Down more than 30%: <b>${deep.join(', ')}</b>. Check that bonus/right shares are reflected in WACC.` });
    }
    if (!data?.syncedAt) alerts.push({ sev: 'info', html: 'WACC not synced yet. Open My Purchase Source → My WACC once.' });
    else if ((Date.now() - data.syncedAt) / 864e5 > 30) alerts.push({ sev: 'info', html: 'WACC was synced over 30 days ago. Re-sync if you traded since.' });

    const counts = Object.fromEntries(TAGS.map(t => [t.id, notices.filter(n => n.tags.includes(t.id)).length]));
    const shown = dashFilter === 'all' ? notices : notices.filter(n => n.tags.includes(dashFilter));
    const noticeHtml = shown.map((n, ni) => `
      <article class="msx-notice ${n.tags.includes('ipo') ? 'ipo' : ''}">
        <div class="tags">${n.tags.map(id => { const t = TAGS.find(x => x.id === id); return `<span style="background:${t.bg};color:${t.fg}">${t.label}</span>`; }).join('') || '<span style="background:#f1f5f9;color:#334155">General</span>'}
          ${n.tags.includes('ipo') ? '<a class="apply" href="#/asba">Apply via ASBA →</a>' : ''}</div>
        <div class="txt" role="button" tabindex="0" aria-expanded="false" data-n="${ni}" title="Click to expand">${esc(n.text)}</div>
        <div class="from">${esc(n.sender)}</div>
      </article>`).join('') || '<div class="msx-empty">No notices in this category.</div>';

    const actions = [
      ['filePlus', 'Apply IPO / FPO', '#/asba'], ['briefcase', 'My Portfolio', '#/portfolio'], ['calc', 'Sync WACC', '#/purchase'],
      ['chart', 'My Shares', '#/shares'], ['swap', 'Transactions', '#/transaction'], ['receipt', 'EDIS', '#/edis'],
    ].map(([ic, l, h]) => `<a class="msx-act" href="${h}"><span class="ic">${svg(ic)}</span>${l}</a>`).join('');

    const dash = document.createElement('div');
    dash.className = 'msx-dash';
    dash.dataset.sig = sig;
    dash.innerHTML = `
      <section class="msx-panel" aria-label="Portfolio overview">
        <div class="msx-head">
          <h2 class="msx-title">${logo('grid')} Namaste! <small>${esc(ms.time)} (NPT)</small></h2>
          <div class="msx-head-r">
            <span class="msx-badge ${ms.open ? 'open' : 'off'}" title="Regular NEPSE hours Sun–Thu 11:00–15:00. Public holidays are not detected.">${dot()} Market ${ms.open ? 'open' : 'closed'} · ${esc(ms.note)}</span>
            ${privacyBtn()}
            <a class="msx-btn primary" href="#/portfolio">Update from Portfolio ${svg('arrow')}</a>
          </div>
        </div>
        ${asof}
        ${kpis}
        ${alerts.length ? `<div class="msx-alerts">${alerts.map(alertHtml).join('')}</div>` : ''}
        ${snap ? `<div class="msx-sec"><h3 class="msx-h">Holdings <span class="msx-muted" style="text-transform:none;letter-spacing:0;font-weight:500">· select a column header to sort</span></h3>${ht.html}</div>
        ${sectorSection(snap, overrides)}
        <div class="msx-sec msx-row2">
          <div><h3 class="msx-h">Portfolio value history</h3>${sparkline(hist)}</div>
          <div><h3 class="msx-h">Key stats</h3>${keyStats(snap, ht.items)}</div>
        </div>` : ''}
        <nav class="msx-sec" aria-label="Quick actions"><h3 class="msx-h">Quick actions</h3><div class="msx-acts">${actions}</div></nav>
        <div class="msx-foot"><span>Trading hours Sun–Thu 11:00–15:00 NPT (holidays not included)</span><span class="msx-foot-r">MeroShare Insights · data stays in your browser ${supportLink()}</span></div>
      </section>
      <section class="msx-panel" aria-label="Notice board">
        <div class="msx-head light"><h2 class="msx-title">${logo('megaphone', true)} Notice board <small>${notices.length} notices</small></h2>
          <div class="msx-chips" role="group" aria-label="Filter notices">
            <button type="button" data-f="all" aria-pressed="${dashFilter === 'all'}">All ${notices.length}</button>
            ${TAGS.map(t => `<button type="button" data-f="${t.id}" aria-pressed="${dashFilter === t.id}">${t.label} ${counts[t.id]}</button>`).join('')}
          </div>
        </div>
        <div class="msx-notices" aria-live="polite">${noticeHtml}</div>
      </section>`;

    dash.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { dashFilter = b.dataset.f; pendingFocus = `[data-f="${b.dataset.f}"]`; renderDashboard(); });
    dash.querySelectorAll('[data-sort]').forEach(b => b.onclick = () => {
      const key = b.dataset.sort;
      dashSort = dashSort.k === key ? { k: key, d: -dashSort.d } : { k: key, d: key === 'scrip' ? 1 : -1 };
      pendingFocus = `[data-sort="${key}"]`;
      renderDashboard();
    });
    dash.querySelectorAll('.msx-notice .txt').forEach(t => {
      const toggle = () => t.setAttribute('aria-expanded', t.getAttribute('aria-expanded') !== 'true');
      t.onclick = toggle;
      t.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
    });
    dash.querySelector('[data-act="privacy"]').onclick = togglePrivacy;
    dash.querySelectorAll('[data-donut]').forEach(b => b.onclick = () => {
      donutMode = b.dataset.donut; localStorage.setItem('msx_donut', donutMode);
      pendingFocus = `[data-donut="${donutMode}"]`; renderDashboard();
    });
    const sed = dash.querySelector('.msx-secedit');
    if (sed) sed.ontoggle = () => { secEditOpen = sed.open; };
    dash.querySelectorAll('.msx-secedit select').forEach(sel => sel.onchange = async () => {
      const o = (await store.get(SECTORS_KEY)) || {};
      if (sel.value) o[sel.dataset.scrip] = sel.value; else delete o[sel.dataset.scrip];
      pendingFocus = `select[data-scrip="${sel.dataset.scrip}"]`;
      await store.set(o, SECTORS_KEY);
      renderDashboard();
    });
    // link legend rows and donut segments on hover/focus
    const donut = dash.querySelector('.msx-donut');
    dash.querySelectorAll('.msx-legtable tbody tr').forEach(tr => {
      const on = v => () => { donut?.classList.toggle('hl', v); donut?.querySelector(`.seg[data-i="${tr.dataset.i}"]`)?.classList.toggle('on', v); tr.classList.toggle('on', v); };
      tr.onmouseenter = on(true); tr.onmouseleave = on(false);
    });
    dash.querySelectorAll('.msx-donut .seg').forEach(seg => {
      const tr = dash.querySelector(`.msx-legtable tbody tr[data-i="${seg.dataset.i}"]`);
      seg.onmouseenter = () => { donut.classList.add('hl'); seg.classList.add('on'); tr?.classList.add('on'); };
      seg.onmouseleave = () => { donut.classList.remove('hl'); seg.classList.remove('on'); tr?.classList.remove('on'); };
    });

    const host = main.querySelector('.container-fluid') || main;
    host.insertBefore(dash, host.firstChild);
    if (pendingFocus) { dash.querySelector(pendingFocus)?.focus(); pendingFocus = null; }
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
