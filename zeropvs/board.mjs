// Original Xiangqi mechanics. 0=a0 (red home rank), 89=i9.
export const K=1,A=2,B=3,N=4,R=5,C=6,P=7;
export const START='rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w';
const symbols=' kabnrcp', files='abcdefghi';
const X=s=>s%9,Y=s=>Math.floor(s/9);
const ok=(x,y)=>x>=0&&x<9&&y>=0&&y<10;
const palace=(x,y,side)=>x>=3&&x<=5&&(side===1?y<=2:y>=7);
const own=(y,side)=>side===1?y<=4:y>=5;
const dirs=[[1,0],[-1,0],[0,1],[0,-1]];
const diagonals=[[1,1],[1,-1],[-1,1],[-1,-1]];
const horses=[[2,1],[2,-1],[-2,1],[-2,-1],[1,2],[1,-2],[-1,2],[-1,-2]];
const rays=Array.from({length:90},(_,s)=>dirs.map(([dx,dy])=>{
  const ray=[];let x=X(s)+dx,y=Y(s)+dy;
  while(ok(x,y)){ray.push(y*9+x);x+=dx;y+=dy;}return ray;
}));
const encode=(f,t)=>f*90+t;
const keyChar=Array.from({length:15},(_,i)=>String.fromCharCode(i));
function advanceKey(key,f,t,p,side){
 const empty=keyChar[7],piece=keyChar[p+7],next=keyChar[side+1];
 if(f<t)return key.slice(0,f)+empty+key.slice(f+1,t)+piece+key.slice(t+1,90)+next;
 return key.slice(0,t)+piece+key.slice(t+1,f)+empty+key.slice(f+1,90)+next;
}
export const from=m=>Math.floor(m/90),to=m=>m%90;
const square=s=>files[X(s)]+Y(s);
export const uci=m=>m==null?'0000':square(from(m))+square(to(m));
export function parse(m){
  if(!/^[a-i][0-9][a-i][0-9]$/.test(m))throw Error('bad move: '+m);
  return encode(+m[1]*9+files.indexOf(m[0]),+m[3]*9+files.indexOf(m[2]));
}
export class Board {
 constructor(fen=START,{incrementalKey=true}={}){
  this.incrementalKey=incrementalKey;
  const [placement,turn]=fen.trim().split(/\s+/);
  const rows=placement.split('/');
  if(rows.length!==10||!['w','b','r'].includes(turn))throw Error('bad FEN');
  this.side=turn==='b'?-1:1;this.cells=new Int8Array(90);this.kings=[-1,-1, -1];
  this.undo=[];this.count=new Map();this.eval=null;
  for(let i=0;i<10;i++){
   let x=0;
   for(const ch of rows[i]){
    if(/[1-9]/.test(ch)){x+=+ch;continue;}
    const p=symbols.indexOf(ch.toLowerCase());
    if(p<1||x>=9)throw Error('bad FEN piece');
    const side=ch===ch.toUpperCase()?1:-1,s=(9-i)*9+x++;
    this.cells[s]=p*side;
    if(p===K){if(this.kings[side+1]!==-1)throw Error('duplicate general');this.kings[side+1]=s;}
   }
   if(x!==9)throw Error('bad FEN row');
  }
  for(const side of [1,-1]){
   const k=this.kings[side+1];
   if(k<0||!palace(X(k),Y(k),side))throw Error('missing or misplaced general');
  }
  this.key=this.positionKey();this.count.set(this.key,1);
 }
 positionKey(){return String.fromCharCode(...this.cells.map(p=>p+7),this.side+1);}
 fen(){
  const rows=[];for(let y=9;y>=0;y--){
   let empty=0,row='';
   for(let x=0;x<9;x++){let p=this.cells[y*9+x];
    if(!p){empty++;continue;}
    if(empty)row+=empty;empty=0;
    row+=p>0?symbols[p].toUpperCase():symbols[-p];
   }
   if(empty)row+=empty;rows.push(row);
  }
  return rows.join('/')+' '+(this.side===1?'w':'b');
 }
 push(m,history=true){
  const f=from(m),t=to(m),p=this.cells[f],cap=this.cells[t],key=this.key;
  this.undo.push([f,t,p,cap,key,history]);
  this.cells[f]=0;this.cells[t]=p;
  if(Math.abs(p)===K)this.kings[this.side+1]=t;
  if(history)this.eval?.delta(f,t,p,cap,1);
  this.side=-this.side;
  if(history){this.key=this.incrementalKey?advanceKey(key,f,t,p,this.side):this.positionKey();this.count.set(this.key,(this.count.get(this.key)??0)+1);}
 }
 pop(){
  const [f,t,p,cap,key,history]=this.undo.pop();
  if(history){const n=this.count.get(this.key);if(n===1)this.count.delete(this.key);else this.count.set(this.key,n-1);}
  this.key=key;this.side=-this.side;
  this.cells[f]=p;this.cells[t]=cap;
  if(Math.abs(p)===K)this.kings[this.side+1]=f;
  if(history)this.eval?.delta(f,t,p,cap,-1);
 }
 attacked(t,by){
  const cells=this.cells,x=X(t),y=Y(t);
  for(let i=0;i<4;i++){
   let seen=false,d=0;
   for(const s of rays[t][i]){
    d++;const p=cells[s];
    if(!p)continue;
    if(!seen){
      if(p===by*R||p===by*K&&(i>=2||d===1))return true;
      seen=true;
    }else{if(p===by*C)return true;break;}
   }
  }
  for(const [dx,dy] of horses){
   const u=x+dx,v=y+dy;
   if(ok(u,v)&&cells[v*9+u]===by*N&&!cells[(v-(Math.abs(dy)===2?Math.sign(dy):0))*9+u-(Math.abs(dx)===2?Math.sign(dx):0)])return true;
  }
  if(y-by>=0&&y-by<10&&cells[(y-by)*9+x]===by*P)return true;
  if(!own(y,by)&&((x>0&&cells[t-1]===by*P)||(x<8&&cells[t+1]===by*P)))return true;
  for(const [dx,dy] of diagonals){
   let u=x+dx,v=y+dy;
   if(ok(u,v)&&palace(x,y,by)&&cells[v*9+u]===by*A)return true;
   u+=dx;v+=dy;
   if(ok(u,v)&&own(y,by)&&cells[v*9+u]===by*B&&!cells[(y+dy)*9+x+dx])return true;
  }
  return false;
 }
 check(side=this.side){return this.attacked(this.kings[side+1],-side);}
 pseudo(captures=false,firstLegal=false){
  const out=firstLegal?null:[],cells=this.cells,side=this.side;
  const emit=(from,to)=>{
   const m=encode(from,to);
   if(!firstLegal){out.push(m);return false;}
   this.push(m,false);
   try{return !this.check(side);}finally{this.pop();}
  };
  for(let s=0;s<90;s++){
   const p=side*cells[s];if(p<=0)continue;
   const x=X(s),y=Y(s);
   const add=(u,v)=>{
    if(!ok(u,v))return;
    const t=v*9+u,q=cells[t]*side;
    return q<=0&&q!==-K&&(!captures||q<0)&&emit(s,t);
   };
   if(p===R||p===C){
    for(const ray of rays[s]){
     let screen=false;
     for(const t of ray){
      const q=cells[t]*side;
      if(!screen){
       if(!q){if(!captures&&emit(s,t))return true;continue;}
       if(p===R){if(q<0&&q!==-K&&emit(s,t))return true;break;}
       screen=true;
      }else if(q){if(q<0&&q!==-K&&emit(s,t))return true;break;}
     }
    }
   }else if(p===K||p===A){
    for(const [dx,dy] of p===K?dirs:diagonals)if(palace(x+dx,y+dy,side)&&add(x+dx,y+dy))return true;
   }else if(p===B){
    for(const [dx,dy] of diagonals)if(own(y+2*dy,side)&&!cells[(y+dy)*9+x+dx]&&add(x+2*dx,y+2*dy))return true;
   }else if(p===N){
    for(const [dx,dy] of horses)
     if(!cells[(y+(Math.abs(dy)===2?Math.sign(dy):0))*9+x+(Math.abs(dx)===2?Math.sign(dx):0)]&&add(x+dx,y+dy))return true;
   }else if(p===P){
    if(add(x,y+side))return true;
    if(!own(y,side)&&(add(x-1,y)||add(x+1,y)))return true;
   }
  }
  return firstLegal?false:out;
 }
 legal(captures=false){
  const side=this.side,out=[];
  for(const m of this.pseudo(captures)){
   this.push(m,false);if(!this.check(side))out.push(m);this.pop();
  }
  return out;
 }
 hasLegal(){return this.pseudo(false,true);}
 play(m){if(typeof m==='string')m=parse(m);if(!this.legal().includes(m))throw Error('illegal: '+uci(m));this.push(m);}
}
export function perft(board,depth){
 if(depth===0)return 1;
 const moves=board.legal();if(depth===1)return moves.length;
 let total=0;
 for(const move of moves){board.push(move,false);total+=perft(board,depth-1);board.pop();}
 return total;
}

