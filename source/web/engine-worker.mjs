// Browser default: the archived ALG-r6 search, with no model acquisition.
import {runAlgorithmSearch} from './algorithm-core.mjs';
self.onmessage=({data})=>{
 const id=data?.id;
 try {
  // Keep the existing Worker ready event so the app's search clock is unchanged.
  self.postMessage({type:'model-phase',id,stage:'ready'});
  const result=runAlgorithmSearch(data?.request,{onInfo:info=>self.postMessage({type:'info',id,info})});
  self.postMessage({type:'result',id,result});
 } catch(e) {self.postMessage({type:'error',id,error:String(e?.message||e)});}
};
