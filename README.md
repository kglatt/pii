# PII Scrub

A Chrome extension that keeps personal data out of AI tools. Three tools in one, all running on your device:

1. **Paste guard.** When you paste into ChatGPT, Claude, Gemini, Perplexity, Copilot, DeepSeek or Grok, emails, phone numbers, card and ID numbers, addresses, birth dates, API keys and words you list are swapped for placeholders like `[EMAIL_1]` before the page sees them. Paste the AI's answer back into the extension and your real details are restored.
2. **File scrubber.** Drop a text, CSV, JSON, Markdown, Word, Excel or PowerPoint file and get a cleaned copy (`report.redacted.docx`). Author names, company names and tracked-change names inside Office files are cleared too.
3. **Opt-out tracker.** A checklist of people-search and data-broker sites with a link to each one's opt-out page, a status for each, and a re-check reminder after 90 days (listings tend to come back). It never fills in or submits anything for you.

Nothing is uploaded. There are no network calls, no analytics and no accounts. See [PRIVACY.md](PRIVACY.md).

## Install (developer mode)

```bash
pnpm install
pnpm build
```

Then open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select the `dist` folder. Click the toolbar icon to open the tool page.

## Using it

| You want to | Do this |
|---|---|
| Clean text before pasting into an AI chat | Just paste. A notice shows what was hidden. |
| Paste the original anyway | Press **Ctrl/Cmd+Shift+V** (applies to that one paste). |
| Clean what is already typed in a chat box | Press **Alt+Shift+R** in the box. |
| Clean selected text on any page | Right-click, **Hide personal data in selection**. |
| Put your real details back into an AI answer | Open the tool page, **Text**, **Put your details back**. |
| Hide names and other words patterns can't find | Tool page, **Settings**, **My own words**. |
| Be asked before each paste | Tool page, **Settings**, choose **Ask me each time**. |

## What it can and cannot find

Finds (each can be switched off): email addresses, phone numbers (North American and international formats), payment card numbers (checksum-verified), US Social Security numbers, IBAN bank numbers (checksum-verified), US-style street addresses, dates of birth (when labelled, for example "DOB:"), common API key and token formats, private key blocks, values assigned to names like `password` or `api_key`, and optionally IPv4 addresses.

Does **not** find, on its own:

- **Names and free-form details.** A pattern can recognise an email but not "Karla" or "the blue house on the hill". Add those under **My own words**.
- Addresses outside the US format, and ID numbers from other countries.
- Anything in an image or a scanned document.

Be aware of these limits too:

- The paste guard protects against accidents. It is not a defence against a hostile page, which can read what you type or what is on your clipboard.
- Only pasted text (and a box you ask it to clean) is checked. Text you type by hand, and files you drag into a chat site, are not intercepted. Use the **Files** tab first.
- **PDFs and images are not supported.** Covering text in a PDF usually leaves the original text inside the file, so a quick fix would give false comfort.
- In Excel files, numbers stored as numeric cells (a phone number with no text in it) are not scanned. Images and charts in Office files are left alone.
- Opt-out links come from a community list and sites move their pages. If a link fails, check [the source list](https://github.com/yaelwrites/Big-Ass-Data-Broker-Opt-Out-List).
- This is a tool to reduce accidents, not a compliance product, and it makes no guarantee that every piece of personal data is caught. Read the output before you share it.

## How it is built

| Folder | What it is |
|---|---|
| `src/core` | Detection (`detectors.ts`), placeholders and restoring (`redact.ts`), file scrubbing (`files.ts`), settings, storage, opt-out logic. No browser APIs except in `storage.ts`. |
| `src/content` | The paste guard that runs on AI chat sites, the on-page notice, and the right-click action. |
| `src/background` | Service worker: opens the tool page, the right-click menu, the re-check badge. |
| `src/app` | The tool page (Text, Files, Opt-outs, Settings). |
| `src/data/brokers.ts` | The opt-out list and where it came from. |
| `public` | `manifest.json`, the tool page HTML and CSS, icons. |
| `test` | Unit tests, including a guard that fails if source code reaches for a network API. |

Design choices worth knowing:

- Placeholders are numbered per value, so the same email always becomes the same `[EMAIL_1]`. The map back to the real values is kept in `chrome.storage.session`, which is cleared when the browser closes, never in sync storage.
- When two matches overlap, the longer one wins, so a name inside an email hides the whole address.
- Office files are rewritten at the XML level. Word and Excel split a sentence across several text runs, so matches are found across runs and then written back into the run where they began.
- Files are opened with size limits to guard against zip bombs.
- The extension asks for `storage`, `contextMenus`, `activeTab`, `scripting` and `alarms`, and for no host permissions beyond the content script's list of AI sites.

## Development

```bash
pnpm typecheck     # TypeScript
pnpm test          # unit tests
pnpm build         # writes dist/
pnpm dev           # rebuild on change (then reload the extension in chrome://extensions)
pnpm zip           # packs dist/ into pii-scrub.zip
pnpm check         # all of the above checks
```

Requires Node 22 and pnpm.

To add an AI site, add its address to `content_scripts.matches` in `public/manifest.json`.

## Not done yet

- Chrome Web Store listing and review.
- Adding your own sites from the UI (today it means editing the manifest).
- Local-language name and address patterns.
- PDF support through a proper redaction approach (rasterise, then rebuild).
- Edge and Firefox builds. Tested in Chrome only.

## License

MIT. See [LICENSE](LICENSE).
