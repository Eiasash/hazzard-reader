Windows PowerShell turns Hebrew into '?' when Hebrew text passes through a command line, a here-string or a pipe (for example @' ... '@ | python -). Never type Hebrew in a shell command. Write Hebrew only from a UTF-8 file read by Python, or as \uXXXX escapes in a Python source file. After any write that contains Hebrew, read the file back with Python and confirm it contains Hebrew letters and no run of three or more '?'.
Content releases edit data/mcq/all.json and then run python tools/generate_question_data.py; when chapters/*.md or data/law-cards.json change, run python tools/generate_search_index.py before python tools/generate_asset_list.py (which also runs tools/generate_question_data.py).
For a new explanation, start with `python tools/generate_question_data.py --editorial-input CHAPTER`. Read the stem, choices, accepted answers and the cited book page or guideline. Draft from those inputs. The editorial export omits previous explanations and editorial review notes.
Run the release storage comparison with `C:\Users\eiasa\tools\hazzard\storage_check.py <head>` (CLAUDE.md, Vet before the merge): every stored value byte-identical through the update tap and an offline reload.
For a Pages release, the checks after deployment are CLAUDE.md's (Rules: After deployment, and Settings for a fresh offline copy).
Write the release report as CLAUDE.md says (Release obligations): its first line is `READY PR #<n> head <full sha>` or `HOLD` with the reason.

Proof the way he studies (every audit, A-to-Z run and fix release, and each job's own proof): the installed app on emulator-5554 (AVD Reader332, his newest backup restored; first tap Update in the app, again if needed, until it runs the version under test or live, and confirm the version, as `app_check.py` does and fails if it cannot) at Small and Medium text, light and dark, plus desktop Chrome, used as a busy ward doctor who is not tech-savvy, studying in short bursts between patients. Anything irksome or in the way of studying (extra taps, lost place, confusing labels or counts, slow opens, clutter, dead ends) is a finding and is fixed, ranked by how much it hurts studying.
Speed, against a 2-second rule of thumb: every screen a release changes is timed base vs head on the Fast 3G profile (1.6 Mbit/s down, 0.75 Mbit/s up, 150 ms latency, 4x CPU) in Chrome and in the installed app, cold and return visit; the report carries the table. A screen over 2 s, or slower than base, is fixed in the same release when the release caused it, else listed with its cause; under 200 ms for the longest swipe frame. Load screen code on entry and keep the question catalogue off Home; Home's question summary (data/home-question-summary.json) is fetched after the page's load event.

One owner per job (CLAUDE.md, Build once, site-wide; ext_write.py `owners_only` refuses a copy): answered `HazzardMCQ.answered`, question sets `HazzardMCQ.pick`, explanations `HazzardMCQ.explanationSection` / `finishExplanation`, Back and resume `HazzardScreenResume.keep` / `drop` / `push`.

Use everyday or clinical language for reader controls. A first-time reader should be able to identify the screen, its actions and the way back from the interface itself. Clarify ambiguous controls and remove instructions made redundant by the clearer label. List each renamed or removed label in the release report.

Read and check Hazzard book text only through C:\Users\eiasa\tools\hazzard\book.py (CLAUDE.md, Book source). Question stems and choices never name their source (Hazzard, Harrison, the book, the chapter).

## Review guidelines

Report what can cost the reader study time, saved work or correct teaching; skip style and refactoring suggestions.
- Saved data: any change that could alter, drop or duplicate existing localStorage values (highlights, notes, answers, review dates, places) through an update, offline reload or backup restore. Storage keys never change.
- Official questions: stems, choices, keys, accepted sets, IDs and order never change. Practice wording changes carry content_changed and sourceChecked.
- Book text: correct transcription errors in Read chapters against the printed book. Preserve errors in the book itself and annotate them alongside the passage. Study and Cram must keep the book's qualifiers (may, some, up to, in one study) and the population each number belongs to; US-centric data is cut, never qualified (CLAUDE.md, Rules: Study pages), so never ask to restore a US qualifier.
- Numbers and units in Study, Cram, flashcards and rationales must match the cited page or guideline.
- Correct chapter and Study text against the book even when a correction leaves a highlight unplaced. Skip highlight aliases and unit-map comparisons.
- Phone use: text cut off, sideways overflow at 360-412 px, Hebrew order broken, controls a reader cannot find.
