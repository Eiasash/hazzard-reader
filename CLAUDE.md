# hazzard-reader — working notes for Claude

Eias's phone study site for Hazzard 8e (Stage A board exam). The book is canonical; the site is for access and digestion. Build and fix workflow: the `hazzard-chapter-build` skill. Full history of how it got here: `HISTORY.md`.

## Current state
- All 108 Hazzard 8e chapters have Read + Study pages; Study opens on the chapter summary. Ch 2–6, 34 and 62 carry the P005-exclusion note. Israeli law block (`law` / `laws`) and required-article cards sit beside the chapters.
- MCQ bank: `data/mcq/all.json` holds 3,209 questions — 1,100 official past-paper (800 subspecialty, 2020-2026, and 300 basic-track, Q101-150 of 2022-2026) and 2,109 practice, of which 71 practice are retired and never served. The app loads a small catalogue plus 256 chunks generated from all.json by `python tools/generate_question_data.py` (also run by `tools/generate_asset_list.py`). Exam simulation is official-only.
- Explanations render per-option lines in on-screen order, each in a framed block with a green tick (key or accepted option) or red cross; prose without per-option lines gets no marks.
- Release log: `data/changelog.json`. Release reports: `C:\Users\eiasa\Documents\Codex\<date>\<job>\report.md`.
- Releases are built by a job from a BUILD.txt and opened as PRs; the coordinator merges.
- Codex and agy may build in parallel, each in its own worktree and branch. Before pushing, rebase onto the current origin/main, re-run the checks on the rebased head and take live + 1 at push time. Every PR gets the GitHub Codex review before merge; when that account is out of usage, the merge note says so and the PR merges on bank_check + storage_check.

## Storage (never rename, never drop)
- localStorage keys in use: `stage-a-highlights-v1:<ch>`, `stage-a-display-v4`, `hazzard-place-v1`, `hazzard-bookmarks-v1`, `hazzard-reading-progress-v1`, `hazzard-chapters-sort-v1`, `hazzard-missed-v1`, `hazzard-drills-v1`, `hazzard-mock-v1`, `hazzard-timer-v1`, `hazzard-timer-v2`, `hazzard-mcq-v1`, `hazzard-mcq-log-v1`, `hazzard-mcq-review-v1`, `hazzard-mcq-saved-v1`, `hazzard-mcq-bad-v1`, `hazzard-mcq-flags-v1`, `hazzard-mcq-papers-v1`, `hazzard-mcq-view-v1`, `hazzard-mcq-israeli-system-v1`, `hazzard-mcq-id-aliases-v53-r1`, `hazzard-exam-simulation-v1`, `hazzard-practice-place-v1`, `hazzard-practice-settings-v1`, `hazzard-generated-flags-v1`, `hazzard-removals-v1`, `hazzard-whats-new-seen-v1`, `hazzard-last-backup-v1`, `hazzard-cloud-state-v1`, `hazzard-debug-log-v1`, `hazzard-answer-highlights-v1`, `hazzard-flashcards-v1`, `<protected-key>-unreadable-<YYYYMMDD>`.
- The legacy `hazzard-missed-v1` store remains untouched and readable by the existing Study drill storage; its unreachable missed pane has been retired. The chapter Weak x high-yield sort lives only in the URL.
- IndexedDB `hazzard-reader-snapshots-v1` keeps five checksummed reader snapshots (`js/reader-storage.js`); startup restores missing or corrupt values from the newest valid one. Retired question IDs resolve through history-backed aliases at read time. There is no cloud sync: the notebook is backed up as a file.

