import {from,to,uci} from './board.mjs';
export const names=['','帅','仕','相','马','车','炮','兵'],black=['','将','士','象','马','车','炮','卒'];
const chinese=['','一','二','三','四','五','六','七','八','九'];
export function notation(board,move){
 const f=from(move),t=to(move),p=board.cells[f],side=Math.sign(p),kind=Math.abs(p);
 const col=q=>q%9, row=q=>Math.floor(q/9);
 const number=n=>side===1?chinese[n]:String(n);
 const file=q=>number(side===1?9-col(q):col(q)+1);
 const same=[];
 for(let q=col(f);q<90;q+=9)if(board.cells[q]===p)same.push(q);
 if(side===1)same.reverse();
 const i=same.indexOf(f), prefix=same.length===2?(i?'后':'前'):same.length===3?['前','中','后'][i]:null;
 const subject=(side===1?names:black)[kind];
 // 多于三枚同路时附坐标，避免棋谱记号有歧义。
 const first=prefix?prefix+subject:subject+file(f);
 const advance=(row(t)-row(f))*side;
 const action=advance===0?'平':advance>0?'进':'退';
 const dest=advance===0||[2,3,4].includes(kind)?file(t):number(Math.abs(advance));
 return first+action+dest+(same.length>3?'（'+uci(move)+'）':'');
}
