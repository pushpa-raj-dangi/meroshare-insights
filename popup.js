const KEY = 'msx_wacc';
const status = document.getElementById('status');

function render() {
  chrome.storage.local.get(KEY, d => {
    const data = d[KEY];
    const n = data ? Object.keys(data.scrips || {}).length : 0;
    if (n) {
      status.className = 'st';
      status.textContent = `WACC saved for ${n} scrips · ${new Date(data.syncedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
    } else {
      status.className = 'st warn';
      status.textContent = 'No WACC saved yet. Open My WACC once.';
    }
  });
}

const open = hash => chrome.tabs.create({ url: 'https://meroshare.cdsc.com.np/' + hash });
document.getElementById('wacc').onclick = () => open('#/purchase');
document.getElementById('port').onclick = () => open('#/portfolio');
document.getElementById('dash').onclick = () => open('#/dashboard');
// Popup links don't open on their own reliably; open the support page in a new tab explicitly.
document.getElementById('support').onclick = e => {
  e.preventDefault();
  chrome.tabs.create({ url: e.currentTarget.href });
};
document.getElementById('clear').onclick = () => chrome.storage.local.remove([KEY, 'msx_snap', 'msx_hist', 'msx_sectors'], render);
render();
