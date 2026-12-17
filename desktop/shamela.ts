import { randomUUID } from 'node:crypto'
import { publishedEdition } from '../src/shamela-editions.ts'
import { captureShamelaQuote } from '../src/shamela-capture.ts'
import {
  SHAMELA_ENDPOINT, SHAMELA_QUOTE_LIMIT, shamelaPageAddress, shamelaPageURL, shamelaScope, shamelaScopes, shamelaBookScopes, type ShamelaHit, type ShamelaPage, type ShamelaQuery, type ShamelaResults,
} from '../src/shamela-contract.ts'

const PROTOCOL = '2025-11-25'
const BODY_LIMIT = 1_500_000
const SEARCH_LIMIT = 6
const PAGE_LIMIT = 6500
const key = (book: number, page: number) => book + ':' + page
const idNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 999_999_999
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Shamela response.')
  return value as Record<string, unknown>
}
function clean(value: unknown, limit: number, strict = false) {
  if (typeof value !== 'string' || (strict && value.length > limit) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value))
    throw new Error('Invalid Shamela text.')
  return strict ? value : value.slice(0, limit)
}
const optionalText = (value: unknown, limit: number) => value == null ? '' : clean(value, limit).trim()
function cursor(value: unknown) {
  if (value == null) return undefined
  if (typeof value !== 'string' || value.length < 1 || value.length > 4096 || /[\u0000-\u0020\u007f]/u.test(value))
    throw new Error('Invalid Shamela page cursor.')
  return value
}
function toQuery(value: unknown): ShamelaQuery {
  const form = object(value)
  const trim = (name: string) => clean(form[name], 180, true).normalize('NFC').replace(/\p{M}/gu,'').replace(/\s+/gu,' ').trim()
  if (form.scope !== undefined && !shamelaScope(form.scope)) throw new Error('Invalid Shamela category.')
  const q:ShamelaQuery = { phrase:trim('phrase'), title:trim('title'), author:trim('author'),
    ...(shamelaScope(form.scope) ? {scope:form.scope} : {}) }
  if (!/[\p{L}\p{N}]/u.test(q.phrase || q.title || q.author)) throw new Error('Enter a search phrase or source name.')
  return q
}
async function responseText(r: Response) {
  const claimed = Number(r.headers.get('content-length') || 0)
  if (claimed > BODY_LIMIT || !r.body) throw new Error('Large or empty Shamela response.')
  const reader = r.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal:true })
  let seen = 0, content = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return content + decoder.decode()
      seen += value.byteLength
      if (seen > BODY_LIMIT) throw new Error('Response exceeds the local limit.')
      content += decoder.decode(value, { stream:true })
    }
  } finally { await reader.cancel().catch(() => {}) }
}
/** Read only the canonical page link supplied by Shamela. Never adopt a URL
 * from a result or substitute its internal record number for a printed folio. */
