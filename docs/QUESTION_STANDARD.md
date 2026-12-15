# Question standard

Use this standard for the bank, the build, push and review. **Check** identifies a mechanical screen in [question_standard.py](../tools/question_standard.py). **Read** means the reviewer must inspect the changed item. Examples identify real bank records and illustrate the named property only.

## Scope and source order

Start with past-paper explanations and the questions readers miss or save. Work through the 55 high-yield chapters in exam-yield order, including each chapter's official explanations, then the remaining chapters. Use batches small enough for an individual read, usually 40–45. Apply this standard to Harrison review practice questions, including the case, choices and explanation. Preserve the original format of other published reviews.

1. Read Hazzard 8e using `%USERPROFILE%/tools/hazzard/book.py` only. Use its printed page numbers.
2. Check the IMA 2026 subspecialty syllabus and P005 required reading.
3. Check landmark articles in `data/mcq/exam-references.json`, then the syllabus folders `exam-cited` and `articles`.
4. Check Israeli law and Ministry of Health circulars in the local `law` collection.
5. Consult the local guidelines index, `guidelines/INDEX.txt`.
6. Use Harrison 22e.
7. Check the newest applicable guidelines and articles, including updates to exam-cited papers. Check the unused-source list from `tools/hazzard/audit/sweep/unused_sources.py`. Never open or cite UpToDate. GRS is not a teaching source.

**Read.** Start with `python tools/generate_question_data.py --editorial-input CHAPTER`. Read the stem, choices, accepted answers and cited page before drafting from those inputs. Verify every claim against its page and a second source while writing. Anyone writing or fixing a question, person or model, works with the sources open: every fact in the stem, choices and explanation comes from text read during that session through `book.py` or the local corpus and syllabus files listed above, never from memory or general knowledge. An item drafted without that read is redrafted. An abstract supports only what it states. Use Israeli law where it governs. Prefer current guidance over a superseded book recommendation. Before push, use the local evidence check below. The book is outside the repository.

**Check and read.** Record the actual source and locator. A matching source and page appear on `mcq-38291965ee27947e59371896`. The Hazzard label on `mcq-06a15a9053f355094b929a71` disagrees with its final citation. An immutable exam attribution such as GRS on `mcq-186034b9ada01a15d0310a5d` does not authorize citing it as teaching evidence.

## Evidence for a correction

**Eias’s ruling, 14.12.2026.** Verify every new or changed factual claim, including every number, dose, threshold and criterion. This applies to explanation openings and option reasons, Key notes, Traps, current practice, Study sentences and table rows, flashcards and concept cards. The v777 correction list follows this rule in full. Unchanged legacy prose needs no retrospective submission. Treat each clinical assertion as its own sentence if it needs different evidence.

Use the local release tool from a reader worktree after fetching main and rebuilding the generated copies.

1. Run `python %USERPROFILE%/ai-relay/ext-write/ext_write.py evidence changes`. The local output names each changed unit and its claim hash. Include those identifiers and the supporting records in the fix list. Remove superseded records named under `remove`. Keep the text of the claim in its teaching material only.
2. Use `evidence cite --source "Hazzard 8e" --locator "p. 637" --find "Timed Up"` with the same tool. Read the actual source before choosing a result. For either book use the printed folio. The lookup is confined to that page. Use `--continues` only for an unfinished final sentence completed at the top of the following page. A table in a clean chapter needs a verified printed-page anchor.
3. Under `claims` in [teaching-evidence.json](../data/teaching-evidence.json), map each changed identifier to the returned object. It contains `source`, `locator`, `firstSix` and `sha256`. The key binds it to the authored sentence. Keep full quotations, scans, personal paths and source files out of the repository. The tool normalizes Unicode, quotes, line breaks and spacing before calculating the sentence hash. Keep the prefix and hash exactly as returned.
4. Use numbers from the cited sentence and, for a question only, its own stem or options. A result may use one addition, subtraction, multiplication or division of two such inputs, rounded to the printed precision with matching units. Do not chain results. For an exact change of units, add `"conversions": [{"from":"1000 mg","to":"1 g"}]` to that record. The gate checks both endpoints, dimension and arithmetic. Preserve the source units when there is no exact supported conversion. Run `evidence check` before pushing.

