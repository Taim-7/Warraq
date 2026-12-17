# Paragraph indentation and proofing

In Home → Paragraph, **Indent first line only** adds or removes the small
first-line offset. **Increase whole paragraph indent** / **Decrease whole
paragraph indent** move the paragraph's leading margin, by 6 mm per step
up to 30 mm. Select several regular paragraphs to move them together in
one undoable change. The right edge moves in Arabic paragraphs, the left
in English paragraphs. The command does not turn paragraphs into lists,
add spaces or change headings, lists or tables. Tab behavior is unchanged.

The authored leading margin and first-line inset are separate in the draft,
reader, physical PDF and native Word export. DOCX import keeps supported
leading-edge margins bounded to 30 mm; it does not guess negative hanging
indents, character-based measurements, or a whole page layout.

In Review, **Spelling** (F7) still uses the offline Arabic and British-English
dictionaries. **Punctuation and grammar** suggests punctuation spacing or
potential repeated words in both languages. It also flags a few clear
English pronoun/verb combinations (for example, “They is” in prose).
This is not a general Arabic grammar checker, a comprehensive English
grammar service, a judgement on the meaning of the text or a checker for
the accuracy of quotes. Reviewers can apply a suggestion one at a time or
ignore it; nothing changes automatically. The checks focus on the active
chapter's editable prose and skip source objects, block quotes and marked
quotation passages. Unmarked quotations are not distinguishable from
ordinary prose. URLs, mixed formats and uncertain contexts can be skipped
rather than guessed. No manuscript data is sent.

Design references: [Word's distinction between paragraph and first-line indentation](https://support.microsoft.com/en-us/word/adjust-indents-and-spacing),
[Open XML leading-edge indentation](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.wordprocessing.indentation),
[W3C Arabic and Persian text layout guidance](https://www.w3.org/TR/alreq/),
and [Word's explicit review and ignore workflow](https://support.microsoft.com/en-us/word/how-to-check-grammar-in-word).
