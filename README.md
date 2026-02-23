# Chrome Cookie Transfer

A lightweight Chrome extension that exports and imports browser cookies between machines. Migrate to a new computer without losing your login sessions.

## Why?

Chrome encrypts cookies with keys tied to the specific machine (DPAPI / App-Bound Encryption since Chrome 127). This means you **cannot** simply copy the cookie database file to another computer — the new machine cannot decrypt those cookies.

This extension sidesteps the problem entirely by using Chrome's own `chrome.cookies` API, which returns plaintext cookie values. You export on the source machine, carry the JSON file to the target, and import it there.

## Features

- **One-click export** of all cookies across all domains
- **One-click import** with progress bar and error summary
- Handles domain cookies, secure flags, SameSite, HttpOnly, and expiration dates
- Export file includes metadata (timestamp, cookie count, Chrome version)
- Accepts both the extension's own format and plain cookie arrays
- No external dependencies — pure Manifest V3 extension
- Works on any OS that runs Chrome

## Installation

1. Clone or download this repository
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable **Developer mode** (toggle in the top-right corner)
4. Click **Load unpacked** and select the project folder (the one containing `manifest.json`)
5. The extension icon appears in the toolbar

## Usage

### Exporting (source machine)

1. Click the extension icon in the Chrome toolbar
2. Click **Export All Cookies**
3. Save the `chrome_cookies_export.json` file
4. Copy the file to the target machine (USB, network share, cloud, etc.)

### Importing (target machine)

1. Install the extension on the target machine (same steps as above)
2. Click the extension icon
3. Click **Import Cookies from File**
4. Select the JSON file you exported
5. Wait for the progress bar to complete
6. Refresh open tabs — you should now be logged in

## Export file format

The extension exports a JSON file with the following structure:

```json
{
  "_meta": {
    "version": 1,
    "exportedAt": "2026-02-23T12:00:00.000Z",
    "cookieCount": 2700,
    "chromeVersion": "145.0.7632.76"
  },
  "cookies": [
    {
      "domain": ".example.com",
      "name": "session_id",
      "value": "abc123",
      "path": "/",
      "secure": true,
      "httpOnly": true,
      "sameSite": "lax",
      "expirationDate": 1740000000
    }
  ]
}
```

Plain arrays (without the `_meta` wrapper) are also accepted during import.

## Security considerations

- The exported JSON contains **plaintext cookie values**, including session tokens. Treat it like a password file.
- Delete the export file after importing.
- Do not share the file or commit it to version control.
- The extension requires `<all_urls>` host permission so it can read and set cookies for every domain.

## Permissions

| Permission | Reason |
|---|---|
| `cookies` | Read and write cookies for all domains |
| `downloads` | Save the export file to disk |
| `<all_urls>` | Required by the cookies API to access cookies across all domains |

## Limitations

- **Session cookies** (no expiration date) are exported but may behave differently on import since they get a new session lifetime.
- Some sites use additional server-side session validation (IP binding, device fingerprinting) that may invalidate cookies even after a successful import.
- HttpOnly cookies are exported and imported correctly, but the import uses `chrome.cookies.set` which has permission to write HttpOnly cookies.

## Project structure

```
chrome-cookie-transfer/
+-- manifest.json          # Extension manifest (MV3)
+-- icons/
    +-- icon16.png         # Toolbar icon
    +-- icon48.png         # Extensions page icon
    +-- icon128.png        # Chrome Web Store icon
+-- src/
    +-- popup.html         # Extension popup UI
    +-- popup.css          # Styles
    +-- popup.js           # Export/import logic
+-- LICENSE
+-- README.md
```

## License

MIT License — see [LICENSE](LICENSE) for details.