For a file, give its exact relative name under `guidelines/`, `law/`, `law-sources-2026/`, `hams/`, `errata/`, `exam-cited/`, `articles/`, `required-reading/`, `subspecialty/` or `basic/`. Use `PDF p. N` for a file page, `p. N` for an explicit printed PDF label or `section: Exact heading` for text. An openFDA field such as `section: warnings_and_cautions` is a locator. With multiple records include the zero-based record index. A missing or ambiguous source fails. Only a resolved source with no machine text can use `cite --manual` with a single local transcription on standard input. Its exact claim key, source, locator and record digest need prior coordinator approval under `unreadable` in [the protected allowlist](../tools/content-allowlist.json).

**Read the meaning.** A sentence match establishes location and numerical support. Check the population, comparator, direction, exceptions, and whether the wording changes an association into a cause. The reviewer decides whether the source actually supports the claim.

**Freeze after v777.** Correct a reported or discovered error only. In `corrections`, give the item or chapter key returned by `changes`, with `issue` set to the finding identifier and `change` to its exact edit digest. A new practice question, Study section, sentence or row, flashcard or concept card requires the exact item key and digest under `additions` on an independently approved main branch. Appending a practice item must preserve all earlier IDs and their order. Generate recall cards and search with the release build. Both push and vet compare them with a fresh trusted regeneration.

## Cases and decisions

**Read.** Match 2023–26 subspecialty papers and Kaplan USMLE or Harrison 22e review style. Read recent official examples on the topic before writing. Build a clinical vignette with age, setting, history, examination, tests or numbers. Give enough information to infer a diagnosis, mechanism, stage or risk and then choose a response. Leave the deciding feature to be recognized. Avoid everyday recall and giving away the diagnosis with every typical feature.

**Check.** Require age or setting, a finding and a decision question. Screen for recall, negative asks and thin cases below 22 English or 16 Hebrew words. The bedside assessment in `mcq-9eaebe462ab51346d0b6a674` requires interpreting observations and scoring them. The long case in `mcq-4c87a69fb6cfbb1ec43212e4` still asks only for a drug class. A clinical finding can support a decision as in `mcq-b29178ae97ecdf8185ee3ec3`. Naming a choice, ruling it out or echoing the key alone invites a guess. Inspect the exclusion cue in `mcq-005ee8f87adc36c891e43a8b`.

**Check and read.** About a third should turn on a precise number, cutoff, named criterion or table entry. The screen looks for numerical support or a criterion in the decision and key, excluding age alone. For chapters and changed batches of eight or more, fewer than one in three rounded down triggers review. Contrast the scoring decision in `mcq-9eaebe462ab51346d0b6a674` with the definition in `mcq-cbfe7f3cff9bc361d44a5610`.

**Exemplars.** Every question written or rewritten is an exemplar hard question with an exemplar explanation. Meaning comes first, as on a board paper (Eias, 15.12.2026): exactly one single best answer by the cited source, a stem with nothing an examiner could challenge, every wrong option wrong by that source for the reason its block states, and every fact in the explanation matching the cited page. An item that fails on meaning is redrafted even when its format passes. The stem gives every number the decision needs. Each wrong option is a near-miss that fails one specific threshold or criterion the stem supplies. The bold opening states the deciding rule, each option block names the exact number or criterion that settles it, and the Trap names the tempting near-miss. Match these before writing: `mcq-cc9eb8794b914be5dafbb5ba` (a duration short of 6 weeks earns nothing), `mcq-3adc42b55ef9e3f0d29e014c` (fever and joint count each just short of their thresholds), `mcq-1b52c8226ecfa5f2da415513` (three factors each just under their cut-off), `mcq-d57ad6b90f7c4c088385983b` (absolute versus relative decline) and `mcq-a9b1a33f97201bc13b79f91e` (a score that still reaches the threshold after the deduction). A draft below this standard is redrafted, and a release reader marks it FIX.

## Choices and balanced keys

**Read.** Supply one best answer and four or five comparable choices. Every distractor must be a plausible alternative until a specific fact rules it out. Ask a second reader to guess the key from wording alone. Redraft if length, grammar, certainty, numbers or repeated clauses give it away.

**Check.** Compare the parallel schedules on `mcq-38291965ee27947e59371896` with the following defects.

