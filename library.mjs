import {blank,day} from './core.mjs'
export function demo(){
  const db=blank()
  db.demo=true
  const songs=[
    ['Parcels','Overnight','Overnight'],['Tame Impala','Borderline','The Slow Rush'],['Air','La femme d’argent','Moon Safari'],
    ['Sade','Kiss of Life','Love Deluxe'],['Khruangbin','Time (You and I)','Mordechai'],['Four Tet','Two Thousand and Seventeen','New Energy'],
    ['Bonobo','Kerala','Migration'],['Herbie Hancock','Chameleon','Head Hunters'],['Phoenix','Lisztomania','Wolfgang Amadeus Phoenix'],
    ['Massive Attack','Teardrop','Mezzanine'],['Stevie Wonder','As','Songs in the Key of Life'],['Justice','D.A.N.C.E.','Cross'],
    ['The Strokes','Someday','Is This It'],['Bill Evans','Peace Piece','Everybody Digs Bill Evans'],['J Dilla','Time: The Donut of the Heart','Donuts'],
    ['A Tribe Called Quest','Electric Relaxation','Midnight Marauders'],['Dua Lipa','Levitating','Future Nostalgia'],['Daft Punk','Voyager','Discovery'],
    ['Erykah Badu','On & On','Baduizm'],['The xx','Intro','xx'],['Gorillaz','DARE','Demon Days'],['Men I Trust','Show Me How','Show Me How']
  ]
  db.items=songs.map(row=>[...row,null,'track','audio'])
  let seed=7331
  function random(){seed=seed*16807%2147483647;return seed/2147483647}
  const end=Math.floor(Date.now()/1000)
  for(let i=0;i<6400;i++){
    const ts=end-Math.floor(random()*day*365)
    const track=random()<.12?0:Math.floor(random()*songs.length)
    const skip=random()<.09
    db.events.push([ts,track,skip?8000:Math.round(144000+random()*150000),skip])
  }
  db.events.sort((a,b)=>a[0]-b[0])
  return db
}
function openDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('needle-library-v1',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('local')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
export async function read(){
  const db=await openDB()
  return new Promise((resolve,reject)=>{
    const req=db.transaction('local').objectStore('local').get('archive')
    req.onsuccess=()=>{db.close();resolve(req.result)}
    req.onerror=()=>reject(req.error)
  })
}
// Check the revision inside the write transaction to prevent stale tabs overwriting new imports.
export async function save(value,prior){
  const db=await openDB()
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('local','readwrite'),store=tx.objectStore('local')
    const old=store.get('revision')
    const revision=crypto.randomUUID()
    let conflict=false
    old.onsuccess=()=>{
      if(old.result!==prior){conflict=true;tx.abort();return}
      if(value){store.put({...value,revision},'archive');store.put(revision,'revision')}
      else store.clear()
    }
    tx.oncomplete=()=>{db.close();resolve(revision)}
    tx.onabort=()=>{db.close();reject(Error(conflict?'Library changed in another tab. Reload before saving.':'Could not save. Check available browser storage.'))}
  })
}
export function importFile(file,delta=false){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./import.mjs?v=1.2',import.meta.url),{type:'module'})
    worker.onerror=()=>{worker.terminate();reject(Error('Could not read this archive. Try a modern browser or a smaller CSV.'))}
    worker.onmessage=({data})=>{
      worker.terminate()
      if(data.error)reject(Error(data.error));else resolve(delta?data.rows:data.db)
    }
    worker.postMessage({file,delta})
  })
}
export async function backup(db){
  const {user,spotifyEnd,edits,tags,events,items,replay}=db
  const stream=new Blob([JSON.stringify({user,spotifyEnd,edits,tags,items,events,replay})]).stream().pipeThrough(new CompressionStream('gzip'))
  const a=document.createElement('a')
  a.href=URL.createObjectURL(await new Response(stream).blob())
  a.download='Needle-'+new Date().toISOString().slice(0,10)+'.gz'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
