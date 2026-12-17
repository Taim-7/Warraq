# Desktop architecture and baseline · 0.2.0

For current 0.6 behavior, see [whole-book output and page proof](BOOK-OUTPUT.md), [pinned source notices](SOURCES.md) and the [stack decision](ARCHITECTURE-DECISION.md). The following is a historical 0.2 baseline, not the current feature list. For the 0.4 baseline, see [the ribbon and author-workflow checks](RIBBON-REVIEW.md). The [0.3 workflow audit](UX-AUDIT.md) and this 0.2 architecture remain as history.

## Boundaries and decisions

- The desktop shell is **Electron 45.7.0**. The content is rendered locally by Chromium; this is not a browser tab, PWA, site or web service. Files, print, lifecycle and the Windows menu live in the main process. **src/bridge.ts** specifies IPC capabilities. There is no raw filesystem bridge.
- **src/project.ts** is the Warraq v2 project format. A manifest stores metadata and ordered chapter summaries; the editor mounts only one chapter. Switching chapters commits the current draft first. An author can create a new chapter from the rest of a long chapter at a paragraph boundary. Warraq commits both changed chapters together and leaves content and existing volume boundaries intact. Editor undo applies within the active chapter, not across a chapter split.
- **src/disk.ts** uses replacement writes with flush and a retained previous manifest. Chapter files are immutable checksummed revisions. The new manifest is written after its chunks. If the current manifest is corrupt, a previous complete manifest can be opened. A bad individual chapter checksum is reported rather than silently mixing generations. Location is the application’s local data directory, separate from the installed program. This is not encryption, collaborative editing or a guarantee against disk failure.
- Pictures are local PNG/JPEG assets; the picker creates a normalized preview-quality copy, then stores it separately by SHA-256. Only chapter and cover references go into the manifest/editor. A backup embeds each referenced asset once. It contains any archived v1 translations for safekeeping but generated Word/PDF files do not. The app never queries an online Quran dataset or exposes an editor for unverified sources.
- **Volume boundaries** are a list of IDs, not reordered or duplicated prose. Suggestions roughly equalize contiguous groups and do not split a chapter. “Suggest count” uses total words divided by a word target and shows if one chapter exceeds it. The renderer and DOCX generator add a volume label to the same shared cover style; per-volume artwork and exact print binding are deferred.
- **Reader** is one chapter at a time for predictable rendering. Print/PDF is that selected chapter (optionally with its volume cover), with notes at the end. Word export supports chapter/volume/whole book and real Word notes. Neither output is a claim of identical pagination. Full-book Word writes happen in a worker after selecting a scope; the snapshot phase still traverses selected on-disk chapters, and there is no export cancellation/progress meter yet.
- See [the requirements](REQUIREMENTS.md) for subsequent milestones: subchapter chunking, long-book pagination and binding, DOCX import, editorial review, PDF tools and optional later certificate signing. This branch does not put translation back into the core workflow.

## Verification

Unit tests check citation generation, RTL/Word fields, volume calculations, rejection of malformed structures, two-generation storage recovery, independent backups, migration and Word media packaging. Desktop tests launch the actual app, check isolation, and use real IPC, local images, on-disk books and exports. Only the OS picker responses are supplied by the harness. Tests include cover design/import, introduction, Quran and quote boxes, moving/undo, inspectable quotations, Arabic + English blocks, notes, margin changes, suggested and manual volumes, reader PDF/Word exports, chapter splitting and restart/restore. They use temporary Linux/Windows app profiles and optionally capture screenshots with WARRAQ_SCREENSHOTS.

The sample exports were visually inspected after rendering with Chromium and LibreOffice on Linux. Word page-reference and footnote fields are asserted, but no run in desktop Microsoft Word on Windows was made here. The Windows package and NSIS installer are produced from the same build, are not code-signed and need a real Windows test. The repository workflow is configured to run Windows checks and attach an installer to the private workflow run; a configured workflow is not a passing run.

## Synthetic workload measurements

Reproduction: `npm run build`, then `npm run benchmark`. Optional `WARRAQ_BENCH_REPORT` writes the raw results as JSON. Set `WARRAQ_BENCH_CHAPTERS=1` to stress one oversized chapter. Use a smaller page-equivalent count as `npm run benchmark -- 100` when iterating. No manuscript is uploaded.

Measurements on this cloud Linux x64 task environment: Node 24.24, Electron 45.7, AMD EPYC host, 9 logical CPUs / ~9.7 GiB visible memory. The fixture is deterministic synthetic text with Arabic diacritics and Latin terms; the “1,000 pages” target means **250 words × 1,000**, not measured page layout. It contains no image-heavy sections. Results vary by machine and are not speed guarantees.

| Measured here | 100 chapters | Same scale in 1 oversized chapter |
| --- | ---: | ---: |
| Synthetic words / note anchors | 254,995 / 700 | 254,676 / 652 |
| Launch, mount and first font load | 565 ms | 4,079 ms |
| Chapter click to frame, p95 | 147 ms (25 samples) | Not applicable |
| Type to next frame, p95 | 33 ms (35 samples) | 148 ms (35 samples) |
| Single-chapter commit, p95 | 9 ms (20 samples) | 170 ms (20 samples) |
| Bytes written by a chapter edit, roughly | 75 KB, one changed chapter + two small manifests | 3.39 MB, one very large chapter |
| Top-level editor blocks mounted | 85 | 8,189 |
| Full DOCX click to written file | 2.44 s | 3.36 s |

Click and type timing includes Playwright and a frame boundary, not physical-key latency. Storage timing is a warm-cache sample of the temporary filesystem; the Windows target includes real SSD and keyboard/IME tests. This proves why chapter chunking helps, and where it stops helping. **One giant chapter is still too slow**; make subchapter chunks and an incremental note/heading index the next scaling step. We haven't tested image-heavy books, full book PDF pagination or physical printing at this scale.