| Screen | Counterexample |
|---|---|
| Duplicate, absurd or giveaway choices, including near-identical severity or timing opposites | `mcq-0e29c83fa4e034cec7a58761` differs only by before or after breakfast. `mcq-03cdb2c0087e37ebed0c89f4` repeats “before assessing suitability”. |
| Absolutes, a hedge only in the key, or unique grammatical fit | `mcq-03e28da92e27e549e85f18d3` uses “at all”. `mcq-3f99c17a0288f5635d22445f` singles out the key with a hedge. |
| Longest choice more than 1.5 times the shortest, uniquely longest or most number-packed key | `mcq-0122d91a2660bd30819dca8b` has the longest key. `mcq-08365612ee9cd565c6be52ce` concentrates numbers in the answer. |
| Reject a key that alone combines the most common values in two or more varying parts of parallel choices. | **Bad** — “Clinical 2, biological B” among “Clinical 3, biological B”, “Clinical 2, biological C” and “Clinical 1, biological B”. **Good** — `mcq-1fb3a71cd2f59f040167dcde` pairs each percentage with a different examination. |
| Only the key explains itself | `mcq-0af80d9e5951ed14752b3789` gives its own reason after “as”. `mcq-52919ee9b949f047034c8ca0` uses “since”. Compare `mcq-38291965ee27947e59371896`, where every choice gives a reason. |
| Only distractors use absolutes | In `mcq-075934150905206a93ff7f1d`, “regardless” singles out a wrong answer. The parallel schedules above avoid this cue. |

**Check.** Balance stored keys across A–D in each practice batch, or A–E for five choices. Rotate positions so their counts differ by at most one. For a batch of shuffled Hazzard practice rewrites, compare the stored key’s character count with every choice after trimming outer whitespace. Count a tie for longest as first in length rank. Each changed batch and chapter must have 22% to 40% of its keys in that rank, with limits rounded to whole questions. The 14 official sittings range from 11 of 50 to 20 of 50, with 335 of 1,100 overall. The individual ban on a uniquely longest key still applies. Check each changed chapter and the batch, grouped by choice count. A chapter group of eight or more also fails if any position exceeds 40% rounded up. The batch containing `mcq-46644f55b2fbd697efeaa5d0` spread keys 5, 5, 4, 4. Compare the B cluster containing `mcq-1dddbf5cbecf18ddb2743abe`.

## Filing questions

**Check and read.** Choose the chapter and topic from the tested decision and the teaching reference. Assignment and release checks use [the same chapter map](../data/mcq/chapter-topics.json) for primary and additional topics. A single named chapter fixes the filing. If the reference names several chapters, file under a cited chapter that teaches the decision. Keep Harrison chapter numbers distinct from Hazzard and file Israeli legislation, procedures, circulars and yearbook material under their own source. A related study link does not change source ownership.

## Opening and option explanations

**Check and read.** Every active explanation, including every official item, opens with a bold concept and keyed point in one or two plain sentences of at most 40 words. Follow with supporting detail. Compare `mcq-38291965ee27947e59371896` with the overlong opening in `mcq-01c74c02d735c6062fec1fb3`. A standalone fixed-letter answer such as the one on `pq-fa27e409c59190a6` is prohibited. Name the answer by content. The reader supplies the current result and letter.

**Check.** Give one consecutive block per choice, in stored order, with the same text in `explanation`, `explanationParts` and `optionRationales`. The reader presents them in on-screen order. Use `**A. <exact option text>.** Reason.` or the Hebrew letter sequence. Copy every byte including formatting and invisible marks. An existing terminal period supplies the closing period. Compare the intact marks in `mcq-fdc8c662ef0d9ba8cca8ec07` with the stripped italic markers in `pq-cc5f0ce5d1a2506f`. No missing or blank blocks. Compare `mcq-38291965ee27947e59371896` with the unstructured review `pq-fa27e409c59190a6`.

**Check and read.** Start each English reason with a capital or number. Give one or two complete sentences. State the deciding fact and why it supports the key or excludes the distractor, such as a reversed direction, other population, wrong threshold or a true fact answering a different question. A short specific reason can pass. An unsupported restatement fails even when long. The screen combines brevity with causal, numerical or contrast signals and known filler. Compare the concrete adverse effect in `mcq-bb6e805087c5876543ba01e2` D with “This matches the human evidence” in `mcq-10df7b76df38a9f088ca263b` B, the brief restatement in official `mcq-29b5d2cb0031081c25ada235` C and the lowercase start in `mcq-0d3ff64837468b8681ddccff`.

