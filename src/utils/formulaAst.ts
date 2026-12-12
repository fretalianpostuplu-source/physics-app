import type { MathNode as StoredNode } from '../types/models';
export type Slot = MathNode[];
export type MathNode = CharNode | FuncNode | FracNode | SqrtNode | SupNode | SubNode | VecNode | AbsNode | ParenNode;
export interface CharNode { type: 'char'; value: string }
export interface FuncNode { type: 'func'; name: 'sin'|'cos'|'tg'|'ctg'|'ln'|'lg'|'log'; base?: Slot; arg: Slot }
export interface FracNode { type: 'frac'; num: Slot; den: Slot }
export interface SqrtNode { type: 'sqrt'; body: Slot; index?: Slot }
export interface SupNode { type: 'sup'; body: Slot }
export interface SubNode { type: 'sub'; body: Slot }
export interface VecNode { type: 'vec'; body: Slot }
export interface AbsNode { type: 'abs'; body: Slot }
export interface ParenNode { type: 'paren'; body: Slot }
export interface Cursor { path: string[]; index: number }
export type Direction = 'left'|'right'|'up'|'down';

export function serializeAst(nodes: Slot): string {
  return nodes.map(n => {
    switch (n.type) {
      case 'char': return n.value === '−' ? '-' : n.value;
      case 'func': return n.base !== undefined ? `${n.name}_(${serializeAst(n.base)})(${serializeAst(n.arg)})` : `${n.name}(${serializeAst(n.arg)})`;
      case 'frac': return `frac(${serializeAst(n.num)},${serializeAst(n.den)})`;
      case 'sqrt': return n.index !== undefined ? `root(${serializeAst(n.index)},${serializeAst(n.body)})` : `sqrt(${serializeAst(n.body)})`;
      case 'sup': return `^(${serializeAst(n.body)})`;
      case 'sub': return `_(${serializeAst(n.body)})`;
      case 'vec': return `vec(${serializeAst(n.body)})`;
      case 'abs': return `abs(${serializeAst(n.body)})`;
      case 'paren': return `(${serializeAst(n.body)})`;
    }
  }).join('');
}

const aliases: Record<string,string> = { alpha:'α',beta:'β',gamma:'γ',Delta:'Δ',epsilon:'ε',eta:'η',lambda:'λ',mu:'μ',nu:'ν',pi:'π',rho:'ρ',sigma:'σ',tau:'τ',phi:'φ',omega:'ω',Omega:'Ω' };
const tokenRegex = /(?:lambda|alpha|beta|gamma|Delta|epsilon|eta|nu|mu|pi|rho|sigma|tau|phi|omega|Omega|frac|sqrt|root|vec|abs|sin|cos|ctg|tg|log|ln|lg|\d+(?:\.\d+)?|[A-Za-z]|[\p{Script=Greek}]|[\p{Script=Cyrillic}]|[\s=+\-−·*,/^_()\[\]|±∞√°%])/gu;

export function deserializeAst(text: string): Slot {
  const tokens: string[]=[]; let end=0;
  for (const m of text.matchAll(tokenRegex)) { if(text.slice(end,m.index).trim()) throw new Error('Неизвестный символ формулы'); tokens.push(m[0]); end=(m.index??0)+m[0].length; }
  if(text.slice(end).trim()) throw new Error('Неизвестный символ формулы');
  let p=0; const peek=()=>tokens[p]; const take=()=>tokens[p++];
  const expect=(s:string)=>{if(take()!==s) throw new Error(`Ожидался символ ${s}`);};
  const seq=(stops:string[]=[]):Slot=>{ const a:Slot=[]; while(p<tokens.length&&!stops.includes(peek())) { const t=take();
    if(['=','+','-','−','·',','].includes(t)){a.push({type:'char',value:t});continue;}
    if(t==='^'||t==='_'){let body:Slot;if(peek()==='('){take();body=seq([')']);expect(')');}else body=[atom(take())];a.push({type:t==='^'?'sup':'sub',body});continue;}
    p--; a.push(atom());
  } return a; };
  const atom=(given?:string):MathNode=>{const t=given??take();
    if(t==='frac'){expect('(');const num=seq([',']);expect(',');const den=seq([')']);expect(')');return{type:'frac',num,den};}
    if(t==='root'){expect('(');const index=seq([',']);expect(',');const body=seq([')']);expect(')');return{type:'sqrt',index,body};}
    if(t==='sqrt'||t==='√'){let index:Slot|undefined;if(peek()==='['){take();index=seq([']']);expect(']');}if(peek()==='('){take();const body=seq([')']);expect(')');return{type:'sqrt',...(index!==undefined?{index}:{}),body};}return{type:'sqrt',...(index!==undefined?{index}:{}),body:[atom()]};}
    if(t==='vec'||t==='abs'){expect('(');const body=seq([')']);expect(')');return{type:t,body} as VecNode|AbsNode;}
    if(t==='('){const body=seq([')']);expect(')');return{type:'paren',body};}
    if(['sin','cos','tg','ctg','ln','lg','log'].includes(t)){
      let base:Slot|undefined;
      if(peek()==='_'){take();if(peek()==='('){take();base=seq([')']);expect(')');}else base=[atom()];}
      let arg:Slot;
      if(peek()==='('){take();arg=seq([')']);expect(')');}else arg=p<tokens.length?[atom()]:[];
      return{type:'func',name:t as FuncNode['name'],...(base!==undefined?{base}:{}),arg};
    }
    return{type:'char',value:aliases[t]??t};
  };
  return seq();
}

