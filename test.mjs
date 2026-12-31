import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {orient,solve,witness,locate,pinned} from './core.mjs'
import {parse,json,fromCSV,audit,csv,first} from './formats.mjs'

const file=s=>readFileSync(new URL(s,import.meta.url),'utf8')
const board=parse(file('examples/board.json')),r=solve(board)
const grid=parse(file('examples/grid.json')),g=solve(grid)
const raw=file('examples/absolute.csv'), other=file('examples/mirrored.csv')
const invoke=(...args)=>spawnSync(process.execPath,['cli.mjs',...args],{cwd:new URL('.',import.meta.url),encoding:'utf8'})
test('two KiCad CSV exports recover the origin and bottom-side flip',()=>{
  const job=fromCSV(raw,other,0),a=solve(job)
  assert.deepEqual(job,parse(file('examples/kicad.json')))
  assert.deepEqual(first(a),[4,95000,75000])
  assert.equal(a.shifts,1)
  assert.deepEqual(a.forced,job.a.map((_,i)=>[i,i]))
  assert.equal(invoke('import','examples/absolute.csv','examples/mirrored.csv','0').stdout,json(job))
})
test('the noisy sample has two adjacent optimal cells and a disputed duplicate',()=>{
  assert.deepEqual(r.frames[4].boxes,[[94984,95012,74989,75013],[94984,95012,75014,75025]])
  assert.deepEqual([r.best,r.shifts,r.forced.length],[13,1073,12])
  assert.deepEqual(r.possible.filter(([i])=>i===6),[[6,0],[6,14]])
  assert.throws(()=>locate(r,9,0))
  assert.equal(json(r),file('evidence/plan.json'))
})
test('every advertised correspondence can be pinned at every corner of its witness cell',()=>{
  for(const report of [g,r,...JSON.parse(file('evidence/benchmark.json')).stress.slice(0,2).map(s=>solve(s.job))]){
    for(const [i,j] of report.possible){
      const {f,index}=locate(report,i,j)
      const [x,u,y,v]=report.frames[f].boxes[index]
      for(const dx of [x,u])for(const dy of [y,v]){
        const pairs=pinned(report.job,f,dx,dy,i,j)
        assert.equal(pairs.length,report.best)
        assert(pairs.some(([a,b])=>a===i&&b===j))
        for(const k of [0,1])assert.equal(new Set(pairs.map(p=>p[k])).size,report.best)
      }
    }
  }
})
test('geometry cannot establish part identity',()=>{
  // A4 was omitted. An unrelated extra B4 near the omission makes a spurious match compulsory.
  const j={a:[[0,0],[2000,0],[5000,7000],[4000,3000],[10000,1000]],
    b:[[10,0],[2010,0],[5010,7000],[4010,3000],[10011,1000]],t:10}
  assert.equal(witness(j,0,0,0).length,4)
  const a=solve(j)
  assert.equal(a.shifts,420)
  assert.deepEqual(a.forced.at(-1),[4,4])
})
test('one-to-one competition, with and without a pin',()=>{
  const j={a:[[0,0],[1,0]],b:[[0,0],[-1,0]],t:1}
  assert.deepEqual(witness(j,0,0,0),[[0,1],[1,0]])
  assert.deepEqual(pinned(j,0,0,0,0,0),[[0,0]])
  assert.throws(()=>pinned(j,0,0,0,1,1))
  assert.equal(audit(solve(j),0,0,0,0,0).rows[0].status,'trial')
})
test('all eight frames share only the centre',()=>{
  assert.deepEqual(g.forced,[[4,1]])
  assert.equal(g.shifts,8)
  assert.equal(g.possible.length,17)
  assert.deepEqual(g.frames.map(x=>x.score),Array(8).fill(5))
})
test('a free endpoint can exchange places without an alternating cycle among pairs alone',()=>{
  const a=solve({a:[[0,0],[0,0]],b:[[7,2]],t:0})
  assert.deepEqual(a.possible,[[0,0],[1,0]])
  assert.deepEqual(a.forced,[])
  assert.deepEqual(solve({a:a.job.b,b:a.job.a,t:0}).forced,[])
})
test('all coincident, no forced pair even at full cardinality',()=>{
  const a=Array(28).fill([0,0]),v=solve({a,b:a,t:5000})
  assert.equal(v.best,28)
  assert.equal(v.shifts,8*10001**2)
  assert.equal(v.possible.length,784)
  assert.equal(v.forced.length,0)
})
test('inclusive lattice endpoints and extreme coordinates',()=>{
  const j={a:[[-1000000,0]],b:[[1000000,0]],t:5000}
  assert.equal(witness(j,0,2005000,5000).length,1)
  assert.equal(witness(j,0,2005000,5001).length,0)
  assert.deepEqual(solve(j).frames[0].boxes,[[1995000,2005000,-5000,5000]])
})
test('optimal translation can miss every point-pair centre',()=>{
  const job={a:[[0,0],[20,0]],b:[[1,0],[19,0]],t:1}
  const s=solve(job)
  assert.equal(s.best,2)
  for(let f=0;f<8;f++)for(const p of job.a)for(const [u,v] of job.b){
    const [x,y]=orient(p,f)
    assert(witness(job,f,u-x,v-y).length<=1)
  }
})
test('forced pairs and scores transpose on swapping lists',()=>{
  const inv=solve({a:board.b,b:board.a,t:board.t})
  assert.equal(inv.shifts,r.shifts)
  assert.equal(inv.best,r.best)
  assert.deepEqual(inv.forced.map(([j,i])=>[i,j]).sort((a,b)=>a[0]-b[0]),r.forced)
})
test('increasing tolerance cannot lower maximum score',()=>{
  const scores=[0,10,40,60,70,100].map(t=>solve({...board,t}).best)
  assert.deepEqual(scores,scores.slice().sort((a,b)=>a-b))
})
test('millimetres to micrometres without float rounding or designator leakage',()=>{
  const v=fromCSV('\uFEFFRef,X,Y\r\n"A,""1""",-0.001000,1.127\r\n','x,y\n0,0',1)
  assert.deepEqual(v.a,[[-1,1127]])
  assert(!csv(solve(v)).includes('Ref'))
})
test('reject mixed units conventions, ambiguous headers, bad quotes and mixed sides',()=>{
  for(const s of ['x,y,PosX,PosY\n0,0,3,4','x,y,posx\n0,0,1','x,x,y\n1,0,1','x,y\n1,2,3',
    'x,y\n,1','x,y\n1e2,1','x,y\n0.0001,0','x,y\n"1,2','x,y\n0,1000.001',
    'x,y,side\n1,2,top\n2,3,bottom','x,y,side\n1,2,top'])
    assert.throws(()=>fromCSV(raw,s,1))
})
test('malformed jobs, duplicate keys and invalid shifts',()=>{
  for(const change of [{a:[]},{b:Array(29).fill([1,2])},{t:5001},{t:true},{b:[[null,0]]},{a:[[1.1,0]]},{z:1}])
    assert.throws(()=>solve({...grid,...change}))
  for(const s of ['{"a":0,"a":2}','{"a":1,"\\u0061":2}','1e0','1.000000000000001',' '.repeat(65537)])
    assert.throws(()=>parse(s))
  assert.throws(()=>witness(grid,8,0,0))
  assert.throws(()=>witness(grid,1,-2005001,0))
})
test('hard growth fails explicitly',()=>{
  const job={a:Array.from({length:28},(_,i)=>[i*11,i*2]),b:Array.from({length:28},(_,i)=>[i*23,i*31]),t:5000}
  assert.throws(()=>solve(job),/Search limit/)
})
test('CLI refuses altered counts and invalid coordinate arguments',()=>{
  assert.equal(invoke('verify','examples/board.json','evidence/plan.json').status,0)
  assert.equal(invoke('verify','examples/board.json','evidence/damaged.json').status,1)
  assert.equal(invoke('csv','examples/board.json','9','1','2').status,1)
})
test('CSV represents a particular pinned optimum including every unmatched row',()=>{
  const s=csv(r,4,94984,75013,6,14)
  assert.match(s,/,6,14,.*optional/)
  assert.equal(s.trimEnd().split('\n').length,17)
  assert.equal(invoke('csv','examples/board.json','4','94984','75013','6','14').stdout,s)
})
