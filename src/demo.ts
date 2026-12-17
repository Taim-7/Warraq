import type { JSONContent } from '@tiptap/core'
import { digits, emptyNote, uid, type Note } from './book.ts'
import type { Corpora } from './corpus.ts'
import { chapters } from './demo-text.ts'
import { newProject, newSection, summarize, type Bundle, type Section } from './project.ts'
import { hadithExcerpt, quranSelection } from './sources.ts'

const text = (text: string): JSONContent => ({ type: 'text', text })
const heading = (level: 2 | 3, title: string): JSONContent => ({
  type: 'heading', attrs: { level, uid: uid() }, content: [text(title)],
})
const paragraph = (value: string, note?: Partial<Note>, dir = 'rtl'): JSONContent => ({
  type: 'paragraph', attrs: { dir },
  content: [text(value), ...(note ? [{ type: 'footnote', attrs: { ...emptyNote, ...note } }] : [])],
})
const finish = (section: Section) => section.doc.content!.push({ type: 'paragraph' })

export async function manuscriptSample(corpus: Corpora): Promise<Bundle> {
  const { project, sections } = newProject({
    title: 'دفتر الفوائد',
    subtitle: 'في القراءة وتوثيق النقول',
    author: 'كتاب نموذجي من ورّاق',
    header: 'دفتر الفوائد',
  })
  const [surah, b, m] = await Promise.all([
    corpus.surah(112),
    corpus.detail('bukhari', 'bukhari:1'),
    corpus.detail('muslim', 'muslim:8'),
  ])
  if (!b || !m) throw new Error('Missing demo source.')
  const sentence = 'إنما الأعمال بالنيات'
  const from = b.text.indexOf(sentence)
  const snippet = hadithExcerpt(b, from, from + sentence.length)
  if (!snippet) throw new Error('Missing demo quotation.')
  const q = quranSelection(surah, 1, surah.count)
  const intro = sections[0].doc.content!
  intro.splice(1, 1,
    paragraph('هذا كتاب تجريبي في القراءة وتوثيق النقول. يبدأ بسؤال تكتبه قبل قراءة كتاب، وينتهي بتجهيز مخطوط للمراجعة. النص التوضيحي مكتوب للمثال. الآيات والحديثان في صناديق منفصلة لها مراجعها. يمكنك تعديل الفصول هنا من غير أن تمس كتبك الأخرى.'),
    heading(2, 'ما في المجلدات الثلاثة'),
    paragraph('يبدأ المجلد الأول بطريقة تدوين الفوائد وتحويلها إلى فصل. ويبدأ المجلد الثاني ببطاقة المصدر وينتهي بالحواشي. ويجمع المجلد الثالث إخراج الكتاب وتقسيمه والترجمة في مثال قصير، ثم حفظ النسخ. تستطيع تغيير موضع بداية كل مجلد من تبويب «تخطيط».'),
    heading(2, 'جرّب بنفسك'),
    paragraph('افتح فصل «الحديث كاملًا والمقتطف منه» لترى الفرق بين النقلين. ثم افتح «مراجع ← فهرس المحتويات» وانتقل إلى عنوان فرعي في مجلد آخر. في «ملف ← أمثلة جاهزة» تجد كتابًا اصطناعيًا أكبر إن أردت قياس سرعة جهازك.'),
    paragraph('جرّب تغيير رأس الصفحة أو تصدير المجلد الذي أمامك فقط. احفظ نسخة احتياطية من المثال ثم افتحها من جديد؛ ستظهر ككتاب مستقل. هذه الحاشية لتجربة موضع الإحالة لا لنقل قول.', {
      text: 'ملاحظة على المثال: تظهر الحواشي أسفل الصفحات في Word وفي آخر الفصل داخل معاينة القراءة.',
    }),
  )
  finish(sections[0])
  for (const [i, c] of chapters.entries()) {
    const s = newSection(c.title)
    const nodes = s.doc.content!
    nodes.splice(1, 1)
    for (const [j, [title, a, b]] of c.sections.entries()) {
      nodes.push(heading(2, title), paragraph(a))
      if (j === 1 && (i === 5 || i === 9)) nodes.push(heading(3, i === 5 ? 'علامة الحذف' : 'مجلد مستقل'))
      nodes.push(paragraph(b, j === 0 && i % 2 === 0 ? {
        text: 'ملاحظة على سير العمل: قارن هذه الفقرة بموضعها عند تصدير المجلد إلى Word.',
      } : undefined))
    }
    if (i === 4) nodes.push(paragraph('مثال لإحالة إلى طبعة محددة من غير نقل نصها.', {
      kind: 'book', source: 'صحيح مسلم', author: 'مسلم بن الحجاج',
      edition: 'دار الطباعة العامرة، ١٣٣٤ هـ', volume: '1', page: '31',
      text: 'يُذكر الموضع هنا لتمرين التوثيق. قد يختلف في طبعات أخرى.',
    }))
    if (i === 5) {
      nodes.push(
        heading(2, 'مقتطف من صحيح البخاري'),
        { type: 'quoteBox', attrs: { ...snippet, id: uid(), scope: 'quote', align: 'start' } },
        heading(2, 'رواية كاملة من صحيح مسلم'),
        { type: 'quoteBox', attrs: { ...m, id: uid(), scope: 'quote', align: 'start' } },
      )
    }
    if (i === 6) nodes.push({ type: 'quoteBox', attrs: { ...q, id: uid(), align: 'center' } })
    if (i === 8) nodes.push({
      type: 'dataBlock',
      attrs: {
        id: uid(), title: 'عدد الملاحظات في عينة افتراضية', mode: 'bars',
        label: 'جلسة القراءة', metric: 'ملاحظات',
        rows: [{ name: 'الجلسة الأولى', value: 8 }, { name: 'الجلسة الثانية', value: 5 }, { name: 'الجلسة الثالثة', value: 11 }],
      },
    })
    if (i === 10) nodes.push(paragraph('Editorial example: Leave room to record what you still need to check.', undefined, 'ltr'))
    finish(s)
    sections.push(s)
  }
  project.chapters = sections.map((s, i) => summarize(s, i === 0 ? 'intro' : 'chapter', ''))
  project.starts = [sections[5].id, sections[9].id]
  project.layout.toc = true
  project.layout.tocDepth = 3
  await corpus.verify(sections)
  return { schema: 'warraq-backup/2', project, sections, images: [] }
}