export function fromMathNodes(nodes: StoredNode[]): Slot {
  const out: Slot = [];
  for (const n of nodes) {
    if (n.type === 'symbol') {
      const body: Slot = [{ type: 'char', value: n.base }];
      if (n.sub) body.push({ type: 'sub', body: fromMathNodes(n.sub) });
      if (n.sup) body.push({ type: 'sup', body: fromMathNodes(n.sup) });
      if (n.abs) out.push({ type: 'abs', body });
      else if (n.vector) out.push({ type: 'vec', body });
      else out.push(...body);
    } else if (n.type === 'operator') out.push({ type: 'char', value: n.value === '-' ? '−' : n.value });
    else if (n.type === 'fraction') out.push({ type: 'frac', num: fromMathNodes(n.num), den: fromMathNodes(n.den) });
    else if (n.type === 'root') out.push({ type: 'sqrt', ...(n.index ? { index: fromMathNodes(n.index) } : {}), body: fromMathNodes(n.content) });
    else if (n.type === 'parens') out.push(n.kind === 'abs' ? { type: 'abs', body: fromMathNodes(n.content) } : { type: 'paren', body: fromMathNodes(n.content) });
    else out.push({ type: 'func', name: (['sin','cos','tg','ctg','ln','lg','log'].includes(n.name) ? n.name : 'ln') as FuncNode['name'], ...(n.base ? { base: fromMathNodes(n.base) } : {}), arg: fromMathNodes(n.arg) });
  }
  return out;
}

const nodeId = () => `visual_${Math.random().toString(36).slice(2, 9)}`;

function toStored(nodes: Slot): StoredNode[] {
  const out: StoredNode[] = [];
  for (const n of nodes) {
    if(n.type==='char') {
      if(['=','+','−','-','·','±'].includes(n.value)) out.push({id:nodeId(),type:'operator',value:(n.value==='−'?'-':n.value) as '+'|'-'|'±'|'·'|'='});
      else out.push({id:nodeId(),type:'symbol',base:n.value});
    } else if(n.type==='frac') out.push({id:nodeId(),type:'fraction',num:toStored(n.num),den:toStored(n.den)});
    else if(n.type==='sqrt') out.push({id:nodeId(),type:'root',...(n.index!==undefined?{index:toStored(n.index)}:{}),content:toStored(n.body)});
    else if(n.type==='paren') out.push({id:nodeId(),type:'parens',kind:'round',content:toStored(n.body)});
    else if(n.type==='abs') out.push({id:nodeId(),type:'parens',kind:'abs',content:toStored(n.body)});
    else if(n.type==='func') out.push({id:nodeId(),type:'func',name:n.name,...(n.base!==undefined?{base:toStored(n.base)}:{}),arg:toStored(n.arg)});
    else if(n.type==='vec') {const body=toStored(n.body);if(body[0]?.type==='symbol')out.push({...body[0],vector:true});else out.push({id:nodeId(),type:'parens',kind:'round',content:body});}
    else {const prev=out[out.length-1];if(prev?.type==='symbol')prev[n.type==='sup'?'sup':'sub']=toStored(n.body);else out.push({id:nodeId(),type:'parens',kind:'round',content:[],sup:toStored(n.body)});}
  }
  return out;
}

