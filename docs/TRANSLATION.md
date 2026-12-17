# Translating a chapter offline

Open **View → Translation**. Use the chapter picker, read one Arabic paragraph on the source side, and write or paste your English on the other side. Save a draft to come back to it; **Mark reviewed** saves the paragraph and advances to the next unreviewed paragraph. The navigation counts only non-empty readable text blocks. An earlier single-text chapter draft still opens as before; choose **Translate paragraph by paragraph** to switch without replacing or copying that draft.

Changing a source paragraph does not reattach its old translation to the new wording. The previous English and source remain under **Drafts with changed or removed source**, where you can select and copy what you need. Unique unchanged text retains its translation after reordering. For identical paragraphs anywhere in a chapter, the drafts are retained for manual recovery after source changes rather than silently guessing which occurrence moved.

**Export reviewed chapter to Word** uses the native Save dialog and produces a separate editable English DOCX with every currently displayed source paragraph's reviewed English, in source order. Nothing is exported before the whole chapter is reviewed. This is translated prose only, not a layout replica: export does not start generation, preserve structural formatting or images, or carry through source citations or notes; add those separately. Arabic quotations are shown as source for the human translator, not attributed to them as a verified translated quotation in the English file. Translation files are stored separately beside the manuscript and follow it to the library trash; they are not included in manuscript backup/export files. No manuscript text is sent online. A chosen local Ollama process receives only the requested source segment when you explicitly start generation.

Very long chapters retain a bounded 300,000-character preview. Warraq does not allow reviewing an incomplete final paragraph or exporting an incomplete chapter. Translated text is limited to 25,000 UTF-16 code units per paragraph, with a 4 MiB chapter translation file cap. Treat plain text on screen as reading context, not a verbatim replacement for the source editor. Export scope is one chapter, not a whole translated book.

