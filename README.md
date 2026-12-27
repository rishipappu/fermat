# Fermat

A desktop reader for math textbooks. Choose a folder of PDFs and Fermat lists each book with its cover, author, year and edition. Open one to browse it from a clickable table of contents, highlight a passage or select a figure or area, and ask about it in the column beside the page.

Answers come from Gemini or Claude, using your own API key. Fermat has no key of its own. Choose one under Settings the first time you ask a question:

- **Gemini** is free up to a daily limit. Get a key at [aistudio.google.com](https://aistudio.google.com/apikey). On the free plan, Google can use what you send to improve its products and people may review it. Google's terms also require you to be 18 or older, and to use a paid plan if you offer an app to people in the European Economic Area, Switzerland or the UK. See [Google's terms](https://ai.google.dev/gemini-api/terms).
- **Claude** is billed to your Anthropic account. Get a key at [platform.claude.com](https://platform.claude.com/settings/keys).

No textbooks are included.

## Run it from source

You need Node.js 22 or later.

```
npm install
npm start
```

## Test and build

```
npm run lint
npm test
npm run dist
```

`npm run dist` makes an installer for the system you run it on, in `dist/`. Each pull request also builds the Windows installer, which you can download from the run's page under **Actions**. The installer is not code-signed yet, so Windows asks you to confirm before it runs.

The installer replaces any older version it finds, and keeps notes, settings and API keys. Its pages are in `build/installer/installer.nsh`. The pictures there come from `npx electron scripts/installer-art.js`. The three fonts are Instrument Sans and STIX Two Text (both under the SIL Open Font License), cut down to one weight each and renamed. `test/installer.ps1` checks updating on real Windows, as part of each build.

## Where things are

| Folder               | What it holds                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `src/`               | The main process: windows and menus, the list of textbooks, saved notes, and requests to Gemini and Claude           |
| `app/`               | The page: library, reader, notes and chat                                                                            |
| `scripts/vendor.mjs` | Copies PDF.js, KaTeX, MathLive and the fonts into `app/vendor` so the app works offline                              |
| `prototype/`         | What the browser prototype on claude.ai needs instead of the main process. `npm run prototype` builds it from `app/` |
| `test/`              | End-to-end tests that run the real app with made-up books and stand-ins for the Gemini and Claude APIs               |

## Your data

Notes, settings and the list of textbooks stay in Fermat's data folder on your computer (`%APPDATA%\fermat` on Windows). API keys are encrypted with the system's own key store. When you ask a question, Fermat sends the service you chose (Google or Anthropic) the question, the selected passage, nearby page text, page images and any pages it looks up. Nothing is sent otherwise.