## Rules
- js/exam-simulation.js validResult holds per-basic-sitting all-accepted counts; any change to a basic record's accepted set must update them in the same release.
- Fast mode: build, check once, deploy. No new guards, sweeps or review rounds unless Eias asks; state time cost before proposing extras.
- Read and Study share a single shell with Questions. All numbered chapters and the law block render from the Markdown file named in `manifest.json`. Edit the chapter file once. The asset generator compiles the small Hebrew text-layout files with the shared renderer.
- Import newly extracted Read Markdown with python tools/import_chapter.py SOURCE.md DESTINATION.md --pdf BOOK.pdf. On a two-column page, a full-width Further Reading divider starts a new reading band across both columns.
- Chapter text: never add, remove or split a sentence in a served chapter or study page. Mark-unit ids are kept only for registry-matched text and are otherwise a running count, so one sentence more or less shifts every later saved highlight (ch99 has no registry coverage). A period inside a sentence (e.g. “pp.”) also splits a unit. Reword in place, sentence for sentence, and compare the full unit maps before merging.
- Book text stays even when wrong (the exam is drawn from it):
  - misprint the book itself contradicts → `*[sic — the book's own Table/Figure X, pNNN, gives …]*`
  - faithful but outdated → one `> Current practice (not the book): … — source, year.` line, only from a fetched source (indent 2 spaces under a `- ` bullet).
- Study pages: keep the book's qualifiers (up to / may / in one study / estimated / in the US) and conditions; answers inside one-line `<details>` need `<strong>`, not `**`.
- A Study or Cram rewrite is checked line by line against the old line and the cited page for qualifiers, populations, comparators and causal wording, not only numbers (the 01.12.2026 sweep made 326 such repairs in 288 Study lines and 212 Cram fields after the v387 rewrite).
- Section order on every Study page and Cram panel: English sections by the book's topic order (a non-Hazzard section right after its Hazzard topic), Hebrew/Israel sections in one block at the end, no topic twice, no table or figure numbers in titles.
- Crops: tight, upright, table/figure + caption + footnotes only; verify full-size against the page (thumbnails miss truncation). No "highlighting is the owner's annotation" note.
- After release edits, run `python tools/generate_asset_list.py` to refresh `asset-list.json` (all files, SHA-256 fingerprints and byte sizes); commit the list with the release. The static site still has no framework or build step.
- Release obligations (including the `CACHE_VERSION` bump in `sw.js`): the Cowork skill hazzard-chapter-build (Question-bank fixes; Release). The SW must only delete `hazzard-*` caches (the eiasash.github.io origin is shared with other apps).
- Verify on the live URL at 360×644 in light and dark before calling anything done; report in ≤3 lines, including what wasn't tested.

