# Warraq 0.4 · author-workflow review

This release makes the draft editor behave more like the Office layout people already know, rather than introducing a different style of navigation. It retains Warraq’s local book files, chapter outline and source tools. The ribbon grouping and Arabic tab names follow the conventions described in [Microsoft’s guide for new Word users](https://support.microsoft.com/ar-sa/word/word-for-new-users) and [Word keyboard guidance](https://support.microsoft.com/ar-sa/accessibility/word/keyboard-shortcuts-in-word); no Office code, art or templates are used.

## What changed after walking through a real book

| What a new author needs | First route in 0.4 |
|---|---|
| Open an existing book, begin a new one or try an example | **ملف**. File operations now sit together. The title and save status remain visible. |
| Format a paragraph, add a heading or insert a common phrase | **الصفحة الرئيسية**. Formatting, paragraph direction, styles and clipboard commands are grouped. **عنوان فرعي…** is a visible command. ﷺ, صلى الله عليه وسلم, رحمه الله and رضي الله عنه each take one click, preserve selected text, and can be undone. |
| Find a line already written | **بحث في الفصل** in Home or View, or **Ctrl+F**. Jumps to the actual occurrence, even when part of it is bold. Searches the active chapter’s editable text and headings, not attributed boxes, notes or the whole book. |
| Insert different kinds of source material | **إدراج** distinguishes **آية أو سورة**, **حديث أو اقتباس من مصدر** and **اقتباس يدوي**. Factual locators and the named edition are readable before insertion. Personal quotations sit under **اقتباساتي**, not in the book library. |
| Use only part of a narration | Read-only full text, with separate **إدراج الحديث كاملًا** and **إدراج الجزء المحدد**. The second stays disabled until a continuous selection contains whole words. The shorter citation includes omission marks and an excerpt label. The words themselves are not editable. |
| Disambiguate two results with the same hadith number | **الكتاب (اختياري)** limits the printed number search to a book such as **كتاب الإيمان**. Results can page forward and back, so a later matching record remains reachable. The Turkish Muslim edition and the Bukhari edition have separate search collections and named locators. |
| Work with the paper, volumes, contents or reading view | **تخطيط** for trim, margins, book cover and volume boundaries; **مراجع** for notes and contents; **عرض** for the navigation pane, zoom and reader. **فهرس المحتويات** also remains visible beside the chapters. |

What the audit caught: narrow-window navigation needed more room, layout was mixed with navigation, and the old write-stage controls and Insert pop-up overlapped in purpose. This build uses the existing pane for chapter navigation and details, keeps the paper wide and groups actions into the ribbon above it. Keeping native right-click menus makes basic clipboard and chapter operations work where a writer expects them. F6 goes between editor and ribbon; physical left/right arrows move across RTL tabs.

## Two examples, for different purposes

- **دفتر الفوائد** is an original, editable manuscript with an introduction and 12 chapters across three volumes. It has sourced Quran and hadith examples, an exact excerpt, a full record, notes, nested headings, a chart and a short LTR passage. The volume boundaries and chapter Word/PDF export are real. Opening it creates a new local book; existing books are unchanged.
- **كتاب لاختبار الأداء** uses seeded synthetic prose in 100 chapters. In the desktop check it opened as 254,995 words, 700 notes and four volumes with only the active chapter mounted. Use it to test your own typing, navigation and export. It is not a 1,000-page layout guarantee; 1,000 refers to a 250-words-per-page workload approximation. No pictures are included in that benchmark.
- **معاينة مثال للترجمة** shows two Arabic paragraphs of this sample beside a draft English version. It is a review example only. The app has no translation service, does not edit or save a translation from this dialog, and does not send writing anywhere. Existing translations in older backups stay in their prior archive, outside the main writing flow.

## Scale and verification

On the tested Linux x64 cloud machine with Electron 45.7, the 100-chapter benchmark measured **18.5 ms p95 typing-to-next-frame** across 35 inputs, **156 ms p95 chapter change-to-frame** across 25 switches, and **2.44 s** from clicking whole-book Word export to saved file. Roughly 3.43 MB of chapter data were loaded lazily; a single chapter edit changed one content object. These are timings from one measured run, not promises for another PC or for manuscripts containing large images. Reproduce with `npm run build && npm run benchmark`. The baseline for a single giant chapter is worse; chapter-internal chunking is a future performance task, not part of the ribbon release.

Rendered chapter PDF pages were also inspected for cover legibility, Arabic text and the omission markers. The desktop suites cover normal writing, native clipboard and chapter-menu operations, search and right-to-left keyboard selection, citation checks on save and backup restore, and real Word/PDF export. The original Quran selection including the opening-basmala fix and recovering deleted chapters are carried forward. Docs distinguish the edition text from lookup normalization; the installed app has no runtime corpus downloads. Tests on a clean desktop profile do not establish Windows IME behavior, physical print behavior, or page fidelity in Microsoft Word. Use the matching Windows build run for installation results.

Still out of scope: full Word editing/round-trip import, a manuscript-wide tracked review workflow, full-book paginated PDF, advanced spreadsheet functions, cryptographic signing, and more collections without pinned, licensed classical text. For the next release, the most useful work after feedback on this ribbon is editable per-paragraph formatting and a paginated Arabic print preview, before adding another layout system.
