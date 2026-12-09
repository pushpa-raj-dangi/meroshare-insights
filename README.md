# MeroShare Insights (Chrome extension)

Adds to the MeroShare **My Portfolio** page:

- Extra columns: **WACC, Investment, Break-even, P/L (Rs), P/L %, Day %, Weight**
- An insights panel: total investment, current value, unrealised P/L, today's change,
  winners/losers, allocation bar, top gainers/losers, and risk alerts
- A "Hide amounts" privacy toggle

All data stays in your browser (`chrome.storage.local`). Nothing is sent anywhere.

## Install
1. Open `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked** and select this folder (`C:\Users\Asus\meroshare-insights`)

## Use
1. Log in to MeroShare.
2. Go to **My Purchase Source → My WACC** once. A toast confirms the WACC was saved.
3. Go to **My Portfolio**. The panel and columns appear.
4. Re-open My WACC whenever you buy or sell, to refresh the saved WACC.

Break-even = WACC + ~0.4% selling commission/fees. P/L excludes capital gains tax.
