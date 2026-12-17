import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp,mkdir,readFile,rm,symlink,writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Shelf } from '../src/disk.ts'

test('typed removal guards the internal Trash path and does not follow directory links',async()=>{
  const base=await mkdtemp(join(tmpdir(),'warraq-disposable-trash-'))
  const root=join(base,'profile'), outside=join(base,'outside'), sentinel=join(outside,'do-not-delete.txt')
  const id='bsafebook01', fake='bfakebook02', trash=join(root,'trash'), book=join(trash,id)
  await mkdir(book,{recursive:true}); await mkdir(outside)
  await writeFile(sentinel,'unrelated')
  try {
    const shelf=new Shelf(root)
    await assert.rejects(shelf.deleteTrashedBook(id,'delete'))
    await assert.rejects(shelf.deleteTrashedBook('../outside','DELETE'))
    await assert.rejects(shelf.deleteTrashedBook('bactivebook3','DELETE'))
    // Windows directory junction creation needs no developer-mode symlink setting.
    const link = (name:string) => symlink(outside,name,process.platform==='win32'?'junction':'dir')
    await link(join(trash,fake))
    await assert.rejects(shelf.deleteTrashedBook(fake,'DELETE'))
    await link(join(book,'external-link'))
    await writeFile(join(book,'internal-copy.json'),'disposable')
    await shelf.deleteTrashedBook(id,'DELETE')
    await assert.rejects(readFile(join(book,'internal-copy.json')))
    assert.equal(await readFile(sentinel,'utf8'),'unrelated')
  } finally { await rm(base,{recursive:true,force:true}) }
})
