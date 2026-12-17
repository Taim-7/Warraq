# Warraq 0.12: second writer workflow review

This is a review candidate, not a new Windows release. The checks below start from
clean, throwaway profiles at 760 × 550. They use the Electron UI and real rendering,
not screenshots of a website or only a trace of internal functions. Native file
pickers receive already-chosen synthetic/public local fixtures in the tests. No
private manuscripts or personal workstations were accessed.

## What changed after the review

1. **Find comes back to the manuscript.** Before the fix, after a successful
   cross-chapter jump, pressing Ctrl+F and then Escape closed the search but moved
   focus to the window body. Keystrokes could not continue the writing task. Now
   Escape from either the query or a result, and closing with ×, restore editor
   focus at the exact previous selection. Cross-chapter searching remains
   diacritic-tolerant without normalizing the displayed prose.
2. **The PDF review warns about detached Arabic vowel marks without guessing.**
   The original importer flagged only four pages in the 26-sheet publisher
   sample. It extracted detached marks on physical page 5 but did not flag that
   page. The candidate reports 22 pages with possible detached marks, including
   page 5, and the row goes to the exact imported section. Those flags are not 22
   proven errors. Intentionally isolated marks can be flagged, and wrongly
   mapped letters may look plausible and go unflagged. The new check does not
   change, discard or reattach the extracted marks. It does not perform OCR.
3. **The imported-book report no longer hides its next step.** On the same
   laptop-sized window, expanding a real PDF's review list used to push Continue
   editing out of sight. Now the page review is near the top and Continue
   editing stays visible; one content area scrolls independently. Both the
   summary and the action are reachable without first scrolling a long list.
4. **A closed source picker cannot run a pending search.** During the complete
   writer flow, switching from a filtered Sunnah collection to Books sometimes
   produced a renderer error. Delaying that exact queued search reproduced the
   error on demand. The retired picker now does nothing, and the writer stays
   focused in the new library. Active filter searches and deliberate online
   reading are unchanged.

## Walkthroughs and results

