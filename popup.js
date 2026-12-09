const KEY = 'msx_wacc';
const status = document.getElementById('status');

function render() {
  chrome.storage.local.get(KEY, d => {
    const data = d[KEY];
    const n = data ? Object.keys(data.scrips || {}).length : 0;
    if (n) {
      status.className = 'st';
      status.textContent = `✓ WACC saved for ${n} scrips · ${new Date(data.syncedAt).toLocaleString('en-GB')}`;
    } else {
      status.className = 'st warn';
      status.textContent = 'No WACC saved yet. Open My WACC once.';
    }
  });
}

const open = hash => chrome.tabs.create({ url: 'https://meroshare.cdsc.com.np/' + hash });
document.getElementById('wacc').onclick = () => open('#/purchase');
document.getElementById('port').onclick = () => open('#/portfolio');
document.getElementById('clear').onclick = () => chrome.storage.local.remove([KEY, 'msx_snap', 'msx_hist', 'msx_sectors'], render);
render();
