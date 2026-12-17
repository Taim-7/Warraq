import { XmlAttributeComponent, XmlComponent, type Paragraph } from 'docx'

// docx 9.17 inserts an automatic mark in every ordinary note body.
// Only custom marks need these two simple OOXML elements.
class TypedNoteAttributes extends XmlAttributeComponent<{ id:number; custom?:number }> {
  protected readonly xmlKeys = { id: 'w:id', custom: 'w:customMarkFollows' }
}
export class TypedNoteReference extends XmlComponent {
  constructor(id: number) {
    super('w:footnoteReference')
    this.root.push(new TypedNoteAttributes({id,custom:1}))
  }
}
export class TypedNoteBody extends XmlComponent {
  constructor(id: number, paragraph: Paragraph) {
    super('w:footnote')
    this.root.push(new TypedNoteAttributes({id}), paragraph)
  }
}
