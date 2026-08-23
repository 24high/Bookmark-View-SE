# Bookmark View SE

An Electron desktop app that turns browser bookmarks into a modern, card-based news reader — with automatic metadata enrichment, full-text search, and category filters.

## Features

- **Multi-Browser Import** – Automatically detects and imports bookmarks from Chrome, Chromium, Edge, and Firefox. Duplicates are intelligently merged.
- **Metadata Enrichment** – Fetches titles, descriptions, and preview images for each bookmark in the background (7-day cache via SQLite).
- **Full-Text Search** – Search across titles, URLs, descriptions, and domains in real time.
- **Category Filters** – Two-level hierarchical filtering based on bookmark folders.
- **Sorting** – By date, name (A–Z), or domain.
- **Context Menu** – Open in browser, copy URL, hide or delete bookmarks.
- **Dark Mode** – Automatic system theme detection.
- **Responsive Layout** – Adaptive card grid with a featured card for the first bookmark.

## Screenshots

*Placeholder – add screenshots to the `assets/` folder and link them here.*

## Prerequisites

- Node.js ≥ 20
- npm ≥ 10

## Installation

```bash
git clone <repo-url>
cd "Bookmark View SE"
npm install
```

The `postinstall` step generates app icons and rebuilds native modules (`better-sqlite3`) automatically.

## Usage

```bash
npm start
```

## Packaging

```bash
# Create a platform-specific installer
npm run make
```

Supported formats: Squirrel (Windows), DMG (macOS), DEB & RPM (Linux).

## Tech Stack

| Component | Technology |
|---|---|
| Framework | Electron 35 |
| Build Tool | Electron Forge 7 |
| Database | better-sqlite3 (metadata cache) |
| HTML Parsing | cheerio |
| HTTP Client | undici |
| Settings | electron-store |

## Project Structure

```
src/
├── main/
│   ├── main.js            # Electron main process
│   ├── metadata.js         # Metadata fetching & caching
│   ├── preload.js          # Context bridge to renderer
│   ├── licensing/          # Trial and licence check (vendored from LicenseKit)
│   └── bookmarks/
│       ├── chrome.js       # Chromium-based import (Chrome, Edge, Chromium)
│       └── firefox.js      # Firefox import (SQLite)
└── renderer/
    ├── app.js              # Renderer logic
    ├── index.html          # Entry point
    ├── styles.css          # Styling (light/dark, glassmorphism)
    └── components/
        ├── bookmark-card.js   # Bookmark card
        ├── category-bar.js    # Category filter bar
        └── search-bar.js     # Search bar & sorting
```

## Licensing

Bookmark View SE has a **7-day free trial**. It starts on first run — no
registration, no account, no network connection needed. While the trial runs,
the remaining days are shown in the window title. When it ends, the app asks
for a licence key and will not start without one.

- **Buy a licence:** <https://decipher2k.com/Tools/informations/bookmark-view-se/>
- A key is issued to one email address and covers up to three machines.
  Activate with the same address you bought it with — the key alone is not
  enough.
- After activation the app runs offline. It revalidates in the background and
  keeps working for weeks if the licence server cannot be reached, so a
  connection problem never locks you out.

The same operations are available from the command line, on the installed
executable:

```bash
bookmark-news-viewer --activate <KEY> --email <ADDRESS>
bookmark-news-viewer --license-status
bookmark-news-viewer --deactivate          # release this machine's slot
```

From a development checkout, pass them through Electron Forge with a second
`--`: `npm start -- -- --license-status`.

On a machine with no internet access, add `--offline-challenge` to the
activate command and it prints a code instead of contacting the server. Send
that code to <info@bitgrund.de> and paste the response back with
`--offline-activate <RESPONSE>`. The same flow sits behind the "Offline
activation" link in the dialog.

The trial record is signed with an HMAC and kept in two places, so deleting the
config folder or winding the clock back does not grant a second trial. To be
plain about it: this deters casual reuse. It is not copy protection.

The code in `src/main/licensing/` is vendored from LicenseKit — change it there
and re-vendor, not here.

## License

Apache License 2.0 – see [LICENSE.md](LICENSE.md).
