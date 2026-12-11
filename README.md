<div align="center">

<img src="icons/icon128.png" alt="CleanTube Logo" width="112" height="112" />

# CleanTube — Ad Blocker for YouTube™

**A fast, lightweight Manifest V3 browser extension that prunes ad payloads, auto-skips video ads, fast-forwards unskippable segments, and cleans YouTube's UI without triggering anti-adblock walls.**

<p>
  <img src="https://img.shields.io/badge/version-1.1.33-E62117?style=for-the-badge" alt="Version 1.1.33" />
  <img src="https://img.shields.io/badge/Manifest-V3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Browsers-Chrome%20%7C%20Edge%20%7C%20Brave%20%7C%20Opera-24292F?style=for-the-badge" alt="Chromium Browsers" />
</p>

</div>

---

## 💻 Languages & Technologies Used

<p align="left">
  <img src="https://img.shields.io/badge/JavaScript-ES6%2B-F7DF1E?style=flat-square&logo=javascript&logoColor=black" alt="JavaScript" />
  <img src="https://img.shields.io/badge/CSS3-Modern%20UI-1572B6?style=flat-square&logo=css3&logoColor=white" alt="CSS3" />
  <img src="https://img.shields.io/badge/HTML5-Popup%20UI-E34F26?style=flat-square&logo=html5&logoColor=white" alt="HTML5" />
  <img src="https://img.shields.io/badge/JSON-MV3%20%26%20DNR-292929?style=flat-square&logo=json&logoColor=white" alt="JSON" />
  <img src="https://img.shields.io/badge/PowerShell-Icon%20Generator-5391FE?style=flat-square&logo=powershell&logoColor=white" alt="PowerShell" />
</p>

| Language / Format | Files | Code Share | Role in CleanTube |
| :--- | :---: | :---: | :--- |
| **JavaScript** (`.js`) | 4 | ~66.0% | Ad payload pruning (`inject.js`), DOM acceleration & auto-skip (`content.js`), service worker (`background.js`), popup controller (`popup/popup.js`) |
| **CSS3** (`.css`) | 2 | ~18.8% | Banner/promo element hiding (`content.css`) and dark-mode popup styling (`popup/popup.css`) |
| **HTML5** (`.html`) | 1 | ~8.6% | Extension popup dashboard layout (`popup/popup.html`) |
| **PowerShell** (`.ps1`) | 1 | ~6.6% | Build helper script to generate PNG icon sizes (`generate_icons.ps1`) |
| **JSON** (`.json`) | 2 | Config | Extension manifest (`manifest.json`) and `declarativeNetRequest` network rules (`rules.json`) |

---

## 🚀 Key Features

| Feature | Description |
| :--- | :--- |
| **🧬 Player Payload Pruning** | Strips `adPlacements`, `playerAds`, `adSlots`, and `adBreakHeartbeatParams` from `ytInitialPlayerResponse`, `fetch()`, `Response.json()`, and `JSON.parse` before ads are scheduled. |
| **⚡ Instant Auto-Skip** | Detects skip buttons across modern YouTube player layouts and triggers native skip actions within milliseconds. |
| **⏩ Silent 16x Fast-Forward** | Mutes unskippable ad segments and accelerates playback up to `16x`, then cleanly restores your original volume and playback speed. |
| **🛡️ Anti-Adblock Bypass** | Dismisses enforcement dialogs and backdrop overlays and automatically resumes paused video playback. |
| **🚫 Clean UI & Shorts Filtering** | Hides masthead hero ads, promoted search results, companion cards, overlays, and sponsored YouTube Shorts reels. |
| **📊 Live Stats Popup** | Tracks total ads blocked and estimated watch time saved, with per-feature toggles and toolbar badge updates. |

---

## 💡 How It Works

CleanTube uses a multi-layer Manifest V3 pipeline instead of relying solely on aggressive URL blocks that break video playback:

```mermaid
flowchart LR
    A["YouTube Page Load"] --> B["rules.json (DNR)"]
    B -->|"Blocks ad domains"| C["inject.js (MAIN World)"]
    C -->|"Prunes ad keys & calls skipAd()"| D["content.js & content.css"]
    D -->|"Clicks skip, 16x speeds & hides banners"| E["background.js & Popup UI"]
    E -->|"Updates badge & saved time stats"| D
```

1. **Network Filtering ([`rules.json`](rules.json))**: Uses `declarativeNetRequest` to block known ad domains (such as DoubleClick and GoogleSyndication).
2. **MAIN-World Pruning ([`inject.js`](inject.js))**: Runs directly in YouTube's page context (`"world": "MAIN"`) to remove ad metadata from player responses before ads are queued.
3. **DOM Observer & CSS Cleaner ([`content.js`](content.js), [`content.css`](content.css))**: Watches `#movie_player` for active ad states, clicks skip buttons, fast-forwards unskippable segments, clears enforcement popups, and hides sponsored UI slots.
4. **Service Worker & Popup ([`background.js`](background.js), [`popup/`](popup/))**: Synchronizes toggles via `chrome.storage.local`, updates the toolbar badge, and renders live statistics.

---

## 📂 Project Structure

```text
Cleantube/
├── manifest.json         # Manifest V3 configuration & permissions
├── rules.json            # DeclarativeNetRequest network blocking rules
├── background.js         # Service worker for rulesets, stats & badge updates
├── inject.js             # MAIN-world script for ad payload pruning & native skip
├── content.js            # Isolated content script for auto-skip, 16x speed & popup bypass
├── content.css           # Stylesheet hiding banners, promos & Shorts ad cards
├── INSTALL.txt           # Quick local installation checklist
├── generate_icons.ps1    # PowerShell utility for generating icon sizes
├── popup/
│   ├── popup.html        # Dark-mode extension popup UI
│   ├── popup.css         # Popup styling matching YouTube's dark theme
│   └── popup.js          # Settings sync & statistics controller
├── icons/
│   ├── icon.svg          # Vector master logo
│   ├── icon16.png        # 16x16 toolbar icon
│   ├── icon32.png        # 32x32 retina icon
│   ├── icon48.png        # 48x48 extensions page icon
│   └── icon128.png       # 128x128 store & README logo
└── README.md             # Project documentation
```

---

## 🛠️ Installation (Developer Mode)

Compatible with **Google Chrome**, **Microsoft Edge**, **Brave**, **Opera**, and other Chromium-based browsers (see also [`INSTALL.txt`](INSTALL.txt)):

1. **Clone or download** this repository so you have the folder containing `manifest.json`.
2. Open your browser's Extensions page:
   - **Chrome**: `chrome://extensions`
   - **Edge**: `edge://extensions`
   - **Brave**: `brave://extensions`
3. Toggle **Developer mode** **ON**.
4. Click **Load unpacked** and select the `Cleantube` folder containing `manifest.json`.
5. Pin **CleanTube** from the toolbar Extensions menu, open [YouTube](https://www.youtube.com) (or reload an open tab), and enjoy uninterrupted playback.

---

## ⚙️ Popup Controls

Click the **CleanTube** icon in your toolbar at any time to:
- **Master Protection Toggle**: Pause or resume all ad-blocking layers.
- **Auto-Skip Video Ads**: Toggle instant skip-button clicking.
- **Fast-Forward (16x Speed)**: Toggle silent acceleration for unskippable ads.
- **Hide Banners & Promos**: Toggle homepage, search, sidebar, and overlay cleanup.
- **Bypass Adblock Popups**: Toggle automatic dismissal of enforcement modals.
- **Reset Statistics**: Clear your blocked-ads counter and saved watch-time stats.
