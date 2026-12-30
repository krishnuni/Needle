// Replay contains overlapping rankings and annual totals. Never convert a rank
// into events or use a first/last date as the Last.fm cursor.
export const kinds=['song','artist','genre','album']
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null
const clean=s=>typeof s==='string'?s.trim().slice(0,512):''
const instant=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))?Date.parse(s)/1000:null
const yearOK=y=>Number.isInteger(y)&&y>=2000&&y<=2100
function summary(year,attrs={}){
  return {year,minutes:count(attrs.listenTimeInMinutes),songs:count(attrs.uniqueSongCount),
    artists:count(attrs.uniqueArtistCount),genres:count(attrs.uniqueGenreCount),rows:[]}
}

export function parseReplay(input){
  const resources=input?.resources||{},years=new Map()
  const expand=ref=>resources[ref?.type]?.[ref?.id]||ref
  const roots=Array.isArray(input?.data)?input.data.filter(r=>r?.type==='music-summaries').map(expand):[]
  for(const root of roots){
    const a=root.attributes
    if(a?.period==='year'&&yearOK(+a.year))years.set(+a.year,summary(+a.year,a))
  }
  if(!years.size)throw Error('Choose an annual Apple Music Replay summary in JSON or text format.')
  for(const kind of kinds){
    const type=kind+'-period-summaries'
    // A comparison can reference a year without an annual summary of its own.
    const refs=roots.flatMap(r=>r.views?.['top-'+kind+'s']?.data||[])
    const entries=new Map()
    for(const ref of [...refs,...Object.values(resources[type]||{})]){
      const entry=expand(ref)
      if(entry?.type===type&&entry.attributes)entries.set(entry.id,entry)
    }
    for(const [id,entry] of entries){
      const a=entry.attributes,rel=entry.relationships?.[kind]?.data?.[0]
      const item=expand(rel)?.attributes||{}
      const name=clean(item.name)||clean(a.genreName)
      const year=Number(a.year??a.firstPlayed?.slice(0,4))
      if(!yearOK(year)||!clean(id)||!name||count(a.playCount)===null)continue
      if(!years.has(year))years.set(year,summary(year))
      years.get(year).rows.push({id:clean(id),kind,name,artist:clean(item.artistName),
        genre:clean(item.genreNames?.[0]),plays:a.playCount,minutes:count(a.listenTimeInMinutes),
        first:instant(a.firstPlayed),last:instant(a.lastPlayed)})
    }
  }
  return mergeReplay([...years.values()])
}

// Merge by Apple period ID. A shorter response must not erase a fuller list.
export function mergeReplay(...groups){
  const years=new Map()
  for(const group of groups){
    if(!Array.isArray(group))throw Error('Invalid Replay backup.')
    for(const incoming of group){
      const year=incoming?.year
      if(!yearOK(year)||!Array.isArray(incoming.rows))throw Error('Invalid Replay year.')
      if(!years.has(year))years.set(year,summary(year))
      const dest=years.get(year)
      for(const key of ['minutes','songs','artists','genres']){
        dest[key]=count(incoming[key])??dest[key]
      }
      const rows=new Map(dest.rows.map(r=>[r.id,r]))
      for(const r of incoming.rows){
        if(!clean(r?.id)||!kinds.includes(r.kind)||!clean(r.name)||count(r.plays)===null)throw Error('Invalid Replay entry.')
        const id=clean(r.id),prev=rows.get(id)
        if(prev&&prev.plays>r.plays)continue
        rows.set(id,{id,kind:r.kind,name:clean(r.name),artist:clean(r.artist)||prev?.artist||'',
          genre:clean(r.genre)||prev?.genre||'',plays:r.plays,minutes:count(r.minutes)??prev?.minutes??null,
          first:count(r.first)??prev?.first??null,last:count(r.last)??prev?.last??null})
      }
      dest.rows=[...rows.values()]
    }
  }
  return [...years.values()].sort((a,b)=>b.year-a.year)
}

