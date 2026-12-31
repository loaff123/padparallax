// Synthetic recovery study. All distances are in micrometres.
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { solve } from './core.mjs'

const seed = 742103
const limit = 3000
const layouts = ['scattered', 'grid', 'clustered']
const bands = ['exact', 'bounded', 'excess']
const methods = ['frontier', 'centres', 'mode']
const times = Object.fromEntries(methods.map(k => [k, []]))
const rounded = n => +n.toFixed(6)

function generator(id) {
  let x = seed + id
  return n => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return (x >>> 0) % n
  }
}

// Explicit matrices keep this work independent of the production transform.
function rotate([x, y], f) {
  return [[x,y],[-y,x],[-x,-y],[y,-x],[-x,y],[-y,-x],[x,-y],[y,x]][f]
}

function sample(id, n, layout, band) {
  const draw = generator(id)
  function shuffle(items) {
    for (let i = items.length - 1; i > 0; i--) {
      const j = draw(i+1)
      ;[items[i], items[j]] = [items[j], items[i]]
    }
    return items
  }
  const a = Array.from({length:n}, (_,i) => {
    if (layout === 'scattered') return [draw(30001), draw(20001)]
    if (layout === 'grid') return [i%4*1270, Math.floor(i/4)*1270]
    // Intentionally crowded, to exercise competing one-to-one assignments.
    return [Math.floor(i/4)*2500 + i%2*55, Math.floor(i%4/2)*55]
  })
  const f = draw(8), dx = draw(40001)-20000, dy = draw(40001)-20000
  const t = 40
  const noise = {exact:0, bounded:t, excess:70}[band]
  const jitter = () => draw(2*noise+1)-noise
  const ids = shuffle(a.map((_,i) => i)).slice(n/4)
  const rows = ids.map(i => {
    const [u,v] = rotate(a[i],f)
    return [i, [u+dx+jitter(), v+dy+jitter()]]
  })
  for (let k=0; k<n/4; k++) rows.push([-1, [dx+draw(60001)-30000, dy+draw(60001)-30000]])
  shuffle(rows)
  const truth = rows.flatMap(([i],j) => i<0 ? [] : [[i,j]]).sort((p,q) => p[0]-q[0])
  return {id,layout,band,job:{a,b:rows.map(r => r[1]),t},transform:[f,dx,dy],truth}
}

// A bit mask for each row, one bit per candidate measurement. Augmenting
// paths prevent two design points from claiming the same observation.
function matcher({a,b,t}, f) {
  const rows = new Int32Array(a.length)
  const owner = new Int32Array(b.length)
  const xs = new Int32Array(a.length*b.length), ys = new Int32Array(xs.length)
  let k=0, seen
  for (const point of a) {
    const [u,v] = rotate(point,f)
    for (const [x,y] of b) {
      xs[k] = x-u
      ys[k++] = y-v
    }
  }
  function augment(i) {
    let candidates
    while ((candidates=rows[i]&~seen)) {
      const bit = candidates & -candidates, j = 31-Math.clz32(bit)
      seen |= bit
      if (owner[j] < 0 || augment(owner[j])) {
        owner[j]=i
        return true
      }
    }
    return false
  }
  function count(x,y) {
    let score=0
    rows.fill(0)
    owner.fill(-1)
    for (let q=0;q<xs.length;q++) {
      if (Math.abs(xs[q]-x)<=t && Math.abs(ys[q]-y)<=t)
        rows[Math.floor(q/b.length)] |= 1<<(q%b.length)
    }
    for (let i=0;i<a.length;i++) {
      seen=0
      if (rows[i] && augment(i)) score++
    }
    return score
  }
  return {xs,ys,count}
}

function baseline(job, modal) {
  let best = -1, maxVotes = 0, transform
  for (let f=0;f<8;f++) {
    const {xs,ys,count} = matcher(job,f)
    const votes = new Map()
    for (let q=0;q<xs.length;q++) {
      const k = xs[q]+','+ys[q]
      if (!votes.has(k)) votes.set(k,{q,hits:0})
      votes.get(k).hits++
    }
    for (const {q,hits} of votes.values()) {
      if (modal) {
        if (hits > maxVotes) {
          maxVotes = hits
          transform = [f,xs[q],ys[q]]
        }
      } else {
        const score = count(xs[q],ys[q])
        if (score>best) {
          best=score
          transform=[f,xs[q],ys[q]]
        }
      }
    }
  }
  if (modal) best=matcher(job,transform[0]).count(...transform.slice(1))
  return {best,transform}
}

function run(job,id) {
  const outcomes = {}
  for (let i=0;i<3;i++) {
    const k = methods[(i+id+Math.floor(id/3))%3]
    const start = performance.now()
    outcomes[k] = k==='frontier' ? solve(job) : baseline(job,k==='mode')
    const elapsed = performance.now()-start
    assert(elapsed<limit, k+' exceeded time budget on '+id)
    times[k].push(elapsed)
  }
  const {frontier:r,centres,mode}=outcomes
  assert(centres.best>=mode.best && r.best>=centres.best)
  let shifts=0
  for (const [f,frame] of r.frames.entries()) {
    if (!frame.boxes.length) continue
    const {count}=matcher(job,f)
    for (const [x,X,y,Y] of frame.boxes) {
      shifts+=(X-x+1)*(Y-y+1)
      assert.equal(count(x,y),r.best)
      assert.equal(count(X,Y),r.best)
    }
  }
  assert.equal(shifts,r.shifts)
  assert(r.forced.length<=r.best && r.possible.length>=r.best)
  return outcomes
}

