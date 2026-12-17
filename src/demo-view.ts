import { t } from './locale.ts'
import { escape as e } from './book.ts'
import { samplePassage, sampleEnglish } from './demo-text.ts'
import { action, menuItem } from './view.ts'
import { dialog } from './workspace.ts'

export function chooseExample() {
  dialog(
    t("أمثلة جاهزة", "Examples"),
    `<p class="muted">${t("يفتح كل مثال ككتاب مستقل. لا تتغير كتبك الأخرى.", "Each example opens as a separate book. Your other books are not changed.")}</p>
      <div class="sample-choices">
        ${menuItem('sample-manuscript', 'bookText', 'دفتر الفوائد', t("مقدمة و١٢ فصلًا في ثلاثة مجلدات، فيها آيات وحديث وحواشٍ وفهرس.", "An introduction and 12 chapters across three volumes, with Quran excerpts, hadith, footnotes and contents."))}
        ${menuItem('sample-performance', 'disk', t("كتاب لاختبار الأداء", "Performance sample"), t("نحو ٢٥٠ ألف كلمة اصطناعية في ١٠٠ فصل. لتجربة التنقل والكتابة والتصدير؛ ليس عدد صفحات مطبوعة.", "About 250,000 synthetic words across 100 chapters. Test navigation, editing and export; this is not a print page count."))}
        ${menuItem('sample-translation', 'languages', t("معاينة مثال للترجمة", "Preview a translation example"), t("نص من النموذج ومسودة إنجليزية للمقارنة، من غير ترجمة آلية.", "Compare the original with an English draft, without machine translation."))}
      </div>`,
    'sample-picker',
  )
}

export function showTranslationExample() {
  dialog(
    t("مثال لترجمة مقطع", "Example translation"),
    `<p class="muted">${t("الفقرتان من «دفتر الفوائد ← قبل أن تفتح الكتاب». هذه معاينة فقط؛ لا تُعدّل الكتاب ولا تُرسل شيئًا.", "Both paragraphs are from دفتر الفوائد, chapter قبل أن تفتح الكتاب. This read-only preview does not change the book or send any data.")}</p>
      <div class="translation-example">
        <article dir="rtl" lang="ar"><h3>${t("النص العربي", "Arabic original")}</h3>${samplePassage.map((t) => '<p>' + e(t) + '</p>').join('')}</article>
        <article dir="ltr" lang="en"><h3>English draft for review</h3>${sampleEnglish.map((t) => '<p>' + e(t) + '</p>').join('')}</article>
      </div>
      <p class="muted">${t("للمراجعة: هل تنقل عبارة", "Review question: Does")} <span lang="en" dir="ltr">a test the book must pass</span> ${t("المعنى المقصود دون ترجمة حرفية؟","capture the intended meaning without translating literally?")}</p>
      <div class="dialog-actions">${action('sample', t("العودة إلى الأمثلة", "Back to examples"), 'next', 'outlined')}${action('close', t("إغلاق", "Close"), 'close')}</div>`,
    'source-picker',
  )
}