export function toMathNodes(nodes: Slot): StoredNode[] { return toStored(nodes); }
export function splitEquation(nodes: Slot): Slot[] { const parts:Slot[]=[[]]; for(const n of nodes) n.type==='char'&&n.value==='='?parts.push([]):parts[parts.length-1].push(n); return parts; }

export function normalizeSymbolKey(raw: string): string {
  let s = raw.trim();
  while (s.startsWith('|') && s.endsWith('|') && s.length > 2) s = s.slice(1, -1).trim();
  if (s.startsWith('abs(') && s.endsWith(')')) s = s.slice(4, -1).trim();
  if (s.startsWith('vec(') && s.endsWith(')')) s = s.slice(4, -1).trim();
  s = s.replace(/\^\([^)]*\)|\^[^\s_]+/g, '');
  s = s.replace(/_\([^)]*\)|_[^\s^]+/g, '');
  return s.trim();
}

function isPureNumericSlot(slot: Slot): boolean {
  return slot.length > 0 && slot.every(n => n.type === 'char' && /^[0-9.,+\-−]$/.test(n.value));
}

export function extractSymbols(nodes: Slot): Array<{tileKey:string;node:StoredNode}> {
  const found=new Map<string,{tileKey:string;node:StoredNode}>();
  const add=(tileKey:string,node:StoredNode)=>{if(tileKey&&!found.has(tileKey))found.set(tileKey,{tileKey,node});};
  const walk=(slot:Slot, vector=false)=>{
    for(let i=0;i<slot.length;i++){
      const n=slot[i];
      if(n.type==='char'){
        if(['=','+','−','-','·','±',','].includes(n.value)||/^[0-9]$/.test(n.value))continue;
        const subs:SubNode[]=[];
        while(slot[i+1]?.type==='sub'){
          const next=slot[++i];
          if(next.type==='sub')subs.push(next);
        }
        const node=toStored([{type:'char',value:n.value},...subs])[0];
        const subSuffix=subs.map(s=>`_${serializeAst(s.body)}`).join('');
        if(vector&&node?.type==='symbol')add(`vec(${n.value}${subSuffix})`,{...node,vector:true});
        else if(!vector&&node?.type==='symbol')add(`${n.value}${subSuffix}`,node);
      } else if(n.type==='frac'){walk(n.num);walk(n.den);}
      else if(n.type==='func'){if(n.base&&!isPureNumericSlot(n.base))walk(n.base);walk(n.arg);}
      else if(n.type==='vec')walk(n.body,true);
      else if(n.type==='abs')walk(n.body,vector);
      else if(n.type==='paren')walk(n.body,vector);
      else if(n.type==='sqrt'){if(n.index&&!isPureNumericSlot(n.index))walk(n.index);walk(n.body);}
      else if(n.type==='sup'){if(!isPureNumericSlot(n.body))walk(n.body);}
      else if(n.type==='sub')walk(n.body);
    }
  };
  walk(nodes);
  return [...found.values()];
}

export function makeNode(type:'char'|'frac'|'sqrt'|'sup'|'sub'|'vec'|'abs'|'paren'|'func',value='□'):MathNode {
  if(type==='char')return{type,value};if(type==='frac')return{type,num:[],den:[]};if(type==='func')return{type,name:value as FuncNode['name'],arg:[]};return{type,body:[]} as Exclude<MathNode,CharNode|FracNode|FuncNode>;
}

export function hasEmptySlot(nodes:Slot):boolean {
  return nodes.some(n=>n.type==='char'&&n.value==='□'||n.type==='frac'&&(!n.num.length||!n.den.length||hasEmptySlot(n.num)||hasEmptySlot(n.den))||n.type==='func'&&((n.base!==undefined&&(!n.base.length||hasEmptySlot(n.base)))||!n.arg.length||hasEmptySlot(n.arg))||n.type==='sqrt'&&((n.index!==undefined&&(!n.index.length||hasEmptySlot(n.index)))||!n.body.length||hasEmptySlot(n.body))||('body' in n&&n.type!=='sqrt'&&(!n.body.length||hasEmptySlot(n.body))));
}

