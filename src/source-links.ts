import type { JSONContent } from '@tiptap/core'
import { checkBox } from './project.ts'
import { shamelaPageURL } from './shamela-contract.ts'
import { quoteCitation } from './citation-format.ts'

export const sourceLinksHeading = 'روابط للتحقّق من النصوص'
export function digitalSourceLinks(docs: JSONContent[]) {
  const links = new Map<string, { reference:string; url:string }>()
  const visit = (node: JSONContent) => {
    if ((node.type === 'quoteBox' || node.type === 'sourceQuote') && node.attrs?.origin?.kind === 'shamela') {
      const quote = checkBox(node.attrs)
      const origin = quote.origin
      if (origin?.kind === 'shamela') {
        const url = shamelaPageURL(origin.bookId,origin.pageId)
        if (!links.has(url)) links.set(url,{reference:quoteCitation(quote),url})
      }
    }
    node.content?.forEach(visit)
  }
  docs.forEach(visit)
  return [...links.values()]
}
