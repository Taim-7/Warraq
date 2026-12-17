export function rtlExcerptKeys(box: HTMLTextAreaElement, changed: () => void) {
  // Chromium does not consistently move the caret of a readonly textarea with
  // arrow keys. Keep the control readonly, but support deterministic RTL selection.
  const boundaries = [
    ...Array.from(new Intl.Segmenter('ar', { granularity: 'grapheme' }).segment(box.value), ({ index }) => index),
    box.value.length,
  ]
  box.onkeydown = (event) => {
    if (
      (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') ||
      event.ctrlKey || event.altKey || event.metaKey
    ) return
    event.preventDefault()
    const forward = event.key === 'ArrowLeft'
    const a = box.selectionStart, b = box.selectionEnd
    const active = box.selectionDirection === 'backward' ? a : b
    const anchor = box.selectionDirection === 'backward' ? b : a
    const i = boundaries.findIndex((n) => n >= active)
    const next = forward
      ? boundaries[i + Number(boundaries[i] === active)] ?? box.value.length
      : boundaries[i - 1] ?? 0
    if (event.shiftKey) box.setSelectionRange(Math.min(anchor, next), Math.max(anchor, next), next < anchor ? 'backward' : 'forward')
    else {
      const at = a === b ? next : forward ? b : a
      box.setSelectionRange(at, at)
    }
    changed()
  }
}
