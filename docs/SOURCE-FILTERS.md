# Offline books and citations

Installed books in 0.6 are the named Arabic editions of Sahih al-Bukhari, Sahih Muslim and Sunan al-Nasāʾī, not a Shamela-wide catalog. Nasāʾī uses its documented 1930 Egyptian print volume/page and does not ship the later printed-number or editorial chapter metadata. The Books and My Quotes views are separate. Choose the installed edition, then a book within that edition to enable its chapter selector. Advanced filters match the **printed edition's** hadith number and the actual recorded volume/page; numbers may repeat across books. The locator filter handles cross-page records and matches a requested volume and page on the same locator. Searches remain offline. Where the rights and historical edition support chapter-heading metadata, it is catalog metadata only; it does not alter the stored quotation or invalidate prior receipts. A new quote's chapter is stored separately and checked against the bundled record; older quotes without chapter metadata still restore.

Default citations show edition source, available book/chapter, printed number, volume/page and the named edition. Brief citations keep the source, printed number and locator. Page-only uses volume/page where available and falls back to identifiable short citations if not. Qur'an citations always identify surah and verse(s). Excerpts always retain the omission notation. Required dataset credits belong in the separate source acknowledgements, not in the author's citation. See [Tanzil's notice and linking rules](https://tanzil.net/docs/Text_License) and [samt-qa's release license](https://github.com/samt-qa/open-hadith-data/blob/715c06cf3234bfe78f3ac2ff5da9c142920dbbf6/LICENSE-DATA.md).

Derived gzip SHA-256 (original download pins unchanged):

- Bukhari: `d605744699bb47820cf8d4eafd58afb3aa161e8e6d6244ebae93c77f2ff66654`
- Muslim: `c67e4fc4a64139932cda074d909be6bf32c91a3715e0313b7880706383e67110`
- Nasāʾī: `fdd8352b3e510cec90ee9f3bc241bbb8621477eef75ec8a75a37162737c1fac0`
