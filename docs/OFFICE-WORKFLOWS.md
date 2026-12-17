# Office interaction notes

Warraq is a manuscript editor, not a replica of an Office suite or Acrobat. The context menu opens only on explicit right-click, the Menu key, or Shift+F10. Normal clicks continue to place the caret, navigate, or select controls.

| Reference | Adopted in Warraq | Not implemented |
| --- | --- | --- |
| [Word: Paste options](https://support.microsoft.com/en-us/word/control-the-formatting-when-you-paste-text) and [Navigation Pane](https://support.microsoft.com/en-us/word/use-the-navigation-pane-in-word) | Standard editing and plain-text paste, grouped formatting and insert commands, heading/volume expansion scoped to the clicked row. Formatting uses a selection instead of making the author reselect the same words. | No floating mini-toolbar, customizable Paste Special variants, or automatic reordering of manuscript sections. |
| [PowerPoint: Selection Pane](https://support.microsoft.com/en-us/powerpoint/use-the-selection-pane-to-manage-objects-in-documents) and [Align and Arrange](https://support.microsoft.com/en-us/office/graphics-visuals/align-or-arrange-objects) | Picture editing and move-up/move-down for block objects. Undo restores the original order. An object cannot be moved above the opening chapter title. | No layered, overlapping, grouped, or freeform canvas objects. Warraq uses document order, not slide stacking order. |
| [Excel: Create and edit a chart](https://support.microsoft.com/en-us/excel/get-started/create-a-chart-from-start-to-finish) | A table or bar figure offers **Edit data and display** on its own menu. Warraq still exports these figures to Word as editable tables. | No spreadsheet formulas, live workbooks, general cell selection or Excel data links. |
| [Acrobat: Page thumbnails and bookmarks](https://helpx.adobe.com/acrobat/desktop/view-and-navigate-pdfs/navigate-with-thumbnails-bookmarks-and-articles/page-thumbnails-bookmarks-pdfs.html) | Reading preview offers Contents and Print pages without exposing authoring actions. Selected text can still be copied. | No Acrobat-style page editing, annotations, OCR, or PDF signing. |

The next useful edits after these would be undoable manuscript section moves (with a preview of changed hierarchy), better controlled paste choices, and a navigator for images/figures. Full PDF manipulation or a spreadsheet engine would not address the immediate authoring problem.
