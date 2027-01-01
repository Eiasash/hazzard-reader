# Reader contributors

Use [CLAUDE.md](CLAUDE.md) for site behaviour, implementation owners, data protection, verification and release procedure. Its part on saved data, offline use and the study log is [docs/STORAGE_AND_OFFLINE.md](docs/STORAGE_AND_OFFLINE.md). Resolve a conflict against the current assignment and the actual code before editing.

For question authoring and explanations, follow [the question standard](docs/QUESTION_STANDARD.md).

## Review

**One look for each pull request.** There is no second round, so write every finding into the first answer, the most harmful first. Do not stop at two.

**A finding** teaches the wrong thing, loses his work or wastes his study time. Judge by [the law of every verdict](CLAUDE.md#by-eye-and-in-use): does it help him study? Give the place, what is there, what should be there, the source or the steps to reproduce it, and which patient, which exam question or which screen it harms. A page that does not make sense to a doctor seeing it for the first time is a finding ([By eye and in use](CLAUDE.md#by-eye-and-in-use)). Skip personal taste and speculative refactors.

**A release of questions.** Read first the lines that the pull request lists under “Read these lines first”, then as many changed explanations as you can. The text of a question stands in `data/mcq/all.json`, field `explanation`; `explanationParts` and `optionRationales` repeat it word for word. Look for a sentence after which a doctor would treat a patient or answer an exam question wrongly:

- a condition is missing (kidney function, weight, bleeding), or an exception;
- a number stands without what it counts;
- “only”, “never”, “always” or “at once” says more than the source;
- a list reads as complete and is not;
- a true fact stands under the wrong drug, test or heading;
- “It would be right if ...” lacks one of its conditions;
- What’s new (`data/changelog.json`) gives away the answer of a question.

**A change of the code.** Answers, marks, place or settings that get lost, also offline, in the installed app and after an update; wrong counts; a screen that cannot be left; a control that does not do what it says.

**Generated files, not to be read:** `asset-list.json`, `offline-packs/`, `data/mcq/chunks/`, `data/mcq/sittings/`, `data/mcq/search*`, `data/search*`, `data/drug-*`, `data/mark-units/`, `data/mark-unit-registry.json`, `data/memory-aids*`, `data/reader-*`, `data/teaching-evidence.json`. A fault in one of them is a fault of its generator in `tools/`.

**By design, no finding:** the length of an explanation; misprints of the official papers and of the printed Harrison questions, which stay and get a note; Back steps to the previous question inside a set; two filled source toggles mean that both are on; a first-try percentage shows only from 10 answers.

Review the actual changes and evidence against the trusted main-branch checks. Follow the [pre-merge stop](CLAUDE.md#build-and-release). A passing build or a READY report does not authorize a merge. Keep private records and identifying examples out of the repository.
