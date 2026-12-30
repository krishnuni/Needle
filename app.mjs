import {key,day,normal,validate,merge,cursor,recent,userOK,aggregate,ghan} from './core.mjs?v=1.1'
import {genre,list} from './genres.mjs?v=1.1'
import {demo,read,save,importFile,backup} from './library.mjs?v=1.1'
const $=id=>document.getElementById(id),fmt=n=>n.toLocaleString('en-AU')
const safe=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const dateFmt=new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',year:'numeric'})
const timeFmt=new Intl.DateTimeFormat('en-AU',{hour:'numeric',minute:'2-digit',second:'2-digit'})
const date=ts=>dateFmt.format(ts*1000),time=ts=>timeFmt.format(ts*1000)
const options=items=>items.map(s=>'<option>'+safe(s)+'</option>').join('')
const set=(id,text)=>$(id).textContent=text
const on=(id,fn)=>$(id).onclick=fn
const qsize=36
let db,stats,active='Tracks',period=30,page=1,results=[],busy=false,searchTimer
function status(text){
  $('notice').hidden=!text;set('notice',text)
  if($('panel').open)set('feedback',text)
}
function panel(title,html){
  set('heading',title);$('content').innerHTML=html;set('feedback','')
  if(!$('panel').open)$('panel').showModal()
}
on('close',()=>$('panel').close())
function restoreControls(){
  $('query').value='';$('filter').value='';page=1
}
async function commit(next) {
  if(!next.demo)next.revision=await save(validate(next),db?.revision)
  db=next;refresh()
}
function refresh(){
  stats=aggregate(db,period,item=>genre(db,item))
  const end=cursor(db),start=period?end-period*day:db.events[0][0]
  const top=stats.tracks.slice().sort((a,b)=>b.n-a.n||b.last-a.last)[0]
  const [artist,title]=db.items[top?.i]||['','No music in this period']
  set('identity',db.demo?'Demo library':db.user?'@'+db.user:'Local library')
  set('manage',db.demo?'Import history ↗':'My library ↗')
  set('lead',title);set('by',artist)
  $('lead').disabled=!top
  $('lead').className='title '+(title?.length>36?'long':title?.length>16?'medium':'')
  on('lead',()=>details(top.i))
  set('dates',period?'Last '+period+' days':'All time')
  $('metrics').innerHTML='<span><b>'+fmt(top?.n||0)+'</b> plays</span><span><b>'+fmt(stats.tracks.length)+'</b> tracks</span><span><b>'+fmt(stats.artists.length)+'</b> artists</span>'
  $('insight').innerHTML='<b>'+fmt(stats.count)+' listens</b> · '+(stats.unknown===stats.count&&!stats.hours?'Last.fm':fmt(Math.round(stats.hours*10)/10)+' h on Spotify'+(stats.unknown?' + '+fmt(stats.unknown)+' scrobbles':''))
  set('first',date(start));set('last',date(end))
  const peak=Math.max(1,...stats.bins)
  const bins=stats.bins.map((count,i)=>{
    const el=document.createElement('div')
    el.className='bin'
    const t=start+(end-start)*i/stats.bins.length
    const label=date(t)+' '+time(t)+' · '+fmt(count)+' listens'
    el.title=label;el.setAttribute('aria-label',label)
    el.innerHTML='<i style="height:'+Math.max(2,count/peak*100)+'%;opacity:'+(count?1:.22)+'"></i>'
    el.onmouseenter=el.ontouchstart=()=>set('hint',label)
    el.onmouseleave=()=>set('hint','Hover for counts')
    return el
  })
  $('chart').replaceChildren(...bins)
  const selected=$('filter').value
  const labels=[...new Set(stats.history.map(j=>stats.styles[db.events[j][1]]))].sort()
  $('filter').innerHTML='<option value="">All genres</option>'+options(labels)
  if(labels.includes(selected))$('filter').value=selected
  if(db.demo)status('Sample plays · Import an archive to explore your own listening history.')
  filter()
}
function tab(name){
  active=name;page=1
  for(const el of $('tabs').children)el.setAttribute('aria-pressed',el.textContent===name)
  const modes=name==='History'?['Newest','Oldest','Longest','Title','Genre']:['Most played','Recent weight','Last played','First played','Name','Genre','Time played']
  $('sort').innerHTML=options(modes)
  $('filter').hidden=name==='Genres'
  if(name==='Genres')$('filter').value=''
  $('query').placeholder=name==='History'?'Search or YYYY-MM-DD':'Search library'
  filter()
}
const itemName=r=>active==='Genres'?r.k:db.items[r.i][active==='Artists'?0:1]||''
const cmp=new Intl.Collator(undefined,{sensitivity:'base',numeric:true})
function filter(){
  page=1
  if(!stats)return
  const query=normal($('query').value).split(' ').filter(Boolean),style=$('filter').value,sort=$('sort').value
  const stamp=active==='History'?$('query').value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/):null
  const dayStart=stamp?new Date(+stamp[1],+stamp[2]-1,+stamp[3]).getTime()/1000:0
  const dayEnd=stamp?new Date(+stamp[1],+stamp[2]-1,+stamp[3]+1).getTime()/1000:0
  if(stamp)query.length=0
  const matches=db.items.map((item,i)=>{
    const name=active==='Genres'?stats.styles[i]:item.slice(0,3).join(' ')+' '+stats.styles[i]
    return (!style||style===stats.styles[i])&&(!query.length||query.every(word=>normal(name).includes(word)))
  })
  if(active==='History'){
    results=stats.history.filter(j=>matches[db.events[j][1]]&&(!stamp||(db.events[j][0]>=dayStart&&db.events[j][0]<dayEnd)))
    if(sort==='Oldest')results.reverse()
    if(sort==='Longest')results.sort((a,b)=>(db.events[b][2]??-1)-(db.events[a][2]??-1))
    if(sort==='Title'||sort==='Genre'){
      const labels=db.items.map((item,i)=>sort==='Title'?item[1]:stats.styles[i])
      results.sort((a,b)=>cmp.compare(labels[db.events[a][1]],labels[db.events[b][1]]))
    }
  }else{
    const metric={'Most played':'n','Last played':'last','Recent weight':'score','Time played':'ms'}[sort]
    results=stats[active.toLowerCase()].filter(r=>matches[r.i])
    results.sort((a,b)=>(metric?b[metric]-a[metric]:sort==='First played'?a.first-b.first:sort==='Genre'?cmp.compare(a.genre,b.genre):cmp.compare(itemName(a),itemName(b)))||b.n-a.n||b.last-a.last)
  }
  set('matches',fmt(results.length)+' '+(active==='History'?'records including skips':active.toLowerCase())+(sort==='Recent weight'?' · 21-day half-life':''))
  render()
}
function length(ms){
  if(ms==null)return '—'
  return Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')
}
function render(){
  const history=active==='History',group=active==='Genres',art=active==='Artists'
  const cols=['#',history?'Track / Artist':group?'Genre':art?'Artist':'Track / Artist',history?'Source':group||art?'Latest track':'Album',history?'Played':group?'Latest artist':'Genre',history?'Date':$('sort').value==='Time played'?'Min:sec':$('sort').value==='Recent weight'?'Score':'Plays',history?'Time':$('sort').value==='First played'?'First played':'Last played']
  $('cols').innerHTML=cols.map(c=>'<span>'+c+'</span>').join('')
  const pages=Math.ceil(results.length/qsize)||1
  page=Math.max(1,Math.min(pages,Math.floor(page)||1))
  $('prev').disabled=page===1;$('next').disabled=page===pages;$('page').max=pages;$('page').value=page;set('pages',fmt(pages))
  const first=(page-1)*qsize
  $('results').innerHTML=results.slice(first,first+qsize).map((r,j)=>{
    const [ts,i,ms,skip]=history?db.events[r]:[r.last,r.i,r.ms]
    const [artist,title,album,,,medium]=db.items[i]
    const name=group?r.k:art?artist:title
    const sub=group?'Browse tracks':art?'Browse artist':artist
    const info=history?(medium?'Spotify':'Last.fm'):art||group?title:album
    const tag=history?length(ms)+(skip?' · Skip':''):group?artist:r.genre
    const n=history?date(ts):$('sort').value==='Time played'?(r.measured?length(r.ms):'—'):$('sort').value==='Recent weight'?r.score.toFixed(2):fmt(r.n)
    const extra=history?time(ts):date($('sort').value==='First played'?r.first:ts)
    const value=history?'<span class="eventdate">'+n+'</span>':'<span>'+n+'</span>'
    return '<button class="row" data-row="'+(first+j)+'"><span class="number">'+String(first+j+1).padStart(2,'0')+'</span><span title="'+safe(name)+'"><b>'+safe(name||'Unknown')+'</b><small>'+safe(sub)+'</small></span><span class="dim">'+safe(info||'—')+'</span><span class="pill">'+safe(tag)+'</span>'+value+'<span class="number">'+extra+'</span></button>'
  }).join('')||'<p class="dim">Nothing matches this selection. Try another period or clear the filters.</p>'
}
on('results',e=>{
  const b=e.target.closest('[data-row]');if(!b)return
  const r=results[b.dataset.row]
  if(active==='Artists'||active==='Genres'){
    restoreControls()
    if(active==='Artists')$('query').value=db.items[r.i][0];else $('filter').value=r.k
    tab('Tracks')
  }else details(active==='History'?db.events[r][1]:r.i,active==='History'?db.events[r]:null)
})
on('ranges',e=>{
  if(!e.target.dataset.days)return
  period=+e.target.dataset.days
  for(const b of $('ranges').children)b.setAttribute('aria-pressed',b===e.target)
  refresh()
})
on('tabs',e=>{if(e.target.tagName==='BUTTON')tab(e.target.textContent)})
on('clear',()=>{restoreControls();tab(active)})
$('query').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(filter,150)}
$('filter').onchange=$('sort').onchange=filter
function go(n){page=n;render();$('library').scrollIntoView()}
$('page').onchange=()=>go(+$('page').value)
$('page').onkeydown=e=>{if(e.key==='Enter')$('page').blur()}
on('prev',()=>go(page-1));on('next',()=>go(page+1))

