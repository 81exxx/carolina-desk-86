'use strict'
const $=id=>document.getElementById(id)
const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n}
let timer,epoch=0
function closeDesk(){
 epoch++
 clearTimeout(timer)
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
function show(data){
 const labels=['Все','Нужно решение','Есть результат','В работе','Статус неясен']
 $('date').textContent='Сводка от '+new Date(data.date).toLocaleString('ru-RU',{dateStyle:'long',timeStyle:'short'})
 for(const [key,name] of Object.entries({new:'Новые',working:'В работе',waiting:'Вопросы',done:'Готово'})){
  const item=node('div','');item.append(node('b',data.queue[key]),node('span',name));$('queue').append(item)
 }
 const projects=[...data.projects].sort((a,b)=>a[1]-b[1])
 $('count').textContent=projects.length
 for(const [i,name] of labels.entries()){
  const button=node('button',name)
  button.onclick=()=>{
   for(const b of $('filters').children)b.setAttribute('aria-pressed',String(b===button))
   const rows=projects.filter(p=>!i||i===p[1]).map(([title,status,step])=>row(title,step,labels[status],status))
   $('projects').replaceChildren(...(rows.length?rows:[node('article','Нет проектов с таким статусом')]))
  }
  $('filters').append(button)
 }
 $('filters').firstChild.click()
 renderSections(data,labels)
 $('gate').hidden=true
 $('desk').hidden=$('lock').hidden=false
 timer=setTimeout(closeDesk,10*60*1000)
}
document.querySelector('form').onsubmit=async e=>{
 e.preventDefault()
 const seq=++epoch,btn=e.target.querySelector('button')
 btn.disabled=true
 $('error').textContent=''
 let msg='Не удалось загрузить сводку. Проверь подключение.'
 try{
  const res=await fetch('./snapshot.bin',{cache:'no-store',credentials:'omit',redirect:'error'})
  if(!res.ok)throw Error()
  const bytes=new Uint8Array(await res.arrayBuffer())
  msg='Ключ не подошёл или сводка повреждена. Проверь ключ.'
  const raw=Uint8Array.from(atob($('key').value.trim().replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt'])
  raw.fill(0)
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12))
  if(seq===epoch)show(JSON.parse(new TextDecoder().decode(plain)))
 }catch{if(seq===epoch){closeDesk();$('error').textContent=msg}}
 finally{$('key').value='';btn.disabled=false}
}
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
 const card=(p,i)=>panel(p[0],p[3],[row('Ближайший шаг',p[2],labels[p[1]],p[1]),...(p[4]||[]).map(q=>node('p',q))],i===0)
 for(const p of projects)if(p[1]===1)$('decisions').append(row(p[0],p[2],'Решение',1))
 for(const [name,end,periods,series] of data.sites){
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
  $('sites').append(panel(name+' · '+now.visits+' визитов','По '+fmt(end)+' · '+(delta>0?'+':'')+delta+' к предыдущей неделе',
    [comparison('users','Посетители'),comparison('goal','Визиты с отправкой формы'),node('p','Визиты по дням за две недели'),bars,
     node('p','Приём заявок проверяется отдельно.')],false))
 }
 const ideaNodes=i=>data.ideas.filter(v=>v[2]===i).map(([name,note])=>row(name,note,'Идея',3))
 function branch(id){
  return data.branches.filter(v=>v[1]===id).map(([key,,label])=>{
   const children=branch(key)
   if(children.length)return panel(label,'',children,true)
   const leaf=node('p',label);leaf.className='leaf';return leaf
  })
 }
 function open(key){
  $('heading').textContent=sections[key]
  for(const b of $('menu').children)b.setAttribute('aria-pressed',String(b.dataset.view===key))
  $('home').hidden=key!=='day'
  $('portfolio').hidden=key!=='portfolio'&&key!=='day'
  $('reports').hidden=key!=='sites'&&key!=='day'
  detail.replaceChildren()
  if(key==='map'){
   detail.append(node('p','Раскрой проект, чтобы увидеть его направления и связанные идеи.'),paper(...projects.map((p,i)=>
    panel(p[0],p[2],[...branch('p'+i),...ideaNodes(i)],i===1)),...ideaNodes(-1)))
  }
  if(key==='ideas')detail.append(paper(...data.ideas.map(([title,note,i])=>row(title,note,projectName(i),3))))
  if(key==='brain')detail.append(paper(...projects.map(card)))
  if(key==='history')detail.append(paper(...data.history.map(([d,i,event])=>row(projectName(i),event,fmt(d),4))))
  if(key==='resources'){
   const r=data.resources
   detail.append(node('p',fmt(r.start)+' — '+fmt(r.at)+' · '+r.steps+' шагов Codex'),paper(row('Оценка расхода','Расчёт по ставкам Standard','≈ '+r.total+' кр.',3),
    ...r.groups.map(([name,value])=>row(name,'',value+' кр.',4))))
   if(r.limit&&Date.now()<r.limit[1]*1000)detail.append(node('p','Снимок от '+fmt(r.limit[2])+'. Остаток недельного лимита на тот момент — '+(100-r.limit[0])+'%.'))
  }
  if(key==='time'){
   const [start,end,values]=data.activity
   detail.append(node('p','Активность Codex с '+fmt(start)+' по '+fmt(end)),paper(...projects.map(([name],i)=>{
    const [ms,n]=values[i],minutes=Math.round(ms/60000)
    return row(name,n?'Ответов — '+n:'За период нет данных',n?Math.floor(minutes/60)+' ч '+minutes%60+' мин':'',4)
   })))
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
 open('day')
}