| Writer task | Checked result and boundary |
| --- | --- |
| Start and bring in a manuscript | New book and Import Word or PDF are separately visible, with backup/example/library secondary. Independently generated Arabic DOCX (not Warraq's own export) retained two chapter headings, a nested heading, editable footnote, diacritics, and an LTR line containing Arabic. The original matched byte for byte. Complex layout, semantic lists, revision history, pictures and table grids are still not a faithful round trip. |
| Compare a PDF against the original | The privately tested [Hindawi edition of al-Jāḥiẓ's الحنين إلى الأوطان](https://www.hindawi.org/books/25703937/) had 26 physical pages. Checked the opening prose and a printed note on physical page 5; the excerpt remained readable but some vowels were detached and the PDF notes were plain text, not linked Word-style notes. A separate six-line two-column Arabic fixture with heading, mixed numerals and footer preserved right-column-before-left order and exact text. A raster-only copy of two actual Arabic pages produced an actionable OCR message and did not create a blank manuscript or change the open book. Selectable text is necessary, not proof of good extraction. |
| Add and check quotations | Qur’an opens 114 surahs immediately; Sunnah opens six installed collections (and All collections); Book library has the books, imported books and personal quote views. Local pickers do not query Shamela. The actual read-only Shamela test with a public search returned two editions of Zād al-Maʿād. An excerpt remained exact in the paragraph and kept the printed locator distinct from the digital page ID (1/493 vs 459 in the selected edition); a deliberately selected full page of 1,288 characters also remained exact. Inline or boxed display and the reference controls preserve the source record; DOCX notes and PDF destinations were tested. This is not an offline mirror or complete catalog guarantee. |
| Find and proofread | Found the exact vowel-marked text in another chapter using an unvocalized query. English chrome stays LTR without forcing Arabic prose LTR. Arabic affixed words, British English, ignore/custom-dictionary and correction were tested. Locked source text and its reference survived review. Findings are spelling suggestions, not grammar or quotation checks; search intentionally excludes footnotes and quotations in cards or source atoms. |
| Judge the finished pages | Print pages displayed actual A5 trim (148 × 210 mm), changed between whole-page and width views, and showed the next page after a real page break. Word stored native page breaks and note references; PDF had the text on separate physical pages. The writing view is continuous and does not claim editable on-page pagination. Word and PDF can paginate differently, and PDF still prints chapter-end notes rather than page-foot notes. |
| Recover and translate | Restored a disposable book from the dedicated Trash. The permanent-delete screen refused the wrong confirmation and the original file and standalone backup were unchanged. Local cloud-disabled Ollama 0.40.22 discovered the installed Qwen3 4B model, generated ordinary Arabic-to-English paragraphs on the isolated QA computer and kept the Arabic manuscript unchanged. The test edits and saves the generated draft before running a batch; the revised sentence and existing author draft are protected from replacement. Automated coverage tests unavailable/blocked and local-only modes, cancellation and resume separately. This is not validation of religious translation or the author's hardware. |
| Check visual objects that matter to books | Figures and tables locates objects in another chapter and flags pictures without alt text/captions. A table headed onto later physical pages repeated its column headers in PDF and stored the native repeat-header option in Word. A whole Excel sheet or PowerPoint layout has no role in that writing task. Table/caption editing and PDF accessibility remain separate from adding a chart. |

## What is worth doing next, in order

1. **Import review beside the original page.** Show the actual local PDF image
   beside the draft, make review flags reopenable and show the extracted reading
   order. Compare a small annotated set of Arabic prose, poetry, two-column
   commentaries and notes against their pages. Uncertain glyphs or detached
   marks must lead to review, not silent autocorrection. For scan support,
   benchmark an optional local Arabic OCR engine and show what is uncertain
   before accepting the result. This is the highest-value change because an
   unnoticed wrong word can end up in print.
2. **Publish long books with predictable notes and pagination.** Improve heading
   keep-with-next, isolated lines, binding/inner margin, section folios and real
   bottom-of-page PDF footnotes behind proof/snapshot tests. Keep the fast
   continuous editor by default until paginated editing is tested with RTL
   input, IME and large active chapters. The print badge and proof should remain
   explicit; don't show a fiction of live page numbers.
3. **Review reference coverage from the manuscript.** Add explicit navigation
   through matches and an opt-in scope for citation/footnote lookups, without
   treating locked source words as editable hits. Add the most useful missing
   convenience as a notes/references review feature rather than another ribbon
   tab. For high-assurance publication, check logical reading order and tags;
   a searchable PDF is not automatically an accessible PDF.
4. **Translate larger chapters with review before volume export.** Improve
   return-to-current-paragraph, review queues and project terminology first.
   Build an export report for anything not yet carried across (especially notes,
   quotations and images). Test with representative long prose and negation,
   including how the human edit survives new generation. No cloud assumption or
   claim of automatic theological accuracy. A separate spreadsheet or slide
   engine is not a priority.

## Primary workflow references

- Microsoft 365 Word for Windows: [Navigation pane](https://support.microsoft.com/en-us/word/use-the-navigation-pane-in-word)
  keeps headings, pages and results close; [heading styles](https://support.microsoft.com/en-us/word/add-a-heading)
  link formatting to structure. Warraq's chapters/volumes should preserve the
  same orientation without adding document switching or exposing a live page
  estimate.
- [Word pagination](https://support.microsoft.com/en-us/word/line-and-page-breaks)
  distinguishes keep-with-next, page breaks and widow/orphan behavior.
  [Footnotes and endnotes](https://support.microsoft.com/en-us/word/training/insert-footnotes-and-endnotes)
  are different print locations. [Citation source and style](https://support.microsoft.com/en-us/word/add-citations-in-a-word-document)
  is a useful model for separating formatting from original quoted text.
- Microsoft's [right-to-left editing](https://support.microsoft.com/en-us/office/languages/using-right-to-left-languages-in-office),
  [proofing language](https://support.microsoft.com/en-gb/word/set-up-or-change-the-languages-used-to-check-spelling-and-grammar)
  and [personal dictionaries](https://support.microsoft.com/en-us/word/add-or-edit-words-in-a-spell-check-dictionary)
  support independent UI and text direction, and explicit reviewed corrections.
- [Opening PDFs in Word](https://support.microsoft.com/en-gb/word/opening-pdfs-in-word)
  documents conversion into a copy and why footnotes and page elements may not
  reconstruct. Acrobat's [recognize scans](https://helpx.adobe.com/acrobat/desktop/create-documents/scan-documents-to-pdfs/recognize-text.html),
  [check suspect words](https://helpx.adobe.com/acrobat/desktop/create-documents/scan-documents-to-pdfs/fix-scanned-text.html),
  [reading order tool](https://helpx.adobe.com/acrobat/desktop/make-pdfs-accessible/fix-tags-and-reading-order/touch-reading-order-tool-pdfs.html),
  [reflow](https://helpx.adobe.com/reader/desktop/accessibility-features.html)
  and [accessible PDF structure](https://helpx.adobe.com/acrobat/desktop/make-pdfs-accessible/learn-about-accessible-pdfs/accessibility-features-pdfs.html)
  show why text recognition, correct order and visual layout need separate checking.
  This is not a claim that a particular Arabic OCR language is available in Acrobat.
- Practical cues from [Excel print titles](https://support.microsoft.com/en-us/excel/repeat-specific-rows-or-columns-on-every-printed-page)
  and [PowerPoint reading order and alt text](https://support.microsoft.com/en-us/powerpoint/make-slides-easier-to-read-by-using-the-reading-order-pane)
  already transfer to reference tables and figure reviews without cloning the apps.
- [Ollama model listing](https://docs.ollama.com/api/tags),
  [local generation](https://docs.ollama.com/api/generate) and
  [cloud configuration](https://docs.ollama.com/faq):
  discovery does not load or transmit manuscript text. Only the deliberately
  requested saved text goes to the opted-in, verified local endpoint.
- [Shamela's official read-only interface](https://shamela.ws/mcp-guide/)
  defines the specific search and read-back methods. Public smoke tests are
  explicitly opted into and the ordinary cases use disposable data.

## Repeat the review

After building, run node tests/writer-audit-workflow.mjs. Optionally set
WARRAQ_PUBLIC_PDF to a local copy of Hindawi's 26-page PDF from the publisher
page above (SHA-256 7d85e98838708abaef71a9211756888d231f84c904df1394be8737d9d7d88578).
For this one review, WARRAQ_RASTER_PDF was a raster-only PDF of the fifth and
sixth sheets of that same book, rasterized at 90 dpi. Neither file is in the
repo, source ZIP or automatic tests. WARRAQ_SCREENSHOTS is optional. The new
import warning and focus tests also run under the normal desktop gate.

The author scenario and changed source were exercised on cloud Linux Electron.
The previously merged 0.12 passed Windows CI. This review candidate is not
published and was not directly exercised on Windows, Microsoft Word, Acrobat,
a screen reader or a printer. Official reference docs
describe their workflows, not head-to-head tests in those products.
