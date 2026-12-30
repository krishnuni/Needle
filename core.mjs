// Each event references an item rather than repeating its metadata.
// item = artist, title, album, URI, kind, medium. Event = UTC seconds, item index, ms played, skip.
export const normal=s=>(s||'').toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export const key=([a,t])=>normal(a)+'\t'+normal(t)
export const cursor=db=>db.events.at(-1)?.[0]||0
export const userOK=u=>/^[\w.-]{1,64}$/.test(u)
export const day=86400
export const blank=()=>({items:[],events:[],user:'',edits:{},tags:{},mode:'manual'})
export function validate(db) {
  if(!db||!Array.isArray(db.items)||!Array.isArray(db.events)||!db.events.length)throw Error('Missing listening history.')
  if(!db.items.every(x=>Array.isArray(x)&&x.length===6&&x.every(v=>v==null||typeof v==='string')))throw Error('Invalid song metadata.')
  let last=0
  for(const [ts,i,ms] of db.events){
    if(!Number.isSafeInteger(ts)||ts<last||ts<1||ts>Date.now()/1000+86400||!Number.isInteger(i)||!db.items[i]||(ms!=null&&(!Number.isFinite(ms)||ms<0)))throw Error('Check the event times or track references.')
    last=ts
  }
  if(db.user&&!userOK(db.user))throw Error('Check the username.')
  for(const k of ['edits','tags'])if(!db[k]||!Object.values(db[k]).every(v=>typeof v==='string'))db[k]={}
  return db
}
export function csv(text) {
  const rows=[]
  let field='',row=[],quote=false
  text=text.replace(/^\uFEFF/,'')
  for(let i=0;i<=text.length;i++){
    const c=i===text.length?'\n':text[i]
    if(c==='"'){
      if(quote&&text[i+1]==='"'){field+='"';i++}else quote=!quote
    }else if(!quote&&(c===','||c==='\n')){
      row.push(field);field=''
      if(c==='\n'){if(row.length>1)rows.push(row);row=[]}
    }else if(c!=='\r')field+=c
  }
  if(quote)throw Error('Incomplete CSV. Please download again.')
  return rows
}
export function ghan(text){
  const [header,...rows]=csv(text)
  const ids=['uts','artist','track','album'].map(x=>header?.indexOf(x)??-1)
  if(ids.includes(-1))throw Error('Choose Scrobbles and CSV in Ghan.')
  return rows.map(row=>{
    const [ts,a,t,l]=ids.map(i=>row[i])
    if(row.length!==header.length||!a||!t||!Number.isSafeInteger(+ts)||+ts<1||+ts>Date.now()/1000+300)throw Error('Invalid scrobble row.')
    return [+ts,a,t,l]
  })
}
// Strict default cursor with same-second de-duplication. Optional bounded repair for offline plays.
export function merge(db, rows, repair=false){
  const floor=Math.max(0,cursor(db)-(repair?14*day:0))
  const seen=new Set(),index=new Map(),items=db.items.slice(),events=db.events.slice()
  for(let j=events.length-1;j>=0&&events[j][0]>=floor;j--){
    const [ts,i]=events[j]
    if(!items[i][5])seen.add(JSON.stringify([ts,...items[i].slice(0,3)]))
  }
  for(const [ts,a,t,l] of rows){
    if(ts<floor||ts<=(db.spotifyEnd||0))continue
    const id=JSON.stringify([ts,a,t,l])
    if(seen.has(id))continue
    if(!index.size)items.forEach((item,i)=>index.set(JSON.stringify(item),i))
    const item=[a,t,l,null,'track',null],k=JSON.stringify(item)
    if(!index.has(k)){index.set(k,items.length);items.push(item)}
    events.push([ts,index.get(k),null,null]);seen.add(id)
  }
  if(events.length!==db.events.length)events.sort((a,b)=>a[0]-b[0])
  return {...db,items,events}
}
export function fromCSV(text){
  const db=blank(),index=new Map()
  if(!text.slice(0,300).includes('time_utc'))return merge(db,ghan(text))
  const [head,...rows]=csv(text)
  const cols=['time_utc','artist_or_show','title','album_or_book','ms_played','kind','media','spotify_uri','skipped'].map(k=>head.indexOf(k))
  if(cols.includes(-1))throw Error('Unsupported history columns.')
  for(const row of rows){
    const [date,a,t,l,ms,k,m,u,s]=cols.map(i=>row[i])
    const item=[a,t,l,u||null,k,m||null],id=JSON.stringify(item),ts=Date.parse(date)/1000
    if(!index.has(id)){index.set(id,db.items.length);db.items.push(item)}
    db.events.push([ts,index.get(id),ms===''?null:+ms,s===''?null:s.toLowerCase()==='true'])
    if(m)db.spotifyEnd=Math.max(ts,db.spotifyEnd||0)
  }
  db.events.sort((a,b)=>a[0]-b[0])
  return db
}
export async function recent(user,api_key,since,until,request=fetch){
  const rows=[]
  let pages=1
  for(let p=1;p<=pages;p++){
    const params=new URLSearchParams({method:'user.getrecenttracks',format:'json',user,api_key,limit:'200',page:String(p),from:String(since),to:String(until)})
    const response=await request('https://ws.audioscrobbler.com/2.0/?'+params,{referrerPolicy:'no-referrer',signal:AbortSignal.timeout(25000)})
    if(response.status===403)throw Error('Last.fm denied access. Check the key owner’s Pro subscription or use Ghan CSV.')
    if(!response.ok)throw Error('Last.fm could not respond. Try the CSV option.')
    const body=await response.json(),data=body.recenttracks
    if(!Array.isArray(data?.track))throw Error(body.message||'Missing recent tracks.')
    if(p===1){
      pages=Number(data['@attr']?.totalPages??1)
      if(!Number.isSafeInteger(pages)||pages<0||pages>2000)throw Error('Start with a CSV export.')
    }
    for(const r of data.track){
      if(r['@attr']?.nowplaying==='true')continue
      if(!r.artist?.['#text']||!r.name||!Number.isSafeInteger(+r.date?.uts))throw Error('Incomplete Last.fm page.')
      if(+r.date.uts>=since&&+r.date.uts<=until)rows.push([+r.date.uts,r.artist['#text'],r.name,r.album?.['#text']||''])
    }
    if(p<pages)await new Promise(done=>setTimeout(done,400))
  }
  return rows
}
export function aggregate(db,days,genreOf){
  const end=cursor(db),start=days?end-days*day:0,tracks=new Map(),artists=new Map(),genres=new Map(),history=[]
  const bins=Array(52).fill(0),range=Math.max(1,end-(start||db.events[0][0]))
  let count=0,hours=0,unknown=0
  const keys=db.items.map(key),styles=db.items.map(genreOf),names=db.items.map(x=>normal(x[0]))
  const add=(map,k,i,ts,ms,genre)=>{
    let r=map.get(k)
    if(!r){r={k,i,n:0,first:ts,last:ts,ms:0,measured:0,score:0,genre};map.set(k,r)}
    r.i=i;r.n++;r.last=ts;r.score+=2**((ts-end)/(21*day))
    if(ms!=null){r.ms+=ms;r.measured++}
    return r
  }
  for(let j=db.events.length-1;j>=0&&db.events[j][0]>=start;j--)history.push(j)
  for(let j=history.length-1;j>=0;j--){
    const [ts,i,ms]=db.events[history[j]]
    if(db.items[i][4]!=='track')continue
    if(ms!=null)hours+=ms/3600000
    if(ms!=null&&ms<30000)continue
    count++;if(ms==null)unknown++
    const genre=styles[i]
    add(tracks,keys[i],i,ts,ms,genre).genre=genre
    add(artists,names[i],i,ts,ms,genre)
    add(genres,genre,i,ts,ms,genre)
    bins[Math.max(0,51-Math.floor((end-ts)*52/range))]++
  }
  return {tracks:[...tracks.values()],artists:[...artists.values()],genres:[...genres.values()],history,count,hours,unknown,bins,styles}
}
