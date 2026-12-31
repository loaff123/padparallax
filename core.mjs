// Coordinates and shift bounds are integer micrometres. Point IDs are row indices.
function int(v,min,max,key){
  if (!Number.isSafeInteger(v)||v<min||v>max)
    throw Error(key+' ∈ ['+min+', '+max+'] integer / 整数')
  return v || 0
}
export function validate(job){
  if (!job || Object.keys(job).sort().join()!=='a,b,t')
    throw Error('Expected / 需要 {a, b, t}')
  function points(rows,k){
    if(!Array.isArray(rows)) throw Error(k+' · expected array / 需要数组')
    int(rows.length,1,28,k+'.length')
    return Array.from(rows,(p,i)=>{
      if(!Array.isArray(p)||p.length!==2) throw Error(k+i+' · [x,y]')
      return Array.from(p,x=>int(x,-1000000,1000000,k+i))
    })
  }
  return {a:points(job.a,'A'),b:points(job.b,'B'),t:int(job.t,0,5000,'t')}
}
export function orient([x,y],f){
  int(f,0,7,'frame')
  if (f>=4) x=-x
  for(let k=0;k<f%4;k++) [x,y]=[-y,x]
  return [x||0,y||0]
}
function graph({a,b,t},f,dx,dy){
  return a.map(p=>{
    const [x,y]=orient(p,f)
    const adj=[]
    b.forEach(([u,v],j)=>{
      if(Math.abs(x+dx-u)<=t && Math.abs(y+dy-v)<=t)adj.push(j)
    })
    return adj
  })
}
function match(adj,n){
  const owner=new Int32Array(n).fill(-1), seen=new Int32Array(n)
  let stamp=0, size=0
  function augment(i){
    for(const j of adj[i]){
      if(seen[j]===stamp)continue
      seen[j]=stamp
      if(owner[j]===-1||augment(owner[j])){
        owner[j]=i
        return true
      }
    }
    return false
  }
  for(let i=0;i<adj.length;i++) if(adj[i].length){
    stamp++
    if(augment(i))size++
  }
  return {owner,size}
}
export function witness(input,f,dx,dy){
  const job=validate(input)
  for(const d of [dx,dy])int(d,-2005000,2005000,'shift')
  const {owner}=match(graph(job,f,dx,dy),job.b.length)
  const pairs=[]
  owner.forEach((i,j)=>{if(i>=0)pairs.push([i,j])})
  return pairs.sort((x,y)=>x[0]-y[0])
}

// Each pair is active in a closed shift square. Sweep half-open lattice events.
// Event IDs pack two zero-based indices into a single integer.
function sweep({a,b,t},f,work){
  let score=0,boxes=[]
  const events=[]
  a.forEach((p,i)=>{
    const [x,y]=orient(p,f)
    b.forEach(([u,v],j)=>{
      const id=32*i+j
      events.push([u-x-t,id,v-y-t,v-y+t+1],[u-x+t+1,id])
    })
  })
  events.sort((a,b)=>a[0]-b[0])
  const active=new Map()
  for(let k=0;k<events.length;){
    const x=events[k][0]
    while(k<events.length && events[k][0]===x){
      const e=events[k++]
      if(e.length===2)active.delete(e[1])
      else active.set(e[1],e)
    }
    if(!active.size||active.size<score)continue
    const ys=[]
    for(const [,id,lo,hi] of active.values())ys.push([lo,id,true],[hi,id,false])
    ys.sort((a,b)=>a[0]-b[0])
    const ids=new Set()
    for(let h=0;h<ys.length;){
      const y=ys[h][0]
      while(h<ys.length && ys[h][0]===y){
        const [,id,on]=ys[h++]
        if(on)ids.add(id)
        else ids.delete(id)
      }
      if(!ids.size||ids.size<score)continue
      if((work.edges+=ids.size)>5000000 || ++work.cells>200000)
        throw Error('Search limit. Reduce tolerance or row count. / 超出上限，请减少容差或行数。')
      const adj=Array.from({length:a.length},()=>[])
      for(const id of ids)adj[id>>5].push(id%32)
      const {size}=match(adj,b.length)
      if(size>score){score=size; boxes=[]}
      if(size===score)boxes.push([x,events[k][0]-1,y,ys[h][0]-1])
    }
  }
  return {score,boxes}
}

