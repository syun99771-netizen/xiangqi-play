import {repetitionEvidence} from './repetition.mjs';
import {K,from,to,uci} from './board.mjs';
const val=[0,0,110,110,310,620,335,85];
const MATE=30000,INF=32000;
const STOP=Symbol();
export function material(board){
 let s=0;
 for(let q=0;q<90;q++){
  const p=board.cells[q];if(!p)continue;
  const sign=Math.sign(p),k=Math.abs(p), y=Math.floor(q/9), x=q%9;
  s+=sign*(val[k]+(k===7?(sign===1?y:9-y)*11:0)+(k===4?3*(4-Math.abs(x-4)):0));
 }
 return board.side*s;
}
function ordered(b,moves){
 return moves.map(m=>[m,16*val[Math.abs(b.cells[to(m)])]-val[Math.abs(b.cells[from(m)])]*(b.cells[to(m)]!==0)])
  .sort((a,b)=>b[1]-a[1]||a[0]-b[0]).map(([m])=>m);
}
// Reference alpha-beta and null-window PVS share exactly the same leaf and move ordering.
export function search(b,{depth=3,nodes=Infinity,ms=Infinity,pvs=true,evaluate=material,iterative=true,fastLeaf=true,qDepth=0,qChecks=false,onIteration=null}={}){
 if(!Number.isInteger(depth)||depth<1||depth>32||!(nodes>=0)||!(ms>=0))throw Error('invalid budget');
 if(!Number.isInteger(qDepth)||qDepth<0||qDepth>6)throw Error('invalid qDepth');
 if((b.count.get(b.key)??0)>=3)return {status:'unresolved-repetition',move:null,score:null,depth:0,nodes:0,repetition:repetitionEvidence(b)};
 const until=performance.now()+ms;
 let n=0,researches=0;
 const rootMoves=ordered(b,b.legal());
 if(!rootMoves.length)return {status:'loss-no-legal-move',move:null,score:-MATE,depth:0,nodes:0};
 const visit=()=>{if(n>=nodes||performance.now()>=until)throw STOP;n++;};
 const stat=b=>Math.max(-25000,Math.min(25000,evaluate(b)));
 function quiet(left,evades,a,z,ply,visitNode,allowCheck){
  if(visitNode)visit();
  if((b.count.get(b.key)??0)>=3)return 0;
  if(!b.hasLegal())return -MATE+ply;
  const checked=b.check();
  let best=-INF;
  if(checked){
   if(!left&&!evades)return 0; // unresolved horizon, never pretend a checked player can stand pat
  }else{
   best=stat(b);
   if(!left||best>=z)return best;
   if(best>a)a=best;
  }
  const moves=ordered(b,b.legal(!checked&&!allowCheck));
  for(const m of moves){
   const nonCapture=!b.cells[to(m)];
   b.push(m);let score;
   if(allowCheck&&!checked&&nonCapture&&!b.check()){b.pop();continue;}
   try{score=-quiet(Math.max(0,left-1),left?evades:evades-1,-z,-a,ply+1,true,allowCheck&&(checked||!nonCapture));}
   finally{b.pop();}
   if(score>best)best=score;
   if(best>a)a=best;
   if(a>=z)break;
  }
  return best;
 }
 function go(d,a,z,ply,moves){
  visit();
  // A provisional search value, explicitly NOT a final rules verdict or training label.
  if((b.count.get(b.key)??0)>=3)return [0,null];
  if(!d&&qDepth)return [quiet(qDepth,2,a,z,ply,false,qChecks),null];
  if(!d&&fastLeaf)return b.hasLegal()
    ?[Math.max(-25000,Math.min(25000,evaluate(b))),null]:[-MATE+ply,null];
  moves??=ordered(b,b.legal());
  if(!moves.length)return [-MATE+ply,null];
  if(!d)return [Math.max(-25000,Math.min(25000,evaluate(b))),null];
  let top=-INF,best=null;
  for(const m of moves){
   b.push(m);
   let score;
   try{
    if(pvs&&best!==null&&z>a+1){
     score=-go(d-1,-a-1,-a,ply+1)[0];
     if(score>a&&score<z){researches++;score=-go(d-1,-z,-a,ply+1)[0];}
    }else score=-go(d-1,-z,-a,ply+1)[0];
   }finally{b.pop();}
   if(score>top){top=score;best=m;}
   if(top>a)a=top;
   if(a>=z)break;
  }
  return [top,best];
 }
 let best={move:uci(rootMoves[0]),score:null,depth:0};
 try{
  for(let d=iterative?1:depth;d<=depth;d++){
   const [score,m]=go(d,-INF,INF,0,rootMoves);
   best={move:uci(m),score,depth:d};
   onIteration?.({...best,nodes:n,researches});
   if(Math.abs(score)>=MATE-32)break;
  }
 }catch(err){if(err!==STOP)throw err;}
 return {status:best.depth?'ok':'budget-before-first-depth',...best,nodes:n,researches};
}
