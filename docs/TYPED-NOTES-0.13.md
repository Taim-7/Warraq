# Typed author notes

References → Insert footnote has a Footnote series menu. Ordinary numeric notes
are still the default. Choose Translator’s notes (T), Explanations (E), or
References (R) to give a note a separate series. The existing comment/book/
verse/hadith form still selects the way the note text is composed, independently
of its series. Right-click an existing note and choose Edit footnote to change
its text or series. Selecting a note in the chapter’s note list locates its
anchor. Series and note text remain part of the saved manuscript, not another
editor setting or a page-coordinate overlay.

The numbers are derived independently from reading order within the chapter.
Inserting an explanation does not consume a translator or ordinary numeric
mark. The anchor retains its ID through edits and chapter operations. Copying
and pasting creates a new anchor while keeping its note text and type. Ancient
or existing linked source receipts remain separate and immutable. Backups
keep the note type and typed anchor; older numeric notes have no new fields.

Word export uses actual page-bottom Word footnotes, with custom reference
marks and clearly labelled text rather than text boxes or appendix entries.
Word can continue a long footnote on another page as part of its normal
pagination. The ordinary Word numbering stays automatic and is not incremented
by a custom mark. This uses [the Open XML customMarkFollows attribute](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.footnoteendnotereferencetype.custommarkfollows?view=openxml-3.0.1)
and [native Word footnotes](https://support.microsoft.com/en-us/word/add-footnotes-and-endnotes).
The reference and note share a native ID. Warraq reimport recognizes its own
exact marked note headings. An unfamiliar custom marker remains literal text
beside the imported note and is reported rather than assigned a series.
As with other Word imports, citation formatting appears as text rather than
an inferred bibliographic record. The original Word file is not changed.

Coverage: mixed numeric and typed marks, edit/undo, rich paste before an
existing anchor, backup and restart, exact Word XML and bounded round-trip
import. Two synthetic physical sheets were checked in LibreOffice. Note
text and headings appeared at the bottoms of the matching sheets. This
LibreOffice build displays duplicated custom anchor marks even for an
independent document it exported and reopened itself. The Warraq Word part
contains one mark per anchor and one native body mark, not duplicate literal
markers. Microsoft Word desktop was not available for a direct UI check.
