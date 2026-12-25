# hazzard-reader

**Live: [eiasash.github.io/hazzard-reader](https://eiasash.github.io/hazzard-reader/)**

Personal, phone-first study site for *Hazzard's Geriatric Medicine and Gerontology*, 8th edition, built for the Israeli geriatrics board exam (Shlav A). The book is canonical; this site is for access and digestion, not a certified transcription. Not a general resource.

## What's on it

- **Every chapter** opens on four tabs: **Revision** (key numbers and memory hooks), **Summary**, **Book** and **Questions**. The Harrison chapters of the syllabus and the required articles have a summary of their own.
- **Israeli law block** (`?chapter=law`, study `?chapter=laws`, Hebrew): end-of-life and patient rights, legal capacity and guardianship, enduring power of attorney, Ministry of Health circulars, geriatric-hospital procedures and Brookdale data.
- **Question bank:** official past papers (full past papers draw only on these), practice questions and the Harrison review questions. Retired questions are never served.
- **Practice:** Today, Quick 4 and Next questions, weak spots, a test builder, full past papers, flashcards and Medicines.
- Highlights, notes, saved places and tables are collected in the **Notebook**, which is backed up as a file from Settings. The reading place is kept.
- Small, Medium and Large text, light and dark. Works offline once Settings shows that the offline copy is complete.

## What it is held to

- It exists to help a doctor study with ease. That is the measure for every page ([CLAUDE.md](CLAUDE.md#by-eye-and-in-use)).
- The book is canonical. A misprint shows the right word, and a dot tells what the book prints. Where practice has moved on, a **Current practice** box says what the exam expects and what is done now, with its source and year.
- Every new or changed fact carries its source. Official past-paper questions keep the wording and the key of the printed paper.

## How it works

- The static shell in `index.html` routes between Summary, Book text and Questions in one document. Every chapter is loaded from its canonical `chapters/*.md` file listed in `manifest.json`. The reader and the search builder use the same Markdown renderer in `js/chapter-content.js` and the vendored marked library.
- Adding a chapter or study page = drop the `.md` (and images) into `chapters/` and add one entry to `manifest.json`.
- `sw.js` installs the files listed in `asset-list.json` from content-addressed packs (generated at release, kept as files of a GitHub release and not in git), verifies every file by hash and serves one complete release from the cache, online as well as offline. A new release activates on the reader's Update tap. It only ever deletes its own `hazzard-*` caches (the eiasash.github.io origin is shared with other apps). The cache version is bumped on every deploy.

Working notes for Claude: `CLAUDE.md`.
