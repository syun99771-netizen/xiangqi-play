import {Board} from './board.mjs';
import {search} from './search.mjs?v=0.1.22-web';

self.onmessage=({data:{id,moves,mode,seconds,depth}})=>{
 const emit=(type,payload)=>self.postMessage({id,type,...payload});
 try{
  if(!Array.isArray(moves)||!['timed','depth','infinite'].includes(mode))throw Error('无法识别分析请求');
  const board=new Board();
  for(const move of moves) board.play(move);
  const start=performance.now();
  const result=search(board,{
   qDepth:2,depth:mode==='depth'?depth:32,ms:mode==='timed'?seconds*1000:Infinity,
   onIteration:result=>emit('depth',{result})
  });
  emit('done',{result:{...result,elapsed:Math.round(performance.now()-start)}});
 }catch(error){emit('error',{message:error.message});}
};
