import {mergeReplay} from './replay.mjs'
import {blank,fromCSV,merge,validate,ghan} from './core.mjs'

const decode=b=>new TextDecoder().decode(b)
async function inflate(data,format,limit=180_000_000){
  const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream(format)).getReader()
  const buffers=[]
  let length=0
  try{
    for(;;){
      const {done,value}=await reader.read()
      if(done)break
      length+=value.length
      if(length>limit)throw Error('File exceeds decompression limit.')
      buffers.push(value)
    }
    return new Blob(buffers).text()
  } finally {reader.releaseLock()}
}
// Central directory offsets also support archives that use data descriptors.
// Only read expected entries in memory. Never extract paths to disk.
function entries(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  const u16=p=>view.getUint16(p,true),u32=p=>view.getUint32(p,true)
  let e=bytes.length-22
  while(e>=0&&e>=bytes.length-65557&&u32(e)!==0x06054b50)e--
  if(e<0||e<bytes.length-65557)throw Error('Incomplete ZIP file.')
  let at=u32(e+16),size=0
  const files=[]
  for(let i=0;i<u16(e+10);i++){
    if(u32(at)!==0x02014b50)throw Error('Unsupported ZIP directory.')
    const len=u16(at+28),name=decode(bytes.subarray(at+46,at+46+len)).split('/').pop()
    const method=u16(at+10),packed=u32(at+20),raw=u32(at+24),pos=u32(at+42)
    at+=46+len+u16(at+30)+u16(at+32)
    if(!/^(Listening-History\.csv|Streaming_History_(Audio|Video)_.*\.json)$/i.test(name))continue
    if((size+=raw)>450_000_000||![0,8].includes(method)||u32(pos)!==0x04034b50)throw Error('Unsupported ZIP. Use a smaller export.')
    const start=pos+30+u16(pos+26)+u16(pos+28)
    const data=bytes.subarray(start,start+packed)
    files.push({name,read:async()=>{
      const text=method===0?decode(data):await inflate(data,'deflate-raw',raw)
      if(new TextEncoder().encode(text).length!==raw)throw Error('Truncated ZIP entry.')
      return text
    }})
  }
  return files
}
async function spotify(files){
  const db=blank(),index=new Map(),seen=new Set()
  for(const file of files){
    for(const r of JSON.parse(await file.read())){
      const ts=Date.parse(r.ts)/1000,medium=file.name.toLowerCase().includes('_video_')?'video':'audio'
      const kind=r.master_metadata_track_name?'track':r.episode_name?'episode':r.audiobook_title?'audiobook':'unidentified'
      const item=[r.master_metadata_album_artist_name||r.episode_show_name||'',r.master_metadata_track_name||r.episode_name||r.audiobook_chapter_title||'',r.master_metadata_album_album_name||r.audiobook_title||'',r.spotify_track_uri||r.spotify_episode_uri||r.audiobook_chapter_uri||null,kind,medium]
      const id=JSON.stringify(item)
      if(!index.has(id)){index.set(id,db.items.length);db.items.push(item)}
      const event=[ts,index.get(id),r.ms_played,r.skipped??null]
      const identity=JSON.stringify([...event,r.platform,r.reason_start,r.reason_end,r.shuffle,r.offline,r.offline_timestamp,r.incognito_mode,r.ip_addr,r.conn_country])
      if(seen.has(identity))continue
      seen.add(identity);db.events.push(event)
    }
  }
  db.events.sort((a,b)=>a[0]-b[0])
  db.spotifyEnd=db.events.at(-1)?.[0]
  return db
}
export async function parse(file){
  if(file.size>190_000_000)throw Error('Please choose a smaller archive.')
  const bytes=new Uint8Array(await file.arrayBuffer())
  if(bytes[0]===80&&bytes[1]===75){
    const files=entries(bytes)
    const history=files.find(f=>f.name==='Listening-History.csv')
    if(!files.length)throw Error('Choose a Spotify Extended Streaming History ZIP or a combined history ZIP.')
    return validate(history?fromCSV(await history.read()):await spotify(files))
  }
  if(bytes[0]===31&&bytes[1]===139){
    const {items,events,spotifyEnd,user,edits,tags,replay=[]}=JSON.parse(await inflate(bytes,'gzip'))
    return validate({...blank(),items,events,spotifyEnd,user,edits,tags,replay:mergeReplay(replay)})
  }
  const text=decode(bytes)
  if(text.trimStart().startsWith('['))return validate(await spotify([{name:file.name,read:async()=>text}]))
  return validate(fromCSV(text))
}
if(typeof self!=='undefined' && typeof document==='undefined')self.onmessage=async({data})=>{
  try{
    if(data.delta)self.postMessage({rows:ghan(await data.file.text())})
    else self.postMessage({db:await parse(data.file)})
  }catch(e){self.postMessage({error:e.message})}
}