## Source
- `C:\Users\eiasa\Downloads\hazzard marked .pdf` (1,824 pp; PDF page = printed + 34). Phone scan: highlighting baked into the image; OCR layer can be misaligned on rotated pages — crop from pixels. Per-chapter extracts: `Downloads\hazzard_review\chNN_p<first>-<last>.pdf`. Law sources: `Downloads\hazzard_review\law\`.
- Repo clone: C:\Users\eiasa\repos\hazzard-reader.

## Tools
- `data/law-cards.json` and `js/law-cards.js` hold source-cited law, article and Harrison reading cards; valve guidance is labelled current practice and unresolved citations are labelled not read.
- `data/search-index.json` is the compact prebuilt chapter search text, generated by the search-index tool under `tools/` and included in the offline asset list.
- `data/highlight-aliases.json` maps exact old/new highlight text for one chapter and unit; consulted only after an exact match fails. Do not add entries for reworded Study lines: the sentence fallback (Reader behavior) places those.
- Browser checks are written as script files in the report folder and run with python or node; a classifier denial is never worked around.
- `tools/lane_diff.py NN` — two-way text diff vs the book (MISSING / EXTRA / SUBSTITUTIONS).
- `tools/verify_study_pages.py` — bolded numbers vs cited page. A miss is a prompt to open the cited page: image-only or spelled-out numbers, and a note sitting between a number and its page cite, also miss.

## Cosmetic list (doesn't block anything)
- Option arrows in 2022 Subspec Q20, Q26, 2023 Subspec Q34 and 2023 Basic Q132 rely on right-to-left mirroring of the stored ASCII arrow; a renderer change that isolates left-to-right runs in options would flip them. The comparison signs in 2022 Basic Q144 options A and B and 2023 Basic Q141 carry an invisible right-to-left mark; renderer or search changes must preserve their printed appearance.
- ch75 Table 75-6 ghost title bar baked into the scan; cropping it out would remove the caption. The marked PDF has no separate annotations to remove.
- Answer-key tap highlight: 16 main-region fragments of 3 non-space characters or fewer remain their own tap, each a lone list number or percentage such as "12.", "E4.", "4%"; harmless.

## Reader behavior
- Page markers render as a small inline `pNNN` tag; a paragraph the page break cut mid-sentence is joined at display time (source .md untouched).
- Hold, drag and release on reader text to save a highlight. Tapping an existing mark opens its editor. Ranges resolve by quote and surrounding text. When a rewrite removed the exact quote, the highlight shows on the sentence (or two adjacent sentences) with the best word overlap that holds every quantity of the quote with a compatible unit (61% is not 61 mg) and at least one of its words; a weak word match also needs words from the saved surroundings, which break near-ties (an abbreviation of 3-5 capitals also matches its spelled-out words). Otherwise the highlight stays unplaced and listed in Notebook. Scoring and narrowing share one token list with original offsets, and narrowing keeps every matched quantity (two-thirds). Display only: the saved quote stays as it was. Legacy sentence IDs disambiguate exact duplicate wording. Point numbers follow reading order within each main heading.
- Sections sheet and desktop outline: sub-sections and the Cram card titles fold under their parent row (chevron); closed by default except the group holding the current section. Group key = heading id (`sec:treatment` and `sec:treatment-2` are separate), `cram` for the Cram group. The reader's open/closed choices are kept in the chapter's `hazzard-place-v1` record (`sheetOpen`, `sheetClosed`, own time `sheetAt`): only a tap writes them (the first tap on a page with no saved place creates an entry at the top with `at: 0`), position saves carry the stored values over unchanged, and backup restore merges them by `sheetAt` apart from the reading position.
- Citations: in-text page/table/figure links render at 65% with their brackets; a book page/table/figure link alone on its own line in a Study page (`a.cite-line`) renders at the same size. Citation tap boxes stay inside their line (2px block padding).
- Notebook: this chapter + all saved places grouped by chapter, newest first + other chapters' highlights (deep links `#hl-<id>`, `#bm-<time>`).
- Place: auto-saved per chapter (`hazzard-place-v1`), restored on open (the saved percentage is kept when it lands on the saved sentence; on a changed layout the saved unit + snippet, then a unique snippet match, wins, the percentage last); root URL resumes the last reader/study page. Bookmark/Remove bookmark lives in the Highlight bar (`hazzard-bookmarks-v1`); Notebook lists saved places.
- Images/SVG figures: tap → full-screen zoom (pinch, double-tap, drag). Top/end pills at the physical right edge, outside line endings; images load lazily with intrinsic dimensions.
- Practice: Question bank (every served question, shuffled by default; filters fold behind one summary row), Statistics, mock builder 25/50/100 (`hazzard-mcq-papers-v1`), exam simulation (official questions only, `hazzard-exam-simulation-v1`), Study timer (`hazzard-timer-v2`). The old self-graded chapter drills stay under Study notes (`hazzard-drills-v1`); `hazzard-mock-v1` is legacy, kept readable.

- Text and Home report **Offline ready** only after the controlling worker confirms every precache asset for the displayed release. Install rejects any exhausted download/discovery retry.
- Small/Medium/Large keep their stored names; one `--fs` scale (1 / 1.125 / 1.25) drives reader and UI text. Home, Find, previous arrow, ellipsized chapter title, next arrow, Chapter/Study and Highlight share the header; previous/next also remain at chapter ends. Arrows are hidden at the first/last chapter. Contents has no duplicate chapter arrows. Contents also offers 2026 exam pages when flagged markers exist. Phone Back unwinds sheets, nested practice tools and Home/library views one layer at a time.

## Site behavior (not a bug)
- A completed update waits for the blue Text-tab chip tap (Update), which saves answers and progress, flushes the snapshots, then reloads; the reader's place is kept.
