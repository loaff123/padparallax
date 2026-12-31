import {solve,locate} from './core.mjs'
import {audit,parse,fromCSV,json,csv,names,first} from './formats.mjs'
const $=id=>document.getElementById(id)
let zh=false,r,f,index,pin,point,key,shown,epoch=0
const T=(en,cn)=>zh?cn:en
const examples={}
const shift=()=>[f,+$('x').value,+$('y').value,...(pin??[])]
const candidates=i=>r.possible.filter(p=>p[0]===i).map(p=>p[1])
const optional=()=>r.possible.filter(([i])=>!r.forced.some(p=>p[0]===i))
function translate(){
  document.documentElement.lang=zh?'zh-Hans':'en'
  document.title=T('PadParallax · Placement alignment','PadParallax · 贴片坐标对齐')
  for(const el of document.querySelectorAll('[data-en]'))el.textContent=el.dataset[zh?'zh':'en']
  $('lang').textContent=T('简体中文','English')
  for(const [id,en,cn] of [['sample','Example','示例'],['point','Point A','A 点'],['partner','Point B','B 点']])
    $(id).setAttribute('aria-label',T(en,cn))
  document.querySelector('.scroll').setAttribute('aria-label',T('Pair audit','配对核查'))
}
function options(el,values,label){
  el.replaceChildren(...values.map(k=>new Option(label(k),k)))
}
function selectRegion(frame,k,anchor=null){
  f=frame; index=k; pin=anchor
  const boxes=r.frames[f].boxes
  options($('cell'),boxes.map((_,i)=>i),i=>(i+1)+' / '+boxes.length)
  $('cell').value=index
  const [x,X,y,Y]=boxes[index]
  for(const [id,lo,hi] of [['x',x,X],['y',y,Y]]){
    const el=$(id)
    el.min=lo;el.max=hi;el.value=Math.floor((lo+hi)/2)
    el.disabled=lo===hi
  }
  render()
}
function start(job,k){
  const fresh=solve(job)
  r=fresh;key=k
  $('sample').value=k
  $('tol').value=job.t
  $('issue').textContent=''
  options($('point'),job.a.map((_,i)=>i),i=>'A'+i)
  point=optional()[0]?.[0]??0
  $('workspace').hidden=false
  selectRegion(first(r)[0],0)
}
function diagram(){
  const w=660,h=386,b=r.job.b
  const rows=shown.rows.filter(row=>row.i!=null)
  const xs=rows.map(row=>row.x).concat(b.map(p=>p[0])),ys=rows.map(row=>row.y).concat(b.map(p=>p[1]))
  const lo=Math.min(...xs),hi=Math.max(...xs),low=Math.min(...ys),high=Math.max(...ys)
  const scale=Math.min((w-105)/Math.max(hi-lo,1),(h-114)/Math.max(high-low,1))
  const X=x=>w/2+(x-(lo+hi)/2)*scale, Y=y=>h/2+10-(y-(low+high)/2)*scale
  const selected=rows[point],hot=selected.j
  let lines='',marks='',focus=''
  const ring=(x,y,r,c,width=3)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="none" stroke="'+c+'" stroke-width="'+width+'"/>'
  const diamond=(x,y)=>'<path d="M'+x+' '+(y-18)+'l18 18 -18 18 -18 -18Z" stroke="#ff938e" stroke-width="3" fill="none"/>'
  b.forEach(([x,y],j)=>{
    const u=X(x),v=Y(y)
    marks+=ring(u,v,12,'#ffc66d',3.6)
    if(!shown.pairs.some(p=>p[1]===j))lines+=diamond(u,v)
    if(j===hot)focus+=ring(u,v,23,'#fff',2)
  })
  for(const {i,j,x,y} of rows){
    const u=X(x),v=Y(y)
    marks+='<path d="M'+(u-7)+' '+v+'h14M'+u+' '+(v-7)+'v14" stroke="#55ffe1" stroke-width="3.5" stroke-linecap="round"/>'
    if(j==null)lines+=diamond(u,v)
    else lines+='<path d="M'+u+' '+v+'L'+X(b[j][0])+' '+Y(b[j][1])+'" stroke="#b9d5ea" stroke-width="2"/>'
    if(i===point){
      const label='A'+i+(j==null?'':' / B'+j)
      const tx=Math.max(37,Math.min(520,u-51)),ty=5
      focus+=ring(u,v,20,'#7afbe3',2)+'<path d="M'+u+' '+v+'L'+(tx+51)+' '+(ty+14)+'" stroke="#cafef4" stroke-dasharray="3 4"/>'+
        '<rect x="'+tx+'" y="'+ty+'" width="103" height="29" rx="5" fill="#c1fff1"/><text x="'+(tx+51)+'" y="'+(ty+20)+'" text-anchor="middle" font-family="monospace" font-size="16" font-weight="bold" fill="#09222c">'+label+'</text>'
    }
  }
  $('board').innerHTML='<defs><pattern id="dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="10" cy="10" r="1.4" fill="#285160"/></pattern></defs><rect width="660" height="386" fill="url(#dots)"/>'+
    '<path d="M14 35V14H35 M625 14H646V35 M14 351V372H35 M625 372H646V351" stroke="#5d8698" stroke-width="2" fill="none"/>'+lines+marks+focus
  $('board').setAttribute('aria-label',T('Aligned points. Selected ','叠图，选中 ')+$('status').textContent)
}
function magnify(row,js){
  const {t,b}=r.job
  const radius=Math.max(1,t)
  const data=js.map(j=>[j,b[j][0]-row.x,b[j][1]-row.y])
  const dots=data.filter(([,x,y])=>Math.max(Math.abs(x),Math.abs(y))<=t)
  $('scale').textContent=T('Square centred on aligned A. Candidates inside: ','方框以对齐后的 A 为中心，框内候选数为 ')+dots.length+' / '+js.length+
    (t?' · ±'+t+' µm':T(' · exact only',' · 仅限重合点'))
  $('micro').setAttribute('aria-label',$('scale').textContent)
  $('micro').innerHTML='<rect width="138" height="138" rx="8" fill="#09222c"/>'+
    (t?'<rect x="16" y="16" width="106" height="106" fill="#10423f" stroke="#7ce9d5" stroke-dasharray="4 3"/>':'')+
    '<path d="M69 6V132M6 69H132" stroke="#668e93"/>'+
    dots.map(([j,x,y])=>'<circle cx="'+(69+53*x/radius)+'" cy="'+(69-53*y/radius)+'" r="'+(row.j===j?8:4)+'" stroke="#ffce77" fill="none" stroke-width="3"/>').join('')+
    '<path d="M62 69H76M69 62V76" stroke="#67f3d6" stroke-width="3"/>'
  const old=document.activeElement.dataset.choice
  $('choices').replaceChildren()
  if(js.length>1)for(const [j,x,y] of data){
    const button=document.createElement('button')
    button.dataset.choice=j
    button.setAttribute('aria-pressed',row.j===j)
    button.textContent='B'+j+' · Δ ('+(-x)+', '+(-y)+')'
    button.onclick=()=>showPair(point,j)
    $('choices').append(button)
  }
  if(old)document.querySelector('[data-choice="'+old+'"]')?.focus({preventScroll:true})
}
function render(){
  const job=r.job
  const notes={board:T('KiCad layout with simulated noise, omissions and extras.','KiCad 布局，加入模拟的偏差、漏检和多余点。'),
    kicad:T('Two real KiCad exports of one test layout.','同一测试布局的两份 KiCad 实际导出。'),
    grid:T('Synthetic square. Eight orientations agree on the centre.','合成方阵，八个方向的中心点配对一致。'),
    custom:T('Custom coordinates. Row numbers start at zero.','自定义坐标，行号从 0 开始。')}
  $('note').textContent=notes[key]
  $('stats').innerHTML=[
    [T('Matched pairs','配对数'),r.best+' / '+Math.min(job.a.length,job.b.length)],
    [T('Forced pairs','必选配对'),r.forced.length],
    [T('Best transforms','并列最优变换'),r.shifts.toLocaleString('en-US')],
    [T('Tolerance per axis','单轴容差'),'±'+job.t+' µm']
  ].map(([s,v])=>'<div><span>'+s+'</span><b>'+v+'</b></div>').join('')
  $('frame').textContent=names[f]+' · A '+job.a.length+' / B '+job.b.length
  const old=document.activeElement.dataset.frame
  $('frames').replaceChildren()
  r.frames.forEach(({boxes,score},i)=>{
    const btn=document.createElement('button')
    btn.innerHTML=names[i]+'<b>'+score+'</b>'
    btn.disabled=!boxes.length;btn.dataset.frame=i
    btn.setAttribute('aria-pressed',i===f)
    btn.onclick=()=>selectRegion(i,0)
    $('frames').append(btn)
  })
  if(old)$('frames').children[+old].focus({preventScroll:true})
  for(const axis of ['x','y'])$(axis+'v').textContent=$(axis).value+' µm'
  $('bounds').textContent='X ['+$('x').min+', '+$('x').max+'] · Y ['+$('y').min+', '+$('y').max+'] µm'
  shown=audit(r,...shift())
  const row=shown.rows[point],js=candidates(point)
  const label={forced:T('Forced','必选'),optional:T('Optional','可选'),only_A:T('A only here','当前仅 A'),only_B:T('B only here','当前仅 B')}
  $('point').value=point
  options($('partner'),[...(row.j==null?[-1]:[]),...js],j=>j<0?'—':'B'+j)
  $('partner').value=row.j??-1
  $('partner').disabled=$('partner').options.length<2
  $('next').disabled=!optional().length
  $('status').textContent='A'+point+' → '+(row.j==null?'—':'B'+row.j+' · Δ ('+row.rx+', '+row.ry+') µm')
  $('detail').textContent=label[row.status]+T('. All possible partners: ','。所有可能的配对点为 ')+(js.map(j=>'B'+j).join(', ')||'—')+
    (js.length>1?T('. Choose one to see a compatible alignment.','。选择一个查看对应的完整方案。'):'')
  diagram()
  magnify(row,js)
  const heads=['A','B',T('B X','B 横坐标'),T('B Y','B 纵坐标'),'ΔX','ΔY',T('All possible B','全部候选 B'),T('Status','状态')]
  const oldRow=document.activeElement.dataset.row
  $('table').innerHTML='<thead><tr>'+heads.map(s=>'<th scope="col">'+s+'</th>').join('')+'</tr></thead><tbody>'+
    shown.rows.map(({i,j,rx,ry,status})=>'<tr class="'+(i===point?'chosen':'')+'"><th scope="row">'+
      (i==null?'—':'<button data-row="'+i+'">A'+i+'</button>')+'</th>'+
      [j==null?'—':'B'+j,...(job.b[j]??[null,null]),rx,ry,candidates(i).map(k=>'B'+k).join(', ')||'—'].map(x=>'<td>'+(x??'—')+'</td>').join('')+
      '<td class="'+(status==='forced'?'':'warn')+'">'+label[status]+'</td></tr>').join('')+'</tbody>'
  for(const btn of $('table').querySelectorAll('button'))btn.onclick=()=>{
    point=+btn.dataset.row;render();$('point').focus()
  }
  if(oldRow)document.querySelector('[data-row="'+oldRow+'"]')?.focus({preventScroll:true})
}
function showPair(i,j){
  point=i
  const where=locate(r,i,j)
  selectRegion(where.f,where.index,[i,j])
}
$('next').onclick=()=>{
  const opts=optional(),j=shown.rows[point].j
  const k=opts.findIndex(([a,b])=>a===point&&b===j)
  showPair(...opts[(k+1)%opts.length])
}
$('point').onchange=()=>{point=+$('point').value;render()}
$('partner').onchange=()=>{if(+$('partner').value>=0)showPair(point,+$('partner').value)}
$('cell').onchange=()=>selectRegion(f,+$('cell').value)
$('x').oninput=$('y').oninput=render
$('reset').onclick=()=>start(key==='custom'?r.job:examples[key],key)
$('run').onclick=()=>{
  try{
    if(!$('tol').checkValidity())throw Error('0–5000 µm')
    start({...r.job,t:+$('tol').value},key)
  }catch(e){$('issue').textContent=e.message}
}
$('tol').oninput=()=>{$('issue').textContent=T('Apply to update results.','应用后更新结果。')}
$('tol').onkeydown=e=>{if(e.key==='Enter')$('run').click()}
$('sample').onchange=e=>start(examples[e.target.value],e.target.value)
$('lang').onclick=()=>{zh=!zh;translate();if(r)render()}
$('help').onclick=()=>$('guide').showModal()
$('guide').querySelector('button').onclick=()=>$('guide').close()
function download(name,data,type){
  const url=URL.createObjectURL(new Blob([data],{type}))
  const a=document.createElement('a')
  a.href=url;a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}