export function getSlot(root:Slot,path:string[]):Slot {
  let slot=root;for(const part of path){const [raw,key]=part.split(':');const n=slot[Number(raw)];if(!n)return slot;
    if(n.type==='frac')slot=key==='num'?n.num:n.den;else if(n.type==='func')slot=key==='base'?(n.base??[]):n.arg;else if(n.type==='sqrt')slot=key==='index'?(n.index??[]):n.body;else if(n.type==='sup'||n.type==='sub'||n.type==='vec'||n.type==='abs'||n.type==='paren')slot=n.body;
  }return slot;
}

export function insertAt(root:Slot,cursor:Cursor,node:MathNode):Cursor {
  const slot=getSlot(root,cursor.path),at=cursor.index;slot.splice(at,0,node);
  if(node.type==='frac')return{path:[...cursor.path,`${at}:num`],index:0};
  if(node.type==='func')return node.base!==undefined&&!node.base.length?{path:[...cursor.path,`${at}:base`],index:0}:{path:[...cursor.path,`${at}:arg`],index:0};
  if(node.type==='sqrt')return node.index!==undefined&&!node.index.length?{path:[...cursor.path,`${at}:index`],index:0}:{path:[...cursor.path,`${at}:body`],index:0};
  if(node.type==='sup'&&node.body.length>0)return{...cursor,index:at+1};
  if(node.type==='sup'||node.type==='sub'||node.type==='vec'||node.type==='abs'||node.type==='paren')return{path:[...cursor.path,`${at}:body`],index:0};
  return{...cursor,index:at+1};
}

export function moveCursor(root:Slot,cursor:Cursor,direction:Direction):Cursor {
  const slot=getSlot(root,cursor.path);
  if(direction==='up'||direction==='down'){
    const last=cursor.path.at(-1);if(last){const [raw]=last.split(':');const i=Number(raw);const parent=getSlot(root,cursor.path.slice(0,-1))[i];
      if(parent?.type==='frac'){const key=direction==='up'?'num':'den';const target=parent[key];return{path:[...cursor.path.slice(0,-1),`${i}:${key}`],index:target.length};}}
  }
  const parentPath=cursor.path.slice(0,-1),lastPath=cursor.path.at(-1),[parentRaw,parentKey]=lastPath?.split(':')??[];
  if(lastPath&&parentRaw!==undefined){
    const parent=getSlot(root,parentPath)[Number(parentRaw)];
    if(parent?.type==='sqrt'){
      if(direction==='left'&&cursor.index===0)return{path:parentPath,index:Number(parentRaw)};
      if(direction==='right'&&parentKey==='index'&&parent.index!==undefined&&cursor.index>=parent.index.length)return{path:[...parentPath,`${parentRaw}:body`],index:0};
      if(direction==='right'&&parentKey==='body'&&cursor.index>=parent.body.length)return{path:parentPath,index:Number(parentRaw)+1};
    } else if(parent?.type==='func'){
      if(direction==='left'&&parentKey==='base'&&cursor.index===0)return{path:parentPath,index:Number(parentRaw)};
      if(direction==='right'&&parentKey==='base'&&parent.base!==undefined&&cursor.index>=parent.base.length)return{path:[...parentPath,`${parentRaw}:arg`],index:0};
      if(direction==='left'&&parentKey==='arg'&&cursor.index===0)return parent.base!==undefined?{path:[...parentPath,`${parentRaw}:base`],index:parent.base.length}:{path:parentPath,index:Number(parentRaw)};
      if(direction==='right'&&parentKey==='arg'&&cursor.index>=parent.arg.length)return{path:parentPath,index:Number(parentRaw)+1};
    } else if(parent?.type==='frac'){
      if(direction==='right'&&parentKey==='num'&&cursor.index>=parent.num.length)return{path:[...parentPath,`${parentRaw}:den`],index:0};
      if(direction==='left'&&parentKey==='den'&&cursor.index===0)return{path:[...parentPath,`${parentRaw}:num`],index:parent.num.length};
      if(direction==='left'&&parentKey==='num'&&cursor.index===0)return{path:parentPath,index:Number(parentRaw)};
      if(direction==='right'&&parentKey==='den'&&cursor.index>=parent.den.length)return{path:parentPath,index:Number(parentRaw)+1};
    }
  }
  if(lastPath&&parentRaw!==undefined&&direction==='left'&&cursor.index===0){const i=Number(parentRaw),parent=getSlot(root,parentPath)[i];if(parent&&parent.type!=='frac'&&parent.type!=='func')return{path:parentPath,index:i};}
  if(lastPath&&parentRaw!==undefined&&direction==='right'){const i=Number(parentRaw),parent=getSlot(root,parentPath)[i];const child=parent&&'body' in parent?parent.body:undefined;if(parent&&parent.type!=='frac'&&parent.type!=='sqrt'&&parent.type!=='func'&&child&&cursor.index>=child.length)return{path:parentPath,index:i+1};}
  if(direction==='left'&&cursor.index>0){const i=cursor.index-1,n=slot[i];
    if(n?.type==='frac')return{path:[...cursor.path,`${i}:den`],index:n.den.length};
    if(n?.type==='func')return{path:[...cursor.path,`${i}:arg`],index:n.arg.length};
    if(n?.type==='sqrt')return n.index!==undefined?{path:[...cursor.path,`${i}:index`],index:n.index.length}:{path:[...cursor.path,`${i}:body`],index:n.body.length};
    if(n?.type==='sup'||n?.type==='sub'||n?.type==='vec'||n?.type==='abs'||n?.type==='paren')return{path:[...cursor.path,`${i}:body`],index:n.body.length};
    return{...cursor,index:i};
  }
  if(direction==='right'&&cursor.index<slot.length){const i=cursor.index,n=slot[i];
    if(n?.type==='frac')return{path:[...cursor.path,`${i}:num`],index:0};
    if(n?.type==='func')return n.base!==undefined?{path:[...cursor.path,`${i}:base`],index:0}:{path:[...cursor.path,`${i}:arg`],index:0};
    if(n?.type==='sqrt')return n.index!==undefined?{path:[...cursor.path,`${i}:index`],index:0}:{path:[...cursor.path,`${i}:body`],index:0};
    if(n?.type==='sup'||n?.type==='sub'||n?.type==='vec'||n?.type==='abs'||n?.type==='paren')return{path:[...cursor.path,`${i}:body`],index:0};
    return{...cursor,index:i+1};
  }
  if(cursor.path.length){const index=Number(parentRaw);return{path:parentPath,index:direction==='left'?index:index+1};}return cursor;
}

