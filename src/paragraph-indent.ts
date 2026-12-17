// One logical first-line indent for body prose. No text, tab stop, or change
// to the paragraph width. PDF CSS and native Word use the same physical size.
export const firstLineMM = 6
export const firstLineTwips = Math.round(firstLineMM * 1440 / 25.4)

// Retain ordinary Word first-line indents on import (up to an inch), without
// carrying an arbitrary style string or narrowing the body column.
export const validFirstLine = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 1440
// Logical start margin: five 6 mm steps, no inserted characters.
export const bodyIndentMax = 5 * firstLineTwips
export const validBodyIndent = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= bodyIndentMax
export const shiftBodyIndent = (value:unknown, delta:-1|1) =>
  Math.min(bodyIndentMax, Math.max(0, (validBodyIndent(value) ? value : 0) + delta * firstLineTwips))

export const firstLineDistance = (value: unknown) => validFirstLine(value) ? value : firstLineTwips