**Check.** Put every page number on the single final Reference line. Keep the deciding number, threshold, mechanism or population in the reason. `mcq-79bfe3e8ec7ff4a5fc6fbe82` cites two books together at the end. `mcq-765f7737231c2578f2a85a38` interrupts a reason with page numbers.

## Trap, key note and current practice

**Check and read.** After the blocks, use these sections in order, separated by blank lines.

- `Trap:` or `מלכודת:` names a tempting distractor by content and explains why it fails. Leave a blank line after it. Compare the wrong mechanism in `mcq-38291965ee27947e59371896` with the weak content match in `mcq-005ee8f87adc36c891e43a8b` or missing separator in `mcq-0081f896ab2a7645732697e6`. Review translated alternatives and all-accepted questions by meaning.
- `Key note:` or `הערת מפתח:` explains a genuine source conflict or a multiple-credit official key. For every multiple-credit question, give one note explaining the cancellation or extra credit, then state which choice or distinction the evidence supports. Start with the exact accepted letters in paper order and the scoring decision. For example, “The key accepts א, ד. An answer was added on appeal.” The reader remaps these letters if choices are shuffled. Distinguish full credit from extra answers. Say when the original key already awarded credit or when only a published key survives. Follow the decision with a substantive statement of the supported choice or the clinical distinction the evidence permits. Read that statement against the cited source. Do not invent a reason for the grading decision. If a practice item follows newer guidance, explain Hazzard’s version here and give its page only in the final reference. `mcq-186034b9ada01a15d0310a5d` separates the key discrepancy from its citation. `mcq-0455ddd0fbd88a1d8794fc36` needs its inline page removed.
- `Current practice` identifies a replacement treatment, drug limit or schedule, its source and year. State what was taught at the time. Compare `mcq-fd265aa00a76f0d393b73d2a` with the missing year in `mcq-834756aabc08598d8f45a7f5`.

## Language, units and references

**Check and read.** English for Hazzard, Harrison and articles. Hebrew for Israeli law, Ministry procedures, circulars and Hebrew statistical yearbooks. Match the underlying source, independently of the stem's language. A Hazzard item that cites an Israeli Ministry of Health guide, named in English, in its Current practice and Reference lines stays English, as in `mcq-ab96baf450b712421bf07a2e`. Compare law item `mcq-ece2bd90f12d03c630b999f9` with English law explanation `mcq-9356163afe4cd0cf36ad01a6`. End with exactly one `Reference ·` or `אסמכתא ·` line giving the real source and usable locator. Compare `mcq-38291965ee27947e59371896` with the missing line on `mcq-fdc8c662ef0d9ba8cca8ec07`.

**Check.** Practice stems and choices must not name a source. Keep source talk out of teaching prose and name choices by content. Compare `mcq-b29178ae97ecdf8185ee3ec3` with the Beers cue in `mcq-16e3cb868a94d1eb9e7cffcb`. Write relations in words throughout authored material, including “below”, “at least”, “about” and “sevenfold”. Compare `mcq-38291965ee27947e59371896` with the symbols on `mcq-19128471fccacb87ec9849ba`. Use Celsius and metric units. Compare `mcq-38291965ee27947e59371896` with `pq-01202ba7a23020aa`. Expand abbreviations at first use and link the expansion. Inspect the unexpanded CSF on `mcq-fdc8c662ef0d9ba8cca8ec07`. The screen catches unintroduced uppercase runs. Review shorter forms, links, capitalization and clinical notation by eye.

**Check.** Cut US-only coverage, cohorts, services and figures even when qualified. Use current Israeli data where relevant. Preserve an immutable official quotation exactly, such as the country named in `mcq-f603c1f000f2b50035e3edce`. An active practice choice carrying Medicare, as illustrated by retired `mcq-2c112419b704cf2ee7c61fc6`, requires rewriting. Only the exact official heading is exempt inside an explanation. Its reason remains subject to the check.

## Official questions and display