Workflow inspiration: [OmegaT User Manual: Manage your segments, translate, review, and create translated files](https://omegat.sourceforge.io/manual-latest/en/chapter.instant.start.guide.html).

## Generate an English draft with local Ollama

1. Install a current [Ollama](https://docs.ollama.com/quickstart) and a downloaded text model on your own machine. Use a model you trust to translate Arabic. Warraq never installs an application or downloads a model. A model from another app is only available here if it is installed in the same Ollama service.
2. Turn off Ollama cloud features. On Windows, Ollama’s [local-only instructions](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features) show how to set `OLLAMA_NO_CLOUD=1` or `{"disable_ollama_cloud":true}` in `%USERPROFILE%\.ollama\server.json`; quit and restart Ollama afterwards. Warraq blocks generation unless the local server confirms cloud is disabled. If the check is unavailable, update Ollama. The manual workflow still works without it.
3. Open **View → Translation workspace → Auto translate**. This checks the installed models; use **Recheck Ollama** after changes. Choose an installed model and tick the permission box. Optionally enter preferred spellings, Arabic–English terminology, or a short clarification for an ambiguous passage. This short glossary goes only to local Ollama in the jobs you start while it is entered, and is not saved into the manuscript. No lookup happens when you open the translation workspace, and detection sends no manuscript text. Generation uses only the requested saved paragraph and only the loopback address `127.0.0.1:11434`; it never calls a cloud model, uses a remote URL, or accepts an API key. Keep Ollama on your own machine; do not expose it as a network service.
4. Choose **Translate this paragraph**, or **Translate blank paragraphs in this chapter**. The chapter operation uses up to 24 blank Arabic paragraphs per pass and saves each completed draft. Select **Stop translation** to interrupt; already saved paragraphs stay, and another pass skips them. Existing drafts and reviewed writing are never replaced. Overlong paragraphs (more than 1,800 UTF-16 code units), paragraphs without Arabic letters, and clipped paragraphs need manual translation. Large chapters require more than one pass; there is an overall job time limit. A failed or truncated model response is not saved.
5. Edit every draft and mark it reviewed before exporting the chapter. A model can mistranslate Arabic names, negations, Qur’an and hadith wording, qualifications, and references. Generated English is not an authenticated translation. Your manuscript and its notes are not modified. The reviewed English DOCX still does not automatically carry original footnotes, artwork, or styling.

Implementation references: [Ollama model list](https://docs.ollama.com/api/tags), [generate endpoint](https://docs.ollama.com/api/generate), and [Ollama cloud-status and model metadata client](https://github.com/ollama/ollama/blob/main/api/client.go).

### Verified examples, not an accuracy guarantee

The Linux Electron workflow ran against real Ollama 0.40.22 with its cloud mode disabled and Qwen3 4B Instruct (2507, Q4_K_M) on a CPU. It produced “Hind read two pages in the library, and she did not lend the book to anyone” with an author-supplied clarification of the subject and verb. In the same run, a separate unassisted chapter passage produced “The train arrived at seven o’clock, but Yusuf did not get on board.” The exact source manuscript stayed unchanged. Early unassisted trials with the harder sentence confused the verb or its subject, including with the 4B model. These are small authored checks, not a validation on classical prose or sacred text. No model weights are bundled.

### If a model is missing

**Auto translate** checks the installed models automatically when opened. **Recheck Ollama** checks again after starting or updating Ollama. This list request never sends manuscript text. Models can be visible even when automatic translation is blocked: switch off Ollama cloud, quit Ollama from the notification area, start it from the Start menu and use Recheck Ollama. If the local-only status cannot be verified, update Ollama. A recheck clears permission; if the server changes mid-job, existing saved drafts are kept and the next passage is not sent until the check and permission are renewed. The app connects only to the Ollama service listening on its default IPv4 loopback port, not to standalone files, LM Studio, a network server or a cloud catalogue.

Official references: [Ollama model listing](https://docs.ollama.com/api/tags) and [cloud settings and Windows setup](https://docs.ollama.com/faq).

## Choosing a local model

If your current local `qwen3.5:9b` already works, start with it rather than downloading a second model. Check two familiar passages and run `ollama ps` during generation to see CPU/GPU placement. Use the specific tag below if installing a new 9B model and choosing its quantisation. [Ollama’s context guide](https://docs.ollama.com/context-length) explains why model file size alone does not guarantee GPU fit. Warraq uses 4,096 context tokens per passage.

| Option | Use it when | Download | Command to run yourself in PowerShell |
|---|---|---:|---|
| [Qwen 3.5 9B Q4](https://ollama.com/library/qwen3.5:9b-q4_K_M) | Trying a larger drafting model; CPU offload may still be needed on an 8 GB GPU | About 6.6 GB | `ollama pull qwen3.5:9b-q4_K_M` |
| [Qwen 3 4B Instruct Q4](https://ollama.com/library/qwen3:4b-instruct-2507-q4_K_M) | Lower memory or CPU fallback; technical terms can be unreliable | About 2.5 GB | `ollama pull qwen3:4b-instruct-2507-q4_K_M` |

**Auto translate → Suggested models and install commands** copies the exact command. Warraq never runs it. After installing, use **Recheck Ollama**, then give fresh consent. An optional **Translator display name** applies only to that installed tag on this device, does not change the Ollama model, and does not replace the real model ID in draft provenance.

### Sample check, not a quality ranking

The tested model was `qwen3:4b-instruct-2507-q4_K_M` on the Linux development CPU via the actual Warraq translation call, with cloud disabled, no term hints, and four invented paragraphs. The 9B model and the laptop’s GPU speed were not tested. These are one-off elapsed times including the local checks; the first includes loading the model.

| Passage | Observation | Elapsed |
|---|---|---:|
| Train, bus and walk | Kept the three events and the ten-minute limit. | 18.9 s cold |
| Attribution about Ibn Taymiyyah and Ibn al-Qayyim | Kept “not valid to attribute”, “does not mean the view is incorrect”, and the lack of an established attribution. | 9.8 s warm |
| Hidden defect in a hadith | Kept the distinction and uncertainty, but mistranslated يُعل الحديث بعلة خفية. In this context: “the hadith may still be judged defective because of a hidden flaw.” | 8.5 s warm |
| Page locator and legal qualification | Kept volume 2, page 17 rather than 71, and “not obligatory”; translated استأنسوا بها too strongly as “adopted it” instead of “cited it as supporting evidence.” | 6.0 s warm |

During review, **Jump to paragraph** shows numbered source snippets and whether the current source has no draft, a draft, or a reviewed translation. It cannot leave a paragraph with unsaved edits. **Enlarge comparison** gives the paired panes more room without hiding the source. “Mark reviewed” moves to a remaining paragraph; export still requires review of the whole chapter. Check who said each claim, negations and qualifications, source wording, numbers and named references against the original before marking it reviewed. Use the optional terminology hints for terms such as علة خفية, then read back the generated draft rather than assuming the hint was followed.