function pageCitation(value: unknown, bookId: number, pageId: number) {
  const markdown = clean(object(value).markdown, 950, true)
  const match = /^\[([^\r\n]{1,650})\]\((https:\/\/[^\s()]+)\)$/u.exec(markdown)
  if (!match || match[2] !== shamelaPageURL(bookId,pageId)) throw new Error('Shamela page did not match the citation.')
  const locator = /\s*\(([^()]{1,100})\)$/u.exec(match[1])
  // The digital index is never a substitute for missing pagination.
  const printedPage = locator && /[0-9٠-٩۰-۹]/u.test(locator[1]) &&
    /^[\s0-9٠-٩۰-۹:،,./#–—-]*(?:(?:ج(?:زء)?|ص(?:فحة)?|مج(?:لد)?)\s*[0-9٠-٩۰-۹][0-9٠-٩۰-۹\s:،,./#–—-]*)*$/u.test(locator[1].replaceAll('ـ',''))
    ? locator[1].trim() : ''
  const title = clean(printedPage ? match[1].slice(0, locator!.index).trim() : match[1].trim(),500,true)
  if (!title) throw new Error('Shamela did not supply a book title.')
  return { printedPage, title }
}
export function printedLocator(value: unknown, bookId: number, pageId: number) {
  return pageCitation(value,bookId,pageId).printedPage
}

type StoredPage = { page: ShamelaPage; cursor?: string; openedAt: number }
type SearchStream = { categories?: readonly number[]; cursor?: string }
type Research = { q: ShamelaQuery; streams:SearchStream[]; calls: number; edition?: ShamelaHit; partial?:boolean }
const queryStreams = (q:ShamelaQuery):SearchStream[] => q.scope === 'books'
  ? shamelaBookScopes.map(categories=>({categories}))
  : [{categories:q.scope ? shamelaScopes[q.scope] : undefined}]
const hasMore = (research:Research) => research.streams.some(stream=>!!stream.cursor)

/** Fixed read-only service, no arbitrary URLs, permissions, credentials, model
 * calls or persistent cache. A lookup starts only when the author submits it. */
export class ShamelaLibrary {
  private active?: AbortController
  private session?: { id?: string }
  private seq = 0
  private research?: Research
  private matches = new Map<string, ShamelaHit>()
  private pages = new Map<string, StoredPage>()

  private readonly fetcher: typeof fetch
  constructor(fetcher: typeof fetch = (...a) => globalThis.fetch(...a)) { this.fetcher = fetcher }
  cancel() { this.active?.abort(); this.active = undefined }
  private async run<T>(operation: (signal: AbortSignal) => Promise<T>, timeout=18_000): Promise<T> {
    this.cancel()
    const stop = new AbortController()
    this.active = stop
    const signal = AbortSignal.any([stop.signal, AbortSignal.timeout(timeout)])
    try { return await operation(signal) }
    finally { if (this.active === stop) this.active = undefined }
  }

  private async send(method: string, params: Record<string, unknown>, signal: AbortSignal, notification = false, initializing = false) {
    const id = ++this.seq
    const headers: Record<string,string> = { accept:'application/json, text/event-stream', 'content-type':'application/json' }
    if (!initializing) {
      headers['mcp-protocol-version'] = PROTOCOL
      if (this.session?.id) headers['mcp-session-id'] = this.session.id
    }
    const r = await this.fetcher(SHAMELA_ENDPOINT, { method:'POST', headers,
      credentials:'omit', cache:'no-store', redirect:'error', signal,
      body:JSON.stringify({jsonrpc:'2.0',...(!notification ? {id} : {}),method,params}),
    })
    if (!r.ok) {
      if (r.status === 404 || r.status === 401 || r.status === 403) this.session = undefined
      throw new Error(r.status === 429 ? 'Shamela is rate-limiting requests.' : 'Shamela is unavailable.')
    }
    if (notification) {
      await r.body?.cancel().catch(() => {})
      return { result:{}, sessionId:null }
    }
    const type = r.headers.get('content-type') ?? ''
    if (!/^application\/json\b|^text\/event-stream\b/i.test(type)) {
      await r.body?.cancel().catch(() => {})
      throw new Error('Unexpected Shamela response format.')
    }
    const body = await responseText(r)
    const envelopes: unknown[] = type.startsWith('text/event-stream')
      ? body.split(/\r?\n\r?\n/u).filter(s => /^data:/mu.test(s)).map(frame => JSON.parse(frame.split(/\r?\n/u)
          .filter(row => row.startsWith('data:')).map(row => row.slice(5).trimStart()).join('\n')))
      : [JSON.parse(body)]
    const response = envelopes.find(v => v && typeof v === 'object' && 'id' in v && v.id === id)
    const envelope = object(response)
    if (envelope.jsonrpc !== '2.0' || envelope.error) throw new Error('Shamela could not complete this request.')
    return { result:object(envelope.result), sessionId: r.headers.get('mcp-session-id') }
  }
  private async tool(name:'shamela_find'|'shamela_find_scoped'|'shamela_open', args:Record<string,unknown>, signal: AbortSignal) {
    if (!this.session) {
      const init = await this.send('initialize', { protocolVersion:PROTOCOL, capabilities:{}, clientInfo:{ name:'Warraq', version:'0.12.0' } }, signal, false, true)
      if (init.result.protocolVersion !== PROTOCOL || (init.sessionId && !/^[\u0021-\u007e]{1,200}$/u.test(init.sessionId)))
        throw new Error('Shamela protocol is not supported.')
      this.session = { ...(init.sessionId ? {id:init.sessionId} : {}) }
      try { await this.send('notifications/initialized', {}, signal, true) }
      catch(e) { this.session = undefined; throw e }
    }
    const { result } = await this.send('tools/call', {name,arguments:args}, signal)
    signal.throwIfAborted()
    if (result.isError) {
      // The official service returns a structured scope_conflict when a
      // valid combination of name/category filters simply has no books.
      // Treat that as empty, not as missing coverage; all other faults fail closed.
      if (name === 'shamela_find_scoped' && result.structuredContent) {
        const data = object(result.structuredContent)
        if (data.ok === false && data.error === 'scope_conflict') return {results:[]}
      }
      throw new Error('Shamela did not return matching source data.')
    }
    return object(result.structuredContent)
  }

  async search(input: unknown, next = false): Promise<ShamelaResults> {
    if (next) {
      if (!this.research || !hasMore(this.research) || this.research.calls >= SEARCH_LIMIT) throw new Error('No further results.')
      return this.find(this.research,true)
    }
    const q=toQuery(input)
    return this.find({q,streams:queryStreams(q),calls:0},false)
  }
  searchEdition(token: unknown, phrase: unknown): Promise<ShamelaResults> {
    const { page } = this.pageToken(token)
    const q = toQuery({phrase,title:'',author:''})
    return this.find({q,streams:queryStreams(q),calls:0,edition:{ bookId:page.bookId,pageId:page.pageId,title:page.title,
      author:page.author,printedPage:page.printedPage,preview:'' }}, false)
  }
  private async find(current: Research, next: boolean) {
    return this.run(async signal => {
      if (!next) {
        this.matches.clear()
        if (!current.edition) this.pages.clear()
        else this.matches.set(key(current.edition.bookId,current.edition.pageId),current.edition)
        this.research = undefined
      }
      const q = current.q, edition = current.edition
      const seen = new Set<string>()
      const hits: ShamelaHit[] = []
      let incomplete = current.partial === true, replies = 0, failure:unknown
      for (const stream of current.streams) {
        if (next && !stream.cursor) continue
        signal.throwIfAborted()
        const pagination = stream.cursor ? {cursor:stream.cursor} : {}
        const category = stream.categories
        try {
          // Each of the two broad book scopes has its own provider cursor.
          // Requests are bounded and cancellable; a missing reply makes the
          // combined result explicitly partial instead of silently shrinking search.
          const requestSignal = current.streams.length > 1 ? AbortSignal.any([signal,AbortSignal.timeout(11_500)]) : signal
          const data = edition || category
            ? await this.tool('shamela_find_scoped', {query:q.phrase || q.title || q.author,
              ...(edition ? {book_ids:[edition.bookId]} : {
                category_ids:category,
                ...(q.title ? {book_names:[q.title]} : {}), ...(q.author ? {author_names:[q.author]} : {}),
              }),difficulty:'easy',limit:16,...pagination},requestSignal)
            : await this.tool('shamela_find', { keywords:[q.phrase || q.title || q.author],
              ...(q.title ? {book_queries:[q.title]} : {}), ...(q.author ? {author_queries:[q.author]} : {}),
              ...pagination, difficulty:'easy',
            }, requestSignal)
          const opened = data.evidence ? object(data.evidence) : {}
          const previews = new Map<string,string>()
          if (Array.isArray(opened.sources)) for (const raw of opened.sources.slice(0,24)) {
            if (!raw || typeof raw !== 'object' || !idNumber(raw.book_id) || !idNumber(raw.page_id) || typeof raw.text !== 'string') continue
            previews.set(key(raw.book_id,raw.page_id), optionalText(raw.text,190))
          }
          const layers = edition || category ? (Array.isArray(data.results) ? [{results:data.results}] : undefined) : data.layers
          if (!Array.isArray(layers)) throw new Error('Unexpected Shamela search format.')
          const nextToken = cursor(data.next_cursor)
          stream.cursor = nextToken !== stream.cursor ? nextToken : undefined
          replies++
          incomplete ||= data.partial === true || opened.partial === true
          for (const item of layers.slice(0,3)) {
            const group = object(item)
            incomplete ||= group.partial === true || !!group.error
            if (!Array.isArray(group.results)) continue
            for (const raw of group.results.slice(0,45)) {
              if (!raw || typeof raw !== 'object' || !idNumber(raw.book_id) || !idNumber(raw.page_id)) { incomplete = true; continue }
              const hitKey = key(raw.book_id,raw.page_id)
              if (edition && raw.book_id !== edition.bookId) { incomplete = true; continue }
              if (seen.has(hitKey) || (next && this.matches.has(hitKey))) continue
              seen.add(hitKey)
              const title = edition?.title || optionalText(raw.title, 500)
              if (!title) continue
              let printedPage = ''
              try { if (raw.citation) printedPage = printedLocator(raw.citation,raw.book_id,raw.page_id) }
              catch { incomplete = true }
              const hit:ShamelaHit = {bookId:raw.book_id,pageId:raw.page_id,title,
                author:edition?.author || optionalText(raw.author,180),
                preview:optionalText(raw.preview,220) || previews.get(hitKey) || '',printedPage}
              this.matches.set(hitKey,hit)
              hits.push(hit)
            }
          }
        } catch (err) {
          signal.throwIfAborted()
          incomplete = true
          failure = err
        }
      }
      if (!replies) throw failure || new Error('Shamela did not return results.')
      current.calls++
      current.partial = incomplete
      this.research = current
      return { hits, more:hasMore(current) && current.calls < SEARCH_LIMIT, partial:incomplete || (hasMore(current) && current.calls >= SEARCH_LIMIT),
        suggested:!q.phrase,
      }
    }, current.streams.length > 1 ? 25_500 : 18_000)
  }
  async page(bookId: unknown, pageId: unknown, continuation?: unknown): Promise<ShamelaPage> {
    if (!idNumber(bookId) || !idNumber(pageId)) throw new Error('Invalid Shamela page.')
    const continued = continuation === undefined ? undefined : this.pageToken(continuation)
    if (!this.matches.has(key(bookId,pageId)) && !continued)
      throw new Error('Choose a page from the current Shamela results.')
    if (continued && (continued.page.bookId !== bookId || continued.page.pageId !== pageId || !continued.cursor))
      throw new Error('Continuation does not match this source page.')
    return this.readPage(bookId,pageId,continued)
  }
  async pageLink(value: unknown): Promise<ShamelaPage> {
    const page = shamelaPageAddress(value)
    if (!page) throw new Error('Enter a complete Shamela page link.')
    return this.readPage(page.bookId,page.pageId)
  }
  private async readPage(bookId:number, pageId:number, continued?: StoredPage): Promise<ShamelaPage> {
    const hit = continued?.page ?? this.matches.get(key(bookId,pageId))
    return this.run(async signal => {
      const arg = { book_id:bookId, page_id:pageId, field:'body', max_chars:PAGE_LIMIT, ...(continued ? {cursor:continued.cursor} : {}) }
      const data = await this.tool('shamela_open',arg,signal)
      if (data.book_id !== bookId || data.page_id !== pageId || (data.field != null && data.field !== 'body'))
        throw new Error('Wrong edition or page returned by Shamela.')
      const { printedPage, title: pageTitle } = pageCitation(data.citation,bookId,pageId)
      // The same returned ID also anchors title/author; preserve the verified
      // edition's search metadata. A direct link may have no author metadata.
      const featured = publishedEdition(bookId)
      const title = hit?.title || featured?.display || pageTitle, author = hit?.author || featured?.author || ''
      const text = clean(data.text,SHAMELA_QUOTE_LIMIT,true).replace(/\r\n?/gu,'\n')
      const navigation = data.navigation === undefined ? {} : object(data.navigation)
      const previous = idNumber(navigation.previous_page_id) && navigation.previous_page_id !== pageId ? navigation.previous_page_id : undefined
      const next = idNumber(navigation.next_page_id) && navigation.next_page_id !== pageId ? navigation.next_page_id : undefined
      // Offer only this edition's returned neighbors or an author-entered
      // canonical digital-page address. Never guess printed page numbers.
      this.matches.set(key(bookId,pageId),{bookId,pageId,title,author,printedPage,preview:''})
      for (const n of [previous,next]) if (n && !this.matches.has(key(bookId,n)))
        this.matches.set(key(bookId,n),{bookId,pageId:n,title,author,printedPage:'',preview:''})
      while (this.matches.size > 850) this.matches.delete(this.matches.keys().next().value!)
      const more = cursor(data.next_cursor)
      const page: ShamelaPage = { token:randomUUID(), bookId,pageId,title,author,printedPage,text,previous,next,
        remainder:!!more,continued:!!continued }
      if (this.pages.size >= 10) this.pages.delete(this.pages.keys().next().value!)
      this.pages.set(page.token,{page,cursor:more,openedAt:Date.now()})
      return page
    })
  }
  private pageToken(token: unknown) {
    const opened = typeof token === 'string' ? this.pages.get(token) : undefined
    if (!opened || Date.now() - opened.openedAt > 12 * 60_000) throw new Error('Reopen the Shamela page to quote it.')
    return opened
  }
  quote(token: unknown, start: unknown, end: unknown) {
    if (typeof start !== 'number' || typeof end !== 'number') throw new Error('Invalid Shamela selection.')
    return captureShamelaQuote(this.pageToken(token).page,start,end)
  }
}