function details(i,ev){
  const item=db.items[i], [artist,title,album,uri,kind,medium]=item
  const id=key(item),artistID=normal(artist)
  const rec=stats.tracks.find(x=>x.k===id)
  const url=/^spotify:(track|episode):[a-zA-Z0-9]+$/.test(uri)?'https://open.spotify.com/'+uri.split(':').slice(1).join('/'):'https://open.spotify.com/search/'+encodeURIComponent(artist+' '+title)
  const counts=rec?'<p>'+fmt(rec.n)+' plays in this period · '+(rec.measured?length(rec.ms)+' measured on Spotify':'Duration unavailable')+'<br>'+date(rec.first)+' – '+date(rec.last)+'</p>':''
  panel(title||'Unknown item','<p>'+safe(artist)+'<br>'+safe(album||'')+'</p>'+counts+
    (ev?'<p>'+(medium?'Spotify':'Last.fm')+' · '+date(ev[0])+' · '+time(ev[0])+'<br>'+length(ev[2])+(ev[3]?' · Skipped':'')+'</p>':'')+
    '<a href="'+safe(url)+'" target="_blank" rel="noopener noreferrer">Open in Spotify ↗</a>'+
    (kind==='track'?'<label>Genre<input id="style" list="suggest" maxlength="60" value="'+safe(genre(db,item))+'"></label><datalist id="suggest">'+options(list)+'</datalist><label><input type="checkbox" id="allArtist"> Set as the artist default</label><button id="apply" class="strong">Save genre</button>':''))
  if(kind==='track')on('apply',async()=>{
    const value=$('style').value.trim()
    if(!value)return
    const next={...db,tags:{...db.tags},edits:{...db.edits}}
    if($('allArtist').checked){next.tags[artistID]=value;delete next.edits[id]}
    else next.edits[id]=value
    try{await commit(next);$('panel').close()}catch(e){status(e.message)}
  })
}
on('about',()=>panel('Counting listens','<p>Charts count Spotify music plays of at least 30 seconds and all retained Last.fm scrobbles. History includes short plays, podcasts and skips. Hours include measured Spotify music time, even on short plays. Last.fm adds no estimated time. To find a specific day, choose All and search History for YYYY-MM-DD.</p><p>Periods count back from the newest saved record. Recent weight halves a play’s influence every 21 days. Tracks group by normalised artist and title.</p><p>Genres start with broad artist defaults. Select a track to change its genre or set an artist default. The chart divides the selected period into 52 equal intervals. A gap means no data was recorded.</p><p>Storage lives in this browser. Back up your library before clearing site data.</p>'))
function manage(){
  const total=db.demo?'Try a sample or open your own archive.':fmt(db.events.length)+' saved records · '+date(db.events[0][0])+' – '+date(cursor(db))
  panel('Your library','<p>'+total+'</p><h3>Open an archive</h3><p>Choose a Needle backup (.gz), Spotify Extended Streaming History ZIP, combined history ZIP or CSV, or a Ghan CSV. Your file stays in this browser.</p><input aria-label="Choose archive" id="load" type="file" accept=".zip,.gz,.json,.csv"><p id="preview"></p><button id="confirm" class="strong" hidden></button>'+
    (db.demo?'':'<h3>Keep a copy</h3><p>Backups include your tags and username. Sync settings stay on this device.</p><div class="line"><button id="backup">Export backup ↓</button><button id="remove">Remove local data</button></div>'))
  $('load').onchange=async()=>{
    const file=$('load').files[0];if(!file)return
    const button=$('confirm');button.hidden=true;$('load').disabled=true
    set('preview','Reading on this device…')
    try{
      const next=await importFile(file)
      if(!button.isConnected)return
      const match=/^(?:recenttracks|scrobbles)-(.+)-\d+\.csv$/i.exec(file.name)
      if(match&&userOK(match[1]))next.user=match[1]
      set('preview',fmt(next.events.length)+' records · '+date(next.events[0][0])+' – '+date(cursor(next))+(next.user?' · @'+next.user:''))
      button.textContent=db.demo?'Open library':'Replace current library'
      button.hidden=false
      button.onclick=async()=>{
        if(busy)return status('Wait for this sync to finish.')
        button.disabled=true
        try{
          restoreControls();tab('Tracks');await commit(next);localStorage.removeItem('needle-api')
          $('panel').close();status('Saved on this device. Open Sync to add new plays.')
        }catch(e){status(e.message);button.disabled=false}
      }
    }catch(e){if(button.isConnected)set('preview',e.message)}
    finally{if(button.isConnected)$('load').disabled=false}
  }
  if(!db.demo){
    on('backup',()=>backup(db).catch(e=>status(e.message)))
    on('remove',async()=>{
      if(!confirm('Delete this browser’s Needle library, tags and sync settings?'))return
      try{await save(null,db.revision);localStorage.removeItem('needle-api');location.reload()}catch(e){status(e.message)}
    })
  }
}
on('manage',manage)
const exporter='https://mainstream.ghan.nl/export.html'
function settings(){
  if(db.demo){manage();return}
  const last=cursor(db)
  panel('Sync Last.fm','<p>Last saved play · '+date(last)+' '+time(last)+'</p><label>Last.fm username<input autocomplete="off" id="username" value="'+safe(db.user)+'" maxlength="64"></label>'+
    '<label>Update method<select id="mode"><option value="manual">Ghan CSV · manual</option><option value="helper">Ghan helper · on every visit</option><option value="api">Last.fm API · on every visit</option></select></label>'+
    '<div id="credentials"><label>Last.fm API key<input id="api" type="password" autocomplete="off"></label><p>Use your own API key, never your shared secret. Stored in this browser on this GitHub Pages origin.</p></div>'+
    '<p id="helper">Run the <a href="https://github.com/krishnuni/Needle#automatic-ghan-sync" target="_blank" rel="noopener">local helper</a> on this computer. It sends only your username and timestamp to Ghan.</p>'+
    '<div class="line"><button id="connect" class="strong"></button><button id="repair">Recheck 14 days</button></div>'+
    '<h3>Update by file</h3><p>In <a href="'+exporter+'" target="_blank" rel="noopener noreferrer">Ghan ↗</a>, choose Scrobbles and CSV. Enter <code>'+last+'</code> as Previous timestamp. Import the resulting CSV below.</p><button id="copy">Copy time & open Ghan ↗</button><label>Add downloaded plays<input type="file" id="delta" accept=".csv"></label>')
  $('mode').value=db.mode||'manual'
  $('api').value=localStorage.getItem('needle-api')||''
  function mode(){
    const m=$('mode').value
    $('credentials').hidden=m!=='api';$('helper').hidden=m!=='helper';$('repair').hidden=m==='manual'
    set('connect',m==='manual'?'Save settings':'Save & sync')
  }
  $('mode').onchange=mode;mode()
  on('copy',()=>{
    navigator.clipboard?.writeText(String(last)).catch(()=>set('feedback','Copy the timestamp above.'))
    window.open(exporter,'_blank','noopener,noreferrer')
  })
  function prefs(){
    const user=$('username').value.trim(),mode=$('mode').value
    if(!userOK(user))throw Error('Enter a valid Last.fm username.')
    if(db.user&&db.user.toLowerCase()!==user.toLowerCase()&&!confirm('Merge plays from another account into this archive?'))throw Error('No change made.')
    if(mode==='api'&&!$('api').value.trim())throw Error('Add your Last.fm API key.')
    return {...db,user,mode}
  }
  async function connect(repair){
    if(busy)return
    try{
      const next=prefs(),api=$('api').value.trim()
      await commit(next)
      if(next.mode==='api')localStorage.setItem('needle-api',api);else localStorage.removeItem('needle-api')
      if(next.mode==='manual')status('Manual updates selected.')
      else await sync(repair)
    }catch(e){status(e.message)}
  }
  on('connect',()=>connect(false));on('repair',()=>connect(true))
  $('delta').onchange=async()=>{
    if(busy)return
    try{
      const f=$('delta').files[0];if(!f)return
      const name=/^(?:scrobbles|recenttracks)-(.+)-\d+\.csv$/i.exec(f.name)?.[1]
      if(name&&db.user&&name.toLowerCase()!==db.user.toLowerCase())throw Error('This CSV belongs to another account.')
      const rows=await importFile(f,true)
      await applyRows(rows,false)
    }catch(e){status(e.message)}
  }
}
on('settings',settings)
async function applyRows(rows,repair){
  const next=merge(db,rows,repair),added=next.events.length-db.events.length
  if(added)await commit(next)
  if($('panel').open&&$('mode'))settings()
  status(added?'Added '+fmt(added)+' new plays.':'Up to date. No new plays found.')
}
async function sync(repair=false){
  if(busy||db.demo||!db.user||db.mode==='manual')return
  const since=Math.max(db.spotifyEnd||0,cursor(db)-(repair?14*day:0))
  busy=true
  status('Checking for new scrobbles…')
  try{
    let rows
    if(db.mode==='api'){
      rows=await recent(db.user,localStorage.getItem('needle-api')||'',since,Math.floor(Date.now()/1000))
    }else{
      const response=await fetch('http://127.0.0.1:42681/scrobbles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({user:db.user,since}),signal:AbortSignal.timeout(180000),credentials:'omit',referrerPolicy:'no-referrer'})
      if(!response.ok)throw Error('Ghan did not return a complete export. Check the helper or import a CSV.')
      rows=ghan(await response.text())
    }
    await applyRows(rows,repair)
  }catch(e){status(db.mode==='helper'?'Ghan sync unavailable. Check the local helper or import a CSV. Your saved history is intact.':e.message)}
  finally{busy=false}
}
set('zone',Intl.DateTimeFormat().resolvedOptions().timeZone)
async function boot(){
  tab("Tracks")
  try{db=await read()||demo();refresh();await sync()}
  catch(e){db=demo();refresh();status('Could not load local data. '+e.message)}
}
boot()

