import { asciiDigits, quranVerses, searchKey, sourcePageSize, type SurahText } from './sources.ts'

export type QuranMatch = { surah: number; verse: number; title: string; snippet: string }
export type QuranMatches = { results: QuranMatch[]; count: number }

export function quranIndex(all: SurahText[]) {
  return all.map(chapter => ({
    chapter,
    name: searchKey(chapter.name + ' ' + chapter.translit),
    verses: quranVerses(chapter, 1, chapter.count).verses.map((text, i) => ({
      surah: chapter.number, verse: i + 1, title: chapter.name, snippet: text.slice(0, 245),
      letters: searchKey(text),
      // Keep exact Tanzil text in the hit; this optional search key lets normal
      // spelling find some traditional spellings with a dagger alif.
      alternate: text.includes('ٰ') ? searchKey(text.replaceAll('ٰ', 'ا')) : '',
    })),
  }))
}

export function searchQuran(index: ReturnType<typeof quranIndex>, query: unknown, skip: unknown = 0): QuranMatches {
  if (typeof query !== 'string' || query.length > 180 || typeof skip !== 'number' ||
      !Number.isInteger(skip) || skip < 0 || skip > 6240)
    throw new Error('Invalid Qur’an search.')
  const key = searchKey(query), address = /^(\d{1,3})(?:\s*[:：]\s*(\d{1,3}))?$/u.exec(asciiDigits(query.trim()))
  const results: QuranMatch[] = []
  let count = 0
  if (!key) return {results,count}
  for (const entry of index) {
    const add = ({surah,verse,title,snippet}: QuranMatch) => {
      if (count++ >= skip && results.length < sourcePageSize) results.push({surah,verse,title,snippet})
    }
    if (address) {
      if (Number(address[1]) !== entry.chapter.number) continue
      const verse = entry.verses[Number(address[2] ?? '1') - 1]
      if (verse) add(verse)
      break
    }
    const name = key.replace(/^سوره\s+/u, '')
    const chapterHit = name && entry.name.includes(name)
    if (chapterHit) add(entry.verses[0])
    for (const verse of entry.verses) {
      if (verse.verse === 1 && chapterHit) continue
      if (verse.letters.includes(key) || verse.alternate.includes(key)) add(verse)
    }
  }
  return {results,count}
}
