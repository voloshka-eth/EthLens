import type {Balance, Graph, Query, Transaction, WalletPage} from './model';
const units=(value:bigint)=>{
  const raw=value.toString().padStart(19,'0');
  return raw.slice(0,-18)+(raw.slice(-18).replace(/0+$/,'') ? '.'+raw.slice(-18).replace(/0+$/,'') : '');
};
const integer=(value:string|null|undefined)=>value==null?null:BigInt(value).toString();
export class ApiError extends Error {
  constructor(readonly status:number,message:string) {super(message);}
}
async function call<T>(path:string,signal:AbortSignal):Promise<T> {
  const response=await fetch('/api'+path,{signal});
  if (!response.ok) throw new ApiError(response.status,({400:'The API rejected these options.',404:'Target was not found.',429:'Rate limit reached. Wait before retrying.',502:'Ethereum provider returned an error.',503:'Ethereum provider is unavailable.'} as Record<number,string>)[response.status]??'Backend request failed ('+response.status+').');
  if (!response.headers.get('Content-Type')?.includes('application/json')) throw Error('Could not reach the Ethereum API.');
  return await response.json() as T;
}
const params=(query:Record<string,string|number>)=>new URLSearchParams(Object.entries(query).map(([k,v])=>[k,String(v)]));
export const api={
  block:(signal:AbortSignal)=>call<{chainId:number;blockNumber:string}>('/blockchain/block',signal),
  balance:(address:string,signal:AbortSignal)=>call<Balance>('/wallets/'+address+'/balance',signal),
  async transaction(hash:string,signal:AbortSignal):Promise<Transaction>{
    const tx=await call<Transaction&{chainID?:number}>('/transaction/'+hash,signal);
    return {...tx,chainId:tx.chainId??tx.chainID??1};
  },
  graph:(address:string,query:Query,signal:AbortSignal,direction=query.direction,pageKey?:string)=>call<Graph>('/graph/wallet/'+address+'?'+params({
    direction,category:query.category,limit:query.limit,...(pageKey?{pageKey}:{})
  }),signal),
  investigate:(address:string,query:Query,signal:AbortSignal)=>call<Graph>('/investigations/'+address+'?'+params({...query}),signal),
  transfers:(address:string,query:Query,direction:'in'|'out',signal:AbortSignal,pageKey?:string,tokenAddress?:string)=>call<WalletPage>('/wallets/'+address+'/transfers?'+params({
    direction,category:tokenAddress?'erc20':query.category,limit:query.limit,...(pageKey?{pageKey}:{}),...(tokenAddress?{tokenAddress}:{})
  }),signal)
};
type RpcRecord=Record<string,string|null|undefined>;
let mainnetCheck:{url:string;until:number}|undefined;
async function rpc<T>(url:string,method:string,args:unknown[],signal:AbortSignal):Promise<T> {
  try {
    const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},referrerPolicy:'no-referrer',credentials:'omit',
      redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),body:JSON.stringify({jsonrpc:'2.0',id:1,method,params:args})});
    if(!response.ok)throw Error();
    const result=await response.json();
    if(result.error||!('result' in result))throw Error();
    return result.result as T;
  } catch {
    if(signal.aborted)signal.throwIfAborted();
    throw Error('Custom RPC failed. Check URL, credentials, network and CORS.');
  }
}
async function mainnet(url:string,signal:AbortSignal) {
  if(mainnetCheck?.url===url&&mainnetCheck.until>Date.now())return;
  const id=await rpc<string>(url,'eth_chainId',[],signal);
  if(id!=='0x1')throw Error('Custom RPC must use Ethereum Mainnet.');
  mainnetCheck={url,until:Date.now()+30_000};
}
export function validateRpc(value:string) {
  const url=new URL(value);
  if(url.username||url.password||url.hash||!(url.protocol==='https:' ||
    (url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname))))throw Error('Enter an HTTPS RPC URL or a local HTTP RPC URL.');
  return url.href;
}
export const custom={
  async block(url:string,signal:AbortSignal) {
    await mainnet(url,signal);
    return {chainId:1,blockNumber:integer(await rpc<string>(url,'eth_blockNumber',[],signal))};
  },
  async balance(url:string,address:string,signal:AbortSignal):Promise<Balance>{
    await mainnet(url,signal);
    return {chainId:1,address,balanceEth:units(BigInt(await rpc<string>(url,'eth_getBalance',[address,'latest'],signal)))};
  },
  async transaction(url:string,hash:string,signal:AbortSignal):Promise<Transaction>{
    await mainnet(url,signal);
    const tx=await rpc<RpcRecord|null>(url,'eth_getTransactionByHash',[hash],signal);
    if(!tx)throw Error('Target was not found.');
    const r=tx.blockNumber?await rpc<(RpcRecord & {logs?:{address:string;topics:string[];data:string;logIndex:string}[]})|null>(url,'eth_getTransactionReceipt',[hash],signal):null;
    const multiply=(a?:string|null,b?:string|null)=>a==null||b==null?null:BigInt(a)*BigInt(b);
    const execution=multiply(r?.gasUsed,r?.effectiveGasPrice),blob=multiply(r?.blobGasUsed,r?.blobGasPrice);
    const hasBlob=tx.type==='0x3'||r?.blobGasUsed!=null||r?.blobGasPrice!=null;
    const total=execution===null||(hasBlob&&blob===null)?null:execution+(blob??0n);
    const transfers=r?.logs?.filter(log=>log.topics.length===3&&
      log.topics[0]==='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'&&/^0x[0-9a-f]{64}$/i.test(log.data))
      .map(log=>({tokenAddress:log.address,symbol:null,from:'0x'+log.topics[1].slice(-40),to:'0x'+log.topics[2].slice(-40),
        amount:null,amountRaw:BigInt(log.data).toString(),logIndex:Number(log.logIndex)}))??null;
    return {chainId:1,hash,from:tx.from!,to:tx.to??null,valueWei:integer(tx.value)??'0',valueEth:units(BigInt(tx.value??'0x0')),
      blockNumber:integer(tx.blockNumber),gasLimit:integer(tx.gas)??'0',gasPriceWei:integer(tx.gasPrice),nonce:Number(tx.nonce),input:tx.input??'0x',type:tx.type??'',
      receipt:r?{status:r.status==='0x1'?'success':r.status==='0x0'?'reverted':'unknown',feeEth:total===null?null:units(total),
        gasUsed:integer(r.gasUsed),executionFeeWei:execution?.toString()??null,blobFeeWei:blob?.toString()??null,contractAddress:r.contractAddress??null}:null,
      tokenTransfers:transfers};
  }
};
export async function relay<T>(action:string,body:object,signal?:AbortSignal):Promise<T>{
  const response=await fetch('/relay/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal});
  const data=await response.json();
  if(!response.ok)throw Error(data.error??'Companion is unavailable.');
  return data as T;
}
