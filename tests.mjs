import {parseReplay,mergeReplay} from './replay.mjs'
import {csv,ghan,merge,validate,blank,cursor,aggregate,recent,fromCSV,key} from './core.mjs'
import {genre} from './genres.mjs'
import {demo} from './library.mjs'
import {parse} from './import.mjs'

let tests=0
function check(ok,name){
  if(!ok)throw Error(name)
  tests++
}
const header='uts,artist,track,album\r\n'
const rows=ghan(header+'120,"A, B","It""s late",Live\r\n100,A,Sunset,Day\n120,A,Morning,Day\n')
check(rows[0][2]==='It"s late','CSV quoting')
check(csv('"a\nb",c')[0][0]==='a\nb','Multiline values')
const db=validate(merge(blank(),rows))
check(cursor(db)===120&&db.events.length===3,'Distinct plays in the same second')
check(merge(db,rows).events.length===3,'Idempotent delta')
check(merge(db,[[110,'X','Y','']]).events.length===3,'No silent backfill')
check(merge(db,[[110,'X','Y','']],true).events.length===4,'Repair late scrobble')
check(merge({...db,spotifyEnd:115},[[110,'X','Y','']],true).events.length===3,'Spotify priority')
const raw='time_utc,artist_or_show,title,album_or_book,ms_played,kind,media,spotify_uri,skipped\n2021-03-01T00:00:00Z,A,T,B,29999,track,audio,,True\n2021-03-01T00:00:30Z,A,T,B,30000,track,audio,,False'
const sp=validate(fromCSV(raw))
check(sp.items.length===1&&sp.events[0][3]===true,'Track dictionary')
const counts=aggregate(sp,0,()=> 'Jazz')
check(counts.count===1&&counts.history.length===2,'Skip history')
check(Math.round(counts.hours*3600000)===59999,'Short plays count as measured time')
check(counts.bins.reduce((x,y)=>x+y,0)===1,'Histogram')
check(aggregate(db,0,()=> 'Jazz').hours===0,'Scrobbles do not invent time')
const item=['Air','Playground Love',null,null,'track','audio']
check(genre(db,item)==='Electronic','Artist default')
db.edits[key(item)]='Dream pop'
check(genre(db,item)==='Dream pop','Track override')
check(validate(demo()).events.length>0,'Example dataset')
let broken=false
try{ghan(header+'123,x,"bad,row')}catch{broken=true}
check(broken,'Reject partial file')
const result=await recent('listener','test',120,150,async url=>{
  const params=new URL(url).searchParams
  check(params.get('from')==='120'&&params.get('to')==='150','Pinned update window')
  return {ok:true,json:async()=>({recenttracks:{'@attr':{totalPages:2},track:[
    {'@attr':{nowplaying:'true'}},{name:'New',artist:{'#text':'Artist'},date:{uts:140-Number(params.get('page'))}}
  ]}})}
})
check(result.length===2&&result[1][0]===138,'Pagination ignores live track')
check(cursor(db)===120,'Original state intact')
const sample=new TextEncoder().encode(JSON.stringify([{ts:'2025-01-01T00:00:01Z',master_metadata_track_name:'Test',ms_played:1000}]))
const parsed=await parse({arrayBuffer:async()=>sample.buffer,name:'sample.json'})
check(parsed.events.length===1&&parsed.items[0][1]==='Test','Spotify JSON')
const song={id:'period-123',type:'song-period-summaries',attributes:{year:'2022',playCount:4,firstPlayed:'2022-04-01T00:00:00Z',lastPlayed:'2022-04-02T00:00:00Z'},
  relationships:{song:{data:[{type:'songs',id:'123',attributes:{name:'Example',artistName:'The Group',genreNames:['Jazz'],artwork:'discard'}}]}}}
const annual={type:'music-summaries',id:'year-2022',attributes:{year:2022,period:'year',listenTimeInMinutes:90,uniqueSongCount:12},
  views:{'top-songs':{data:[song]}}}
const inline=parseReplay({data:[annual]})
check(inline[0].rows.length===1&&inline[0].rows[0].genre==='Jazz'&&inline[0].minutes===90,'Embedded Replay entries')
const linked=parseReplay({data:[{id:annual.id,type:annual.type}],resources:{
  'music-summaries':{[annual.id]:{...annual,views:{}}},
  'song-period-summaries':{[song.id]:{...song,relationships:{song:{data:[{type:'songs',id:'123'}]}}},
    earlier:{...song,id:'earlier',attributes:{year:'2021',playCount:11}}},
  songs:{123:song.relationships.song.data[0]}
}})
const replay=mergeReplay(inline,linked,inline)
check(replay.length===2&&replay[1].minutes===null&&replay[1].rows[0].plays===11,'Previous year has no invented annual total')
check(replay[0].rows.length===1&&replay[0].rows[0].plays===4&&replay[0].minutes===90,'Overlapping Replay summaries count once')
check(!JSON.stringify(replay).includes('discard'),'Discard unused metadata')
const replayDB=validate({...db,replay})
check(cursor(replayDB)===120&&aggregate(replayDB,0,()=> 'Jazz').count===3,'Replay has no effect on events')
check(merge(replayDB,[[150,'Group','Sample','']]).replay===replay,'Sync preserves rankings')
const gzip=async obj=>new Response(new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream('gzip'))).blob()
check((await parse(await gzip(replayDB))).replay[0].rows[0].name==='Example','Backup restores Replay')
check(!(await parse(await gzip(db))).replay.length,'Older backups still load')
let rejected=false
try{parseReplay({data:[]})}catch{rejected=true}
check(rejected,'Reject unrelated data')
let refused=false
try{await recent('listener','test',120,150,async()=>({status:403,ok:false}))}catch(e){refused=e.message.includes('Pro')}
check(refused,'Describe restricted API access')
const bounded=await recent('listener','test',120,150,async()=>({ok:true,json:async()=>({recenttracks:{track:
  [119,120,150,151].map(uts=>({name:'Example',artist:{'#text':'Artist'},date:{uts}}))}})}))
check(bounded.length===2,'Ignore plays outside the requested window')
console.log(tests+' checks passed')
export const passed=tests
