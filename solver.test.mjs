import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=f=>readFileSync(new URL(f,import.meta.url),'utf8').replaceAll('\r','').trim();
const html=read('index.html'),example=read('synthetic.csv');
const code=html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const {parse,solve,exportRows,header,encodeCase,decodeCase,compareCases,comparisonCsv,flowChanges,flowCsv}=Function(code+'\nreturn {parse,solve,exportRows,header,encodeCase,decodeCase,compareCases,comparisonCsv,flowChanges,flowCsv}')();
const run=(min=10,...disabled)=>solve(parse(example),min,new Set(disabled));

test('the offline example matches the downloadable file and hand totals',()=>{
  assert.equal(html.match(/id="example">([\s\S]*?)<\/script>/)[1],example);
  const r=run();
  assert.equal(r.served,15500);
  assert.equal(r.short,0);
  assert.deepEqual(r.used,[3000,4500,2500,4000,1500]);
  assert.equal(r.cost,32700000);
});
test('both countercurrent ends and exact threshold matter',()=>{
  const r=run();
  assert.deepEqual(r.cells[0][0],{a:150,b:250,slack:50,reason:'eligible',flow:3000});
  assert.deepEqual(r.cells[4][4],{a:350,b:100,slack:0,reason:'eligible',flow:1500});
  assert.equal(run(10.1).short,1500);
  assert.equal(r.cells[4][0].reason,'wrong service');
});
test('outages preserve capacities and price only supplied loads',()=>{
  const r=run(10,'LP steam');
  assert.equal(r.short,3000);
  assert.equal(r.cost,27900000);
  assert.equal(r.cells[1][1].reason,'offline');
  assert.equal(run(10,'LP steam','HP steam').short,7000);
  assert.equal(run(10,...r.utilities.map(u=>u.name)).served,0);
});
test('reroute an earlier inexpensive match to recover a constrained duty',()=>{
  const r=solve(parse(header+'\nheat,Low,20,40,1,\nheat,High,90,110,1,\nhot,Cheap,120,120,1,1\nhot,Warm,60,60,1,2'),10);
  assert.deepEqual(r.cells.map(row=>row.map(c=>c.flow)),[[0,10],[10,0]]);
  assert.equal(r.short,0);
  assert.equal(r.cost,3000);
});
test('fractional kW and cent prices retain microdollars per hour',()=>{
  const r=solve(parse(header+'\ncool,Ice,0,-10,0.1,\ncold,Brine,-20,-10,0.1,0.01'),10);
  assert.equal(r.cost,1);
  assert.match(exportRows(r,'custom'),/0\.000001\r\n$/);
});
test('tab separated, BOM and trailing blank price cells',()=>{
  assert.deepEqual(parse('\uFEFF'+example.replaceAll(',','\t')+'\r\n'),parse(example));
});
test('reject reversed temperatures, invalid precision, unsafe labels and duplicate names',()=>{
  for(const edit of ['hot,LP steam,130,135,500,25','hot,LP steam,135,135,0,25','hot,LP steam,135,135,500,1.111',
      'hot,=SUM(A1),135,135,500,1','hot,hot WATER,135,135,500,2','hot,LP steam,135,135,500,-1'])
    assert.throws(()=>parse(example.replace('hot,LP steam,135,135,500,25',edit)),/Row 8/);
  for(const val of [0,1.23,501,'1e3',''])assert.throws(()=>run(val));
  assert.throws(()=>parse(example.replace('450,','450,88')));
  assert.throws(()=>parse(example.replace('35,85','85,35')));
});
test('one export row per pairing, allocations and price sum to the plan',()=>{
  const r=run(10,'HP steam');
  const rows=exportRows(r,'synthetic').trim().split('\r\n').slice(1).map(x=>x.split(','));
  assert.equal(rows.length,25);
  assert.ok(rows.every(row=>row.length===21));
  assert.equal(rows.reduce((n,row)=>n+Number(row[19])*10,0),r.served);
  assert.equal(rows.reduce((n,row)=>n+Math.round(Number(row[20])*1e6),0),r.cost);
});

// Enumerate all integer allocations for tiny networks independently of the path solver.
function oracle(duties,utilities){
  const left=duties.map(d=>d.kw),supply=utilities.map(u=>u.kw);
  let best=[0,0];
  function visit(k,served,cost){
    if(k===left.length*supply.length){
      if(served>best[0]||(served===best[0]&&cost<best[1]))best=[served,cost];
      return;
    }
    const i=Math.floor(k/supply.length),j=k%supply.length,d=duties[i],u=utilities[j];
    const limit=u.input>=d.output+100&&u.output>=d.input+100?Math.min(left[i],supply[j]):0;
    for(let f=0;f<=limit;f++){
      left[i]-=f;supply[j]-=f;
      visit(k+1,served+f,cost+f*u.cost);
      left[i]+=f;supply[j]+=f;
    }
  }
  visit(0,0,0);
  return best;
}
test('300 seeded networks agree with exhaustive maximum coverage and minimum cost',()=>{
  let seed=6841;
  function rand(n){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return (seed>>>8)%n}
  for(let t=0;t<300;t++){
    const duties=Array.from({length:3},(_,i)=>({kind:'heat',name:'d'+i,input:100*rand(5),output:500+100*rand(5),kw:1+rand(3)}));
    const utilities=Array.from({length:3},(_,j)=>({kind:'hot',name:'u'+j,input:600+100*rand(5),output:100+100*rand(6),kw:1+rand(3),cost:rand(6)}));
    const r=solve({duties,utilities},10);
    assert.deepEqual([r.served,r.cost],oracle(duties,utilities),'network '+t);
    r.cells.forEach((row,i)=>assert.equal(row.reduce((s,c)=>s+c.flow,0)+r.missing[i],duties[i].kw));
    r.used.forEach((v,j)=>{
      assert.ok(v<=utilities[j].kw);
      assert.equal(v,r.cells.reduce((s,row)=>s+row[j].flow,0));
    });
  }
});

