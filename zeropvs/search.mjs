import {repetitionEvidence} from './repetition.mjs';
import {K,from,to,uci} from './board.mjs';

// Browser equivalent of the strict invariant checks used by the stock evaluator.
function assert(condition){if(!condition)throw new Error('ZeroPVS invariant failed');}
assert.equal=(left,right)=>assert(Object.is(left,right));
const token=new Int32Array(90*15);
let roll=0x218f6ae9;
function next(){
 roll^=roll<<13;roll^=roll>>>17;roll^=roll<<5;return roll|0;
}
for(let i=0;i<token.length;i++)if(i%15!==7)token[i]=next();
const turn=next();
function createExactScopedRepetition(b,mask=0xffffffff,stats=null){
 assert(Number.isSafeInteger(mask)&&mask>=0&&mask<=0xffffffff);
 assert.equal(b.key,b.positionKey());
 assert(b.eval&&typeof b.eval.delta==='function');
 const base=b.undo.length,origin=b.key,counts=b.count,bag=new Map(),positions=new Int32Array(64);
 const originalCount=counts.size;
 function hash(key){
  assert(key.length===91);
  let x=key.charCodeAt(90)===2?turn:0;
  for(let i=0;i<90;i++)x^=token[i*15+key.charCodeAt(i)];
  return x&mask;
 }
 function enter(h){bag.set(h,(bag.get(h)??0)+1);}
 for(const [key,n] of counts){
  const h=hash(key);bag.set(h,(bag.get(h)??0)+n);
 }
 let level=0,cur=hash(origin),collisionChecks=0,repeats=0;
 positions[0]=cur;
 function push(m){
  const f=from(m),t=to(m),p=b.cells[f],cap=b.cells[t];
  b.push(m,false);
  b.eval.delta(f,t,p,cap,1);
  cur=(cur^token[f*15+p+7]^token[t*15+p+7]^token[t*15+cap+7]^turn)&mask;
  positions[++level]=cur;enter(cur);
 }
 function pop(){
  const last=b.undo.at(-1),n=bag.get(cur);
  if(n===1)bag.delete(cur);else bag.set(cur,n-1);
  b.pop();
  b.eval.delta(last[0],last[1],last[2],last[3],-1);
  cur=positions[--level];
 }
 function third(){
  if((bag.get(cur)??0)<3)return false;
  collisionChecks++;
  // Root history already contains the root plus its actual earlier states.
  // Count current speculative node once, then its scoped ancestors only.
  const key=b.positionKey();
  let n=(counts.get(key)??0)+(level>0?1:0);
  if(n>=3){repeats++;return true;}
  if(level<2)return false;
  const cells=Int8Array.from(b.cells);
  for(let h=level;h>1;h--){
   const [f,t,p,cap]=b.undo[base+h-1];
   cells[f]=p;cells[t]=cap;
   const earlier=h-1;
   if(((level-earlier)&1)||positions[earlier]!==cur)continue;
   let equal=true;
   for(let i=0;i<90;i++)if(cells[i]!==b.cells[i]){equal=false;break;}
   if(equal&&++n>=3){repeats++;return true;}
  }
  return false;
 }
 function done(){
  assert.equal(base,b.undo.length);assert.equal(level,0);
  assert.equal(b.key,origin);assert.equal(counts.size,originalCount);assert.equal(b.count,counts);
  if(stats)Object.assign(stats,{collisionChecks,repeats});
 }
 return {push,pop,third,done};
}

const weights=[0,0,110,110,310,620,335,85];
const table=Array.from({length:15},(_,i)=>{
 const p=i-7,sign=Math.sign(p),k=Math.abs(p);
 return Int16Array.from({length:90},(_,q)=>{
  const y=Math.floor(q/9),x=q%9;
  return sign*(weights[k]+(k===7?(sign===1?y:9-y)*11:0)+(k===4?3*(4-Math.abs(x-4)):0));
 });
});
const contribution=(p,q)=>table[p+7][q];
function tracker(board){
 let red=0;
 for(let q=0;q<90;q++)red+=contribution(board.cells[q],q);
 function delta(f,t,p,cap,d){
  red+=d*(contribution(p,t)-contribution(p,f)-contribution(cap,t));
 }
 return {delta,read:board=>board.side*red};
}

