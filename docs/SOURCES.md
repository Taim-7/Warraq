# Sources and licensing · Warraq 0.12

The installed Quran, hadith collections and imported TXT material are searched on the device. **Shamela online** is a separate in-app read-only lookup. On explicit request it sends only the search criteria or selected page IDs to Shamela; it does not send the manuscript or automatically query a remote service. [Privacy, citations and limits](SHAMELA.md). A link explicitly marked ↗ opens its stated reference in the system browser.

## Quran: Tanzil Uthmani v1.1

- [Official download](https://tanzil.net/download/) · [terms](https://tanzil.net/docs/Text_License) · [metadata](https://tanzil.net/docs/quran_metadata).
- All **114 surahs / 6,236 ayahs**. The build uses the Uthmani edition numbered by surah and ayah, with documented marks enabled. The source file is copied byte-for-byte, including the publisher’s copyright and terms block. Metadata is kept unchanged alongside a derived 114-row navigation index.
- The separate Qur’an browser opens to all 114 surahs. Search their names, numbers, normalized verse wording, or a surah:ayah reference in that same view. Only the index is normalized; the app always displays and inserts exact verse strings from the source; verse numbers in the picker are outside the text. Per [Tanzil’s opening-basmala guidance](https://tanzil.net/docs/a_note_on_bismillah), the unnumbered opener attached to ayah 1 in the downloaded file is shown on a separate line when selecting a complete surah and is not included in a numbered excerpt. Al-Fatihah retains its numbered opening; At-Tawbah has no extra opening. The inserted verse can be moved or aligned, but its attributed wording cannot be accidentally edited. To insert a manually checked text instead, choose the clearly separate **لصق نص تحققت منه** action.
- Tanzil Project © 2007–2026, Creative Commons Attribution 3.0 with the source’s verbatim-only terms. A compact Tanzil Project link remains in the picker; the dated notice is in the separate Source acknowledgements panel, not in the publication citation. The full copyright/terms notice and source link are required in the exported acknowledgements and project backup. Copying an attributed block in the editor or copying its text in the reader adds a separate notice to the clipboard.
- SHA‑256 of the exact numbered download: `6933e133dd56db778c801bf738848454e43648105a151e8d84d86a7cae39ec5f`.
- SHA‑256 of Tanzil’s original metadata XML: `8867c1d88191472adec9db694b3cd9f135b1a2ef580574d32cf888dcb22c5c7a`.

## Hadith: eleven named Arabic editions, not an authentication engine

The tagged [samt-qa/open-hadith-data v0.1.0 release](https://github.com/samt-qa/open-hadith-data/releases/tag/v0.1.0) is the source. See [data license](https://github.com/samt-qa/open-hadith-data/blob/715c06cf3234bfe78f3ac2ff5da9c142920dbbf6/LICENSE-DATA.md) and [upstream provenance](https://github.com/samt-qa/open-hadith-data/blob/715c06cf3234bfe78f3ac2ff5da9c142920dbbf6/PROVENANCE.md).

| Collection | Edition and coverage |
|---|---|
| **صحيح البخاري** | 7,481 records from the Sultan­iyya text, as represented in the [Ṭawq al-Najāh facsimile](https://shamela.ws/book/1681). The 0.3/0.4 receipt wording and locators remain valid; 0.5 adds a separate edition chapter field when present. |
| **صحيح مسلم** | 7,733 records, including 102 without printed numbers, from the [Turkish edition, Dār al-Ṭibāʿa al-ʿĀmira, 1334 AH](https://shamela.ws/book/711). Search numbers are of this edition as captured by the upstream release, not the later ʿAbd al-Bāqī concordance. Unnumbered results show the book and page where supplied. |
| **سنن النسائي** | 5,765 records from the [Egyptian Commercial Library edition](https://shamela.ws/book/829) (Cairo, 1348 AH / 1930). Search by text, classical book title and recorded volume/page. Modern numbering and chapter commentary are not included. |
| **موطأ مالك** | 1,903 records of Yaḥyā al-Laythī’s recension, from Samt’s collation against the [Muḥammad Fuʾād ʿAbd al-Bāqī edition](https://shamela.ws/book/1699). Search classical wording and recorded volume/page. Modern numbering, editor’s chapter labels and annotations are not included. |
| **سنن أبي داود** | 5,274 records, collated against the [Muḥammad Muḥyī al-Dīn ʿAbd al-Ḥamīd edition](https://shamela.ws/book/1726), al-Maktaba al-ʿAṣriyya. No modern numbering, grading, or commentary. |
| **سنن ابن ماجه** | 4,341 records, collated against the [Muḥammad Fuʾād ʿAbd al-Bāqī edition](https://shamela.ws/book/1198), Dār Iḥyāʾ al-Kutub al-ʿArabiyya. No modern numbering, grading, or commentary. |
| **مسند أحمد** | 27,757 text records linked to the [Muʾassasat al-Risāla edition](https://shamela.ws/book/25794), edited by Shuʿayb al-Arnāʾūṭ, ʿĀdil Murshid, and others. Eleven blank upstream placeholders are not quotations. |
| **مسند الدارمي** | 3,545 text records linked to the [Ḥusayn Salīm Asad al-Dārānī edition](https://shamela.ws/book/21795), Dār al-Mughnī. |
| **سنن الترمذي** | 4,336 text records linked to the [Bashshār ʿAwwād Maʿrūf edition](https://shamela.ws/book/7895), Dār al-Gharb al-Islāmī. Eight blank upstream placeholders are not quotations. |
| **الأدب المفرد للبخاري** | 1,324 text records connected to the [Muḥammad Fuʾād ʿAbd al-Bāqī edition](https://shamela.ws/book/12991), al-Maṭbaʿa al-Salafiyya wa-Maktabatuhā, second edition (1379 AH). The source begins on [printed page 14](https://shamela.ws/book/12991/1). |
| **المنتقى لابن الجارود** | 1,199 text records connected to the [Abū Isḥāq al-Ḥuwaynī edition](https://shamela.ws/book/627), Dār al-Taqwā, first edition (2007). The source begins on [printed page 9](https://shamela.ws/book/627/1). |

The 0.13 additions use the [release’s exact text-only derivatives and edition manifest](https://github.com/samt-qa/open-hadith-data/releases/tag/v0.1.0), not separately licensed modern editions. All retained rows have physical volume/page evidence. No modern numbering, modern commentary, or grading is included. Warraq packages the full release text without using the predicted isnād/matn split; upstream derives that split heuristically for Aḥmad and al-Dārimī. The original compiler's commentary remains when it is part of the classical record (including Tirmidhi's own discussion), never an automatic badge or Warraq rating. New internal IDs count the original release rows, including omitted placeholders, so later IDs never shift. Warraq 0.14 also includes the two additional collections listed above. The other 16 upstream collections are not bundled.

**Additional editions.** Both pinned compressed members match the release manifest. Every retained record has a volume and page and uses the expected edition. The two opening references were spot-checked against the edition pages above. These are text-only classical record derivatives, not reproductions of the modern editions or their indexes; no printed modern numbers, commentary or grades were imported. The separate **Source acknowledgements** panel in Sunnah gives Samt and license information. The ordinary selection shows the actual title and printed reference, with an explicit edition link. Copied text and publication still retain their existing source credits.

**External check.** Open Dorar in the Sunnah browser deliberately opens the official hadith encyclopaedia in the system browser. It sends no Warraq search or manuscript text. Warraq does not fetch, infer, reproduce or apply Dorar ratings.

Counts refer to the upstream **edition records**, not to distinct, universally numbered hadiths or to an authentication decision. Warraq uses the classical Arabic text and factual book, edition, printed number and volume/page locators. It excludes modern editorial footnotes, grades, translations, vocalization and modern concordance numbers. The upstream classical isnād and matn are public-domain; its own contributed structure, documented corrections and collation are CC BY 4.0. These derivatives preserve Arabic letters, remove vowel/editorial marks and spell out newer decorative honorific ligatures that did not render reliably; some transcription punctuation can remain. Search folding is a separate index, never the text displayed as a quotation.

**Complete record or excerpt.** The full button inserts the entire record in this collection, not a reconstruction of lost lines or variants elsewhere. A selected excerpt is one continuous exact UTF‑16 slice of that local display text; selection boundaries cannot split a word or combining mark. Warraq stores the collection ID, stable record ID, offsets and original length alongside the same citation. It checks those fields against the packaged text on save and backup import. The manuscript, copied text, Word and PDF mark an omitted beginning or end as `[…]` and identify an excerpt; the marks are not stored as quoted words. Adjust placement or alignment without editing the attribution. Authors can use a separate manual quote for a different edition and remain responsible for checking context.

**Reproducible pins.** The build checks just the eleven stored compressed members inside the tagged ZIP and these checks are independent of whether a shared CDN supplies a byte range or a stream:

| Member (under `open-hadith-data-0.1.0/jsonl/`) | Offset (zero-based), length | SHA‑256, upstream `.jsonl.gz` | SHA‑256, generated Arabic data |
|---|---:|---|---|
| `bukhari.jsonl.gz` | 69,025,502; 2,223,091 | `11e7a61b60b6745f959b1f11ab639515256810ea911b3b45a267c87a2f0db497` | `d605744699bb47820cf8d4eafd58afb3aa161e8e6d6244ebae93c77f2ff66654` |
| `muslim.jsonl.gz` | 86,121,856; 2,032,206 | `f269d8a88dbaf8139c45c51d82db4810085dd6ddd3ab9a25a4c6fcab698631b9` | `c67e4fc4a64139932cda074d909be6bf32c91a3715e0313b7880706383e67110` |
| `nasai.jsonl.gz` | 88,154,135; 1,388,409 | `04734c9f18dabb1c8dbec8cd96843eb07d341beafe33108f5bd2c16a5970c8a6` | `fdd8352b3e510cec90ee9f3bc241bbb8621477eef75ec8a75a37162737c1fac0` |
| `malik.jsonl.gz` | 85,628,471; 493,311 | `71dcd06293bd9b64e8b4891e51ad3b5d9a7e1030ea2647592ec46f70957c098c` | `7651a92207bc30da14dd61e82ce778d731ab769782f3b6dd7b11a89d0f0fe114` |
| `abudawud.jsonl.gz` | 51,569,594; 1,241,138 | `3d29baf2db1d3340e7ceff905216e49a6707b14f9c7fa52791cc3c8d5e9300b6` | `f8f088b010b98648b509511597df6246e8027e1517b11532147769d598ac7749` |
| `ibnmajah.jsonl.gz` | 84,746,123; 882,275 | `b23e7dba2456f7b08eb3d0490f861e8449d15f78f14c7e2b53f3e53c5fbcfb80` | `1d427b015d198a0c00be4e485b00b565b7f4d21b0153aad4f0d2590e970e2bc8` |
| `ahmad.jsonl.gz` | 54,644,726; 5,531,164 | `2bf81151a71cab81249c53b7741b1c8952255457a6c525e72bebfe8992113d8f` | `7464f948c9af542d834782ab791572446080a4fe51c16bede612f7f4573d0efa` |
| `darimi.jsonl.gz` | 72,186,666; 654,682 | `b96791dc3069f569dff6bd3d464681ce515c06f93db0db908efa1f7ad7769d0d` | `d35958ec33dcb9f9f179b573ad99fec336155701a1bcbbb48f9dba5a95626812` |
| `tirmidhi.jsonl.gz` | 101,599,935; 1,418,137 | `7df4e8c778da8126eb096e2cc94eff981544b30d101e266b783cd16cfbd7dab1` | `05537e9db0ce3c2a61c8fc2fdd9a655989b834a44ce3183a77f52c49f2d364fd` |
| `adabmufrad.jsonl.gz` | 54,366,391; 278,262 | `c1428e45d86016c48f9e5e6082adaab5af535e795c755290f359fd7369a8bcaa` | `0ec843b617dd31f6b1723f895fd4b3ecbd9b73670f15f50313e782e749392285` |
| `ibnjarud.jsonl.gz` | 83,512,912; 292,698 | `111d80b639ddb4b7a4b08c49824be521a525811be13a33d8e99c63251735442e` | `d14300d5b43867eea75f2bee283ecf15bbfbde11fd4b5d50b3872475aac164af` |

The opening records were checked against the matching [Abū Dāwūd edition, vol. 1 p. 1](https://shamela.ws/book/1726/3) and [Ibn Mājah edition, vol. 1 p. 3](https://shamela.ws/book/1198/4). These releases have edition locators, not universal record numbers. The app does not bundle modern commentary, whole Shamela books, or OpenITI releases with noncommercial licensing.

Pinned license SHA‑256: `6c154a73dadd55e44c2d4bd43a91b0a8d423f0945af7bbb21ae94ba697b7bd0d`. The build verifies the upstream bytes of all eleven. Records #1 and #8 of the Bukhari edition were spot-checked previously; Muslim #8 corresponds to the passage on [volume 1 pp. 31–32](https://shamela.ws/book/711/90). Spot checks do not authenticate every record. [Sunnah.com’s terms](https://sunnah.com/about) do not allow bulk reproduction and that service is not used as a dataset. The Shamela links are explicit reading references. The app does not query din.hk or distribute Shamela’s dataset. Its separate Shamela online tab uses the public reading service only when you request it.

## Personal quotation packs

For whole TXT editions searchable by book and author, limits and Shamela export information, see [Imported books](LOCAL-BOOKS.md). Individual entries and personal quote packs remain separate.

**إدراج → مكتبة الكتب → اقتباساتي** searches your own stored quotations by author, title, locator or phrase. There is no automatic lookup of every named scholar. Add a quote manually or import a Warraq pack. Imported material remains labelled as author-supplied. You can save/restore the quotation collection separately; project backups keep quotations already used in that manuscript, not your entire personal library.

An import pack is a UTF‑8 JSON document:

```json
{
  "schema": "warraq-quotes/1",
  "quotes": [
    {
      "id": "bexample1",
      "text": "مثال أدخله المؤلف للتحرير؛ ليس قولًا منسوبًا إلى عالم.",
      "origin": {
        "kind": "personal",
        "author": "اسم القائل",
        "title": "عنوان الكتاب",
        "locator": "ج ١ ص ٢٣",
        "url": ""
      }
    }
  ]
}
```

Maximum 2,000 records and 6 MiB for the local collection. Unique IDs start with `b` and have 8–45 further lowercase letters or digits. A URL is optional and, if present, must be HTTPS. A second import of the same record does not add a duplicate. Do not distribute a pack containing material you do not have rights to share.

## Build reproducibility

`scripts/corpus.mjs` pins source URLs and SHA‑256 checks. Build-time data are cached in `.corpus-cache` (or an absolute `WARRAQ_CORPUS_CACHE` directory). Both are outside source control. Copying a validated cache allows completely offline rebuilds once npm tools and Electron are installed. If a publisher changes a URL, hash or notice, inspect the new edition and license before changing the pins; there is no silent substitution.

## Offline dictionaries

Spelling uses unmodified AyaSpell Hunspell Arabic dictionary files from the [pinned LibreOffice package](https://github.com/LibreOffice/dictionaries/tree/951bb429a4d846699b02e7adb4fc6fca128c6bae/ar), distributed under the MPL 1.1 alternative in its upstream tri-license, and the British English SCOWL-based [dictionary-en-gb 3.0.0](https://registry.npmjs.org/dictionary-en-gb/-/dictionary-en-gb-3.0.0.tgz) package with its MIT/BSD notices. The build checks dictionary byte sizes and SHA-256 values before including them. See [spelling and engine notices](../licenses/SPELLING.txt) and [MPL 1.1](../licenses/MPL-1.1.txt). The installer carries the original data, notice and source links. Spellcheck runs locally on the open chapter; no document is sent to the dictionary provider.
