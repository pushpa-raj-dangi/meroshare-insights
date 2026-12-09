# 📈 MeroShare Insights

A Chrome extension that turns the MeroShare **My Portfolio** page into a proper portfolio tracker.
It adds your **WACC, investment, profit/loss %, day change and allocation** right next to the
numbers MeroShare already shows.

> All data stays in your browser (`chrome.storage.local`). Nothing is sent to any server.
> Screenshots below are blurred to hide personal data.

---

## ✨ Features

### Portfolio Insights panel
A summary card above your portfolio table:

| Card | What it shows |
|---|---|
| **Total investment** | Sum of WACC × quantity for your holdings |
| **Current value (LTP)** | Market value at last traded price, plus your largest holding |
| **Unrealised P/L** | Profit/loss in Rs and % on cost (green/red) |
| **Today's change** | Change vs last closing price in Rs and % |
| **Winners / Losers** | How many holdings are above / below cost |

It also has an **allocation bar** (weight of each stock), **top 3 gainers and losers**, and
**risk alerts**:
- one stock above 30% of the portfolio
- a stock down more than 30% (it may need a bonus/right share WACC check)
- holdings with no saved WACC

![Portfolio Insights panel](docs/screenshots/insights-panel.jpg)

### Extra columns in the portfolio table

| Column | Meaning |
|---|---|
| **WACC** | Your weighted average cost per share (⚠️ if WACC quantity ≠ current balance) |
| **Investment** | WACC × current balance |
| **Break-even** | Price you must sell at to cover WACC + ~0.4% selling fees |
| **P/L (Rs)** | Value at LTP − investment |
| **P/L %** | Return on cost, as a coloured badge |
| **Day %** | LTP vs last closing price |
| **Weight** | Share of total portfolio value, with a mini bar |

The **Total** row gets portfolio-wide totals as well.

![Extra columns in the portfolio table](docs/screenshots/portfolio-columns.jpg)

### Privacy toggle
Click **👁 Hide amounts** in the panel to blur rupee amounts (useful when screen-sharing).
The setting is remembered.

---

## 🚀 Installation

1. Download this repo (**Code → Download ZIP**) and unzip it, or `git clone` it.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top-right switch).
4. Click **Load unpacked** and select the `meroshare-insights` folder.
5. Pin the extension from the 🧩 menu if you want quick access to its popup.

## 📖 How to use

### Step 1: Sync your WACC (once, and after every buy/sell)
1. Log in to [MeroShare](https://meroshare.cdsc.com.np).
2. Go to **My Purchase Source → My WACC**.
3. A toast confirms the WACC was saved:

![WACC sync toast](docs/screenshots/wacc-sync.jpg)

### Step 2: Open your portfolio
Go to **My Portfolio**. The insights panel and the extra columns appear automatically.

### Step 3: Keep it fresh
- WACC changes when you buy, sell, or receive bonus/right shares. Re-open **My WACC**
  to update it, or click **Sync WACC** in the panel.
- The popup (click the extension icon) shows when WACC was last synced. It has shortcuts to
  My WACC / My Portfolio and a button to clear the saved data.

---

## ⚙️ How it works

- `content.js` runs only on `https://meroshare.cdsc.com.np/*`.
- On the **My WACC** tab it reads the WACC table and saves it with `chrome.storage.local`.
- On **My Portfolio** it reads the holdings table and joins it with the saved WACC by scrip
  symbol. It then adds the columns and the panel. A `MutationObserver` re-renders when
  MeroShare (an Angular SPA) changes the page.
- The extension makes no network requests and uses only the `storage` permission.

## ⚠️ Notes

- P/L does **not** include capital gains tax (5% for holdings over 1 year, 7.5% under 1 year,
  for individuals).
- The break-even price uses an approximate 0.4% selling cost. Actual broker commission
  depends on trade size.
- If MeroShare shows a WACC that wasn't adjusted for bonus/right shares, P/L for that scrip
  will be wrong. Fix the WACC in MeroShare first.
- This is a personal tool and not investment advice.

## 📁 Files

```
manifest.json   Extension manifest (MV3)
content.js      WACC sync + portfolio enrichment + styles
popup.html/js   Toolbar popup: sync status, shortcuts, clear data
docs/           README screenshots
```
