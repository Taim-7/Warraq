# Product and engineering plan

This is the historical v0.1 browser prototype record. For the Windows desktop direction see [current requirements](REQUIREMENTS.md) and [implementation notes](DESKTOP.md).

## Decision: build the Arabic workflow, not another text engine

The most useful first test is whether an author can move a quotation, keep the right citation attached, regenerate the contents, and send a readable book to an editor without making a second copy by hand. A ribbon full of formatting commands does not solve that problem.

| Option | What it buys | What this project would own | Decision |
| --- | --- | --- | --- |
| Fork [storytold/wordcraft](https://github.com/storytold/wordcraft) | A Rust word processor with existing document and layout work. The project states MIT **or** Apache-2.0 for its code. | Maintaining a desktop fork and integrating Arabic citations, direction, translation and export throughout it. Assets and branding would need separate checks. | Revisit if native page layout becomes the overriding goal. No code or artwork taken. |
| Start from a bare editable HTML element | A very small demo. | Structural schema, selection, composition, paste, undo, stable note anchors and paragraph splitting. | Reject: these are exactly the places where silently losing a reference is costly. |
| Build an Arabic interface on [Tiptap’s MIT editor](https://github.com/ueberdosis/tiptap) / [ProseMirror](https://prosemirror.net/docs/guide/) | Transactions, rich text and [per-paragraph direction](https://tiptap.dev/docs/examples/basics/text-direction). | Book structure, reference data, typography, review and export. | Chosen. Keep the manuscript independent from the page preview. |

For the next comparison, run the same Arabic fixture through this editor and a native engine. Compare omitted or moved notes, direction, line breaks, field updates and the amount of manual cleanup. Do not switch merely because one UI looks closer to Word.

## What 0.1 stores

- **src/book.ts** defines a versioned project, validates imports and derives Arabic citations, sources, chapters and translation states. The project is the source of truth. Exported files are not round-trip containers.
- **src/editor.ts** defines the inline footnote atom and heading IDs. A note moves with its text. Its visible number is derived from document order after transactions and initial load. A source can be reused without changing the earlier page or volume. Reuse is a copy, not a live link between citations.
- **src/storage.ts** saves locally after idle time and on page exit. A detected edit in another tab forks a copy. This is a safety net, not a transactional database, lock or merge protocol.
- **src/main.ts**, **src/view.ts**, **src/shell.html** and **src/style.css** implement the Arabic workspace. The paper is continuous so editing does not move the caret between separate page elements.
- **src/preview.ts** generates a cover, linked contents, endnote links and print styles. **src/word.ts** uses [docx](https://github.com/dolanmiu/docx) to write a separate native Word representation. The Word contents list is generated at export with hyperlinks and PAGEREF fields; it is not a Word TOC field that can discover headings added later in Word. Word lists currently use visual prefixes. Fonts are bundled for the app, not embedded into Word documents.
- **scripts/build.mjs** builds a single offline file from pinned packages and local Arabic font subsets. It embeds dependency notices and a restrictive content-security policy. No cloud credentials, telemetry or automatic uploads. The development server binds to loopback only.

## Translation without losing the Arabic

A top-level heading anchors one review unit. Text before the first heading is a separate opening unit. Each draft records its source snapshot, including notes. Changes to the source text or citation invalidate approval; formatting alone does not. The old source remains available to compare. Replacing a heading can create a different identity, so retain project backups before restructuring. A backup can contain older text and should be treated as private.

The first version provides a copyable prompt and side-by-side review. It makes **no model calls**. If external assistance is wanted later, first show which chapter, notes and glossary would be sent, to whom, and at what expected cost. Require explicit consent for each submission. Keep credentials out of browser bundles and manuscripts. Treat pasted text as data, flag omitted references, preserve quoted Arabic and never auto-approve a translation or claim it has been authenticated.

## Next milestones, in order

1. **Safe long manuscripts.** Test 10-, 100- and 300-page Arabic fixtures with mixed Arabic/Latin punctuation, vocalisation, nested lists and long footnotes. Measure typing latency, memory and recovery. Replace whole-book rescans and synchronous browser storage with incremental indexing, IndexedDB, revision snapshots and a reliable local-file save option. Add a recovery view for orphaned drafts. Gate: no missing text or citations after reordering, reload, undo or a storage interruption.
2. **Print and Word fidelity.** Compare the same files in desktop Microsoft Word on Windows, LibreOffice and browser print. Add native list numbering, mirrored binding margins, odd/even headers, configurable numbering, chapter resets and widow control. Evaluate a paged layout engine with measured footnote carry-over before claiming print parity. Gate: stress cases for a long note spanning pages, multiple markers on one line, mixed RTL/LTR numerals and an updated contents page.
3. **Book tools.** Add linked source records with edition-specific locators, a preview before changing all citations, indexes for verses and hadith, and Arabic search that can ignore diacritics without rewriting the source. Explore licensed, versioned reference datasets only after provenance and redistribution review.
4. **Import and review.** Implement DOCX import separately with a loss report, including unsupported fields, tables and tracked changes. Preserve the original file. Add review comments, translation glossary, source diffs, missing-marker checks and bilingual export. Gate: fixtures retain headings, Arabic diacritics, note anchors and direction, or clearly report the differences.
5. **Optional distribution.** Consider desktop packaging or an installable local web app after the storage and print decisions. Do not add accounts, sync, external AI or hosting by default.
