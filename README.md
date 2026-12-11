<div align="center">

# 📈 MeroShare Insights

[![Support on Patreon](https://img.shields.io/badge/Support%20on-Patreon-F96854?style=for-the-badge&logo=patreon&logoColor=white)](https://www.patreon.com/cw/CodeWithPushpa25)
![Chrome extension](https://img.shields.io/badge/Chrome-Extension%20MV3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)
![Privacy](https://img.shields.io/badge/Data-Stays%20in%20your%20browser-16a34a?style=for-the-badge)

</div>

A Chrome extension that turns the MeroShare **My Portfolio** page into a proper portfolio tracker.
It adds your **WACC, investment, profit/loss %, day change and allocation** right next to the
numbers MeroShare already shows.

> All data stays in your browser (`chrome.storage.local`). Nothing is sent to any server.
> Screenshots below use sample data, not a real account.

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

**Compact headers:** MeroShare's long column names are shortened so the wider table fits on screen.
Hover any header with a dotted underline to see its full name. The new columns also show a short
explanation on hover.

| Original header | Short |
|---|---|
| Current Balance | Qty |
| Last Closing Price | LCP |
| Value As Of Last Closing Price | Value @ LCP |
| Last Transaction Price(LTP) | LTP |
| Value As Of LTP | Value @ LTP |

![Extra columns in the portfolio table](docs/screenshots/portfolio-columns.jpg)

### Redesigned Dashboard
The MeroShare dashboard normally shows only a broadcast-message carousel. The extension turns it into a home screen:

- **Greeting with Nepal time** and a live **Market open / closed** status (NEPSE trades Sun–Thu,
  11:00–15:00 NPT; public holidays are not detected).
- **Portfolio snapshot:** current value, investment, unrealised P/L and day change, from your
  last My Portfolio visit.
- **Holdings table.** Click any column to sort it (by default it is sorted by weight):

  | Column | Shows |
  |---|---|
  | Scrip | Symbol with its allocation colour |
  | Qty / WACC / LTP | Shares held, average cost, last traded price |
  | Day | Today's change in % **and** in Rs |
  | Investment / Value | Cost (WACC × qty) and market value |
  | P/L (Rs) / P/L % | Unrealised profit/loss in rupees and percent, with a relative bar |
  | Break-even | Sell price that recovers cost + fees, and how far LTP must rise ("above ✓" if already there) |
  | Weight | Share of portfolio value |

  A totals row sums up investment, value, P/L and the day change.
- **Sector allocation donut:** how your money is spread across NEPSE sectors (Commercial
  Banks, Hydropower, Life Insurance, Finance, and so on).
  - Switch between **By investment** (what you paid) and **By current value**.
  - The table beside the donut lists each sector's **share %, rupee amount, P/L %** and stocks.
    Hovering a row highlights its slice, and hovering a slice highlights its row.
  - A **Risk** alert appears when one sector is more than 40%.
  - **Edit sectors:** MeroShare has no sector data, so a built-in list covers common NEPSE
    symbols. If a holding isn't on the list, it shows as *Unassigned*, and the editor opens
    for you to choose its sector. You can also override any stock. Your choices are saved
    in this browser.

  ![Sector allocation donut](docs/screenshots/sector-donut.png)
- **Key stats:** gross profit and gross loss (with stock counts), best and worst performer,
  biggest move today, average return per stock, top-3 concentration, and the % rise the
  whole portfolio needs to break even.
- **Portfolio value history:** a chart of your value against your investment. One point is
  saved per day when you open My Portfolio, so the chart grows over time.
- **Alerts:** concentration risk, big losers, a stale snapshot or an out-of-date WACC sync.
- **Quick actions:** Apply IPO, My Portfolio, Sync WACC, My Shares, Transactions, EDIS.

![Dashboard: summary and holdings table](docs/screenshots/dashboard.jpg)

![Dashboard: value history and key stats](docs/screenshots/dashboard-stats.jpg)
<sub>The history chart in this screenshot uses sample data.</sub>

### Notice board
All broadcast messages appear at once in a card grid instead of a one-at-a-time slider. They are
**auto-tagged** as IPO / Issue, AGM, Dividend / Bonus, Book closure or Lock-in, and you can
**filter** by tag. IPO notices get an **Apply via ASBA →** shortcut. Click a notice to expand it.

![Notice board](docs/screenshots/notice-board.jpg)

### Privacy toggle
Click **👁 Hide amounts** to blur **every** rupee amount and quantity, on both pages. That includes
MeroShare's own Qty and Value columns and the Total row, plus WACC and break-even prices,
which would reveal your cost. Only percentages and public market prices (LCP/LTP) stay visible.
The setting is remembered, and the button shows whether it is on.

### Accessibility
- All text meets **WCAG AA contrast** (4.5:1 or better).
- Everything works from the **keyboard**:
  - Sort buttons in the dashboard table, with `aria-sort`.
  - Notice filter chips, with `aria-pressed`.
  - Expandable notices: press Enter or Space.
  - Header tooltips: these also appear on focus.
- Focus is kept after sorting or filtering, and a visible focus ring is always shown.
- Decorative icons and bars are hidden from screen readers. The value chart has a text summary.
- Risk alerts (red) are separate from upkeep notes (amber), and they sit directly under the
  summary cards.
- The dashboard shows **"Prices as of …"** with an *Up to date* / *Out of date* tag, based on
  whether a trading session has run since the snapshot.
- Respects `prefers-reduced-motion`.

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

### Step 3: Use the dashboard
After you have opened My Portfolio once, the **Dashboard** shows your snapshot, holdings,
value history, alerts and the tagged notice board.

### Step 4: Keep it fresh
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
  MeroShare (an Angular SPA) changes the page. It also saves a portfolio snapshot and a daily value
  point for the dashboard.
- On **Dashboard** it reads that snapshot from storage and the broadcast messages from the page.
  It then builds the summary and the notice board, and hides the original carousel.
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

---

## ♥ Support this project

<table>
<tr>
<td width="62%" valign="top">

MeroShare Insights is **free**, and it keeps your portfolio data in your browser.

If it helps you track your investments, consider supporting its development on Patreon.
Your support funds:

- 🔄 Keeping up with MeroShare changes, so the extension doesn't break
- 🧭 Keeping the NEPSE sector list up to date
- ✨ New features and improvements

<p>
  <a href="https://www.patreon.com/cw/CodeWithPushpa25">
    <img src="https://img.shields.io/badge/Become%20a%20Patron-%E2%99%A5-F96854?style=for-the-badge&logo=patreon&logoColor=white" alt="Become a Patron on Patreon" height="42">
  </a>
</p>

You can also find **Support** in the extension popup and **♥ Support this project** at the bottom of the
Portfolio and Dashboard panels.

</td>
<td width="38%" align="center" valign="top">
  <img src="docs/screenshots/popup.png" alt="Extension popup with WACC status, quick buttons and the Support card" width="260">
</td>
</tr>
</table>