// A pair can change membership exactly when its residual arc lies on a cycle.
// Include source and sink to cover paths moving an unmatched endpoint.
function classify(adj,n,possible,local){
  const {owner}=match(adj,n)
  const m=adj.length,s=m+n,z=s+1
  const arcs=Array.from({length:z+1},()=>[])
  for(let i=0;i<m;i++){
    if(owner.includes(i))arcs[i].push(s)
    else arcs[s].push(i)
    for(const j of adj[i]){
      if(owner[j]===i)arcs[m+j].push(i)
      else arcs[i].push(m+j)
    }
  }
  owner.forEach((i,j)=>{
    if(i===-1)arcs[m+j].push(z)
    else arcs[z].push(m+j)
  })
  const reached=arcs.map((_,start)=>{
    const seen=new Set([start])
    for(const node of seen) for(const next of arcs[node])seen.add(next)
    return seen
  })
  adj.forEach((edges,i)=>{
    for(const j of edges){
      const id=32*i+j
      if(owner[j]===i){
        possible.add(id)
        if(!reached[i].has(m+j))local.add(id)
      }else if(reached[m+j].has(i))possible.add(id)
    }
  })
}
export function solve(input){
  const job=validate(input),work={edges:0,cells:0}
  const frames=Array.from({length:8},(_,f)=>sweep(job,f,work))
  const best=Math.max(...frames.map(x=>x.score))
  const possible=new Set()
  let forced=null,shifts=0,cells=0
  frames.forEach((frame,f)=>{
    if(frame.score!==best)frame.boxes=[]
    for(const [x,x1,y,y1] of frame.boxes){
      if(++cells>15000)throw Error('Too many tied cells / 并列区间过多')
      shifts+=(x1-x+1)*(y1-y+1)
      const local=new Set()
      classify(graph(job,f,x,y),job.b.length,possible,local)
      if(forced===null)forced=local
      else for(const id of forced)if(!local.has(id))forced.delete(id)
    }
  })
  const unpack=set=>[...set].sort((a,b)=>a-b).map(id=>[id>>5,id%32])
  return {job,best,shifts,frames,possible:unpack(possible),forced:unpack(forced)}
}

// Find a complete best assignment that contains a specific correspondence.
export function locate(report,i,j){
  const {job}=report
  int(i,0,job.a.length-1,'A')
  int(j,0,job.b.length-1,'B')
  for(const [f,{boxes}] of report.frames.entries()){
    const [x,y]=orient(job.a[i],f)
    const [u,v]=job.b[j]
    for(const [index,[l,r,b,t]] of boxes.entries()){
      if(Math.abs(x+l-u)>job.t||Math.abs(y+b-v)>job.t)continue
      const pairs=pinned(job,f,l,b,i,j)
      if(pairs.length===report.best)return {f,index}
    }
  }
  throw Error('No optimal correspondence / 不属于最优配对')
}
export function pinned(job,f,dx,dy,i,j){
  job=validate(job)
  for(const d of [dx,dy])int(d,-2005000,2005000,"shift")
  int(i,0,job.a.length-1,'A')
  int(j,0,job.b.length-1,'B')
  const adj=graph(job,f,dx,dy)
  if(!adj[i].includes(j))throw Error('Outside tolerance / 超出容差')
  const rest=adj.map((row,k)=>i===k?[]:row.filter(v=>v!==j))
  const {owner}=match(rest,job.b.length)
  const pairs=[[i,j]]
  owner.forEach((a,b)=>{if(a>=0)pairs.push([a,b])})
  return pairs.sort((p,q)=>p[0]-q[0])
}