export const wordsPerPageEquivalent = 250
const dictionary = (
  'نظر القارئ في المثال على ضوء العبارة قبل أن يدوّن الفائدة. وفي الباب مسائل يستعين بها المحرّر على ترتيب المراجع والنقول. ' +
  'تقع بعض الفقرات قرب أول الصفحة وبعضها آخر الفصل وفيها كلمات مشكولة مثل مُقَدِّمَة وعِلْم. ' +
  'ومن أحسن الترتيب وضع المسألة بجانب نظيرتها وعاد إليها إذا احتاج إلى تحريرها. ' +
  'تضع الطبعة الجديدة ملاحظات القراءة قبل الفهرس وتجمع الكلمة من مواضع مختلفة. ' +
  'اعتنى الكاتب بتمييز الشاهد وهيئة النص والتنبيه على اختلاف الصفحات بعد المقابلة. ' +
  'أصل فرع نقل شرح تعيين مثال تقويم صياغة ترتيب دراسة قراءة مراجعة إيضاح بحث بيان وصف موضع عنوان شرح. ' +
  'Index Words Layout Test Unicode Notes 2026 Chapter Book RTL LTR'
).split(' ')

export function performanceSample(pages = 1000, chapterCount = 100): Bundle {
  const targetWords = pages * wordsPerPageEquivalent
  let seed = 92
  const generate = (count: number, chapter: number) => {
    const vocab: string[] = []
    for (let i = 0; i < count; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      vocab.push(dictionary[Math.floor(seed / 2 ** 32 * dictionary.length)] || 'نص')
    }
    return vocab.join(' ') + (chapter % 11 === 0 ? ' · Section 4.2 (UK 2026)' : '')
  }
  const { project } = newProject({
    title: 'كتاب اصطناعي لاختبار الأداء',
    subtitle: 'ليس نصًّا للمطالعة أو النشر',
  })
  const sections: Section[] = []
  const count = Math.max(1, Math.min(100, pages, chapterCount))
  const per = Math.ceil(targetWords / count)
  for (let c = 0; c < count; c++) {
    const s = newSection('الفصل ' + digits(c + 1))
    const nodes = s.doc.content!
    for (let n = 0; n < Math.ceil(per / 32); n++) {
      if (n % 21 === 0) nodes.push(heading(2, 'عنوان اختبار ' + digits(n + 1)))
      nodes.push(paragraph(generate(Math.min(per - n * 32, 32), c + n), n % 12 === 0 ? {
        kind: 'book', source: 'مصدر اصطناعي', author: 'مؤلف افتراضي', edition: 'نسخة الاختبار',
        volume: String(c + 1), page: String(n + 15), text: 'حاشية اختبارية.',
      } : undefined, n % 19 === 0 ? 'ltr' : 'rtl'))
    }
    sections.push(s)
  }
  project.active = sections[0].id
  project.chapters = sections.map((s) => summarize(s, 'chapter', ''))
  project.starts = count === 100 ? [sections[25].id, sections[50].id, sections[75].id] : []
  return { schema: 'warraq-backup/2', project, sections, images: [] }
}