$('csv').onclick=()=>download('pairs.csv',csv(r,...shift()),'text/csv')
$('file').onclick=()=>download('points.json',json(r.job),'application/json')
$('json').onclick=()=>download('alignment.json',json(r),'application/json')
const editText=job=>'{"t":'+job.t+',\n "a":'+JSON.stringify(job.a)+',\n "b":'+JSON.stringify(job.b)+'}'
$('edit').onclick=()=>{
  $('input').value=editText(r.job)
  $('a').value=$('b').value=$('load').value=''
  $('invalid').textContent=''
  $('editor').showModal()
}
function invalid(e){$('invalid').textContent=T('Invalid input · ','输入错误 · ')+e.message}
async function read(id){
  const file=$(id).files[0]
  if(!file||file.size>65536)throw Error(T('Select files up to 64 KiB','请选取不超过 64 KiB 的文件'))
  return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
}
async function fill(files){
  const token=++epoch
  $('input').value=''
  try{
    const job=files?fromCSV(...await Promise.all([read('a'),read('b')]),r.job.t):parse(await read('load'))
    if(token===epoch){$('input').value=editText(job);$('invalid').textContent=''}
  }catch(e){if(token===epoch)invalid(e)}
}
for(const k of ['a','b'])$(k).onchange=()=>{
  epoch++
  $('input').value=''
  $('invalid').textContent=T('Convert both CSV files before recalculating.','请先转换两个 CSV 文件。')
}
$('convert').onclick=()=>fill(true)
$('load').onchange=()=>fill(false)
$('editor').onclose=()=>{epoch++}
$('input').oninput=()=>{epoch++;$('invalid').textContent=''}
$('cancel').onclick=()=>$('editor').close()
$('apply').onclick=()=>{
  try{start(parse($('input').value),'custom');$('editor').close()}
  catch(e){invalid(e)}
}
translate()
try{
  for(const k of ['board','grid','kicad']){
    const res=await fetch('./examples/'+k+'.json')
    if(!res.ok)throw Error()
    examples[k]=parse(await res.text())
    solve(examples[k])
  }
  start(examples.board,'board')
  $('edit').disabled=$('sample').disabled=false
}catch{$('error').textContent='Examples unavailable. Serve over HTTP and refresh. / 无法载入案例，请使用静态服务并刷新。'}
