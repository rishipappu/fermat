# Fermat

A desktop reader for math textbooks, with an assistant beside the page. Open a PDF, highlight a theorem or select a figure, and ask about it without leaving the book. Its Lab is a place to work on homework, with graphs, 3D models, a whiteboard and a proof editor.

See what it looks like and download it at [rishipappu.github.io/fermat](https://rishipappu.github.io/fermat/).

![Fermat with a textbook open. The table of contents is on the left, a highlighted passage about rolling a die is on the page, and an answer about it is on the right.](docs/reader-light.png)

## What it does

**Keep your textbooks together**

- Your books live in one folder that you choose. Each folder you make in Fermat is a real folder inside it, so you can open and back up your books without Fermat.
- Add a folder or single PDFs with one button, or drag them in. Fermat moves them into your books folder and does not make copies.
- The library shows each book's cover, title, author, year and edition, as a list or a grid. Search across books and folders, and fold away the folders you are not using.
- Details come from each PDF. If one is wrong, choose **...** beside the book, then **Edit details**. The same menu moves a book to another folder or to the Recycle Bin.

**Get around a book quickly**

- Click through an interactive table of contents. If a book has none, Fermat builds one from its headings.
- Search for a section or a phrase, or type a page number.
- Show any of the three columns (contents, book, ask), and drag the edges between them to change their width.

**Ask about what you are reading**

- Highlight a passage, click a figure or table, or draw a box around any area, even across pages.
- Ask for an explanation or an example, or type your own question. Without a selection, you can ask about the whole book.
- Write equations in the question box. Type `$` or use the √x button, and LaTeX turns into formatted math as you type.

**Work on homework in the Lab**

- Open an assignment as a PDF, a text file or LaTeX. It stays on the left, where you can pick a problem and a part, highlight, and ask.
- Open tabs on the right for what you want to do, and assign a problem to a tab if you like.
- Build 2D and 3D models from equations, or describe one and let Fermat draw it. Move the sliders and turn them. They are drawn by your graphics card if you have one.
- Visualize a concept, try small cases, plan a solution on a whiteboard, and write the proof in LaTeX with the finished page beside it. Export it as a PDF or as LaTeX.
- Everything except the assistant works offline.

**Move between the two**

- Highlight a passage in a book and open a new lab with it. Highlight something in a lab and find the same idea in one of your textbooks.
- Add a lab to a note. Click it to open the lab, and use the button at the top to go back to your page.

**Get help, not answers**

- Fermat gives hints, explanations and visualizations. It is told not to write full solutions to problems, even when asked.

**Keep the useful answers**

- Save a conversation as a note, with your own name for it or an automatic one.
- See and search all the notes for a book from the library. Opening one takes you back to its page and conversation.
- Each lab is one `.flab` file in your labs folder, so you can copy it, send it, or open it with a double-click.
- Back up your notes, labs and settings to one file, and restore them on another computer.

**Read the way you like**

- Highlights are a see-through yellow. Settings has other colors, including colorblind-friendly and high-contrast ones, and themes for the whole app.
- Light and dark mode follow your device until you choose one. The contents and ask columns can use a serif or sans-serif font.
- Choose the size of text and buttons, less motion, short or detailed help, a monthly limit on use, and your own keyboard shortcuts.
- Books and saved notes work offline. Only asking questions needs the internet.
- The app works with a keyboard alone, including selecting an area.

![The same page in dark mode.](docs/reader-dark.png)

_The statistics book shown is [OpenIntro Statistics](https://www.openintro.org/book/os/), Fourth Edition, by David Diez, Mine Çetinkaya-Rundel and Christopher Barr, under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The answer is a sample. These screenshots are shared under the same license._

## Install it

Fermat runs on Windows, Mac and Linux. No textbooks are included, so you need your own PDFs.

Download the file for your computer from the [latest release](https://github.com/rishipappu/fermat/releases/latest), then install it. You only do this once, because Fermat [updates itself](#updates).

**Windows (`Fermat-Setup.exe`).** Run the installer. It asks where your books and labs should go, which is `Documents\Fermat` and `Documents\Fermat Labs` unless you change it. It also makes Fermat the program that opens `.flab` files. It is not code-signed yet, so Windows may warn you about it. To continue, choose **More info**, then **Run anyway**.

**Mac (`Fermat-mac.dmg`).** Open it and drag Fermat to **Applications**. One file works on both Apple silicon and Intel Macs. Fermat is not yet registered with Apple, so your Mac blocks it the first time. Try to open it once, then go to **System Settings**, **Privacy & Security**, scroll down and choose **Open Anyway**.

**Linux (`Fermat-linux.deb` or `Fermat-linux.AppImage`).** On Ubuntu or Debian, install the `.deb`, for example with `sudo apt install ./Fermat-linux.deb`. On other systems, make the `.AppImage` executable and run it.

### Updates

Fermat looks for a new version once a week and downloads it in the background. The new version is put in place when you close Fermat, and your notes, settings and API keys stay. To look sooner, open **Settings**, then **About**, and choose **Check for updates**. Your version number is there too.

- **From 0.4.1 or earlier to 0.5.0:** Fermat asks where to keep your books. It offers to move the books already in your library there, so they are no longer where they were. If you clear the checkbox, they stay where they are and are not listed until you add them.
- **Mac:** Fermat has to be in your Applications folder to update. After an update, your Mac may ask for your password so the new version can read your saved API keys, because Fermat is not registered with Apple. Choose **Always Allow**.
- **Linux, with the `.deb`:** a dot on the Settings button shows that a version is ready. Choose **Restart to update** there and enter your password.
- **Version 0.3.1 and earlier** cannot update themselves, so install the latest release over them once.

## Use it

The first time, Fermat asks whether to open the Reader or the Lab. A switch at the top changes between them. **Take the tutorial** there shows you around in a practice window, with a sample textbook and prepared answers, so you need no key and nothing of yours changes. You can open it again with the **?** button beside Settings.

### 1. Add your textbooks

The first time you open the Reader, it asks for the folder to keep your books in, unless you chose one in the Windows installer. PDFs already in that folder are listed right away.

To add more, choose **Add a folder or textbook**, or drag folders and PDFs into the window. They are moved, not copied. Click a book's title to read it.

![The library, with two folders. Each lists a textbook with its cover, author, year and edition.](docs/library-light.png)

### 2. Add an API key

You can read without a key. To ask questions, you need your own key from Gemini or Claude, because Fermat does not come with one. Open **Settings**, then **Answers**, choose the service and paste the key.

- **Gemini** is free up to a daily limit. Get a key at [aistudio.google.com](https://aistudio.google.com/apikey). On the free plan, Google can use what you send to improve its products and people may review it. Google's terms also require you to be 18 or older, and to use a paid plan if you offer an app to people in the European Economic Area, Switzerland or the UK. See [Google's terms](https://ai.google.dev/gemini-api/terms).
- **Claude** is billed to your Anthropic account. Get a key at [platform.claude.com](https://platform.claude.com/settings/keys).

### 3. Ask

Highlight something on the page and choose **Explain this** or **Provide an example**, or type a question in the right column. To keep the conversation, choose the bookmark icon. Fermat is AI and can make mistakes, so verify its explanations yourself.

### Keyboard shortcuts

On a Mac, use Cmd instead of Ctrl.

| Shortcut               | What it does                 |
| ---------------------- | ---------------------------- |
| Ctrl+O                 | Add a folder or book         |
| Ctrl+L                 | Go back to your books        |
| Ctrl+F                 | Find in the book or document |
| Ctrl+=, Ctrl+-, Ctrl+0 | Zoom in, out or reset        |
| Ctrl+T, Ctrl+W         | Open or close a tab in a lab |
| Ctrl+Shift+T           | Open the last closed tab     |
| Ctrl+,                 | Open Settings                |

You can change them in **Settings**, then **Shortcuts**.

## Your data

Your textbooks stay in the books folder you chose, even if you update or uninstall Fermat. Your labs are files in your labs folder. **Settings**, then **Folders**, shows both and lets you change them. Notes, settings and the list of textbooks stay in Fermat's data folder on your computer (`%APPDATA%\fermat` on Windows). API keys are encrypted with the system's own key store. When you ask a question, Fermat sends the service you chose (Google or Anthropic) the question, the selected passage, nearby page text, page images and any pages it looks up. **Settings**, then **Privacy**, shows what is sent. The only other thing Fermat does online is look for new versions on GitHub.

## For developers

### Run it from source

You need Node.js 22 or later.

```
npm install
npm start
```

### Test and build

```
npm run lint
npm test
npm run dist
```

`npm run dist` makes an installer for the system you run it on, in `dist/`. GitHub also builds Fermat for Windows, Mac and Linux for each pull request and each change to `main`, and `test/packaged.js` checks that the finished apps start and open a book.

The installer replaces any older version it finds, and keeps notes, settings and API keys. Its pages are in `build/installer/installer.nsh`. The pictures there come from `npx electron scripts/installer-art.js`. The three fonts are Instrument Sans and STIX Two Text (both under the SIL Open Font License), cut down to one weight each and renamed. `test/installer.ps1` checks updating on real Windows, as part of each build.

### Release a new version

Change `version` in `package.json` and merge it to `main`. When the builds for all three systems pass, GitHub publishes them as a release, and installed copies find it at their next weekly check. Merging without a new version number releases nothing.

`test/update.js` checks updating for real as part of each build: it installs an older Fermat, lets it find the new one, and makes sure the new version opens. A Mac app without an Apple certificate cannot use the usual update system, so `src/mac-updater.js` swaps the app itself.

### Where things are

| Folder               | What it holds                                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/`               | The main process: windows and menus, the list of textbooks, saved notes, updates, and requests to Gemini and Claude                                                |
| `app/`               | The Reader (library, book, notes and chat), and the settings window                                                                                                |
| `app/lab/`           | The page around everything: the start window, the switch, and the Lab. Its models are worked out in `scene.js` and drawn there, or in `gl.js` with a graphics card |
| `app/tutorial/`      | The tutorial, its sample textbook, and stand-ins for the parts of the main process it needs                                                                        |
| `build/`             | Icons, the pages of the Windows installer, and the `.flab` file type                                                                                               |
| `scripts/vendor.mjs` | Copies PDF.js, KaTeX, MathLive and the fonts into `app/vendor` so the app works offline                                                                            |
| `docs/`              | The screenshots on this page                                                                                                                                       |
| `site/`              | The website. Published by `.github/workflows/site.yml` after a build of `main` and its release                                                                     |
| `prototype/`         | An older browser prototype of the Reader alone. It has not been kept up since the Lab was added                                                                    |
| `test/`              | End-to-end tests that run the real app with made-up books and stand-ins for the Gemini and Claude APIs                                                             |

### Credits

The tutorial shows pages from [Discrete Mathematics: An Open Introduction](https://discrete.openmathbooks.org), 3rd edition, by Oscar Levin, under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See `app/tutorial/CREDITS.md`.
