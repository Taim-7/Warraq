/**
 * Runs only in Warraq's isolated, network-disabled print renderer, after the
 * embedded font and image bytes are ready. It moves existing nodes instead of
 * recreating/rationalising the manuscript's words or attaching a note by text.
 */
export function organiseTypedSheets(): string[] {
  const references: string[] = []
  const limit = 12_000
  const element = (tag: string, name: string) => {
    const el = document.createElement(tag)
    el.className = name
    return el
  }
  const order = ['explanation','translator','reference']
  let renderedSheets = 0
  for (const art of document.querySelectorAll<HTMLElement>('article.print-chapter')) {
    const templates = art.querySelector<HTMLTemplateElement>(':scope > template.page-note-templates')
    if (!templates) continue
    const body = art.querySelector<HTMLElement>(':scope > .proof-body')
    if (!body) throw Error('PAGE_NOTE_LAYOUT: Missing chapter body.')
    const notes = new Map(Array.from(templates.content.children, node => {
      const note = node as HTMLElement
      return [note.id,note] as const
    }))
    if (!notes.size) continue
    const prefix = Array.from(art.children).slice(0,Array.from(art.children).indexOf(body))
    const blocks = [...prefix,...Array.from(body.children)]
    let units: {nodes: Element[]; manual: boolean}[] = []
    let queued: Element[] = []
    const flushHeadings = () => {
      if (queued.length) { units.push({nodes:queued,manual:false}); queued=[] }
    }
    for (const node of blocks) {
      if (node.classList.contains('manual-page-start')) {
        flushHeadings()
        const child = Array.from(node.children)
        if (child.length) units.push({nodes:child,manual:true})
      } else if (node.matches('h1,h2,h3,h4,[data-author-style=subtitle],.paper-running,.paper-volume-heading')) queued.push(node)
      else {
        units.push({nodes:[...queued,node],manual:false})
        queued=[]
      }
    }
    flushHeadings()
    // A break before a heading also keeps the heading with its first block.
    units = units.flatMap((unit, index) => {
      if (index > 0 && units[index-1].manual && units[index-1].nodes.every(node=>node.matches('h1,h2,h3,h4,[data-author-style=subtitle]')) && !unit.manual) return []
      if (unit.manual && unit.nodes.every(node=>node.matches('h1,h2,h3,h4,[data-author-style=subtitle]')) && units[index+1] && !units[index+1].manual)
        return [{...unit,nodes:[...unit.nodes,...units[index+1].nodes]}]
      return [unit]
    })
    const stack = element('div','typed-sheet-stack')
    body.replaceWith(stack)
    art.classList.add('has-typed-pages')
    let sheet!: HTMLElement, prose!: HTMLElement, foot!: HTMLElement
    let groups: Map<string, HTMLElement>, inSheet = 0
    function fresh() {
      if (++renderedSheets > limit) throw Error('PAGE_NOTE_LAYOUT: More than 12,000 composed pages. Use smaller volumes.')
      sheet=element('section','typed-sheet')
      prose=element('div','typed-sheet-body proof-body')
      prose.dir='rtl'
      foot=element('div','typed-sheet-notes')
      groups=new Map()
      inSheet=0
      sheet.append(prose,foot)
      stack.append(sheet)
    }
    function insert(unit: {nodes: Element[]; manual: boolean}) {
      prose.append(...unit.nodes)
      const added: HTMLElement[] = []
      for (const node of unit.nodes) {
        for (const a of node.querySelectorAll<HTMLAnchorElement>('a[data-page-note]')) {
          const id=a.dataset.pageNote || '', source=notes.get(id)
          if (!source || !a.id) throw Error('PAGE_NOTE_LAYOUT: Missing typed note or reference.')
          const kind=source.dataset.series || ''
          if (!order.includes(kind)) throw Error('PAGE_NOTE_LAYOUT: Unknown typed note series.')
          let group=groups.get(kind)
          if (!group) {
            group=element('section','typed-note-group')
            group.dataset.noteGroup=kind
            const heading=element('h4','typed-note-title')
            heading.textContent=source.dataset.seriesTitle || ''
            heading.dir='auto'
            group.append(heading)
            const prior=Array.from(foot.children).find(p=>order.indexOf((p as HTMLElement).dataset.noteGroup || '')>order.indexOf(kind))
            foot.insertBefore(group,prior || null)
            groups.set(kind,group)
          }
          const copy=source.cloneNode(true) as HTMLElement
          group.append(copy)
          added.push(copy)
        }
      }
      return added
    }
    function fits() {
      return Math.ceil(prose.getBoundingClientRect().height + foot.getBoundingClientRect().height) <=
        Math.floor(sheet.getBoundingClientRect().height)
    }
    fresh()
    for (const unit of units) {
      if (unit.manual && inSheet) fresh()
      let added=insert(unit)
      if (!fits() && inSheet) {
        for (const note of added) note.remove()
        for (const [kind, group] of groups!) if (group.children.length<2) { group.remove(); groups!.delete(kind) }
        fresh()
        added=insert(unit)
      }
      if (!fits()) throw Error('PAGE_NOTE_LAYOUT: One block and its notes exceed a printable page. Split the paragraph or simplify the block; Word can flow native footnotes.')
      for (const note of added) {
        const call=note.querySelector('a[href^="#call-"]')?.getAttribute('href')?.slice(1)
        if (!call) throw Error('PAGE_NOTE_LAYOUT: Missing back link.')
        references.push(call,note.id)
      }
      inSheet++
    }
    if (references.length > 6_000) throw Error('PAGE_NOTE_LAYOUT: Too many typed note destinations. Use smaller volumes.')
    templates.remove()
  }
  return references
}
