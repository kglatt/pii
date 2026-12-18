# Privacy

PII Scrub is built so that your information stays on your device.

- **No network use.** The extension makes no requests to any server. Its own pages are blocked from connecting out (`connect-src 'none'`), and a test fails the build if the source uses `fetch`, `XMLHttpRequest`, WebSockets or similar. There are no analytics, no accounts, and no remote code.
- **What it reads.** On the AI chat sites listed in the manifest, it reads text you paste (and the box you ask it to clean) so it can hide personal data. On other pages it runs only when you choose **Hide personal data in selection** from the right-click menu, and then only on the text you selected. Files are read only when you drop or choose them on the tool page.
- **What it stores, and where.**
  - Settings, your list of "my own words", and your opt-out progress: `chrome.storage.local`, on this device only.
  - The placeholder map (for example `[EMAIL_1]` to the real address, used to restore AI answers): `chrome.storage.session`, in memory, cleared when the browser closes.
  - Nothing is put in `chrome.storage.sync`, so nothing is copied to your Google account.
- **Deleting it.** **Settings → Data on this device** clears the placeholder memory or deletes everything the extension stored. Removing the extension removes its data.
- **Opt-out tracker.** It opens each broker's own opt-out page in a new tab and records only the status you choose. It does not send your details to those sites; you type them there yourself.
- **Permissions.** `storage` (settings and progress), `contextMenus` (the right-click action), `activeTab` and `scripting` (run that action on the page you are on), `alarms` (the daily re-check reminder). The paste guard runs only on the AI sites listed in `public/manifest.json`.

What the extension cannot do: stop a web page from reading what you type, or stop an AI service from receiving anything you do send it. Treat it as a safety net for accidents.
