# Privacy

OnePII is built so that your information stays on your device.

- **No network use of its own.** The extension's code makes no requests to any server. Its own pages are blocked from connecting out (`connect-src 'none'`), and a test fails the build if the source uses `fetch`, `XMLHttpRequest`, WebSockets or similar. There are no analytics, no accounts, and no remote code.
- **What it reads.** On the AI chat sites listed in the manifest, it reads text you paste (and the box you ask it to clean) so it can hide personal data. On other pages it runs only when you choose **Hide personal data in selection** from the right-click menu, and then only on the text you selected. Files are read only when you drop or choose them on the Clean page.
- **What it stores, and where.**
  - Settings, your list of "my own words", and your opt-out progress: `chrome.storage.local`, on this device only.
  - The placeholder map (for example `[EMAIL_1]` to the real address, used to restore AI answers): `chrome.storage.session`, in memory, cleared when the browser closes.
  - Nothing is put in `chrome.storage.sync`, so nothing is copied to your Google account.
- **Deleting it.** **Settings → Data on this device** clears the placeholder memory or deletes everything the extension stored. Removing the extension removes its data.
- **Remove my data (the agent).** This is the one feature that sends anything to a website, and it sends it only to the broker sites in the registry, through one dedicated browser tab:
  - **Searching** sends your first and last name to each site, the same as typing it into the site's search box.
  - **An opt-out request** sends only the fields shown in the preview you approved (today: the listing id and your opt-out email), only after you approve that exact preview, and once. The agent does not send your city, age, relatives or anything else.
  - The tab cannot load a page from a host outside the registry, and the agent never creates accounts, pays, uploads ID or solves a CAPTCHA.
  - **Stored on this device:** your details, the tracker (site, listing id, match score, status), a short text snapshot of each of your own listings and of each confirmation page, and a log of notable events. Details of listings that turned out not to be you are not kept (a doubtful one is kept only until you answer "is this you?").
  - Brokers see what any visitor would: your IP address, your browser, and whatever they put in cookies.
- **Sites you handle yourself.** It opens each broker's own opt-out page in a new tab and records only the status you choose. It does not send your details to those sites; you type them there yourself.
- **Permissions.** `storage` (settings and progress), `contextMenus` (the right-click action), `activeTab` and `scripting` (run that action on the page you are on), `alarms` (the daily re-check reminder), `declarativeNetRequest` (keeps the agent's tab on registry sites), `webRequest` (observe only: the status of a submission and where a redirect was heading). Broker sites are optional https host permissions, requested when you run the agent. The paste guard runs only on the AI sites listed in `public/manifest.json`.

What the extension cannot do: stop a web page from reading what you type, or stop an AI service from receiving anything you do send it. Treat it as a safety net for accidents.
