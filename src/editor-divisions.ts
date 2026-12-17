import { Node, type Editor } from '@tiptap/core'
import { canSplit } from '@tiptap/pm/transform'
import { Selection } from '@tiptap/pm/state'
import { dividerDesign, dividerGlyph, type DividerDesign } from './divisions.ts'
import { t } from './locale.ts'

export const PageBreak = Node.create({
  name: 'pageBreak', group: 'block', atom: true, selectable: true,
  parseHTML() { return [{ tag: 'div[data-warraq-page-break]' }] },
  renderHTML() {
    const label = t('فاصل صفحات', 'Page break')
    return ['div', { class: 'editor-page-break', 'data-warraq-page-break': '', role: 'separator', 'aria-label': label,
      contenteditable: 'false' }, ['span', {}, label]]
  },
  renderText: () => '\n',
})
export const SceneBreak = Node.create({
  name: 'sceneBreak', group: 'block', atom: true, selectable: true,
  addAttributes: () => ({ design: { default: 'diamond', rendered: false } }),
  parseHTML() {
    return [{ tag: 'div[data-warraq-scene-break]', getAttrs: (node) => {
      try { return { design: dividerDesign((node as Element).getAttribute('data-warraq-scene-break')) } }
      catch { return false }
    } }]
  },
  renderHTML({ node }) {
    const design = dividerDesign(node.attrs.design)
    return ['div', { class: 'scene-divider', 'data-warraq-scene-break': design, role: 'separator',
      'aria-label': t('فاصل زخرفي', 'Decorative divider'), contenteditable: 'false' },
    ['span', { 'aria-hidden': 'true' }, dividerGlyph[design]]]
  },
  renderText: ({ node }) => dividerGlyph[dividerDesign(node.attrs.design)],
})
export function insertDivision(editor: Editor, design?: DividerDesign) {
  if (!editor.isEditable) return false
  const { schema, doc, selection, tr } = editor.state
  const { $to } = selection
  const p = schema.nodes.paragraph
  const mark = design ? schema.nodes.sceneBreak.create({ design }) : schema.nodes.pageBreak.create()
  let at = $to.pos
  if ($to.depth === 1 && $to.parent.isTextblock) {
    if (!$to.parentOffset) at = $to.before()
    else if ($to.parentOffset === $to.parent.content.size) at = $to.after()
    else {
      const target = [{ type: p, attrs: { dir: $to.parent.attrs.dir ?? null } }]
      if (!canSplit(doc, at, 1, target)) return false
      tr.split(at, 1, target)
      at++
    }
  } else if ($to.depth) at = $to.after(1) // A list/blockquote isn't itself a page container.
  if (tr.doc.resolve(at).depth) return false
  tr.insert(at, mark)
  if (at + mark.nodeSize === tr.doc.content.size) tr.insert(tr.doc.content.size, p.create())
  tr.setSelection(Selection.near(tr.doc.resolve(at + mark.nodeSize), 1))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
  return true
}