const ranks=Int8Array.of(0,6,12,18,24,27,27,24,18,10);
const rankSign=Array.from({length:15},(_,k)=>Int8Array.from({length:90},(_,i)=>{
 const p=k-7,y=(i/9)|0;
 return p===4?ranks[y]:p===-4?-ranks[9-y]:0;
}));
function knightRank(b){
 let sum=0;for(let i=0;i<90;i++)sum+=rankSign[b.cells[i]+7][i];return b.side*sum;
}
function trackerKnightRank(b){
 const base=tracker(b);
 let extra=b.side*knightRank(b);
 return {
  delta(f,t,p,cap,d){
   base.delta(f,t,p,cap,d);
   if(p===4||p===-4||cap===4||cap===-4){
    const a=rankSign[p+7],z=rankSign[cap+7];
    extra+=d*(a[t]-a[f]-z[t]);
   }
  },
  read(b){return base.read(b)+b.side*extra;},
 };
}
const val=[0,0,110,110,310,620,335,85];
const MATE=30000,INF=32000;
const STOP=Symbol();
function material(board){
 let s=0;
 for(let q=0;q<90;q++){
  const p=board.cells[q];if(!p)continue;
  const sign=Math.sign(p),k=Math.abs(p), y=Math.floor(q/9), x=q%9;
  s+=sign*(val[k]+(k===7?(sign===1?y:9-y)*11:0)+(k===4?3*(4-Math.abs(x-4)):0));
 }
 return board.side*s;
}
function makeOrder(slab,kind){
 return function ordered(b,moves){
  const len=moves.length;
  if(len<=1)return moves;
  const a=kind==='typed'&&len<=slab.length?slab.subarray(0,len):moves;
  for(let i=0;i<len;i++){
   const m=moves[i],victim=b.cells[to(m)];
   const priority=victim?16*val[Math.abs(victim)]-val[Math.abs(b.cells[from(m)])]:0;
   a[i]=(m-(priority<<13));
  }
  if(a===moves)a.sort(ascending);else a.sort();
  for(let i=0;i<len;i++)moves[i]=a[i]&8191;
  return moves;
 };
}
function ascending(a,b){return a-b;}
// Reference alpha-beta and null-window PVS share exactly the same leaf and move ordering.
function stockSearch(b,{depth=3,nodes=Infinity,ms=Infinity,pvs=true,evaluate=material,iterative=true,fastLeaf=true,qDepth=0,qChecks=false,priorRoot=true,killer=true,trace=null,rescue=false,orderMode="typed",keepSixPlyBound=true,scopeRep=false,hashMask=0xffffffff,repStats=null,ignoreShortCapturedHistory=true,skipStats=null,onLayer=null}={}){
 if(!Number.isInteger(depth)||depth<1||depth>32||!(nodes>=0)||!(ms>=0))throw Error('invalid budget');
 if(!Number.isInteger(qDepth)||qDepth<0||qDepth>6)throw Error('invalid qDepth');
 if((b.count.get(b.key)??0)>=3)return {status:'unresolved-repetition',move:null,score:null,depth:0,nodes:0,repetition:repetitionEvidence(b)};
 const until=ms===Infinity?Infinity:performance.now()+ms;
 if(scopeRep&&b.eval?.read!==evaluate)throw Error('exact scoped repetition requires its own material reader');
 const scope=scopeRep?createExactScopedRepetition(b,hashMask,repStats):null;
 const skipOn=!!scope&&ignoreShortCapturedHistory;
 let bypass=0,limitAfter=0,entries=0,fastPlies=0,maxBypass=0;
 const pushPlain=scope?scope.push:m=>b.push(m),popPlain=scope?scope.pop:()=>b.pop();
 function push(m,remaining=-1){
  if(!skipOn)return pushPlain(m);
  const t=to(m),cap=b.cells[t];
  if(!bypass&&!(cap&&remaining>=0&&remaining<=7))return pushPlain(m);
  const p=from(m),raw=b.cells[p];
  if(!bypass){limitAfter=remaining;entries++;}
  if(bypass+1>limitAfter+1)throw Error('repetition-free suffix exceeded certified horizon');
  b.push(m,false);b.eval.delta(p,t,raw,cap,1);
  bypass++;fastPlies++;if(bypass>maxBypass)maxBypass=bypass;
 }
 function pop(){
  if(!bypass)return popPlain();
  const last=b.undo.at(-1);b.pop();b.eval.delta(last[0],last[1],last[2],last[3],-1);bypass--;
 }
 const conventionalThird=scope?scope.third:()=>((b.count.get(b.key)??0)>=3);
 const third=skipOn?()=>bypass===0&&conventionalThird():conventionalThird;
 let n=0,researches=0,attempt=0,firstChild=null,rescueCandidate=null,narrowDefense=null,rootChoice=null;
 const firstByPly=new Int16Array(64).fill(-1),secondByPly=new Int16Array(64).fill(-1);
 function prioritize(moves,ply){
  if(!killer||firstByPly[ply]<0)return moves;
  let front=0;
  while(front<moves.length&&b.cells[to(moves[front])])front++;
  for(const m of [firstByPly[ply],secondByPly[ply]]){
   if(m<0||b.cells[to(m)])continue;
   const i=moves.indexOf(m,front);
   if(i<0)continue;
   if(i>front){moves.splice(i,1);moves.splice(front,0,m);}
   front++;
  }
  return moves;
 }
 function remember(m,ply){
  if(firstByPly[ply]!==m){secondByPly[ply]=firstByPly[ply];firstByPly[ply]=m;}
 }
 if(!['typed','packed'].includes(orderMode))throw Error('bad ordering mode');
 const ordered=makeOrder(orderMode==='typed'?new Int32Array(192):null,orderMode);
 const rootMoves=ordered(b,b.legal());
 if(!rootMoves.length)return {status:'loss-no-legal-move',move:null,score:-MATE,depth:0,nodes:0};
 const visit=until===Infinity
  ?()=>{if(n>=nodes)throw STOP;n++;}
  :()=>{if(n>=nodes||performance.now()>=until)throw STOP;n++;};
 const stat=b=>Math.max(-25000,Math.min(25000,evaluate(b)));
 function quiet(left,evades,a,z,ply,visitNode,allowCheck){
  if(visitNode)visit();
  if(third())return 0;
  const checked=b.check();
  let best=-INF,list;
  if(checked&&!!(left||evades)){
   list=b.legal();
   if(!list.length)return -MATE+ply;
  }else{
   if(checked)return b.hasLegal()?0:-MATE+ply; // pending beyond the permitted evasion horizon
   best=stat(b);
   if(!left||best>=z)return b.hasLegal()?best:-MATE+ply;
   if(best>a)a=best;
   list=b.legal(!allowCheck);
   // Any legal capture proves the mover is not stalemated. Generating all
   // legal moves in check-probing mode proves the converse with an empty list.
   if(!list.length&&(!allowCheck?!b.hasLegal():true))return -MATE+ply;
  }
  const moves=ordered(b,list);
  for(const m of moves){
   const nonCapture=!b.cells[to(m)];
   const qRemain=Math.max(0,left-1)+(left?evades:evades-1);
   push(m,qRemain);let score;
   if(allowCheck&&!checked&&nonCapture&&!b.check()){pop();continue;}
   try{score=-quiet(Math.max(0,left-1),left?evades:evades-1,-z,-a,ply+1,true,allowCheck&&(checked||!nonCapture));}
   finally{pop();}
   if(score>best)best=score;
   if(best>a)a=best;
   if(a>=z)break;
  }
  return best;
 }
 function go(d,a,z,ply,moves){
  visit();
  // A provisional search value, explicitly NOT a final rules verdict or training label.
  if(third())return 0;
  if(!d&&qDepth)return quiet(qDepth,2,a,z,ply,false,qChecks);
  if(!d&&fastLeaf)return b.hasLegal()
    ?Math.max(-25000,Math.min(25000,evaluate(b))):-MATE+ply;
  moves??=prioritize(ordered(b,b.legal()),ply);
  if(!moves.length)return -MATE+ply;
  if(!d)return Math.max(-25000,Math.min(25000,evaluate(b)));
  let top=-INF,best=null;
  for(const m of moves){
   const isQuiet=!b.cells[to(m)];
   const alpha=a,isFirst=best===null;
   push(m,d-1+(qDepth?qDepth+2:0));
   let score;
   try{
    if(pvs&&best!==null&&z>a+1){
     score=-go(d-1,-a-1,-a,ply+1);
     if(score>a&&score<z){
      // The null-window child finished and proved a bound strictly better
      // than the known six-ply loss. Keep the first such defense, before its
      // full-window scoring can consume the remaining budget.
      if(keepSixPlyBound&&rescue&&ply===0&&attempt>=6&&firstChild?.score===-MATE+6&&a===firstChild.score&&!narrowDefense)
       narrowDefense={move:uci(m),lowerBound:score,nodes:n};
      researches++;score=-go(d-1,-z,-a,ply+1);
     }
    }else score=-go(d-1,-z,-a,ply+1);
   }finally{pop();}
   if(ply===0&&(trace||rescue)){
    const row={move:uci(m),score,exact:isFirst||score>alpha,nodes:n,depth:attempt};
    if(trace)trace.push(row);
    if(isFirst)firstChild=row;
    else if(row.exact&&row.score>-MATE+4&&(!rescueCandidate||row.score>rescueCandidate.score))
     rescueCandidate=row;
   }
   if(score>top){top=score;best=m;}
   if(top>a)a=top;
   if(a>=z){if(killer&&ply>0&&isQuiet)remember(m,ply);break;}
  }
  if(ply===0)rootChoice=best;
  return top;
 }
 let best={move:uci(rootMoves[0]),score:null,depth:0},aborted=false;
 try{
  for(let d=iterative?1:depth;d<=depth;d++){
   attempt=d;firstChild=null;rescueCandidate=null;narrowDefense=null;
   rootChoice=null;
   const score=go(d,-INF,INF,0,rootMoves),m=rootChoice;
   best={move:uci(m),score,depth:d};
   onLayer?.({...best,nodes:n});
   if(priorRoot&&d<depth){
    const i=rootMoves.indexOf(m);
    if(i>0){rootMoves.splice(i,1);rootMoves.unshift(m);}
   }
   if(Math.abs(score)>=MATE-32)break;
  }
 }catch(err){if(err!==STOP)throw err;aborted=true;}
 if(bypass)throw Error("capture suffix failed to unwind");
 if(scope)scope.done();
 if(skipStats)Object.assign(skipStats,{entries,fastPlies,maxBypass});
 if(rescue&&aborted&&attempt>=4&&best.depth===attempt-1&&firstChild?.move===best.move&&
  firstChild.exact&&firstChild.score>=-MATE&&firstChild.score<=-MATE+4&&rescueCandidate)
  return {status:'partial-root-rescue',move:rescueCandidate.move,score:null,depth:best.depth,nodes:n,researches,
   rescue:{attempt,previous:best.move,previousScore:firstChild.score,partialCandidateScore:rescueCandidate.score}};
 if(keepSixPlyBound&&rescue&&aborted&&attempt>=6&&best.depth===attempt-1&&firstChild?.move===best.move&&
  firstChild.exact&&firstChild.score===-MATE+6&&narrowDefense)
  return {status:'partial-root-defense-bound',move:narrowDefense.move,score:null,depth:best.depth,nodes:n,researches,
   rescue:{attempt,previous:best.move,previousScore:firstChild.score,partialLowerBound:narrowDefense.lowerBound,
    proofNodes:narrowDefense.nodes}};
 return {status:best.depth?'ok':'budget-before-first-depth',...best,nodes:n,researches};
}

// Browser entry. Keep the pinned self-developed pure-JS search options.
export function search(board, {depth=3,nodes=Infinity,ms=Infinity,qDepth=2,onIteration=null}={}){
 if(board.eval!=null)throw new Error('ZeroPVS requires an unattached board evaluator');
 const evaluator=trackerKnightRank(board),previous=board.eval;
 board.eval=evaluator;
 try{
   return stockSearch(board,{depth,nodes,ms,qDepth,scopeRep:true,iterative:true,
     rescue:false,killer:true,keepSixPlyBound:true,qChecks:false,
     evaluate:evaluator.read,onLayer:onIteration});
 }finally{board.eval=previous;}
}