function recovery({job,transform,truth,band},r) {
  const [f,x,y]=transform
  const frames=r.frames.filter(s=>s.score===r.best).length
  const frameHit=Number(r.frames[f].score===r.best)
  const shiftHit=Number(r.frames[f].boxes.some(([u,U,v,V])=>u<=x && x<=U && v<=y && y<=V))
  const plantedScore=matcher(job,f).count(x,y)
  assert.equal(shiftHit,Number(plantedScore===r.best))
  const labels=new Set(truth.map(String))
  const hits=pairs=>pairs.filter(p=>labels.has(String(p))).length
  const forcedHits=hits(r.forced), possibleHits=hits(r.possible)
  if (band!=='excess') {
    assert(plantedScore>=truth.length)
    if (r.best===truth.length) {
      assert.equal(shiftHit,1)
      assert.equal(possibleHits,truth.length)
      assert.equal(forcedHits,r.forced.length)
    }
  }
  return {
    frameHit, shiftHit, multipleFrames:Number(frames>1), multipleTransforms:Number(r.shifts>1),
    ambiguousPairing:Number(r.forced.length<r.best),
    truth:truth.length, forcedHits, possibleHits,
    forcedOther:r.forced.length-forcedHits, possibleOther:r.possible.length-possibleHits
  }
}

function trial(c) {
  const {frontier:r,centres,mode}=run(c.job,c.id)
  return {
    ...c, best:r.best, shifts:r.shifts, centres, mode,
    metrics:{
      centresWin:Number(r.best>centres.best), centresTie:Number(r.best===centres.best),
      centresGap:r.best-centres.best, modeWin:Number(r.best>mode.best),
      modeTie:Number(r.best===mode.best), modeGap:r.best-mode.best,
      ...recovery(c,r)
    }
  }
}

for (let i=0;i<9;i++) {
  const {job}=sample(1200+i,8,layouts[i%3],bands[Math.floor(i/3)])
  solve(job)
  baseline(job,true)
  baseline(job,false)
}

const cases=[]
for (const n of [8,12,16]) for (const layout of layouts) {
  for (let j=0;j<64;j++) {
    const band = j<16 ? 'exact' : j<48 ? 'bounded' : 'excess'
    cases.push(trial(sample(cases.length,n,layout,band)))
  }
}
function totals(cases) {
  const result={cases:cases.length}
  for (const key of Object.keys(cases[0].metrics))
    result[key]=cases.reduce((s,c)=>s+c.metrics[key],0)
  return result
}
const overall=totals(cases)
assert(overall.centresWin>0 && overall.centresTie>0)
const examples={
  largestGap:cases.reduce((a,b)=>a.metrics.centresGap>=b.metrics.centresGap ? a : b),
  firstTie:cases.find(c=>c.metrics.centresTie),
  missedTransform:cases.find(c=>!c.metrics.shiftHit),
  ambiguousAssignment:cases.find(c=>c.metrics.ambiguousPairing),
  wrongForced:cases.find(c=>c.metrics.forcedOther)
}

const stress=['grid','scattered','identical'].map((layout,i)=>{
  const draw=generator(600+i)
  const a=Array.from({length:28},(_,k)=>layout==='grid' ? [k%7*1270,Math.floor(k/7)*1270] :
    layout==='scattered' ? [draw(30001),draw(20001)] : [0,0])
  const b=a.map(p=>{
    const [x,y]=rotate(p,5)
    return [x+2100,y-3600]
  }).reverse()
  const job={a,b,t:40}
  const {frontier:r,centres,mode}=run(job,cases.length+i)
  assert.equal(r.best,28)
  assert.equal(centres.best,28)
  if (layout==='identical') {
    assert.equal(r.shifts,8*81*81)
    assert.equal(r.possible.length,28*28)
    assert.equal(r.forced.length,0)
  }
  return {job,layout,best:r.best,shifts:r.shifts,forced:r.forced.length,possible:r.possible.length,centres,mode}
})
const ms={}
for (const k of methods) {
  const sorted=times[k].slice(0,cases.length).sort((a,b)=>a-b)
  const n=sorted.length
  ms[k]={total:rounded(sorted.reduce((s,v)=>s+v,0)), median:rounded((sorted[n/2-1]+sorted[n/2])/2),
    p95:rounded(sorted[Math.ceil(n*.95)-1]), maximum:rounded(sorted.at(-1)),
    stress:times[k].slice(cases.length).map(rounded)}
}
const result={
  environment:{cpu:cpus()[0].model,node:process.version,platform:process.platform,arch:process.arch},
  synthetic:true,seed,msLimitPerRun:limit,ms,
  definitions:[
    'The frontier is compared with all exact pair offsets and the most frequent exact offset. Both baselines use maximum matching. Win counts favour the frontier and gaps count extra matches.',
    'Hits are set membership across all optima. Frame and shift metrics count cases. Shift includes the frame. Other means a pair absent from the planted identities. Ambiguous pairing means at least two different best pair sets.',
    'Exact, bounded and excess add independent uniform integer jitter per axis in ±0, ±40 and ±70 respectively, with tolerance 40. The first two contain feasible planted pairs. Excess allows failures by design.'
  ],
  overall,byBand:Object.fromEntries(bands.map(b=>[b,totals(cases.filter(c=>c.band===b))])),
  examples,stress,columns:['best','centres','mode','shifts',...Object.keys(cases[0].metrics)],
  rowsById:cases.map(c=>[c.best,c.centres.best,c.mode.best,c.shifts,...Object.values(c.metrics)])
}
const rssKiB=process.resourceUsage().maxRSS
assert(rssKiB<384*1024)
console.log(JSON.stringify({...result,rssKiB}))