test('saved scenarios reproduce the full allocation and selected pair from inputs',()=>{
  const original=run(10.1,'Hot water','LP steam','Tower water');
  const saved=encodeCase(example,original,[4,4]);
  const restored=decodeCase(saved);
  assert.equal(restored.raw,example);
  assert.deepEqual(restored.chosen,[4,4]);
  const result=solve(restored.data,restored.minimum,restored.offline);
  assert.deepEqual(result,original);
  assert.equal(exportRows(result,'synthetic'),exportRows(original,'synthetic'));
});

test('all offline, custom names, TSV and a zero price survive a round trip',()=>{
  const text=(header+'\nheat,Load,20,60,1,\nhot,Free,85,85,2,0').replaceAll(',','\t');
  const r=solve(parse(text),0.1,new Set(['Free']));
  const next=decodeCase(encodeCase(text,r,[0,0]));
  assert.deepEqual(solve(next.data,next.minimum,next.offline),r);
});

test('unknown versions, stale names, injected results and malformed inputs fail closed',()=>{
  const good=JSON.parse(encodeCase(example,run(),[1,1]));
  for(const change of [{format:'unknown'},{offline:['Unknown']},{offline:['LP steam','LP steam']},
    {inspect:['Feed preheat','Missing']},{inspect:null},{minimumK:-1},{minimumK:'10'},
    {minimumK:10.01},{inputs:'broken'},{inputs:example.replace('LP steam','<b>price</b>')},{cost:0}])
    assert.throws(()=>decodeCase(JSON.stringify({...good,...change})));
  for(const s of ['null','{}','x',' '.repeat(350001)])assert.throws(()=>decodeCase(s));
});

test('comparison matches reordered duties by name and reports like-for-like costs',()=>{
  const base=run();
  const [first,...rest]=example.replace('180,400,43','180,400,45').split('\n');
  const current=solve(parse([first,...rest.reverse()].join('\n')),10);
  const result=compareCases(base,current);
  assert.equal(result.costDelta,500000);
  assert.equal(result.servedDelta,0);
  assert.equal(result.rows.reduce((n,x)=>n+x.afterCost,0),current.cost);
  assert.equal(result.rows.reduce((n,x)=>n+x.beforeCost,0),base.cost);
  assert.match(comparisonCsv(result,base,current,'synthetic','custom'),/Stripper,heat,142,150,250,250,250,0,10.750000,11.250000,0.500000/);
});
test('outage comparison leaves cost changes blank when coverage drops',()=>{
  const base=run(),next=run(10.1,'LP steam');
  const result=compareCases(base,next);
  assert.equal(result.servedDelta,-4500);
  assert.equal(result.costDelta,null);
  const rows=comparisonCsv(result,base,next,'synthetic','synthetic').trim().split('\r\n');
  assert.equal(rows.length,6);
  assert.ok(rows.slice(1).every(row=>row.endsWith(',')));
});
test('equal totals with a different distribution are not equivalent delivery',()=>{
  const lines=[header,'heat,A,10,20,100,','heat,B,10,20,100,','hot,Water,40,40,100,5'];
  const base=solve(parse(lines.join('\n')),10);
  const next=solve(parse([header,lines[2],lines[1],lines[3]].join('\n')),10);
  assert.equal(compareCases(base,next).servedDelta,0);
  assert.equal(compareCases(base,next).costDelta,null);
});
test('flow changes show utility substitutions at unchanged delivery',()=>{
  const calc=(a,b)=>solve(parse([header,'heat,Feed,10,20,100,',a,b].join('\n')),10);
  const base=calc('hot,Water,50,40,100,1','hot,Steam,60,50,100,2');
  const next=calc('hot,Steam,60,50,100,2','hot,Water,50,40,100,3');
  assert.equal(compareCases(base,next).servedDelta,0);
  assert.deepEqual(flowChanges(base,next).map(c=>[c.utility,c.delta,c.now]),
    [['Water',-1000,'eligible'],['Steam',1000,'eligible']]);
  assert.deepEqual(flowChanges(base,base),[]);
  const replaced=calc('hot,Other,50,40,100,1','hot,Steam,60,50,100,2');
  assert.deepEqual(flowChanges(base,replaced).map(c=>[c.was,c.now]),[['eligible','absent'],['absent','eligible']]);
});
test('each duty reconciles and CSV records both reasons for a combined outage',()=>{
  const base=run(),next=run(10.1,'LP steam'),changes=flowChanges(base,next);
  for(const row of compareCases(base,next).rows){
    assert.equal(changes.filter(c=>c.duty===row.d.name).reduce((n,c)=>n+c.delta,0),row.after-row.before);
  }
  const csv=flowCsv(changes,'synthetic','custom');
  assert.match(csv,/eligible,offline/);
  assert.match(csv,/eligible,below minimum/);
  assert.equal(csv.trim().split('\r\n').length,changes.length+1);
});
test('refuse changed loads, names, inlet temperatures and missing duties',()=>{
  for(const text of [example.replace('450,','449,'),example.replace('Feed preheat','Feed'),
    example.replace('35,85','36,85'),example.split('\n').filter(s=>!s.includes('Stripper')).join('\n')])
    assert.equal(compareCases(run(),solve(parse(text),10)),null);
});
