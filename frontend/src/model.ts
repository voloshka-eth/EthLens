export type Category = 'all' | 'eth' | 'erc20';
export type Direction = 'both' | 'in' | 'out';
export interface Node { id:string; address:string; depth?:number; expanded?:boolean; manual?:boolean }
export interface Edge {
  id:string; source:string; target:string; hash:string; blockNumber:string; timestamp:string|null;
  category:'external'|'internal'|'erc20'; tokenAddress:string|null; symbol:string|null;
  decimals:number|null; amountRaw:string|null; amount:string|null;
}
export interface Page {nextPageKey:string|null; hasMore:boolean}
export interface Pagination {incoming:Page|null; outgoing:Page|null}
export interface Graph {
  chainId:number; rootAddress:string; nodes:Node[]; edges:Edge[]; pagination?:Pagination;
  expansions?:{address:string;depth:number;pagination:Pagination}[];
  stats?:{hasMoreTransfers?:boolean;truncatedByBudget?:boolean;skippedTransfers?:number};
}
export interface Transaction {
  chainId:number; hash:string; from:string; to:string|null; valueWei:string; valueEth:string;
  blockNumber:string|null;gasLimit:string;gasPriceWei:string|null; nonce:number; input:string;type:string;
  receipt:{status:'success'|'reverted'|'unknown';feeEth:string|null;gasUsed:string|null;executionFeeWei:string|null;blobFeeWei:string|null;contractAddress:string|null}|null;
  tokenTransfers:{tokenAddress:string;symbol:string|null;from:string;to:string;amount:string|null;amountRaw:string;logIndex:number}[]|null;
}
export interface WalletPage extends Page {
  transfers:(Omit<Edge,'source'|'target'> & {from:string;to:string|null;direction:string})[];
}
export interface Balance {address:string;balanceEth:string;chainId:number}
export interface Query {category:Category;direction:Direction;depth:number;limit:number;maxExpansions:number}
export interface Snapshot {
  version:1; name:string; graph:Graph; query:Query; selection:string; target:string; tx:Transaction|null; notes:string;
  annotations:Record<string,{label:string;color:string;cluster:string}>;
  edgeId?:string;
  sample?:boolean;
  links?:{from:string;to:string}[];
  removedNodes?:string[];
}
export const defaults:Query = {category:'all',direction:'both',depth:2,limit:10,maxExpansions:8};
export const addr = /^0x[0-9a-f]{40}$/i, hash = /^0x[0-9a-f]{64}$/i;
export const validTarget = (value:string) => addr.test(value) || hash.test(value);
export function parseTarget(raw:string):string|null {
  const text=raw.trim();
  if(validTarget(text))return text.toLowerCase();
  if(text.length>2048)return null;
  try{
    const url=new URL(text);
    if(url.protocol!=='https:'&&url.protocol!=='http:')return null;
    if(['etherscan.io','www.etherscan.io','eth.blockscout.com'].includes(url.hostname)){
      const [,kind,id]=url.pathname.split('/');
      if(id&&(kind==='tx'&&hash.test(id)||kind==='address'&&addr.test(id)))return id.toLowerCase();
    }
    if(url.pathname==='/'||url.pathname==='/companion'){
      const tx=url.searchParams.get('tx'),address=url.searchParams.get('address');
      if(tx&&hash.test(tx))return tx.toLowerCase();
      if(address&&addr.test(address))return address.toLowerCase();
    }
  }catch{}
  return null;
}
export const shorten = (value:string) => value.length > 18 ? value.slice(0,8)+'…'+value.slice(-5) : value;
export const hex = (i:number,length:number) => '0x'+i.toString(16).padStart(length,'0');
export const emptyGraph = (rootAddress=''):Graph => ({
  chainId:1,rootAddress,nodes:rootAddress ? [{id:rootAddress,address:rootAddress}] : [],edges:[],
});
export function mergeGraph(base:Graph, incoming:Graph):Graph {
  if (base.chainId !== incoming.chainId) throw Error('Cannot combine different networks.');
  const nodes = new Map(base.nodes.map(n => [n.id,n]));
  for (const n of incoming.nodes) nodes.set(n.id,nodes.has(n.id)?{...nodes.get(n.id),...n}:n);
  const edges = new Map(base.edges.map(e => [e.id,e]));
  for (const e of incoming.edges) if (nodes.has(e.source) && nodes.has(e.target)) edges.set(e.id,e);
  return {...base,nodes:[...nodes.values()],edges:[...edges.values()]};
}
export function excludeNodes(graph:Graph,removed:string[]):Graph {
  if(!removed.length)return graph;
  const excluded=new Set(removed);
  const nodes=graph.nodes.filter(node=>!excluded.has(node.id));
  const edges=graph.edges.filter(edge=>!excluded.has(edge.source)&&!excluded.has(edge.target));
  const rootAddress=excluded.has(graph.rootAddress)?nodes[0]?.id??'':graph.rootAddress;
  return {...graph,nodes,edges,rootAddress,pagination:rootAddress===graph.rootAddress?graph.pagination:undefined,
    expansions:graph.expansions?.filter(expansion=>!excluded.has(expansion.address))};
}
export function fixture(count:number, edgeCount=count*2):Graph {
  const nodes = Array.from({length:count},(_,i)=>({id:hex(i+111,40),address:hex(i+111,40)}));
  const edges = Array.from({length:edgeCount},(_,i):Edge=>{
    const a=i%count,b=i<count?Math.floor(i/4):(a*13+1)%count;
    const source=nodes[a].id,target=nodes[b===a?(b+1)%count:b].id;
    const token=i%3===0;
    return {id:'sample-'+i,source:i%2?target:source,target:i%2?source:target,hash:hex(i+1000,64),category:token?'erc20':'external',
      tokenAddress:token?hex(77,40):null,symbol:token?'USDC':'ETH',decimals:token?6:18,blockNumber:String(23452801-i),
      timestamp:null,amount:String(i%2?1.25:0.6),amountRaw:null};
  });
  return {chainId:1,rootAddress:nodes[0].id,nodes,edges};
}
export function parseSnapshot(raw:string):Snapshot {
  if (raw.length>8_000_000) throw Error('Snapshot exceeds 8 MB.');
  const s = JSON.parse(raw) as Snapshot;
  const graph = s?.graph, q = s?.query;
  if (s?.version!==1 || !graph || graph.chainId!==1 || typeof graph.rootAddress!=='string' || !addr.test(graph.rootAddress)
      || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges) || graph.nodes.length>10000 || graph.edges.length>20000
      || typeof s.name!=='string' || typeof s.target!=='string' || !validTarget(s.target) || typeof s.selection!=='string'
      || typeof s.notes!=='string' || !q || !['all','eth','erc20'].includes(q.category)
      || !['both','in','out'].includes(q.direction) || ![q.depth,q.limit,q.maxExpansions].every(Number.isInteger)
      || q.depth<1 || q.depth>3 || q.limit<1 || q.limit>20 || q.maxExpansions<1 || q.maxExpansions>15) throw Error('Invalid EthLens snapshot.');
  const ids = new Set<string>();
  for (const n of graph.nodes) {
    if (!n || typeof n.id!=='string' || typeof n.address!=='string' || !addr.test(n.address) || n.id!==n.address || ids.has(n.id)) throw Error('Invalid snapshot nodes.');
    ids.add(n.id);
  }
  const edgeIds = new Set<string>();
  for (const e of graph.edges) {
    if (!e || typeof e.id!=='string' || edgeIds.has(e.id) || !ids.has(e.source) || !ids.has(e.target)
        || typeof e.hash!=='string' || !hash.test(e.hash) || !['external','internal','erc20'].includes(e.category)
        || ![e.amount,e.symbol,e.amountRaw].every(v=>v===null||typeof v==='string')) throw Error('Invalid snapshot transfers.');
    edgeIds.add(e.id);
  }
  if (!ids.has(graph.rootAddress)) throw Error('Snapshot is missing its root.');
  const annotations:Snapshot['annotations'] = Object.create(null);
  for (const [id,item] of Object.entries(s.annotations??{})) {
    if (ids.has(id) && item && [item.label,item.color,item.cluster].every(v=>typeof v==='string')
        && /^#[0-9a-f]{6}$/i.test(item.color)) annotations[id]={label:item.label.slice(0,40),color:item.color,cluster:item.cluster.slice(0,40)};
  }
  // Receipts and provider pagination are reloaded on demand after import.
  const links=Array.isArray(s.links)?s.links.slice(0,500).filter(link=>link&&typeof link.from==='string'&&
    typeof link.to==='string'&&hash.test(link.from)&&hash.test(link.to)&&link.from!==link.to):[];
  const removedNodes=Array.isArray(s.removedNodes)?[...new Set(s.removedNodes.slice(0,10000).filter(id=>typeof id==='string'&&addr.test(id))
    .map(id=>id.toLowerCase()).filter(id=>!ids.has(id)))]:[];
  return {...s, name:s.name.slice(0,80), notes:s.notes.slice(0,4000),tx:null,annotations,links,removedNodes,sample:s.sample===true,
    selection:ids.has(s.selection)?s.selection:graph.rootAddress,edgeId:typeof s.edgeId==='string'&&edgeIds.has(s.edgeId)?s.edgeId:undefined,
    graph:{chainId:1,rootAddress:graph.rootAddress,nodes:graph.nodes,edges:graph.edges,stats:graph.stats}};
}
export function readLocal<T>(key:string,fallback:T):T {
  try {return JSON.parse(localStorage.getItem('ethlens.'+key)??'null')??fallback;} catch {return fallback;}
}
export function writeLocal(key:string,value:unknown) {
  localStorage.setItem('ethlens.'+key,JSON.stringify(value));
}
function database():Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('EthLens',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('snapshots',{keyPath:'id'});
    req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result);
  });
}
export type Saved = {id:string;date:number;snapshot:Snapshot};
export async function snapshots():Promise<Saved[]> {
  const db=await database();
  try {
    return await new Promise<Saved[]>((resolve,reject)=>{
      const req=db.transaction('snapshots').objectStore('snapshots').getAll();
      req.onsuccess=()=>resolve((req.result as Saved[]).sort((a,b)=>b.date-a.date));req.onerror=()=>reject(req.error);
    });
  } finally {db.close();}
}
export async function storeSnapshot(item:Saved|string) {
  const db=await database();
  try {
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction('snapshots','readwrite');
      tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
      const store=tx.objectStore('snapshots');
      if(typeof item==='string')store.delete(item);else store.put(item);
    });
  } finally {db.close();}
}
