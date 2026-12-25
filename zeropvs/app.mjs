import {Board,parse,uci,from,to} from './board.mjs';
import {names,black,notation} from './notation.mjs';
const get=id=>document.getElementById(id), status=text=>{get('status').textContent=text;};
let board=new Board(), history=[], selected=null, last=null, worker=null, serial=0, latest=null, pending=false, timer;
let options;
const side=()=>Number(get('side').value);
function paint(){
 const targets=selected===null?[]:board.legal().filter(m=>from(m)===selected).map(to);
 const pool=document.createDocumentFragment();
 for(let i=0;i<90;i++){
  const n=side()===1?Math.floor((89-i)/9)*9+i%9:Math.floor(i/9)*9+8-i%9;
  const coord=String.fromCharCode(97+n%9)+Math.floor(n/9);
  const piece=board.cells[n],name=(piece>0?names:black)[Math.abs(piece)];
  const b=document.createElement('button');
  b.className=['square',piece>0?'red':'',n===selected?'selected':'',targets.includes(n)?'target':'',last?.includes(n)?'last':''].filter(Boolean).join(' ');
  b.dataset.coord=coord;
  b.setAttribute('aria-label',coord+' '+(piece?(piece>0?'红':'黑')+name:'空位'));
  b.setAttribute('aria-pressed',String(n===selected)); b.onclick=()=>tap(n);
  if(piece){const span=document.createElement('span');span.className='piece';span.textContent=name;b.append(span);}
  pool.append(b);
 }
 get('board').replaceChildren(pool);
 get('moves').replaceChildren();
 for(const [i,move] of history.entries()){
  if(i%2===0){const row=get('moves').insertRow();row.insertCell().textContent=String(i/2+1);row.insertCell();row.insertCell();}
  const rows=get('moves').rows;
  rows[rows.length-1].cells[1+i%2].textContent=move.text;
 }
}
function terminal(){
 if(!board.hasLegal()){status((board.side===1?'黑方':'红方')+(board.check()?'胜 · 将死':'胜 · 困毙'));return true;}
 if((board.count.get(board.key)??0)>=3){status('重复局面 · 暂停待判（不自动记和）');return true;}
 return false;
}
function play(m){
 const code=typeof m==='string'?parse(m):m, text=notation(board,code);
 board.play(code);
 history.push({uci:uci(code),text});
 last=[from(code),to(code)];selected=null;paint();advance();
}
function tap(pos){
 if(pending||board.side!==side()||terminal())return;
 if(board.cells[pos]*side()>0){selected=selected===pos?null:pos;paint();return;}
 if(selected===null)return;
 const m=board.legal().find(m=>from(m)===selected&&to(m)===pos);
 if(m===undefined){status('请选择标记的合法落点');return;}
 clearRows();play(m);
}
function clearRows(){get('depths').replaceChildren();get('stats').textContent='等待引擎思考';latest=null;}
function terminate(){
 serial++;if(worker)worker.terminate();worker=null;
 clearTimeout(timer);pending=false;get('stop').disabled=true;
}
function fail(msg){
 terminate();status('引擎未完成：'+msg);get('retry').hidden=false;
}
function stats(result){
 return '完成 '+result.depth+' 层 · '+result.nodes.toLocaleString()+' 节点'+(result.elapsed===undefined?'':' · '+result.elapsed+' 毫秒');
}
function commit(result){
 terminate();get('retry').hidden=true;
 if(!result?.move){fail('尚未完成一层，可以重试');return;}
 get('stats').textContent=stats(result)+(result.depth===0?' · 使用合法备用着法':'');
 try{play(result.move);}catch(err){fail(err.message);}
}
function configure(){
 const mode=get('mode').value;
 get('seconds-label').hidden=mode!=='timed';
 get('depth-label').hidden=mode!=='depth';
 return {mode,depth:Number(get('depth').value),seconds:Number(get('seconds').value)};
}
function advance(){
 if(terminal())return;
 if(board.side===side()){status('轮到你了'+(board.check()?' · 正在被将军':''));return;}
 options=configure();
 const {mode,depth,seconds}=options;
 if(mode==='depth'&&(!Number.isInteger(depth)||depth<1||depth>32)){fail('层数须为 1–32 的整数');return;}
 if(mode==='timed'&&(!Number.isFinite(seconds)||seconds<0.1||seconds>60)){fail('秒数须在 0.1–60 之间');return;}
 clearRows();pending=true;get('stop').disabled=false;get('retry').hidden=true;status('引擎正在思考…');
 const id=++serial;
 try{
  worker=new Worker(new URL('./worker.mjs?v=0.1.22-web',import.meta.url),{type:'module'});
  worker.onerror=e=>{if(id===serial)fail(e.message||'浏览器未能加载计算模块');};
  worker.onmessage=({data})=>{
   if(id!==serial||data.id!==id)return;
   if(data.type==='error'){fail(data.message);return;}
   const r=data.result;
   if(data.type==='depth'){
    if(!r.move||r.depth!==(latest?.depth??0)+1)return;
    try{
     const row=get('depths').insertRow();row.insertCell().textContent=String(r.depth);
     row.insertCell().textContent=notation(board,parse(r.move));row.insertCell().textContent=r.nodes.toLocaleString();latest=r;get('stats').textContent=stats(r);
    }catch(e){fail(e.message);}
   }else if(data.type==='done'){
    if(options.mode==='infinite'){
     clearTimeout(timer);worker?.terminate();worker=null;latest=r;
     status('已搜到'+r.depth+'层（到达搜索上限或发现杀棋），点「停止并落子」');
    }else commit(r);
   }
  };
  if(mode==='timed')timer=setTimeout(()=>fail('搜索超时，请重试'),seconds*1000+10000);
  worker.postMessage({id,moves:history.map(x=>x.uci),...options});
 }catch(e){fail(e.message);}
}
function restart(){
 terminate();board=new Board();history=[];last=null;selected=null;clearRows();
 get('retry').hidden=true;paint();advance();
}
get('stop').onclick=()=>{if(pending)commit(latest);};
get('restart').onclick=restart;
get('side').onchange=restart;
get('mode').onchange=()=>{configure();if(pending){terminate();advance();}};
get('retry').onclick=()=>{terminate();advance();};
configure();restart();
