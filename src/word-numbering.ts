/** Read Word’s editable list labels without loading styled fonts or reflowing the page. */
type Node = { name:string; ns:string; attrs:Map<string,string>; children:Node[] }
const wordNs = new Set(['http://schemas.openxmlformats.org/wordprocessingml/2006/main','http://purl.oclc.org/ooxml/wordprocessingml/main'])
const children = (node:Node|undefined,name:string) => (node?.children || []).filter(c=>wordNs.has(c.ns)&&c.name===name)
const child = (node:Node|undefined,name:string) => node?.children.find(c=>wordNs.has(c.ns)&&c.name===name)
const val = (node:Node|undefined,name:string) => child(node,name)?.attrs.get('val')
function integer(value:string|undefined,max=2_147_483_647) {
  if(value!==undefined&&/^[0-9]{1,10}$/u.test(value)&&+value<=max)return +value
}
function flag(v:Node|undefined){return !!v&&!['0','false','off'].includes(v.attrs.get('val')||'')}
const formats = new Set(['decimal','decimalZero','upperLetter','lowerLetter','upperRoman','lowerRoman','bullet','none'])
type Level = { regular?:number; override?:number; text?:string; format?:string; restart?:number; suffix?:string; legal:boolean; paragraphStyle?:string; bulletFont?:string; unsupported:boolean }
function level(spec:Node, depth:number, reference?:Node): Level {
  const after=val(spec,'lvlRestart'), restart=after===undefined?depth:integer(after,depth)
  const suffix=val(spec,'suff'), format=val(spec,'numFmt')
  const asStart=val(spec,'start'), asOverride=val(reference,'startOverride')
  return {regular:integer(asStart),override:integer(asOverride),text:val(spec,'lvlText'),format,
    restart,suffix,legal:flag(child(spec,'isLgl')),paragraphStyle:val(spec,'pStyle'),
    bulletFont:child(child(spec,'rPr'),'rFonts')?.attrs.get('ascii'),
    unsupported:restart===undefined||['1','true','on'].includes(child(spec,'lvlText')?.attrs.get('null')||'')||
      !!child(spec,'lvlPicBulletId')||!format||!formats.has(format)||
      (suffix!==undefined&&!['space','tab','nothing'].includes(suffix))||
      (asStart!==undefined&&integer(asStart)===undefined)||(asOverride!==undefined&&integer(asOverride)===undefined)}
}
function numeral(n:number,kind:string|undefined):string|undefined {
  if(kind==='decimal'||kind==='decimalZero')return kind==='decimalZero'?String(n).padStart(2,'0'):String(n)
  if(n<1)return
  if(kind==='upperLetter'||kind==='lowerLetter') {
    // Word's alphabetic numbering repeats letters beyond Z (AA, BB, …).
    if(n>260)return
    const letter=String.fromCharCode((kind==='upperLetter'?65:97)+(n-1)%26)
    return letter.repeat(Math.floor((n-1)/26)+1)
  }
  if(kind==='upperRoman'||kind==='lowerRoman') {
    if(n>3999)return
    let result=''
    for(const [count,glyph] of [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']] as const)
      while(n>=count){result+=glyph;n-=count}
    return kind==='upperRoman'?result:result.toLowerCase()
  }
}
const unsupported=Symbol('unsupported Word numbering')
export const unsupportedWordNumbering=unsupported

export function wordNumbering(root:Node|undefined) {
  if(root&&(!wordNs.has(root.ns)||root.name!=='numbering'))root=undefined
  const definitions=new Map<number,Map<number,Level>>()
  const instances=new Map<number,{levels:Map<number,Level>; counts:Map<number,number>}>()
  for(const abstract of children(root,'abstractNum')) {
    const id=integer(abstract.attrs.get('abstractNumId'))
    if(id===undefined||child(abstract,'numStyleLink')||['1','true','on'].includes(abstract.attrs.get('restartNumberingAfterBreak')||''))continue
    const levels=new Map<number,Level>()
    for(const raw of children(abstract,'lvl')){
      const depth=integer(raw.attrs.get('ilvl'),8)
      if(depth!==undefined)levels.set(depth,level(raw,depth))
    }
    definitions.set(id,levels)
  }
  for(const instance of children(root,'num')){
    const id=integer(instance.attrs.get('numId')), abstract=integer(val(instance,'abstractNumId'))
    if(id===undefined||abstract===undefined||!definitions.has(abstract))continue
    const levels=new Map(definitions.get(abstract))
    for(const override of children(instance,'lvlOverride')){
      const depth=integer(override.attrs.get('ilvl'),8), raw=child(override,'lvl')
      const base=depth===undefined?undefined:levels.get(depth)
      if(depth===undefined||!base)continue
      const start=val(override,'startOverride')
      levels.set(depth,raw?{...level(raw,depth,override),regular:base.regular}:
        {...base,override:integer(start),unsupported:base.unsupported||(start!==undefined&&integer(start)===undefined)})
    }
    instances.set(id,{levels,counts:new Map()})
  }
  return function label(direct:Node|undefined, inherited:Node[], styles: string[]): string|undefined|typeof unsupported {
    const directId=val(direct,'numId')
    const idRaw=directId??inherited.map(p=>val(p,'numId')).find(v=>v!==undefined)
    if(idRaw===undefined)return
    const known=integer(idRaw)
    if(known===0)return  // Explicit suppression in a derived paragraph style.
    const list=known===undefined?undefined:instances.get(known)
    if(!list)return unsupported
    const directDepth=val(direct,'ilvl')
    // Word resolves a numbered paragraph style from the level’s pStyle, not the
    // ilvl inside a style. An explicitly formatted paragraph has precedence.
    const styleLevels=styles.map(style=>[...list.levels].find(([,v])=>v.paragraphStyle===style)?.[0])
    const depth=directDepth===undefined?styleLevels.find(v=>v!==undefined)??0:integer(directDepth,8)
    const spec=depth===undefined?undefined:list.levels.get(depth)
    if(depth===undefined||!spec)return unsupported
    for(const [next,candidate] of list.levels) {
      if(next>depth&&candidate.restart!==undefined&&candidate.restart>depth)list.counts.delete(next)
    }
    const start=spec.override??spec.regular
    if(start===undefined&&spec.format!=='bullet'&&spec.format!=='none')return unsupported
    list.counts.set(depth,list.counts.has(depth)?list.counts.get(depth)!+1:start??1)
    if(spec.unsupported)return unsupported
    if(spec.format==='none')return
    let pattern=spec.text
    if(!pattern||pattern.length>100||/[\p{Cc}\p{Cf}]/u.test(pattern))return unsupported
    if(spec.format==='bullet') {
      if(pattern==='\uf0b7'&&spec.bulletFont==='Symbol')pattern='•'
      if(/\p{Co}|%[0-9]/u.test(pattern))return unsupported
    } else {
      let lost=false
      const refs=[...pattern.matchAll(/%([0-9])/gu)]
      if(!refs.length)return unsupported
      pattern=pattern.replace(/%([0-9])/gu,(_,value:string)=>{
        const at=+value-1, from=list.levels.get(at), count=list.counts.get(at)
        if(at<0||at>depth||!from||from.unsupported||count===undefined){lost=true;return ''}
        const token=numeral(count,spec.legal&&at<depth?'decimal':from.format)
        if(token===undefined){lost=true;return ''}
        return token
      })
      if(lost||/\p{Co}/u.test(pattern))return unsupported
    }
    return pattern+(spec.suffix==='nothing'?'':' ')
  }
}
