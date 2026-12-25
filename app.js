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
 for(const k of ['queue','date','count','filters','projects','sites','error'])$(k).replaceChildren()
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
 const projects=data.projects.sort((a,b)=>a[1]-b[1])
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
 for(const [name,visits,goals,end] of data.sites)$('sites').append(row(name,visits+' визитов · '+goals+' с отправкой формы','по '+end.split('-').reverse().join('.'),4))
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
