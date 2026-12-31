import {readFileSync,statSync} from 'node:fs'
import {solve} from './core.mjs'
import {parse,fromCSV,csv,first,json,names} from './formats.mjs'
function read(path,max=65536){
  const st=statSync(path)
  if(!st.isFile()||st.size>max)throw Error('Expected file of at most '+max+' bytes')
  return new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(readFileSync(path))
}
function integer(s){
  if(!/^-?(0|[1-9]\d*)$/.test(s)) throw Error('Expected integer')
  return Number(s)
}
function run([op,path,...args]){
  if(op==='demo'&&!path){
    const readExample=s=>read(new URL('./examples/'+s+'.csv',import.meta.url))
    const r=solve(fromCSV(readExample('absolute'),readExample('mirrored'),0))
    const [f,x,y]=first(r)
    return names[f]+' | dx '+x+' µm | dy '+y+' µm | matched '+r.best+' | forced '+r.forced.length+' | transforms '+r.shifts+'\n'
  }
  if(op==='import'&&path&&args.length===2)
    return json(fromCSV(read(path),read(args[0]),integer(args[1])))
  if(path){
    const r=solve(parse(read(path)))
    if(op==='plan'&&!args.length)return json(r)
    if(op==='csv'&&[0,3,5].includes(args.length))return csv(r,...args.map(integer))
    if(op==='verify'&&args.length===1){
      if(read(args[0],4000000)!==json(r))throw Error('Report differs from canonical recomputation')
      return 'Verified '+r.best+' matches and '+r.shifts+' transforms\n'
    }
  }
  throw Error('node cli.mjs demo | import A.csv B.csv T | plan FILE | verify FILE REPORT | csv FILE [FRAME DX DY [A B]]')
}
try{process.stdout.write(run(process.argv.slice(2)))}catch(e){console.error(e.message);process.exitCode=1}
