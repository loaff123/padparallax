import {orient,validate,witness,pinned} from './core.mjs'

export const json=x=>JSON.stringify(x,null,2)+'\n'
export const names=['R0','R90','R180','R270','M0','M90','M180','M270']
function small(s){
  if(new TextEncoder().encode(s).length>65536)throw Error('Input > 64 KiB / 文件过大')
  return s.replace(/^\uFEFF/,'')
}
export function parse(s){
  s=small(s)
  const keys=new Set()
  for(const token of s.match(/"(?:[^"\\]|\\.)*"|[^\s,{}\[\]:]+/g)??[]){
    if(/^-?(0|[1-9][0-9]*)$/.test(token))continue
    if(!token.startsWith('"')||keys.has(JSON.parse(token)))
      throw Error('Use distinct keys and whole µm / 键名不可重复，单位为整数微米')
    keys.add(JSON.parse(token))
  }
  return validate(JSON.parse(s))
}
// Single-line fields, comma separators and doubled quotes. Reject malformed quotes.
function split(line){
  const fields=[]
  const re=/(?:"((?:[^"]|"")*)"|([^",]*))(,|$)/y
  while(true){
    const item=re.exec(line)
    if(!item)throw Error('Malformed CSV / CSV 格式错误')
    fields.push(item[1]===undefined?item[2]:item[1].replaceAll('""','"'))
    if(!item[3])return fields
  }
}
function micron(s){
  const m=/^([+-]?)(\d+)(?:\.(\d{1,3})0*)?$/.exec(s.trim())
  if(!m)throw Error('Expected mm on a 0.001 mm grid / 毫米值须为 0.001 的整数倍')
  return (m[1]==='-'?-1:1)*(Number(m[2])*1000+Number((m[3]??'').padEnd(3,'0')))
}
export function fromCSV(a,b,t){
  function read(text){
    const lines=small(text).trimEnd().split(/\r?\n/)
    const header=split(lines.shift()).map(s=>s.toLowerCase().trim())
    const kicad=header.includes('posx')||header.includes('posy')
    if(kicad&&(header.includes('x')||header.includes('y')))
      throw Error('Conflicting coordinate columns / 坐标列冲突')
    const x=header.indexOf(kicad?'posx':'x'),y=header.indexOf(kicad?'posy':'y'),side=header.indexOf('side')
    if(x<0||y<0||new Set(header).size!==header.length)
      throw Error('Expected x,y or PosX,PosY (mm) / 检查列名')
    const sides=new Set()
    const pts=lines.map((line,i)=>{
      const row=split(line)
      if(row.length!==header.length)throw Error('CSV row / 行 '+(i+2))
      if(side>=0){
        const face=row[side].toLowerCase().trim()
        if(!['top','bottom'].includes(face))throw Error('Side = top / bottom')
        sides.add(face)
      }
      return [micron(row[x]),micron(row[y])]
    })
    if(sides.size>1)throw Error('Split top and bottom / 请分开正反面')
    return [pts,[...sides][0]]
  }
  const [pa,sa]=read(a),[pb,sb]=read(b)
  if(sa&&sb&&sa!==sb)throw Error('Side mismatch / 板面不一致')
  return validate({a:pa,b:pb,t})
}
export function first(report){
  const f=report.frames.findIndex(v=>v.score===report.best)
  const [x,u,y,v]=report.frames[f].boxes[0]
  return [f,Math.floor((x+u)/2),Math.floor((y+v)/2)]
}
export function audit(report,f,dx,dy,i,j){
  const {job}=report
  const pairs=i==null?witness(job,f,dx,dy):pinned(job,f,dx,dy,i,j)
  const forced=new Set(report.forced.map(String))
  const rows=job.a.map((p,i)=>{
    const [x,y]=orient(p,f)
    const j=pairs.find(v=>v[0]===i)?.[1]
    return {i,j,x:x+dx,y:y+dy,rx:j==null?null:x+dx-job.b[j][0],ry:j==null?null:y+dy-job.b[j][1],
      status:j==null?'only_A':pairs.length!==report.best?'trial':forced.has(String([i,j]))?'forced':'optional'}
  })
  job.b.forEach((_,j)=>{if(!pairs.some(p=>p[1]===j))rows.push({j,status:'only_B'})})
  return {pairs,rows}
}
export function csv(report,...args){
  const [f,x,y,i,j]=args.length?args:first(report)
  const {pairs,rows}=audit(report,f,x,y,i,j)
  return ['frame,dx_um,dy_um,t_um,matched,best,A_row,B_row,aligned_x_um,aligned_y_um,B_x_um,B_y_um,error_x_um,error_y_um,status',
    ...rows.map(r=>[names[f],x,y,report.job.t,pairs.length,report.best,r.i,r.j,r.x,r.y,
      ...(report.job.b[r.j]??[null,null]),r.rx,r.ry,r.status].join(','))].join('\n')+'\n'
}