**Read.** The exam paper governs the exact text of official stems and choices, including punctuation and word order (Eias's ruling, 14.12.2026). For an ambiguous text layer, read the rendered paper page. Preserve the printed meaning, including comparison signs, negation, units and direction in mixed Hebrew and English. The explanation heading must reproduce the restored option text.

**Check.** Ordinary official edits are confined to the three explanation fields. The sole exception is an approved restoration matching an allowlist entry for that ID and field, with the exact previous text, printed text, paper filename and page. An option entry identifies one position. A missing table, a misplaced option header or an incorrect key-source label requires an exact allowlist entry with the old fields, replacement fields and paper or key page. An incorrect topic or chapter needs a separate exact classification entry naming the tested concept and the basis for the correction. Keys and accepted sets remain fixed. Keep an existing correction of a paper misprint. If that line also needs a restoration, record both the literal paper line and the exact approved result. For a repeated laboratory table, match the old and corrected table exactly to the entry for its stem. An approval for a stem or one option cannot authorize changes to another field. Preserve the full ID sequence, question and option order, choice meanings, key, accepted set, source and sitting. No `sourceChecked` or `content_changed`. Preserve the 100 subspecialty questions and the basic-track additions 101–150, their scoring eligibility and accepted overrides. Keep generated `BASIC_SITTINGS` and the per-sitting all-accepted counts in `validResult` aligned. Keep every accepted answer on `mcq-9ede49a4be37835024268ced`. Reducing it to a single key would lose credit.

An official item with only two- or three-letter uppercase choices still requires a Trap. Name an actual rejected abbreviation with the same capitalization and explain the specific error. In the Valsalva item, TR can identify the rejected choice. The key alone cannot.

Only `mcq-1b9947447ef263b529e44bd0` (2020 Q62) and `mcq-3d120d60b44ebbce0e55c23d` (2024 May basic Q117) may omit a Trap. Their reasons and citations still have to pass.

**Read on screen.** Keep the mark, letter, period and full choice in one bold heading, larger than the reason, with the mark and letter larger again. Check the complete HAND GRIP ending on `mcq-29b5d2cb0031081c25ada235`. A label alone on a line is wrong. Verify left-pointing arrows in 2022 subspecialty Q20 and Q26, 2023 subspecialty Q34 and 2023 basic Q132. Preserve U+200F and the printed comparison positions on 2022 basic Q144 A/B and 2023 basic Q141 B. Losing those marks can reverse the comparison.

**Check and read.** The fixed phone screens in `vet_pr.py` include the Fried item above, the mineral-oil arrow on `mcq-0b0784b75b4373eb612a632d` and a Harrison review item. Keep the English tail with the choice as in the full Fried wording. Leaving HAND GRIP in the reason would fail. On a bank-wide explanation change, measure every rendered heading against its answer button on every non-retired item with structured explanations. Check missing blocks separately.

## Revisions and enforcement

**Check.** Practice rewrites retain ID, order and kind. Correct a filing error only to a source chapter named in the Reference. Preserve the old chapter as a study link when a review question is also used for related chapter practice. Mark wording and key changes with `content_changed: true` and `sourceChecked` containing source, locator, release, verified outcome and a new timezone-aware past `changedAt`. An earlier answer retains credit. Compare the revision record on `mcq-30c82a2cc97c7930197d674a` with the error of attaching practice metadata to the official item `mcq-29b5d2cb0031081c25ada235`.

A previous date without a time covers that whole date in Israel. A replacement timestamp must fall on a later Israeli date. When the previous value includes a time zone, compare the two instants.

**Read.** Record VERIFIED when checked. For CONTRADICTED, record the evidence locator and re-key or retire the practice item. Preserve official keys and explain the conflict. For NOT IN HAND, keep the item unchanged after searching every source folder. Re-read newer upstream wording before applying a patch. Record changed IDs, removed cues and source findings by chapter. A reviewer reads every changed item before merge for difficulty, plausibility, scope, factual support and actual teaching value.

**Check.** The generator runs the repository check against the base. Push and vet use the trusted copy from main, with the independent official guard pinned in `ext_write.py`. A branch cannot relax its own gate. Changing a protected checker or its allowlist requires coordinator approval of the exact base and head.

The [pending file](../data/mcq/standard-pending.json) lists non-retired failures by rule and ID. An edited explanation must pass the explanation rules. Rewritten choices and stems must pass their own rules. Adding, transferring or retaining a resolved entry fails. Fixing the italic header on `pq-cc5f0ce5d1a2506f` removes its listing. Moving that listing to `mcq-38291965ee27947e59371896` fails.

Run `python tools/question_standard.py --base-ref origin/main --write-pending` to remove resolved entries. Then run the same command without `--write-pending`. For an exported tree, supply an independent `--base-root` or `READER_BASE_DIR`.
