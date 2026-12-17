import { t } from './locale.ts'
import { digits, escape as e, presets } from './book.ts'
import { palettes, type Cover, type Project, type Raster } from './project.ts'
import { $, presetLabel, action, field, icon, options } from './view.ts'

const assetCache = new Map<string, Promise<string>>()
function imageData(ref: Raster) {
  if (!assetCache.has(ref.id)) {
    if (assetCache.size >= 12) assetCache.delete(assetCache.keys().next().value!)
    const promise = window.warraq.imageData(ref).catch((error) => {
      assetCache.delete(ref.id)
      throw error
    })
    assetCache.set(ref.id, promise)
  }
  return assetCache.get(ref.id)!
}
export async function loadImages(root: ParentNode) {
  await Promise.all(
    Array.from(root.querySelectorAll<HTMLImageElement>('img[data-raster]')).map(async (img) => {
      if (img.dataset.ready) return
      img.dataset.ready = 'loading'
      try {
        img.src = await imageData(JSON.parse(img.dataset.raster!))
        await img.decode()
        img.dataset.ready = 'yes'
      } catch {
        img.dataset.ready = 'missing'
        img.alt = t("تعذّر تحميل الصورة · ", "Could not load picture · ") + img.alt
        throw new Error(t("لم يمكن إظهار بعض الصور.", "Some pictures could not be displayed."))
      }
    }),
  )
}
export type CoverWords = Pick<Project, 'title' | 'author' | 'subtitle'>
export function coverArt(b: CoverWords, c: Cover, volume?: number, small = false) {
  const label = volume ? "المجلد " + digits(volume) : ''
  return `<div dir="rtl" class="cover-art ${c.template} ${small ? 'small-cover' : ''} ${c.image ? 'user-cover' : ''}" style="--cover-ink:${c.color}">
    ${
      c.image
        ? `<img data-raster="${e(JSON.stringify(c.image))}" alt="${t("غلاف", "Cover of")} ${e(b.title)}" width="${c.image.width}" height="${c.image.height}">`
        : `<div class="cover-inner"><div class="cover-mark" aria-hidden="true">${c.template === 'heritage' ? '✦' : c.template === 'study' ? '┃' : '◇'}</div>
        <bdi class="cover-name">${e(b.title || t("عنوان الكتاب", "Book title"))}</bdi><span class="cover-sub" dir="auto">${e(b.subtitle)}</span>
        <span class="cover-rule"></span><span class="cover-credit" dir="auto">${e(b.author)}</span></div>`
    }
    ${label ? `<div class="cover-volume">${label}</div>` : ''}</div>`
}
export function coverChoices(c: Cover) {
  return `<div class="cover-choices">${(['heritage', 'study', 'simple'] as const)
    .map(
      (key) =>
        `<button type="button" data-cover-template="${key}" class="cover-option" aria-pressed="${c.template === key && !c.image}">
      ${coverArt({ title: t("كتاب", "Book"), subtitle: '', author: '' }, { template: key, color: presets[key].color }, undefined, true)}
      <span>${key === 'study' ? t("رصين", "Classic") : presetLabel(key)}</span></button>`,
    )
    .join('')}</div>`
}
export function setupForm(
  b: CoverWords & { header: string; layout: Project['layout'] },
  c: Cover,
  isNew: boolean,
) {
  return `<div class="setup-grid">
    <section class="setup-fields">
      <div class="eyebrow">${t("٠١ / الغلاف", "01 / Cover")}</div><h3>${t("اختر شكل الكتاب", "Choose a cover design")}</h3>
      <div id="cover-choice-list">${coverChoices(c)}</div>
      <div class="pair">${action('choose-cover', t("استيراد غلاف", "Import cover"), 'restore', 'outlined')}
        ${action('clear-cover', t("إزالة الصورة", "Remove picture"), 'trash', 'outlined')}</div>
      <label class="field"><span>${t("لون التصميم", "Design colour")}</span><input type="color" name="color" value="${c.color}"></label>
      <div class="cover-palette">${palettes
        .map(
          (p) => `<button type="button" data-cover-color="${p.color}" title="${p.name}" aria-label="${p.name}"
        style="--swatch:${p.color}"></button>`,
        )
        .join('')}</div>
      <div class="eyebrow">${t("٠٢ / بيانات الكتاب", "02 / Book details")}</div>
      ${field('title', t("عنوان الكتاب", "Book title"), b.title, 'maxlength="180" autocomplete="off"')}
      <div class="pair">${field('author', t("المؤلف", "Author"), b.author, 'maxlength="180"')}${field('subtitle', t("العنوان الفرعي", "Subtitle"), b.subtitle, 'maxlength="300"')}</div>
      <details><summary>${t("خيارات الورق والترويسة", "Paper and header options")}</summary><div class="pair">
        ${field('header', t("الترويسة", "Running header"), b.header, 'maxlength="180" placeholder="' + t('عنوان الكتاب تلقائيًا', 'Defaults to the book title') + '"')}
        <label class="field"><span>${t("حجم الورق", "Paper size")}</span><select name="trim">${options(
          [
            ['A5', 'A5'],
            ['A4', 'A4'],
          ],
          b.layout.trim,
        )}</select></label>
      </div></details>
    </section>
    <aside class="setup-proof"><span class="eyebrow">${t("وجه الكتاب · معاينة", "Front cover preview")}</span><div id="cover-preview">${coverArt(b, c)}</div>
     <p class="muted">${t("الغلاف مستقل عن النص. يمكنك تغيير التصميم بعد الكتابة.", "The cover is separate from the text. You can change the design later.")}</p></aside>
    </div>
    <div class="dialog-actions"><button type="submit" class="primary">${icon(isNew ? 'next' : 'check')}${isNew ? t("ابدأ المقدمة", "Start introduction") : t("حفظ إعداد الكتاب", "Save book setup")}</button>
    ${action('close', t("إلغاء", "Cancel"), 'close')}</div>`
}
export async function coverPreview(b: CoverWords, c: Cover) {
  $('cover-choice-list').innerHTML = coverChoices(c)
  $('cover-preview').innerHTML = coverArt(b, c)
  const clear = document.querySelector<HTMLButtonElement>('dialog [data-action=clear-cover]')
  if (clear) clear.hidden = !c.image
  await loadImages($('cover-preview'))
}
