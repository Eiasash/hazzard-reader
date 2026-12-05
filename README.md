# hazzard-reader

**Live: [eiasash.github.io/hazzard-reader](https://eiasash.github.io/hazzard-reader/)**

Personal, phone-first study site for *Hazzard's Geriatric Medicine and Gerontology*, 8th edition, built for the Israeli geriatrics board exam (Shlav A). The book is canonical; this site is for access and digestion, not a certified transcription. Not a general resource.

## What's on it

- **108 chapters**, each with a **Summary**, the **Book text** and its **Questions**. Quick revision (memory aids and key numbers) opens from the Summary.
- **Israeli law block** (`?chapter=law`, study `?chapter=laws`, Hebrew): end-of-life and patient rights, legal capacity and guardianship, enduring power of attorney, Ministry of Health circulars, geriatric-hospital procedures and Brookdale data.
- **Question bank:** official past papers (exam simulation draws only on these) and practice questions; retired questions are never served.
- Highlights, notes and saved places are collected in the **Notebook**; reading position is saved per chapter and restored when reopened. Highlights can become flashcards, and the notebook is backed up as a file from Settings.
- **Small/Medium/Large** text sizes, Light/Dark/Same as phone themes, and previous/next chapter navigation.
- **Practice**: Daily review, flashcards, a weakest-chapters list, official sittings and a mock builder.
- Works offline once Home or Settings shows **Available offline**.

## How it was checked

The original 32 chapters were reviewed against the book (two-way text diff plus page images), every study page was read against the book twice, and every crop was compared full-size with its page.

The remaining chapters are fast builds from the marked book, with rendered table/figure checks; they are not lane-reviewed.

Conventions on the pages:
- *[sic — the book's own …]* marks a book misprint that the book itself contradicts elsewhere (e.g. units).
- **Current practice (not the book):** one line under a statement that is faithful to the book but outdated; added only from a fetched, cited source. The book's answer stays, because the exam is drawn from the book.

## How it works

- The static shell in `index.html` routes between Summary, Book text and Questions in one document. Every chapter is loaded from its canonical `chapters/*.md` file listed in `manifest.json`. The reader and the search builder use the same Markdown renderer in `js/chapter-content.js` and the vendored marked library.
- Adding a chapter or study page = drop the `.md` (and images) into `chapters/` and add one entry to `manifest.json`.
- `sw.js` installs the files listed in `asset-list.json` from content-addressed packs, verifies every file by hash and serves one complete release from the cache, online as well as offline. A new release activates on the reader's Update tap. It only ever deletes its own `hazzard-*` caches (the eiasash.github.io origin is shared with other apps). The cache version is bumped on every deploy.
- `tools/`: `lane_diff.py` (chapter vs book text diff), `verify_study_pages.py` (every bolded study-page number vs its cited page), and the briefs used for the review and audit passes.

Working notes for Claude: `CLAUDE.md`. Full build/review log: `HISTORY.md`.