export function backspaceAt(root:Slot,cursor:Cursor):Cursor {
  const slot=getSlot(root,cursor.path);
  const enterFraction=(path:string[],index:number,node:FracNode):Cursor=>{
    if(!node.num.length&&!node.den.length){getSlot(root,path).splice(index,1);return{path,index};}
    const key=node.den.length?'den':'num';const target=node[key];
    const nestedIndex=target.length-1,nested=target[nestedIndex];
    if(nested?.type==='frac')return enterFraction([...path,`${index}:${key}`],nestedIndex,nested);
    return{path:[...path,`${index}:${key}`],index:target.length};
  };
  if(cursor.index>0&&slot[cursor.index-1]?.type==='frac')return enterFraction(cursor.path,cursor.index-1,slot[cursor.index-1] as FracNode);
  if(cursor.index>0){slot.splice(cursor.index-1,1);return{...cursor,index:cursor.index-1};}
  if(cursor.path.length){const path=cursor.path.slice(0,-1),[raw,key]=cursor.path.at(-1)!.split(':'),index=Number(raw),parent=getSlot(root,path)[index];
    if(parent?.type==='frac'&&(key==='num'||key==='den')){
      if(!parent.num.length&&!parent.den.length){getSlot(root,path).splice(index,1);return{path,index};}
      if(key==='den'&&!parent.den.length&&parent.num.length)return{path:[...path,`${index}:num`],index:parent.num.length};
      if(key==='num'&&!parent.num.length&&parent.den.length)return{path:[...path,`${index}:den`],index:parent.den.length};
      return cursor;
    }
    if(parent?.type==='func'&&parent.base!==undefined){
      if(!parent.base.length&&!parent.arg.length){getSlot(root,path).splice(index,1);return{path,index};}
      if(key==='arg'&&!parent.arg.length&&parent.base.length)return{path:[...path,`${index}:base`],index:parent.base.length};
      if(key==='base'&&!parent.base.length&&parent.arg.length)return{path:[...path,`${index}:arg`],index:parent.arg.length};
      return cursor;
    }
    getSlot(root,path).splice(index,1);return{path,index};}return cursor;
}