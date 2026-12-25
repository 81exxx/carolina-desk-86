'use strict'
const $=id=>document.getElementById(id)
const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n}
let timer,epoch=0
let selectedProject=null,projectRoute=null,renderProject=null
function closeDesk(){
 stopSync()
 selectedProject=projectRoute=renderProject=null
 $('projectPage').replaceChildren()
 $('projectPage').hidden=true
 $('overview').hidden=false
 $('heading').textContent='Мой день'
 $('syncState').textContent='Подключение…'
 if(history.state?.projectScreen)history.replaceState(null,'')
 epoch++
 clearTimeout(timer);timer=null
 $('key').value=''
 $('desk').hidden=$('lock').hidden=true
 $('gate').hidden=false
 for(const k of ['queue','date','count','filters','projects','sites','error','menu','decisions','detail'])$(k).replaceChildren()
}
$('lock').onclick=closeDesk
window.addEventListener('pagehide',closeDesk)
function row(name,body,tag,status){
 const line=node('article',''),info=node('div',''),label=node('em',tag)
 label.className='s'+status
 info.append(node('b',name),node('span',body))
 line.append(info,label)
 return line
}
function projectLink(item,i,label){
 const button=node('button','')
 button.className='projectLink'
 button.dataset.project=i
 button.setAttribute('aria-label','Открыть проект «'+label+'»')
 button.onclick=()=>{
  const token=crypto.randomUUID()
  projectRoute={token,i,scroll:scrollY,source:button.closest('[id]').id}
  history.pushState({projectScreen:token},'')
  navigateProject(i)
 }
 item.append(button)
 return item
}
function navigateProject(i){
 selectedProject=i
 $('overview').hidden=i!==null
 $('projectPage').hidden=i===null
 if(i!==null){
  renderProject(i)
  $('projectTitle').focus({preventScroll:true})
  scrollTo(0,0)
 }else{
  $('projectPage').replaceChildren()
  const {source,scroll,i:index}=projectRoute
  const origin=$(source).querySelector('button[data-project="'+index+'"]')
  if(origin?.closest('details'))origin.closest('details').open=true
  origin?.focus({preventScroll:true})
  scrollTo(0,scroll)
 }
}
window.addEventListener('popstate',e=>{
 if(!projectRoute)return
 if($('editor').open)$('editor').close()
 if(e.state?.projectScreen===projectRoute.token)navigateProject(projectRoute.i)
 else if(selectedProject!==null)navigateProject(null)
})
function show(data){
 const filter=[...$('filters').children].findIndex(x=>x.getAttribute('aria-pressed')==='true')
 const expanded=new Set([...$('projectPage').querySelectorAll(':scope > details[open]')].map(d=>d.dataset.section))
 for(const k of ['queue','date','count','filters','projects','sites','menu','decisions','detail','liveRows'])$(k).replaceChildren()
 const labels=['Все','Нужно решение','Есть результат','В работе','Статус неясен']
 $('date').textContent='Сводка от '+new Date(data.date).toLocaleString('ru-RU',{dateStyle:'long',timeStyle:'short'})
 for(const [key,name] of Object.entries({new:'Новые',working:'В работе',waiting:'Вопросы',done:'Готово'})){
  const item=node('div','');item.append(node('b',data.queue[key]),node('span',name));$('queue').append(item)
 }
 const projects=data.projects.map((p,i)=>({p,i})).sort((a,b)=>a.p[1]-b.p[1])
 $('count').textContent=projects.length
 for(const [i,name] of labels.entries()){
  const button=node('button',name)
  button.onclick=()=>{
   for(const b of $('filters').children)b.setAttribute('aria-pressed',String(b===button))
   const rows=projects.filter(({p})=>!i||i===p[1]).map(({p:[title,status,step],i:index})=>
    projectLink(row(title,step,labels[status],status),index,title))
   $('projects').replaceChildren(...(rows.length?rows:[node('article','Нет проектов с таким статусом')]))
  }
  $('filters').append(button)
 }
 $('filters').children[Math.max(0,filter)].click()
 renderSections(data,labels)
 if(selectedProject!==null){
  renderProject(selectedProject)
  for(const d of $('projectPage').querySelectorAll(':scope > details'))d.open=expanded.has(d.dataset.section)
 }
 $('gate').hidden=true
 $('desk').hidden=$('lock').hidden=false
 if(!timer)timer=setTimeout(closeDesk,10*60*1000)
}
const fromUrl64=value=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
async function redeem(code){
 if(!/^[A-Za-z0-9_-]{43}$/.test(code))throw Error('invalid')
 const wrap=fromUrl64(code)
 const hash=await crypto.subtle.digest('SHA-256',wrap)
 const ticket=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')
 const key=await crypto.subtle.importKey('raw',wrap,'AES-GCM',false,['decrypt'])
 wrap.fill(0)
 const res=await fetch(endpoint+'/qr',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({ticket}),cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(14000)})
 if(res.status===410)throw Error('expired')
 if(!res.ok)throw Error()
 const bytes=fromUrl64((await res.json()).payload)
 if(bytes.length!==60)throw Error('invalid')
 return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:utf(ticket)},key,bytes.slice(12)))
}
async function unlock(code=null){
 const qr=code!==null,seq=++epoch,btn=$('gate').querySelector('button'),hint=$('entryHint'),original=hint.textContent
 btn.disabled=$('key').disabled=true
 if(qr)hint.textContent='Проверяю одноразовую ссылку…'
 $('error').textContent=''
 let raw,msg=qr?'Не удалось открыть ссылку. Проверь связь и создай новый QR на компьютере.':'Проверь ключ доступа.'
 try{
  raw=qr?await redeem(code):fromUrl64($('key').value.trim())
  if(seq!==epoch||raw.length!==32)throw Error()
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt'])
  const keys=await syncKeys(raw);raw.fill(0)
  if(seq!==epoch)return
  if(qr){
   hint.textContent='Загружаю сводку…'
   // A recently rotated key may reach the relay before the Pages snapshot.
   try{
    const live=await request({...keys,rev:-1})
    if(seq!==epoch)return
    if(live){startSync(keys,live);return}
   }catch{if(seq!==epoch)return}
  }
  msg=qr?'Сводка недоступна. Проверь связь и создай новый QR.':'Не удалось загрузить сводку. Проверь подключение.'
  const res=await fetch('./snapshot.bin?v=qr1',{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(14000)})
  if(!res.ok)throw Error()
  const bytes=new Uint8Array(await res.arrayBuffer())
  if(!qr)msg='Ключ не подошёл или сводка повреждена. Проверь ключ.'
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12))
  if(seq===epoch){show(JSON.parse(new TextDecoder().decode(plain)));startSync(keys)}
 }catch(err){
  if(seq!==epoch)return
  if(err.message==='expired')msg='QR-код уже использован или срок его действия истёк. Создай новый QR на компьютере.'
  if(err.message==='invalid')msg='Ссылка повреждена. Создай новый QR на компьютере.'
  closeDesk();$('error').textContent=msg
 }finally{
  raw?.fill(0);$('key').value='';btn.disabled=$('key').disabled=false
  hint.textContent=original
 }
}
document.querySelector('form').onsubmit=e=>{e.preventDefault();unlock()}
function panel(title,body,items=[],open=false){
 const box=node('details',''),summary=node('summary',title)
 box.open=open
 box.append(summary)
 if(body)box.append(node('p',body))
 box.append(...items)
 return box
}
function renderSections(data,labels){
 const projects=data.projects,detail=$('detail')
 const fmt=iso=>new Date(iso.length===10?iso+'T12:00':iso).toLocaleDateString('ru-RU')
 const projectName=i=>projects[i]?.[0]||'Все проекты'
 const sections={day:'Мой день',portfolio:'Проекты',map:'Карта',ideas:'Банк идей',sites:'Сайты',brain:'Память',history:'Хронология',resources:'Ресурсы',time:'Время',inbox:'Поручения'}
 const paper=(...children)=>{const box=node('div','');box.className='paper';box.append(...children);return box}
 const card=(p,i)=>panel(p[0],p[3],[projectLink(row('Ближайший шаг',p[2],labels[p[1]],p[1]),i,p[0]),...(p[4]||[]).map(q=>node('p',q))],i===0)
 projects.forEach((p,i)=>{
  if(p[1]===1)$('decisions').append(projectLink(row(p[0],p[2],'Решение',1),i,p[0]))
 })
 function sitePanel([name,end,periods,series]){
  const [prev,now]=periods
  const delta=now.visits-prev.visits
  const metric=v=>v==null?'нет данных':String(v)
  const comparison=(k,title)=>row(title,metric(now[k]),'ранее '+metric(prev[k]),4)
  const bars=node('div','');bars.className='bars'
  for(const [j,n] of series.entries()){
   const bar=node('div',''),hist=node('meter','')
   const day=new Date(end+'T12:00');day.setDate(day.getDate()+1-series.length+j)
   bar.title=day.toLocaleDateString('ru-RU')+' · '+n
   hist.min=0;hist.max=Math.max(...series,1);hist.value=n
   hist.setAttribute('aria-label',bar.title)
   bar.append(node('small',n),hist,node('small',day.getDate()));bars.append(bar)
  }
  return panel(name+' · '+now.visits+' визитов','По '+fmt(end)+' · '+(delta>0?'+':'')+delta+' к предыдущей неделе',
    [comparison('users','Посетители'),comparison('goal','Визиты с отправкой формы'),node('p','Визиты по дням за две недели'),bars,
     node('p','Приём заявок проверяется отдельно.')])
 }
 for(const site of data.sites)$('sites').append(sitePanel(site))
 const ideaNodes=i=>data.ideas.filter(v=>v[2]===i).map(([name,note])=>row(name,note,'Идея',3))
 function branch(id){
  return data.branches.filter(v=>v[1]===id).map(([key,,label])=>{
   const children=branch(key)
   const entry=session?.record?.desk.branches?.find(v=>v.key===key)
   const mark=session?.record?.desk.marks?.[key]
   const name=label+(mark?.done?' · Готово':mark?.attention?' · Требует внимания':'')
   const description=[entry?.detail,entry?.requires&&'Зависит от '+(data.branches.find(v=>v[0]===entry.requires)?.[2]||entry.requires)].filter(Boolean).join('\n')
   if(children.length||description)return panel(name,description,children,true)
   const leaf=node('p',name);leaf.className='leaf';return leaf
  })
 }
 function activity(i,label=projectName(i)){
  const [ms,n]=data.activity[2][i]||[0,0],minutes=Math.round(ms/60000)
  return row(label,n?'Ответов — '+n:'За период нет данных',n?Math.floor(minutes/60)+' ч '+minutes%60+' мин':'',4)
 }
 renderProject=i=>renderProjectPage(data,i,fmt,branch,sitePanel,activity)
 function open(key){
  currentView=key;renderLive()
  $('heading').textContent=sections[key]
  for(const b of $('menu').children)b.setAttribute('aria-pressed',String(b.dataset.view===key))
  $('home').hidden=key!=='day'
  $('portfolio').hidden=key!=='portfolio'&&key!=='day'
  $('reports').hidden=key!=='sites'&&key!=='day'
  detail.replaceChildren()
  if(key==='map'){
   detail.append(node('p','Раскрой проект, чтобы увидеть его направления и связанные идеи.'),paper(...projects.map((p,i)=>
    panel(p[0],'',[projectLink(row('Ближайший шаг',p[2],labels[p[1]],p[1]),i,p[0]),...branch('p'+i),...ideaNodes(i)],i===1)),...ideaNodes(-1)))
  }
  if(key==='ideas'&&!session?.record)detail.append(paper(...data.ideas.map(([title,note,i])=>row(title,note,projectName(i),3))))
  if(key==='brain')detail.append(paper(...projects.map(card)))
  if(key==='history')detail.append(paper(...data.history.map(([d,i,event])=>{
   const item=row(projectName(i),event,fmt(d),4)
   return projects[i]?projectLink(item,i,projectName(i)):item
  })))
  if(key==='resources'){
   const r=data.resources
   detail.append(node('p',fmt(r.start)+' — '+fmt(r.at)+' · '+r.steps+' шагов Codex'),paper(row('Оценка расхода','Расчёт по ставкам Standard','≈ '+r.total+' кр.',3),
    ...r.groups.map(([name,value])=>row(name,'',value+' кр.',4))))
   if(r.limit&&Date.now()<r.limit[1]*1000)detail.append(node('p','Снимок от '+fmt(r.limit[2])+'. Остаток недельного лимита на тот момент — '+(100-r.limit[0])+'%.'))
  }
  if(key==='time'){
   const [start,end]=data.activity
   detail.append(node('p','Активность Codex с '+fmt(start)+' по '+fmt(end)),paper(...projects.map(([name],i)=>projectLink(activity(i),i,name))))
  }
  if(key==='inbox'){
   detail.append($('queue').cloneNode(true))
   detail.firstChild.removeAttribute('id');detail.firstChild.className='queue'
   detail.append(node('p','Тексты и вложения доступны в личном чате с ботом. Отправь /tasks для списка и /status 1 для результата поручения №1.'))
  }
 }
 for(const [key,title] of Object.entries(sections)){
  const b=node('button',title);b.dataset.view=key;b.onclick=()=>open(key);$('menu').append(b)
 }
 open(currentView)
}
function renderProjectPage(data,i,fmt,branch,sitePanel,activity){
 const page=$('projectPage'),[name,status,step,details,extra=[]]=data.projects[i]
 const profile=data.profiles?.[i]||{},desk=session?.record?.desk
 const title=node('h1',name)
 title.id='projectTitle'
 title.tabIndex=-1
 const back=node('button','Назад')
 back.className='projectBack'
 back.onclick=()=>history.back()
 const state=node('em',labelsLive[status-1])
 state.className='s'+status
 const identity=node('div','')
 identity.className='projectIdentity'
 identity.append(state)
 const editButton=(label,kind,index=null)=>{
  const b=node('button',label)
  b.onclick=()=>editor(kind,index,i)
  return b
 }
 if(desk)identity.append(editButton('Изменить статус','projectStatus'))
 const heading=node('div','')
 heading.className='projectHeading'
 heading.append(back,title)
 page.replaceChildren(heading,identity)
 if(profile.website){
  try{
   const url=new URL(profile.website)
   if(url.protocol==='https:'&&!url.username&&!url.password){
    const link=node('a',url.host+(url.pathname==='/'?'':url.pathname))
    link.href=url.href
    link.target='_blank'
    link.rel='noopener noreferrer'
    link.className='projectWebsite'
    page.append(link)
   }
  }catch{}
 }
 if(profile.goal)page.append(node('p',profile.goal))
 const facts=node('section','')
 facts.className='projectFacts'
 for(const {label,value,note} of profile.figures||[]){
  const figure=node('div',''),caption=node('div','')
  caption.append(node('b',label))
  if(note)caption.append(node('span',note))
  figure.append(node('strong',value),caption)
  facts.append(figure)
 }
 const events=[...data.history.filter(v=>v[1]===i).map(([day,,text])=>[day,text]),...(profile.milestones||[])]
 events.sort(([a],[b])=>b.slice(0,10).localeCompare(a.slice(0,10)))
 const last=events[0]
 if(last)facts.append(row('Последнее событие',last[1],fmt(last[0]),4))
 facts.append(row('Ближайший шаг',step||'Шаг пока не указан','',4))
 page.append(facts)
 if(desk){
  const actions=node('div','')
  actions.className='projectActions'
  actions.append(editButton('Добавить задачу','tasks'),editButton('Заметка','notes'))
  page.append(actions)
 }
 const section=(label,items,open=false)=>{
  if(!items.length)return
  const block=panel(label,'',items,open)
  block.dataset.section=label
  page.append(block)
 }
 const results=profile.results||[]
 section('Что сделано',results.map(text=>node('p',text)),true)
 if(details&&!results.includes(details)&&details!==profile.goal)section('О проекте',[node('p',details)],!results.length)
 const plans=profile.plans||[]
 section('Планы',plans.map(text=>node('p',text)),true)
 const quests=profile.quests||[]
 if(quests.length)section('Квесты · '+quests.length,quests.map(text=>node('p',text)))
 const additional=extra.filter(text=>!results.includes(text)&&!plans.includes(text)&&!quests.includes(text))
 section('Дополнительно',additional.map(text=>node('p',text)))
 const records=kind=>(desk?.[kind]||[]).flatMap((v,j)=>{
  if(v.i!==i)return []
  const tag=kind==='tasks'?(v.done?'Готово':v.priority?'Главная на день':'В плане'):
   kind==='notes'?fmt(v.date):['Идея','В плане','Готово'][v.state||0]
  const item=row(v.text,v.detail||'',tag,4)
  item.append(editButton('Изменить',kind,j))
  return [item]
 })
 section('Задачи',records('tasks'),true)
 section('Заметки',records('notes'))
 section('Идеи',desk?records('ideas'):data.ideas.filter(v=>v[2]===i).map(([text,note])=>row(text,note,'Идея',3)))
 section('Ветки карты',branch('p'+i))
 section('Хронология',events.map(([day,text])=>row(fmt(day),text,'',4)))
 for(const site of data.sites){
  if(site[0]!==name)continue
  const report=sitePanel(site)
  report.dataset.section='site'
  page.append(report)
 }
 const [start,end]=data.activity
 const city=session?.record?.city
 const items=[node('p',fmt(start)+' — '+fmt(end)),activity(i,'Codex')]
 if(city){
  const total=city.times.filter(t=>t.i===i).reduce((sum,t)=>sum+t.end-t.start,0)
  items.push(node('p','Моё время за все записи — '+Math.floor(total/60000)+' мин.'+(city.running?.i===i?' · Идёт таймер':'')))
 }
 section('Активность',items)
}
let session=null,currentView='day',edit=null
const endpoint='https://carolina-board.carolina-desk-86.workers.dev/v1'
const utf=s=>new TextEncoder().encode(s)
function b64(arr){
 let s=''
 for(let i=0;i<arr.length;i+=8192)s+=String.fromCharCode(...arr.subarray(i,i+8192))
 return btoa(s)
}
async function syncKeys(raw){
 const master=await crypto.subtle.importKey('raw',raw,'HKDF',false,['deriveBits'])
 const derive=async label=>new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt:utf('carolina-sync-v1'),info:utf(label)},master,256))
 return {auth:b64(await derive('access')).replaceAll('+','-').replaceAll('/','_').replaceAll('=',''),key:await crypto.subtle.importKey('raw',await derive('record'),'AES-GCM',false,['encrypt','decrypt'])}
}
function stopSync(){
 clearInterval(session?.timer);session=null;currentView='day'
 $('editor').close();$('editForm').reset();edit=null
 for(const name of ['target','parentNode','liveRows','statusValue','editError'])$(name).replaceChildren()
 $('newItem').hidden=true
}
async function request(s,put){
 const h={Authorization:'Bearer '+s.auth},opts={headers:h,cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(14000)}
 if(put){
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:utf(String(s.rev+1))},s.key,utf(JSON.stringify(put)))
  const buf=new Uint8Array(12+cipher.byteLength);buf.set(iv);buf.set(new Uint8Array(cipher),12)
  if(buf.length>580000)throw Error('size')
  opts.method='PUT';h['Content-Type']='application/json'
  opts.body=JSON.stringify({rev:s.rev,payload:b64(buf)})
 }
 const r=await fetch(endpoint+(put?'':'?rev='+s.rev),opts)
 if(r.status===204)return null
 if(!r.ok)throw Error(String(r.status))
 const {rev,payload}=await r.json()
 if(put)return {rev,record:put}
 if(!rev)throw Error('empty')
 const data=Uint8Array.from(atob(payload),c=>c.charCodeAt(0))
 const decoded=await crypto.subtle.decrypt({name:'AES-GCM',iv:data.slice(0,12),additionalData:utf(String(rev))},s.key,data.slice(12))
 return {rev,record:JSON.parse(new TextDecoder().decode(decoded))}
}
function paintRecord(s,value){
 if(session!==s||value.rev<=s.rev)return
 const {desk,summary,changed}=value.record
 const view=structuredClone(summary)
 view.date=changed
 for(const [i,n] of Object.entries(desk.projectStatus||{}))view.projects[i][1]=n
 view.ideas=desk.ideas.map(v=>[v.text,v.detail||'',v.i])
 view.history=[...desk.events,...view.history]
 view.branches.push(...(desk.branches||[]).map(v=>[v.key,v.parent,v.text]))
 Object.assign(s,value)
 const pos=scrollY
 show(view)
 scrollTo(0,pos);$('newItem').hidden=false
}
async function refreshLive(s){
 if(s.busy||s!==session||document.hidden||$('editor').open)return
 s.busy=true
 try{
  const v=await request(s)
  if(session!==s)return
  if(v&&!$('editor').open)paintRecord(s,v)
  $('syncState').textContent='Синхронизировано · '+s.rev
 }catch{if(session===s)$('syncState').textContent=s.record?'Нет связи · повторяю подключение':'Только просмотр · подключаю синхронизацию'}
 finally{s.busy=false}
}
function startSync(keys,initial){
 const s=session={...keys,rev:-1}
 if(initial){
  paintRecord(s,initial)
  $('syncState').textContent='Синхронизировано · '+s.rev
 }else{
  $('syncState').textContent='Подключение…'
  refreshLive(s)
 }
 s.timer=setInterval(()=>refreshLive(s),5000)
}
document.addEventListener('visibilitychange',()=>{if(session&&!document.hidden)refreshLive(session)})
const labelsLive=['Нужно решение','Есть результат','В работе','Статус неясен']
const sectionKind={ideas:'ideas',brain:'notes',map:'branches',history:'events',portfolio:'projectStatus'}
function renderLive(){
 const root=$('liveRows');root.replaceChildren()
 if(!session?.record)return
 const {desk:d,summary:m,city}=session.record
 const group=(title,list,kind)=>{
  root.append(node('h2',title))
  const box=node('div','');box.className='paper'
  if(!list.length)box.append(node('p','Записей пока нет.'))
  list.forEach((v,j)=>{
   const i=v.i??v[1],name=m.projects[i]?.[0]||'Без проекта'
   const status=kind==='tasks'?(v.done?'Готово':'В плане'):kind==='ideas'?['Идея','В плане','Готово'][v.state]:v.date||''
   const item=row((v.priority?'★ ':'')+(v.text||v[2]),name,status,4)
   const b=node('button','Изменить')
   b.onclick=()=>editor(kind,j)
   item.append(b);box.append(item)
  })
  root.append(box)
 }
 if(currentView==='day')group('План на день',d.tasks,'tasks')
 if(currentView==='ideas')group('Банк идей',d.ideas,'ideas')
 if(currentView==='brain')group('Заметки',d.notes||[],'notes')
 if(currentView==='map'&&d.branches?.length)group('Мои ветки',d.branches,'branches')
 if(currentView==='portfolio'){
  const b=node('button','Изменить статус проекта');b.onclick=()=>editor('projectStatus');root.append(b)
 }
 if(currentView==='time'&&city){
  const total=city.times.reduce((s,t)=>s+t.end-t.start,0)
  root.append(node('p','Моё время за все записи — '+Math.floor(total/60000)+' мин.'+(city.running?' Идёт таймер · '+m.projects[city.running.i][0]:'')))
 }
}
function fields(){
 const {desk,summary}=session.record,k=$('kind').value,i=Number($('target').value)
 const ps=k==='projectStatus'
 $('textLine').hidden=ps
 $('bodyText').required=!ps
 $('parentLine').hidden=k!=='branches'
 const options=ps?labelsLive:k==='tasks'?['В плане','Готово','Главная на день']:k==='ideas'?['Идея','В плане','Готово']:[]
 $('stateLine').hidden=!options.length
 $('statusValue').replaceChildren(...options.map((v,j)=>new Option(v,j)))
 const v=edit?.original
 $('statusValue').value=String(ps?(desk.projectStatus?.[i]||summary.projects[i]?.[1]||3)-1:k==='tasks'?(v?.done?1:v?.priority?2:0):v?.state||0)
 const root=i<0?'loose':'p'+i,allowed=new Set([root])
 const optionsParent=[new Option(summary.projects[i]?.[0]||'Без проекта',root)]
 for(const [id,parent,title] of [...summary.branches,...(desk.branches||[]).map(b=>[b.key,b.parent,b.text])]){
  if(allowed.has(parent)&&id!==v?.key){allowed.add(id);optionsParent.push(new Option(title,id))}
 }
 if(v?.parent&&!allowed.has(v.parent))optionsParent.push(new Option('Текущая ветка',v.parent))
 $('parentNode').replaceChildren(...optionsParent)
 $('parentNode').value=v?.parent||root
}
function editor(k,j=null,i=selectedProject){
 const {desk,summary}=session.record
 const v=j===null?null:desk[k][j]
 edit={kind:k,index:j,original:v,rev:session.rev}
 $('editorTitle').textContent=v?'Изменить запись':'Новая запись'
 $('kind').value=k;$('kind').disabled=!!v
 $('target').replaceChildren(...summary.projects.map(([name],i)=>new Option(name,i)),new Option('Без проекта',-1))
 $('target').value=String(v?.i??i??(k==='projectStatus'?0:-1))
 $('target').disabled=!!v&&k==='branches'
 $('bodyText').value=v?.text||''
 $('editError').textContent=''
 fields();$('editor').showModal()
}
$('newItem').onclick=()=>editor(sectionKind[currentView]||'tasks')
$('kind').onchange=fields;$('target').onchange=fields
$('cancel').onclick=()=>$('editor').close()
$('editForm').onsubmit=async e=>{
 e.preventDefault()
 const s=session,k=$('kind').value,i=Number($('target').value),t=$('bodyText').value.trim(),state=Number($('statusValue').value)
 if(s.busy){$('editError').textContent='Подожди завершения синхронизации и повтори сохранение.';return}
 if(k==='projectStatus'?i<0:!t){$('editError').textContent='Выбери проект или заполни текст.';return}
 const rec=structuredClone(s.record),d=rec.desk
 const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Yekaterinburg'}).format(new Date())
 const entry={...(edit.original||{key:crypto.randomUUID()}),i,text:t}
 let event=t
 if(k==='projectStatus'){
  d.projectStatus??={};d.projectStatus[i]=state+1
  event=rec.summary.projects[i][0]+' · '+labelsLive[state]
 }else if(k!=='events'){
  d[k]??=[]
  if(k==='branches'){entry.parent=$('parentNode').value;entry.detail??='';entry.requires??=''}
  if(k==='notes')entry.date=day
  if(k==='tasks'){
   entry.done=state===1;entry.priority=state===2
   if(entry.priority)d.tasks.forEach(x=>x.priority=false)
   if(entry.idea){const idea=d.ideas.find(x=>x.key===entry.idea);if(idea)idea.state=entry.done?2:1}
  }
  if(k==='ideas'){
   entry.state=state
   const linked=d.tasks.find(x=>x.idea===entry.key)
   if(!state)d.tasks=d.tasks.filter(x=>x.idea!==entry.key)
   else if(linked)Object.assign(linked,{text:t,i,done:state===2})
   else if(state===1)d.tasks.push({key:crypto.randomUUID(),i,text:t,idea:entry.key})
  }
  if(edit.index===null)d[k].push(entry);else d[k][edit.index]=entry
  event=(edit.index===null?'Добавлено · ':'Изменено · ')+t
 }
 d.events.unshift([day,i,event])
 rec.changed=new Date().toISOString()
 s.busy=true;$('saveData').disabled=true;$('editError').textContent=''
 try{
  const saved=await request(s,rec)
  if(session!==s)return
  $('editor').close();paintRecord(s,saved)
  $('syncState').textContent='Сохранено · '+s.rev
 }catch(err){
  if(session===s)$('editError').textContent=err.message==='409'?'Есть более свежая версия. Скопируй текст, закрой форму и открой запись заново.':err.message==='size'?'Запись слишком большая. Сократи текст.':'Нет подтверждения записи. Проверь связь и повтори.'
 }finally{s.busy=false;$('saveData').disabled=false}
}
$('editor').addEventListener('close',()=>{if(session)refreshLive(session)})
if(location.hash){
 const fragment=location.hash
 history.replaceState(null,'',location.pathname+location.search)
 if(fragment.startsWith('#qr='))unlock(fragment.slice(4))
}
