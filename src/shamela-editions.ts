/** Small set of bibliographic facts from the official book cards. No book
 * text or edition database is bundled by these explicit reading shortcuts. */
export const featuredEditions = [
  {bookId:21713, pageId:1, author:'ابن القيم', title:'زاد المعاد في هدي خير العباد',
    display:'زاد المعاد في هدي خير العباد - ت الرسالة الثاني',
    edition:'مؤسسة الرسالة، الإصدار الثاني، الطبعة الأولى، ١٤١٧ هـ'},
  {bookId:7289, pageId:3, author:'ابن تيمية', title:'مجموع الفتاوى',
    display:'مجموع الفتاوى',
    edition:'جمع عبد الرحمن بن قاسم، مجمع الملك فهد، ١٤٢٥ هـ'},
  {bookId:8473, pageId:151, author:'ابن كثير', title:'تفسير القرآن العظيم',
    display:'تفسير ابن كثير - ت السلامة',
    edition:'تحقيق سامي السلامة، دار طيبة، الطبعة الثانية، ١٤٢٠ هـ'},
] as const

export const publishedEdition = (bookId:number) => featuredEditions.find(row=>row.bookId===bookId)
