# Warraq 0.13: print pages and writer controls

This update follows the tested 0.12 writer review. Old manuscript, backup
and draft data remain readable. The review uses disposable local profiles and test files.

## Writing

- **Home** is for formatting and Find. **Insert** covers chapters, structural
  breaks, illustrations and a quotation you type yourself. **References** is
  the only ribbon tab with Qur’an, Sunnah and Book library. **View** separates
  Continuous reading preview from Print pages and contains Examples. Save
  backup stays under File. Context and keyboard commands remain available.
- **App settings** (gear or File) saves System, Light or Dark, language,
  keyboard focus, Home shortcuts and optional Ctrl+wheel zoom. Enter an
  exact **70–160%** in the draft footer, use +/−, or press Ctrl++/Ctrl+−;
  Ctrl+0 resets. Zoom is not a page-size, font-size or print setting.
  Dark mode leaves exported paper and reading-view pages as paper.
- **Heading 4**, **Subtitle** and **Pull quote** are in Home styles and in
  the editor's right-click paragraph commands. You can add a new heading
  from the context menu or apply a style to the current paragraph. Heading
  4 is structural; choose **Through level 4** if minor headings should appear
  in the contents. The other two are visual styles, not citations. DOCX
  exports the native fourth heading and explicit styles; reimport recognizes
  those styles and Word's built-in Subtitle, not arbitrary Word templates.
- Drag a chapter by its handle onto the top or bottom half of another row.
  The equivalent is **Move chapter up/down** on right-click or **Ctrl+Up/Down**
  on a focused chapter. The introduction stays first and a volume cannot
  be left empty. Export and Reader use the saved order. **Undo chapter move**
  in the chapter pane reverses the latest structural change in this session,
  without undoing newer edits to the chapter text.

## Pages and covers

**Continuous reading preview** scrolls the book's text. **Print pages**
scrolls through a virtual stack of actual PDF sheets. The normal draft
remains continuous; Ctrl+Enter creates a real PDF/Word break. The chapter
proof starts at sheet 1 with no cover or contents; use Whole book or Current
volume to see actual physical sheets in those scopes. Nearby pages render
as needed rather than loading a canvas for the whole book.

Use **Export → Selected sheets · PDF**, or in Print pages select **Save selected pages as PDF**. Enter, for
example, 17–19. These are physical sheet numbers in the selected scope,
including covers. Original printed folios remain as shown. If the scoped
book contains licensed text, a required acknowledgement leaf outside the
range is included and disclosed. Links to omitted sheets may not work.
Print the saved PDF if page placement must match exactly. Word can
repaginate from the native Word document and offers its own print ranges;
Warraq does not claim a page-exact DOCX slice.

The **PDF** cover and body have the same A5/A4 trim and generated artwork
reaches the edge. Uploaded cover pictures fill the sheet without distortion
and can crop at its edges. Leave a safe area for any integral text. Word
keeps an editable title cover, not the PDF's identical full-bleed artwork.
A physical printer still needs to support edge-to-edge printing.

Double-click the header/footer area in the draft or a real proof sheet,
or use **Layout → Header and footer**. This edits one book-wide header and
footer for body pages; the page number remains automatic and the PDF cover
has neither. Word has native running fields. This update does not add
different odd/even or per-volume running fields.

## Typed notes

Use **References → Insert footnote** and pick Explanation (E), Translator's
note (T), or Reference (R). The note has its own editable inline anchor,
and the series count independently in document order within each chapter.
A detached copy gets a distinct note identity. Ordinary numeric notes and
linked source records remain intact.

In PDF, the three groups print at the foot of the sheet, consistently
styled, in E → T → R order. Warraq verifies that each typed note destination
is on its marker's physical page before saving. Only chapters with typed
notes need the custom page composition. If an intact block and its notes
will not fit a sheet or the placement cannot be verified, the app explains
the problem and does not save partial results. Split a long paragraph or
use native Word. Print the verified PDF to avoid a printer repaginating
those groups. Legacy PDF chapter-end notes are not converted.

DOCX uses native bottom-of-page notes and custom reference marks. Its
pagination is controlled by the Word viewer; it does not promise the same
E/T/R grouping repeated on every physical page as the PDF. LibreOffice
testing found that this build can duplicate custom call-site marks even in
its own exported standard DOCX; the separate note text and anchors remain
native. Microsoft Word itself was not tested. See [typed-note interoperability](TYPED-NOTES-0.13.md).

## Translation, sources and import

**Auto translate** explains the difference between installed model discovery
and permission to generate. If Ollama cloud is enabled, Warraq gives the
Windows setup steps and offers **Recheck** after fully quitting and
restarting Ollama. Warraq verifies the loopback service again before
generation and does not fall back to cloud. Actual local testing used an
installed Qwen3 4B on ordinary sample prose and verified that manuscripts
and existing drafts did not change.

The Qur’an picker retains the short Tanzil link; the full dated source
notice is kept in Source acknowledgements, copies and applicable export.
[Tanzil's official terms](https://tanzil.net/docs/text_license) call for
preserving its text and identifying its source. Sunnah now searches all
Nine Books offline. It adds 4,336 al-Tirmidhī, 3,545 al-Dārimī and 27,757
Aḥmad edition records from [Samt’s pinned classical release](SOURCES.md),
with printed volume and page evidence. Nineteen blank upstream rows are
not presented as quotations. Record counts are not counts of distinct
hadiths. Modern editorial apparatus and grades are not bundled.
**Open Dorar** opens the [official site](https://dorar.net/hadith) in the
system browser without sending the search or manuscript text. Warraq
does not fetch or guess ratings. The [Dīn al-Haqq portal](https://din.hk/sunna/)
has a 35-title catalogue, but no clear third-party redistribution
permission or supported stable feed was established. No extra collection
is implied. A later optional grading view should name the scholar and
preserve documented disagreements without modifying the narration.

Word reimport now retains this version's typed note series and named styles.
Unknown custom note markers remain literal with a warning rather than
being reclassified. Existing selectable-text PDF import and its layout and
Arabic-vowel warnings are not a guarantee of fidelity; scans still need OCR.

## References and verification boundaries

- [Word Navigation pane](https://support.microsoft.com/en-us/word/use-the-navigation-pane-in-word),
  [header/footer editing](https://support.microsoft.com/en-us/word/edit-your-existing-headers-and-footers-in-word),
  [Print Layout views](https://support.microsoft.com/en-gb/word/use-word-views-to-read-or-edit-your-document)
  and [Word print ranges](https://support.microsoft.com/en-us/word/print-a-document-in-word)
  were compared as author workflows, not used as a checklist clone.
- [Electron's actual print APIs](https://www.electronjs.org/docs/latest/api/web-contents/)
  and [Chromium print margin boxes](https://developer.chrome.com/blog/print-margins)
  give preview and PDF export the same layout. Pagination does not trust
  incoming manuscript HTML or internet services.
- [Ollama's local setup and cloud configuration](https://docs.ollama.com/faq)
  confirm how to keep the existing local model route private.

Linux Electron drove the actual editor, PDF proof and outputs. Native file
choosers were supplied disposable fixtures. These checks did not cover a physical printer, the Microsoft Word UI or Windows.
