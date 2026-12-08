import {Board,K,uci} from './board.mjs';
const label=s=>s===1?'red':'black';
// Evidence only. No result is inferred from this subset of the competition rules.
export function repetitionEvidence(board){
 const occurrences=board.count.get(board.key)??0;
 if(occurrences<3)return {pattern:'below-threshold',occurrences,candidateLoser:null};
 const end=board.undo.length, anchors=[];
 for(let i=end-1;i>=0&&anchors.length<2;i--){
  const item=board.undo[i];
  if(!item[5])return {pattern:'incomplete-history',occurrences,candidateLoser:null};
  if(item[4]===board.key)anchors.push(i);
 }
 const unresolved=pattern=>({pattern,occurrences,candidateLoser:null});
 if(anchors.length!==2)return unresolved('incomplete-history');
 const [middle,start]=anchors,length=end-middle;
 if(length<2||length%2!==0||middle-start!==length)return unresolved('non-identical-cycles');
 const line=board.undo.slice(start);
 for(let i=0;i<length;i++){
  const a=line[i],b=line[i+length];
  if(!a[5]||!b[5]||a[3]||b[3]||a.slice(0,5).some((x,j)=>x!==b[j]))return unresolved('non-identical-cycles');
 }
 // Replay only on a scratch board. No hot-path storage or change to search values.
 const probe=new Board(board.fen());
 for(let i=line.length-1;i>=0;i--){
  const [from,to,p,cap]=line[i];
  probe.side=-probe.side;
  probe.cells[from]=p;probe.cells[to]=cap;
  if(Math.abs(p)===K)probe.kings[Math.sign(p)+1]=from;
 }
 const initial=probe.cells.map((p,q)=>p?q+1:0);
 const identities=initial.slice(),details=[],counts=[0,0],checks=[0,0];
 for(let i=0;i<line.length;i++){
  const [from,to,p]=line[i],side=probe.side,id=identities[from],move=from*90+to;
  if(probe.cells[from]!==p||!id||identities[to]||probe.positionKey()!==line[i][4])return unresolved('incomplete-history');
  identities[to]=id;identities[from]=0;
  probe.push(move,false);
  const check=probe.check(),index=side===1?0:1;
  counts[index]++;
  if(check)checks[index]++;
  if(i>=length&&details[i-length].pieceId!==id)return unresolved('piece-identities-changed');
  details.push({move:uci(move),side:label(side),pieceId:id,check});
  if((i===length-1||i===line.length-1)&&identities.some((p,q)=>p!==initial[q]))return unresolved('piece-identities-changed');
 }
 if(probe.fen()!==board.fen())return unresolved('incomplete-history');
 const redAll=checks[0]===counts[0],blackAll=checks[1]===counts[1];
 const pattern=redAll!==blackAll?'unilateral-perpetual-check':
   redAll&&blackAll?'mutual-perpetual-check':checks.some(Boolean)?'mixed-checks-unresolved':'non-check-cycle-unresolved';
 return {pattern,occurrences,cyclePlies:length,checks:{red:checks[0],black:checks[1]},
  candidateLoser:redAll!==blackAll?(redAll?'red':'black'):null,details};
}
