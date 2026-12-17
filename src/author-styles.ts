export type SpecialParagraph = 'subtitle'|'pull-quote'
export const specialParagraph = (value:unknown):SpecialParagraph|undefined =>
  value==='subtitle'||value==='pull-quote'?value:undefined
export const wordParagraphStyle:Record<SpecialParagraph,string> = {
  subtitle:'WarraqSubtitle', 'pull-quote':'WarraqPullQuote',
}
