import './style.css';
import {api,ApiError,custom,relay,validateRpc} from './api';
import {addr,hash,defaults,emptyGraph,fixture,mergeGraph,parseSnapshot,parseTarget,readLocal,shorten,snapshots,storeSnapshot,validTarget,writeLocal,
  type Balance,type Direction,type Edge,type Graph,type Pagination,type Query,type Saved,type Snapshot,type Transaction,type WalletPage} from './model';
import {InvestigationScene,levels,type Action,type Metrics,type Panel,type Pick,type Quality,type SceneOptions} from './scene';

const root=document.querySelector<HTMLDivElement>('#app')!;
const escape=(x:unknown)=>String(x??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]!));
const button=(id:string,label:string,attrs='')=>'<button type="button" data-action="'+escape(id)+'" '+attrs+'>'+escape(label)+'</button>';
const logo='<a class="brand" href="/"><img src="/orbit.svg" alt=""><span>EthLens<small>XR</small></span></a>';
const error=(value:unknown)=>value instanceof Error?value.message:'Request failed.';
const qs=new URLSearchParams(location.search);
const modes:Quality[]=['Auto',...levels];
const defaultTheme={accent:'#420303',eth:'#e9bb83',token:'#c7b9ef'};
const presetThemes={
  'Burnt Maroon':defaultTheme,
  'Copper':{accent:'#582b21',eth:'#ffd099',token:'#a7d6ba'},
  'Black Cherry':{accent:'#380e24',eth:'#f0b879',token:'#bfb3ff'},
};
const settingsDefaults={quality:'Auto' as Quality,motion:0,motionIntensity:1,nodeBudget:600,edgeBudget:1200,aggregate:true,debug:false,
  mode:'auto',rpcMode:'backend',theme:'Burnt Maroon',...defaultTheme};
const settings={...settingsDefaults,...readLocal('settings',{})};
let customUrl=''; // RPC URLs can contain credentials. Keep them in memory only.
try{customUrl=sessionStorage.getItem('ethlens.rpc')??'';}catch{}
const savedRecent=readLocal<string[]>('recent',[]).filter(validTarget).slice(0,12);
const bookmarks=readLocal<string[]>('bookmarks',[]).filter(v=>addr.test(v)).slice(0,64);
type Pairing={id:string;code:string;receiver:string;codeExpires:number;expires:number};
type Remote={paired:boolean;target:string|null};
type State={graph:Graph;query:Query;selection:string;edgeId:string;target:string;tx:Transaction|null;balance:Balance|null;
  notes:string;annotations:Snapshot['annotations'];pages:Map<string,Pagination>;partial:boolean;sample:boolean;key:string;
  links:NonNullable<Snapshot['links']>;linkAnchor:string};
let revision=0;
function fresh(target=''):State{
  return {graph:emptyGraph(addr.test(target)?target:''),query:{...defaults},selection:addr.test(target)?target:'',edgeId:'',target,
    tx:null,balance:null,notes:'',annotations:{},pages:new Map(),partial:false,sample:false,key:String(++revision),links:[],linkAnchor:''};
}
let state=fresh(), history:State[]=[], scene:InvestigationScene|undefined, metrics:Metrics|undefined, xrSupported=false, immersive=false;
let notice='Search an Ethereum address or transaction hash.', busy=false, shownNodes=0, shownEdges=0,shownGroups=0;
let topAbort:AbortController|undefined, detailAbort:AbortController|undefined, walletAbort:AbortController|undefined;
let requestedEdge:Edge|undefined, edgeGroup:Edge[]=[], activeGraph:Graph|undefined;
let filterSource:Graph|undefined,filterKey='', motionOverride=false;
let groupFocus='',groupIds:Set<string>|undefined;
let modal='', inputBuffer='', library:Saved[]=[], walletDirection:'in'|'out'='out',walletToken='';
let walletRows:WalletPage['transfers']=[],walletPage:WalletPage|null=null, libraryPage=0,walletPageIndex=0,inspectPage=0;
let pairing:Pairing|undefined,remoteTarget='', paired=false, pollId:number|undefined, pollFailures=0, companionAbort:AbortController|undefined;
let benchmarkTimer:number|undefined;
const benchmarkRuns:{nodes:number;edges:number;at:string;browser:string;mode:string;metrics:Metrics}[]=[];

function companionPage(){
  let pair:{id:string;sender:string}|undefined;
  const prefilled=parseTarget(location.href)??'';
  const choices=[...new Set([...bookmarks,...savedRecent])];
  root.innerHTML='<main class="companion">'+logo+'<h1>EthLens Companion</h1><p class="muted">Pair with a Quest browser to send an address or transaction.</p>'+
    '<form class="stack" id="pair"><label>Pairing code<input name="code" inputmode="numeric" pattern="[0-9]{8}" maxlength="8" required autocomplete="off"></label><button class="primary">Connect</button></form>'+
    '<form class="stack" id="send" hidden><label>Address, transaction hash or explorer link<input name="target" value="'+escape(prefilled)+'" required autocomplete="off" spellcheck="false"></label>'+
    (choices.length?'<label>Recent and bookmarked targets<select id="recent-target"><option value="">Choose a target</option>'+
      choices.map(value=>'<option value="'+escape(value)+'">'+(hash.test(value)?'Transaction ':'Address ')+escape(shorten(value))+'</option>').join('')+'</select></label>':'')+
    '<div class="actions"><button class="primary">Send to XR</button><button type="button" id="paste-target">Paste</button><button type="button" id="unlink">Forget pairing</button></div></form><p role="status" id="comp-status"></p></main>';
  const pairForm=root.querySelector<HTMLFormElement>('#pair')!,sendForm=root.querySelector<HTMLFormElement>('#send')!;
  const targetInput=sendForm.querySelector<HTMLInputElement>('input[name=target]')!;
  const message=(text:string)=>{root.querySelector('#comp-status')!.textContent=text;};
  const reset=()=>{pair=undefined;pairForm.hidden=false;sendForm.hidden=true;message('Pairing disconnected on this device.');};
  root.querySelector('#unlink')!.addEventListener('click',reset);
  root.querySelector<HTMLSelectElement>('#recent-target')?.addEventListener('change',e=>{
    const value=(e.currentTarget as HTMLSelectElement).value;
    if(value)targetInput.value=value;
  });
  root.querySelector('#paste-target')!.addEventListener('click',async ()=>{
    try{const raw=await navigator.clipboard.readText();targetInput.value=parseTarget(raw)??raw;targetInput.focus();}
    catch{targetInput.focus();message('Use your browser’s Paste command or Ctrl+V.');}
  });
  pairForm.onsubmit=async e=>{
    e.preventDefault();
    try{
      pair=await relay<typeof pair>('pair',{code:String(new FormData(pairForm).get('code')).trim()});
      pairForm.hidden=true;sendForm.hidden=false;message('Connected. The headset must confirm each target.');sendForm.querySelector('input')?.focus();
    }catch(e){message(error(e));}
  };
  sendForm.onsubmit=async e=>{
    e.preventDefault();
    const target=parseTarget(targetInput.value);
    if(!pair||!target){message('Enter a full Ethereum address, transaction hash or supported explorer link.');return;}
    try {await relay('send',{id:pair.id,token:pair.sender,target});targetHistory(target);message('Sent. Confirm the investigation on Quest.');}
    catch(e){if(error(e).includes('expired'))reset();message(error(e));}
  };
}

function start(){
  root.innerHTML='<header class="header">'+logo+
    '<form class="search" id="search"><input id="target" aria-label="Address, transaction hash or explorer link" placeholder="Address, hash or explorer link" autocomplete="off" spellcheck="false"><button class="primary">Search</button></form>'+
    '<div class="actions">'+button('quick','Quick input')+button('save','Save')+button('snapshots','Snapshots')+button('export','Export JSON')+button('settings','Settings')+button('xr','Enter XR','hidden')+'</div></header>'+
    '<main class="workspace"><section class="graph-work"><div class="scene-head flex between"><div><h1>Investigation graph</h1><p id="counts" class="muted"></p></div><div class="actions" id="scene-actions"></div></div>'+
    '<div class="scene-host"><div class="empty-state" id="empty"><h2>Start an investigation</h2><p>Search a wallet or transaction above.</p></div></div>'+
    '<div class="legend"><span><i class="line"></i>ETH</span><span><i class="line token"></i>ERC-20</span><small>Arrows show sender → recipient. Connections alone do not establish that the same funds moved onward.</small>'+
    '<div class="actions" style="margin-left:auto">'+button('zoom-out','−','aria-label="Zoom out"')+button('zoom-in','+','aria-label="Zoom in"')+'</div></div><div class="filters flex" id="filters"></div></section>'+
    '<aside class="rail"><section class="card inspect" id="inspect" aria-live="polite"></section><section class="card" id="investigate"></section></aside></main>'+
    '<div class="status-line"><span class="mono" id="network">Ethereum Mainnet</span><span role="status" id="notice"></span></div><div class="debug" id="debug" hidden></div>'+
    '<dialog id="dialog"><div class="flex between"><h2 id="modal-title"></h2>'+button('close','Close')+'</div><div class="dialog-body" id="modal-body"></div></dialog>'+
    '<input type="file" id="import-file" accept=".json,application/json" hidden>';
  try{
    scene=new InvestigationScene(root.querySelector('.scene-host')!);
    scene.onPick=pick;
    scene.onVisibility=(n,e,_total,g)=>{
      shownNodes=n;shownEdges=e;shownGroups=g;
      if(activeGraph)updateCounts(activeGraph);
    };
    scene.onMetrics=report=>{
      metrics=report;
      if(settings.debug){drawMetrics();if(immersive&&modal==='debug')drawPanels();}
    };
    scene.onSession=active=>{
      immersive=active;
      if(!active&&modal&&modal!=='received')close();
      render();
    };
  }catch{notice='WebGL is unavailable. Search, transfer lists and transaction details remain available.';}
  root.querySelector<HTMLFormElement>('#search')!.onsubmit=e=>{e.preventDefault();void openTarget(targetField().value);};
  root.addEventListener('click',e=>{
    const el=(e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]');
    if(el&&!el.disabled)void act(el.dataset.action!);
  });
  root.addEventListener('change',change);
  root.querySelector<HTMLInputElement>('#import-file')!.onchange=async e=>{
    const input=e.target as HTMLInputElement,file=input.files?.[0];input.value='';
    if(!file)return;
    try{if(file.size>8_000_000)throw Error('Snapshot exceeds 8 MB.');restore(parseSnapshot(await file.text()));close();}
    catch(e){setNotice(error(e));}
  };
  dialog().addEventListener('cancel',e=>{e.preventDefault();close();});
  window.addEventListener('popstate',()=>{
    const p=new URLSearchParams(location.search),value=p.get('address')??p.get('tx');
    if(value&&value!==state.target)void openTarget(value,false);
    else if(!value)reset(false);
  });
  window.addEventListener('pagehide',e=>{
    if(e.persisted)return;
    topAbort?.abort();detailAbort?.abort();walletAbort?.abort();void disconnect();scene?.dispose();
  });
  if(matchMedia('(prefers-reduced-motion: reduce)').matches&&!motionOverride)settings.motion=0;
  useSettings();render();
  if(navigator.xr&&scene)void navigator.xr.isSessionSupported('immersive-vr').then(ok=>{
    xrSupported=ok;render();
    if(ok&&settings.mode!=='desktop')setNotice('Quest XR is available. Select Enter XR to start.');
  }).catch(()=>{});
  const target=qs.get('address')??qs.get('tx');
  const sample=Number(qs.get('fixture'));
  if(target)void openTarget(target,false);
  else if([25,100,300,600].includes(sample)){
    loadFixture(sample);
    if(qs.has('benchmark')){
      const quality=qs.get('quality') as Quality;
      if(modes.includes(quality)){settings.quality=quality;useSettings();render();}
      startBenchmark();
    }
  }
  refreshBlock();
}
function element<T extends HTMLElement=HTMLElement>(id:string){return root.querySelector<T>('#'+id)!;}
const targetField=()=>element<HTMLInputElement>('target');
const dialog=()=>element<HTMLDialogElement>('dialog');
function setNotice(text:string){notice=text;element('notice').textContent=text;}
function message(text:string){setNotice(text);drawPanels();}
function persist(){try{writeLocal('settings',settings);}catch{setNotice('Browser storage is unavailable.');}}
function useSettings(){
  document.documentElement.style.setProperty('--maroon',settings.accent);document.documentElement.style.setProperty('--gold',settings.eth);
  document.documentElement.style.setProperty('--token',settings.token);
  scene?.setOptions({quality:settings.quality,motion:settings.motion?settings.motionIntensity:0,nodeBudget:settings.nodeBudget,
    edgeBudget:settings.edgeBudget,aggregate:settings.aggregate,accent:settings.accent,eth:settings.eth,token:settings.token} satisfies SceneOptions);
}
async function refreshBlock(){
  const url=rpcUrl(),signal=AbortSignal.timeout(12000);
  try{
    const block=await (url?custom.block(url,signal):api.block(signal));
    if(url===rpcUrl())element('network').textContent='Ethereum Mainnet · Block '+block.blockNumber;
  }catch{if(url===rpcUrl())element('network').textContent='Ethereum Mainnet · Connection unavailable';}
}
const rpcUrl=()=>settings.rpcMode==='custom'?customUrl:'';
function remember(){
  if(!state.target)return;
  history.push(state);history=history.slice(-16);
}
function cancel(){
  topAbort?.abort();detailAbort?.abort();walletAbort?.abort();busy=false;
  groupFocus='';groupIds=undefined;
}
function deepLink(target:string,push=true){
  const url=new URL(location.href);url.search='';
  if(validTarget(target))url.searchParams.set(hash.test(target)?'tx':'address',target);
  if(url.href!==location.href)(push?window.history.pushState:window.history.replaceState).call(window.history,null,'',url);
}
function targetHistory(target:string){
  const at=savedRecent.indexOf(target);if(at>=0)savedRecent.splice(at,1);
  savedRecent.unshift(target);savedRecent.splice(12);
  try{writeLocal('recent',savedRecent);}catch{}
}
function scope(query:Query):Query{return {...query,category:'all',direction:'both'};}
function pageIndex(graph:Graph,address=graph.rootAddress){
  const pages=new Map<string,Pagination>();
  if(graph.pagination)pages.set(address,graph.pagination);
  for(const entry of graph.expansions??[])pages.set(entry.address,entry.pagination);
  return pages;
}
function mergedPages(base:Map<string,Pagination>,next:Map<string,Pagination>){
  const result=new Map(base);
  for(const [address,value] of next){
    const previous=base.get(address);
    result.set(address,{incoming:value.incoming??previous?.incoming??null,outgoing:value.outgoing??previous?.outgoing??null});
  }
  return result;
}
async function openTarget(raw:string,push=true){
  const target=parseTarget(raw);
  if(!target){message('Enter a full Ethereum address, transaction hash or supported explorer link.');return;}
  if(settings.rpcMode==='custom'&&!rpcUrl()){show('settings');message('Enter a Custom RPC URL or select Backend RPC.');return;}
  cancel();remember();
  const controller=topAbort=new AbortController(),url=rpcUrl();
  state={...fresh(target),query:{...state.query}};requestedEdge=undefined;edgeGroup=[];
  targetField().value=target;deepLink(target,push);targetHistory(target);
  busy=true;notice='Loading investigation…';close();render();scene?.center();
  try{
    if(hash.test(target)){
      const tx=await (url?custom.transaction(url,target,controller.signal):api.transaction(target,controller.signal));
      controller.signal.throwIfAborted();state.tx=tx;state.graph=graphFromTransaction(tx);state.selection=state.graph.rootAddress;
    }else{
      const graphTask=api.graph(target,scope(state.query),controller.signal);
      const balanceTask=url?custom.balance(url,target,controller.signal):api.balance(target,controller.signal);
      const [graph,balance]=await Promise.allSettled([graphTask,balanceTask]);
      controller.signal.throwIfAborted();
      if(graph.status==='fulfilled'){state.graph=graph.value;state.pages=pageIndex(graph.value);}
      if(balance.status==='fulfilled')state.balance=balance.value;
      if(graph.status==='rejected'&&balance.status==='rejected')throw graph.reason;
      if(graph.status==='rejected'){state.partial=true;notice=error(graph.reason);}
      else if(balance.status==='rejected')notice='Graph loaded. '+error(balance.reason);
    }
    if(notice==='Loading investigation…')notice='Investigation loaded.';
  }catch(e){if(!controller.signal.aborted)notice=error(e);}
  finally{if(!controller.signal.aborted){busy=false;render();}}
}
function graphFromTransaction(tx:Transaction):Graph{
  const source=tx.from.toLowerCase(),target=(tx.to??tx.receipt?.contractAddress)?.toLowerCase();
  const graph=emptyGraph(source),nodes=new Set([source]);
  if(target){nodes.add(target);graph.edges.push({id:tx.hash+':eth',source,target,hash:tx.hash,blockNumber:tx.blockNumber??'',timestamp:null,category:'external',
    tokenAddress:null,symbol:'ETH',decimals:18,amountRaw:tx.valueWei,amount:tx.valueEth});}
  for(const token of tx.tokenTransfers??[]){
    const a=token.from.toLowerCase(),b=token.to.toLowerCase();nodes.add(a);nodes.add(b);
    graph.edges.push({id:tx.hash+':'+token.logIndex,source:a,target:b,hash:tx.hash,blockNumber:tx.blockNumber??'',timestamp:null,category:'erc20',
      tokenAddress:token.tokenAddress,symbol:token.symbol,decimals:null,amountRaw:token.amountRaw,amount:token.amount});
  }
  graph.nodes=[...nodes].map(id=>({id,address:id}));return graph;
}
async function selectEdge(edge:Edge){
  detailAbort?.abort();
  const controller=detailAbort=new AbortController();
  requestedEdge=edge;state.edgeId=edge.id;state.selection=edge.target===state.graph.rootAddress?edge.source:edge.target;state.tx=null;
  inspectPage=0;render();
  if(state.sample){notice='Synthetic transfer selected.';render();return;}
  message('Loading transaction…');
  try{
    const url=rpcUrl();
    const tx=await (url?custom.transaction(url,edge.hash,controller.signal):api.transaction(edge.hash,controller.signal));
    controller.signal.throwIfAborted();state.tx=tx;targetHistory(edge.hash);notice='Transaction loaded.';
  }catch(e){if(!controller.signal.aborted)notice=error(e);}
  if(!controller.signal.aborted)render();
}
function selectNode(id:string){
  detailAbort?.abort();state.selection=id;state.edgeId='';state.tx=null;requestedEdge=undefined;edgeGroup=[];inspectPage=0;notice='Selected '+shorten(id);render();
}
async function expand(){
  const address=addr.test(state.selection)?state.selection:state.graph.rootAddress;
  if(!addr.test(address)||busy)return;
  if(state.sample){message('Synthetic fixture has no provider expansion.');return;}
  const controller=topAbort=new AbortController();
  busy=true;notice='Expanding '+shorten(address)+'…';render();
  try{
    const query=scope(state.query);
    let oneHop=false;
    const result=await api.investigate(address,query,controller.signal).catch(e=>{
      if(!(e instanceof ApiError)||e.status!==404)throw e;
      oneHop=true;
      return api.graph(address,query,controller.signal);
    });
    controller.signal.throwIfAborted();
    remember();
    state={...state,graph:mergeGraph(state.graph,result),pages:mergedPages(state.pages,pageIndex(result)),
      partial:state.partial||!!result.stats?.truncatedByBudget||!!result.stats?.hasMoreTransfers};
    notice=oneHop?'Connected addresses expanded one hop. Multi-hop search requires the Investigation API.':
      result.stats?.truncatedByBudget?'Expansion budget reached. Some addresses remain unexpanded.':'Investigation expanded.';
  }catch(e){if(!controller.signal.aborted)notice=error(e);}
  if(!controller.signal.aborted){busy=false;render();}
}
async function paginate(direction:'in'|'out'){
  const address=state.selection||state.graph.rootAddress,pages=state.pages.get(address);
  const page=direction==='in'?pages?.incoming:pages?.outgoing;
  if(!addr.test(address)||!page?.hasMore||!page.nextPageKey||busy)return;
  const controller=topAbort=new AbortController();busy=true;render();
  try{
    const result=await api.graph(address,scope(state.query),controller.signal,direction,page.nextPageKey);
    controller.signal.throwIfAborted();remember();
    state={...state,graph:mergeGraph(state.graph,result),pages:mergedPages(state.pages,pageIndex(result))};
    notice='Transfer page merged.';
  }catch(e){if(!controller.signal.aborted)notice=error(e);}
  if(!controller.signal.aborted){busy=false;render();}
}
function filterGraph():Graph{
  const graph=state.graph,{category,direction}=state.query;
  if(category==='all'&&direction==='both'&&!groupIds)return graph;
  let edges=graph.edges.filter(e=>category==='all'||(category==='erc20')===(e.category==='erc20'));
  const ids=new Set([graph.rootAddress,state.selection]);
  if(direction!=='both'){
    const adjacency=new Map<string,Edge[]>();
    for(const edge of edges){
      const id=direction==='in'?edge.target:edge.source;
      const list=adjacency.get(id);if(list)list.push(edge);else adjacency.set(id,[edge]);
    }
    edges=[];const queue=[graph.rootAddress],visited=new Set(queue);
    for(let i=0;i<queue.length;i++)for(const edge of adjacency.get(queue[i])??[]){
      edges.push(edge);const next=direction==='in'?edge.source:edge.target;
      if(!visited.has(next)){visited.add(next);queue.push(next);}
    }
  }
  for(const e of edges){ids.add(e.source);ids.add(e.target);}
  if(groupIds){
    const group=groupIds;
    edges=edges.filter(e=>group.has(e.source)&&group.has(e.target));
    for(const id of ids)if(!group.has(id))ids.delete(id);
  }
  return {...graph,edges,nodes:graph.nodes.filter(n=>ids.has(n.id))};
}
function addressGroups(){
  const graph=state.graph,groups=new Map<string,Set<string>>();
  const neighbors=new Map<string,string[]>();
  const add=(a:string,b:string)=>{
    const list=neighbors.get(a);if(list)list.push(b);else neighbors.set(a,[b]);
  };
  for(const e of graph.edges){add(e.source,e.target);add(e.target,e.source);}
  const queue=[graph.rootAddress],depth=new Map([[graph.rootAddress,0]]);
  for(let i=0;i<queue.length;i++)for(const target of neighbors.get(queue[i])??[]){
    if(!depth.has(target)){depth.set(target,depth.get(queue[i])!+1);queue.push(target);}
  }
  for(const node of graph.nodes){
    if(node.id===graph.rootAddress)continue;
    const label=state.annotations[node.id]?.cluster,hops=depth.get(node.id);
    if(!label&&graph.nodes.length<60)continue;
    const key=label?'Label · '+label:hops==null?'Disconnected':hops>=4?'4+ hops':hops===1?'1 hop':hops+' hops';
    const group=groups.get(key)??new Set([graph.rootAddress]);
    group.add(node.id);
    groups.set(key,group);
  }
  return [...groups];
}
function syncGraph(){
  const key=[state.query.category,state.query.direction,state.selection,groupFocus].join(':');
  if(!activeGraph||filterSource!==state.graph||filterKey!==key){
    filterSource=state.graph;filterKey=key;activeGraph=filterGraph();
  }
  scene?.setGraph(activeGraph,state.key,state.selection,state.edgeId,state.annotations);
}
function pick(p:Pick){
  if(p.action){void act(p.action);return;}
  if(p.node){selectNode(p.node);return;}
  if(p.edges?.length){
    edgeGroup=p.edges;inspectPage=0;
    void selectEdge(p.edges.find(e=>e.id===state.edgeId)??p.edges[0]);
  }
}
function fmt(v:unknown){return v==null||v===''?'Unavailable':escape(v);}
function updateCounts(visible:Graph){
  const partial=state.partial||[...state.pages.values()].some(p=>p.incoming?.hasMore||p.outgoing?.hasMore);
  element('counts').textContent=visible.nodes.length+' addresses · '+visible.edges.length+' transfers'+(partial?' · Partial graph':'')+
    (scene&& (shownNodes<visible.nodes.length||shownEdges<visible.edges.length)?' · Showing '+shownNodes+' nodes / '+shownEdges+' transfers':'')+
    (scene&&shownGroups<shownEdges?' · '+shownGroups+' connections':'')+(groupFocus?' · Group: '+groupFocus:'')+
    (state.sample?' · Synthetic fixture':'');
}
function render(){
  syncGraph();
  const graph=state.graph;
  updateCounts(activeGraph!);
  element('empty').hidden=!!graph.nodes.length&&!!scene;
  element('scene-actions').innerHTML=button('back','Back',history.length?'':'disabled')+button('center','Center')+
    button('motion',settings.motion?'Motion on':'Motion off','aria-pressed="'+!!settings.motion+'"')+
    button('catalog','Transfers')+button('groups','Groups')+button('reset','Reset');
  element('filters').innerHTML=segments('Assets','category',state.query.category,[['all','All'],['eth','ETH'],['erc20','ERC-20']])+
    segments('Direction','direction',state.query.direction,[['both','Both'],['in','Incoming'],['out','Outgoing']]);
  renderInspector();renderInvestigation();drawPanels();drawMetrics();
  const xr=root.querySelector<HTMLButtonElement>('button[data-action=xr]')!;
  xr.hidden=!xrSupported;xr.textContent=immersive?'Exit XR':'Enter XR';xr.className=xrSupported&&settings.mode!=='desktop'?'primary':'';
  setNotice(notice);
}
function segments(title:string,prefix:string,value:string,values:string[][]){
  return '<div><small>'+title+'</small><div class="segment">'+values.map(([k,label])=>button(prefix+':'+k,label,'aria-pressed="'+(value===k)+'"')).join('')+'</div></div>';
}
const edgeName=(e:Edge)=>(e.amount??(e.amountRaw?e.amountRaw+' raw':'Amount unavailable'))+' '+(e.symbol??(e.tokenAddress?'Token':'ETH'));
const itemRow=(side:string,value:unknown)=>'<dt>'+side+'</dt><dd class="mono">'+fmt(value)+'</dd>';
function related(){return activeGraph?.edges.filter(e=>e.source===state.selection||e.target===state.selection)??[];}
function renderInspector(){
  const t=state.tx,e=requestedEdge,selected=state.selection;
  let html='';
  if(t||e){
    const from=e?.source??t?.from,to=e?.target??t?.to??t?.receipt?.contractAddress;
    const status=t?(t.receipt?.status??'pending'):state.sample?'synthetic':'unavailable';
    html='<div class="flex between"><h2>Transaction</h2><span class="'+(status==='success'?'success':'muted')+'">'+status[0].toUpperCase()+status.slice(1)+'</span></div>'+
      '<div class="amount">'+escape(e?edgeName(e):(t!.valueEth+' ETH'))+'</div>'+
      '<div class="flow">'+(from?button('node:'+from,'From  '+shorten(from)):'')+
      (to?button('node:'+to,'To  '+shorten(to)):'<span>Contract creation / recipient unavailable</span>')+'</div>'+
      '<dl class="data">'+itemRow('Hash',t?.hash??e?.hash)+itemRow('Block',t?.blockNumber??e?.blockNumber)+
      itemRow('Fee',t?.receipt?.feeEth!=null?t.receipt.feeEth+' ETH':null)+itemRow('Gas used',t?.receipt?.gasUsed)+
      (t?itemRow('Execution fee (wei)',t.receipt?.executionFeeWei)+itemRow('Blob fee (wei)',t.receipt?.blobFeeWei):'')+'</dl>'+
      '<div class="actions">'+button('copy:'+(t?.hash??e?.hash),'Copy hash')+
      (!state.sample?'<a href="/companion?tx='+encodeURIComponent(t?.hash??e?.hash??'')+'" target="_blank" rel="noopener">Send via Companion</a>':'')+'</div>'+
      (t?.tokenTransfers?.length?'<h3>Token transfers</h3><div class="list">'+
        t.tokenTransfers.map(v=>'<div class="mono">'+escape(v.amount??v.amountRaw+' raw')+' '+escape(v.symbol??shorten(v.tokenAddress))+
        '<br>'+escape(shorten(v.from))+' → '+escape(shorten(v.to))+'</div>').join('')+'</div>':'');
    if(edgeGroup.length>1)html+='<h3>Transfers in connection · '+edgeGroup.length+'</h3><div class="list">'+edgeGroup.map(e=>button('edge:'+e.id,edgeName(e))).join('')+'</div>';
    const txHash=t?.hash??e?.hash??'';
    const relatedLinks=manualLinks(txHash);
    html+='<div class="actions">'+button('mark-link',state.linkAnchor&&state.linkAnchor!==txHash?'Link to marked transaction':
      state.linkAnchor?'Clear mark':'Mark for linking')+button('links','Manual links')+'</div>'+
      (relatedLinks.length?'<small>'+relatedLinks.length+' user-added links</small>':'');
  }else if(selected){
    html='<h2>'+(selected===state.graph.rootAddress?'Root address':'Address')+'</h2><p class="mono">'+escape(selected)+'</p>'+
      (state.balance?.address===selected?'<div class="amount">'+escape(state.balance.balanceEth)+' ETH</div>':'')+
      '<div class="actions">'+button('bookmark',bookmarks.includes(selected)?'Unbookmark':'Bookmark')+button('copy:'+selected,'Copy address')+
      button('wallet','Transfer history')+button('annotation','Label and cluster')+button('open:'+selected,'Investigate address')+'</div>'+
      '<h3>Loaded transfers</h3><div class="list">'+related().map(e=>button('edge:'+e.id,edgeName(e)+' · '+shorten(e.source)+' → '+shorten(e.target))).join('')+'</div>';
  }else html='<h2>Transaction</h2><p class="muted">Select a connection or search a transaction hash.</p>';
  element('inspect').innerHTML=html;
}
function manualLinks(txHash:string){
  return state.links.filter(l=>l.from===txHash||l.to===txHash).map(l=>l.from===txHash?l.to:l.from);
}
function renderInvestigation(){
  const query=state.query,p=state.pages.get(state.selection||state.graph.rootAddress),hasRoot=!!state.graph.rootAddress;
  const choices=(key:keyof Query,title:string,values:number[])=>'<label>'+title+'<select data-query="'+key+'">'+values.map(n=>'<option '+(query[key]===n?'selected':'')+'>'+n+'</option>').join('')+'</select></label>';
  element('investigate').innerHTML='<h2>Investigation</h2><div class="query">'+choices('depth','Depth',[1,2,3])+
    choices('limit','Limit',[...new Set([5,10,20,query.limit])].sort((a,b)=>a-b))+choices('maxExpansions','Expansions',[...new Set([1,4,8,15,query.maxExpansions])].sort((a,b)=>a-b))+'</div>'+
    button('expand',busy?'Working…':'Expand graph','class="primary" '+(!hasRoot||busy||state.sample?'disabled':''))+
    '<div class="actions">'+(p?.incoming?.hasMore?button('page:in','More incoming',busy?'disabled':''):'')+
    (p?.outgoing?.hasMore?button('page:out','More outgoing',busy?'disabled':''):'')+'</div>'+
    '<div class="actions">'+button('companion','Connect Companion')+button('link','Copy deep link',state.target?'':'disabled')+'</div>';
}
function drawPanels(){
  const query=state.query,p=state.pages.get(state.selection||state.graph.rootAddress);
  const a=(id:string,text:string,active=false,group?:string,disabled=false):Action=>({id,text,active,group,disabled});
  const dock:Panel={title:'Investigation graph',lines:[element('counts').textContent??'',notice],actions:[
    a('category:all','All',query.category==='all','filters'),a('category:eth','ETH',query.category==='eth','filters'),a('category:erc20','ERC-20',query.category==='erc20','filters'),
    a('direction:both','Both',query.direction==='both','filters'),a('direction:in','Incoming',query.direction==='in','filters'),
    a('direction:out','Outgoing',query.direction==='out','filters'),
    a('back','Back',false,'graph',!history.length),a('center','Center',false,'graph'),a('motion',settings.motion?'Motion on':'Motion off',!!settings.motion,'graph'),
    a('expand','Expand graph',false,'graph',busy||!state.graph.rootAddress||state.sample),a('budget','Depth / budget',false,'graph'),
    a('quick','Search',false,'tasks'),a('save','Save',false,'tasks',!state.graph.rootAddress),a('export','Export JSON',false,'tasks',!state.graph.rootAddress),
    a('snapshots','Snapshots',false,'tasks'),a('companion',remoteTarget?'Review incoming':'Companion',!!remoteTarget,'tasks'),
    a('settings','Settings',false,'tasks'),a('xr','Exit XR',false,'tasks'),
  ]};
  const e=requestedEdge,t=state.tx,actionRows:Action[]=[];
  let title='Transaction',lines:string[]=[];
  if(e||t){
    lines=[e?edgeName(e):t!.valueEth+' ETH',t?.receipt?.status==='success'?'Success':t?t.receipt?.status??'Pending':state.sample?'Synthetic fixture':'Receipt unavailable',
      'From   '+shorten(e?.source??t!.from),'To   '+shorten(e?.target??t?.to??'Unavailable'),
      'Fee   '+(t?.receipt?.feeEth!=null?t.receipt.feeEth+' ETH':'Unavailable')];
    if(e?.hash||t?.hash)actionRows.push(a('open:'+(e?.hash??t!.hash),'Open transaction'),a('copy:'+(e?.hash??t!.hash),'Copy hash'));
    if(t?.tokenTransfers?.length)actionRows.push(a('tokens','Token transfers'));
    if(edgeGroup.length>1)actionRows.push(a('related','Connection transfers'));
    actionRows.push(a('mark-link',state.linkAnchor?'Link / clear mark':'Mark for linking'),a('links','Manual links'));
  }else if(state.selection){
    title=state.selection===state.graph.rootAddress?'Root address':'Address';
    lines=[shorten(state.selection),state.balance?.address===state.selection?state.balance.balanceEth+' ETH':'',related().length+' loaded transfers'];
    actionRows.push(a('open:'+state.selection,'Investigate'),a('wallet','Transfer history'),a('bookmark',bookmarks.includes(state.selection)?'Unbookmark':'Bookmark'),a('related','Loaded transfers'),a('annotation','Label / cluster'));
  }else lines=['Select a node or connection.'];
  actionRows.push(a('catalog','Loaded graph transfers'),a('groups','Address groups'));
  if(p?.incoming?.hasMore)actionRows.push(a('page:in','More incoming'));
  if(p?.outgoing?.hasMore)actionRows.push(a('page:out','More outgoing'));
  scene?.setPanels(dock,{title,lines,actions:actionRows},immersive?xrModal():undefined);
}
function change(e:Event){
  const input=e.target as HTMLInputElement|HTMLSelectElement;
  if(input.dataset.query){
    state={...state,query:{...state.query,[input.dataset.query]:Number(input.value)}};render();return;
  }
  if(input.dataset.setting){
    const key=input.dataset.setting;
    if(key==='rpcUrl')return;
    if(key==='theme'){
      const theme=presetThemes[input.value as keyof typeof presetThemes];
      if(theme)Object.assign(settings,theme);
    }
    if(['accent','eth','token'].includes(key))settings.theme='Custom';
    const value=input.type==='checkbox'?(input as HTMLInputElement).checked:input.type==='number'||input.type==='range'?Number(input.value):input.value;
    if(key==='nodeBudget'||key==='edgeBudget'||key==='motionIntensity'){
      const [min,max]=key==='nodeBudget'?[10,600]:key==='edgeBudget'?[10,1200]:[.25,1.5];
      if(!Number.isFinite(value))return;
      Object.assign(settings,{[key]:Math.max(min,Math.min(max,Number(value)))});
    }else Object.assign(settings,{[key]:value});
    if(key==='rpcMode')refreshBlock();
    persist();useSettings();render();paintModal();
  }
}
function reset(push=true){
  cancel();remember();requestedEdge=undefined;edgeGroup=[];state=fresh();targetField().value='';deepLink('',push);
  scene?.center();message('Investigation cleared. Use Back to restore it.');render();
}
function back(){
  const previous=history.pop();if(!previous)return;
  cancel();state=previous;requestedEdge=state.graph.edges.find(e=>e.id===state.edgeId);edgeGroup=[];
  targetField().value=state.target;deepLink(state.target,false);notice='Previous investigation restored.';render();
}
function loadFixture(n:number){
  cancel();remember();state=fresh();state.graph=fixture(n);state.target=state.graph.rootAddress;state.selection=state.target;state.sample=true;
  requestedEdge=undefined;edgeGroup=[];targetField().value=state.target;scene?.center();
  notice='Synthetic graph · '+n+' nodes / '+(n*2)+' transfers. No blockchain requests.';render();
}
function drawMetrics(){
  const box=element('debug');box.hidden=!settings.debug;
  if(!settings.debug)return;
  box.textContent=metrics?metricLines(metrics).join(' · '):'Performance · Waiting for rendered frames';
}
function metricLines(m:Metrics){
  return [m.fps.toFixed(1)+' FPS, '+m.frame.toFixed(2)+' ms frame interval',
    'p50 / p95 / p99 '+m.p50.toFixed(2)+' / '+m.p95.toFixed(2)+' / '+m.p99.toFixed(2)+' ms',
    'CPU submit '+m.cpu.toFixed(2)+' ms; GPU time unavailable',
    m.calls+' draw calls · '+m.triangles+' triangles',
    m.nodes+' visible nodes · '+m.edges+' connections',
    m.geometries+' geometries · '+m.textures+' textures',
    m.quality+' · Layout '+m.layout.toFixed(2)+' ms'];
}
function startBenchmark(){
  if(!scene)return;
  window.clearTimeout(benchmarkTimer);metrics=undefined;scene.benchmark(true);
  notice='Measuring current scene for 12 seconds…';render();
  benchmarkTimer=window.setTimeout(()=>{
    const result=scene?.benchmark(false);
    if(result&&state.sample){
      metrics=result;
      benchmarkRuns.push({nodes:state.graph.nodes.length,edges:state.graph.edges.length,at:new Date().toISOString(),browser:navigator.userAgent,
        mode:immersive?'immersive-vr':'desktop',metrics});
      console.info('EthLens benchmark',JSON.stringify(benchmarkRuns.at(-1)));
      message('Benchmark recorded. Export the report from Settings.');
    }else message('No fixture performance sample recorded.');
    if(modal==='settings'||modal==='debug')paintModal();
  },12000);
}
function asSnapshot(name='Investigation'):Snapshot{
  return {version:1,name,graph:state.graph,query:state.query,selection:state.selection,target:state.target,
    tx:state.tx,notes:state.notes,annotations:state.annotations,edgeId:state.edgeId,sample:state.sample,links:state.links};
}
function restore(s:Snapshot){
  cancel();remember();
  state={...fresh(s.target),graph:s.graph,query:s.query,selection:s.selection||s.graph.rootAddress,
    notes:s.notes,annotations:s.annotations,tx:s.tx,pages:pageIndex(s.graph),partial:!!s.graph.stats?.truncatedByBudget,
    edgeId:s.edgeId??'',sample:!!s.sample,links:s.links??[]};
  requestedEdge=state.graph.edges.find(edge=>edge.id===state.edgeId);edgeGroup=[];targetField().value=s.target;deepLink(s.target);scene?.center();notice='Opened '+s.name;render();
}
function downloadable(name:string,value:unknown){
  const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function exportData(){
  const s=asSnapshot('EthLens investigation');
  // Only confirmed investigation data and preferences are portable.
  return {...s,graph:{chainId:s.graph.chainId,rootAddress:s.graph.rootAddress,nodes:s.graph.nodes,edges:s.graph.edges,stats:s.graph.stats}};
}
async function copyText(value:string){
  try {await navigator.clipboard.writeText(value);message('Copied to clipboard.');}
  catch {inputBuffer=value;show('copy');}
}
function show(name:string){
  modal=name;libraryPage=0;
  if(name==='keyboard'&&inputBuffer.length>66)inputBuffer='';
  paintModal();
  if(!immersive&&!dialog().open)dialog().showModal();
  drawPanels();
}
function close(){
  modal='';
  if(dialog().open)dialog().close();
  drawPanels();
}
async function refreshLibrary(){
  try{library=await snapshots();if(modal==='snapshots'){paintModal();drawPanels();}}
  catch{message('Browser snapshot storage is unavailable.');}
}
function fields(){
  return '<label>RPC provider<select data-setting="rpcMode"><option value="backend" '+(settings.rpcMode==='backend'?'selected':'')+'>Backend RPC</option><option value="custom" '+(settings.rpcMode==='custom'?'selected':'')+'>Custom Mainnet RPC</option></select></label>'+
    '<label>Custom RPC URL<input id="rpc-url" type="password" value="'+escape(customUrl)+'" spellcheck="false" autocomplete="off"></label>'+
    '<div class="actions">'+button('rpc-apply','Apply URL')+button('rpc-clear','Clear URL')+'</div>'+
    '<small>The custom provider supplies blocks, balances and receipts. Indexed transfer history and investigations use the backend. The custom URL stays in this browser tab.</small>'+
    '<div class="settings-grid"><label>Graphics quality<select data-setting="quality">'+modes.map(m=>'<option '+(m===settings.quality?'selected':'')+'>'+m+'</option>').join('')+'</select></label>'+
    '<label>Preferred view<select data-setting="mode">'+[['auto','Auto'],['desktop','Desktop'],['xr','XR']].map(([key,title])=>'<option value="'+key+'" '+(settings.mode===key?'selected':'')+'>'+title+'</option>').join('')+'</select></label>'+
    '<label>Theme<select data-setting="theme">'+[...Object.keys(presetThemes),'Custom'].map(value=>'<option '+(settings.theme===value?'selected':'')+'>'+value+'</option>').join('')+'</select></label>'+
    '<label>Node budget<input type="number" min="10" max="600" data-setting="nodeBudget" value="'+settings.nodeBudget+'"></label>'+
    '<label>Edge budget<input type="number" min="10" max="1200" data-setting="edgeBudget" value="'+settings.edgeBudget+'"></label>'+
    '<label>Motion intensity<input type="range" min=".25" max="1.5" step=".25" data-setting="motionIntensity" value="'+settings.motionIntensity+'"></label>'+
    Object.entries({accent:'Maroon accent',eth:'ETH edges',token:'ERC-20 edges'}).map(([k,label])=>'<label>'+label+'<input type="color" data-setting="'+k+'" value="'+escape(settings[k as 'accent'|'eth'|'token'])+'"></label>').join('')+
    '</div><div class="actions"><label><span><input type="checkbox" data-setting="aggregate" '+(settings.aggregate?'checked':'')+'> Aggregate parallel transfers</span></label>'+
    '<label><span><input type="checkbox" data-setting="debug" '+(settings.debug?'checked':'')+'> Performance panel</span></label></div>'+
    '<p class="muted">XR resolution applies on the next session. Frame intervals and CPU submit time are separate from GPU time.</p>'+
    '<h3>Synthetic benchmark</h3><div class="actions">'+[25,100,300,600].map(n=>button('fixture:'+n,n+' / '+n*2)).join('')+
    button('benchmark','Measure 12 seconds',state.sample?'':'disabled')+button('bench-export','Export metrics',benchmarkRuns.length?'':'disabled')+'</div>';
}
function paintModal(){
  if(!modal)return;
  let title='',body='';
  switch(modal){
    case 'quick':
    case 'keyboard':
      title='Quick input';body='<label>Address, transaction hash or explorer link<input id="quick-target" value="'+escape(inputBuffer)+'" autocomplete="off" spellcheck="false"></label>'+
        '<div class="actions">'+button('quick-open','Open target','class="primary"')+button('paste','Paste')+button('keyboard','Keyboard')+'</div>'+
        (modal==='keyboard'?'<div class="keyboard">'+[...'0123456789abcdef'].map(ch=>button('key:'+ch,ch)).join('')+'</div><div class="actions">'+button('key:0x','0x')+button('key:del','Delete')+button('key:clear','Clear')+'</div>':'')+
        listHtml('Bookmarked addresses',bookmarks.map(v=>['open:'+v,shorten(v)]))+
        listHtml('Recent searches',savedRecent.map(v=>['open:'+v,shorten(v)]));
      break;
    case 'settings':title='Settings';body=fields();break;
    case 'save':title='Save investigation';body='<label>Snapshot name<input id="save-name" maxlength="80" value="Mainnet investigation"></label>'+
      '<label>Notes<textarea id="save-notes" maxlength="4000">'+escape(state.notes)+'</textarea></label>'+button('write','Save snapshot','class="primary"');break;
    case 'snapshots':
      title='Snapshots';body='<div class="actions">'+button('import','Import JSON')+button('export','Export JSON')+'</div>'+
        (library.length?library.map((item,k)=>'<div class="flex between">'+button('load:'+k,item.snapshot.name+' · '+new Date(item.date).toLocaleDateString('en-US'))+
          button('remove:'+k,'Delete')+'</div>').join(''):'<p class="muted">No saved investigations.</p>');break;
    case 'export':
      title='Export JSON';body='<p>Save a portable investigation snapshot.</p><div class="actions">'+button('download','Download JSON','class="primary"')+
        button('json-copy','Copy JSON')+button('import','Import JSON')+'</div>';break;
    case 'import':
      title='Import JSON';body='<label>Snapshot JSON<textarea id="json-in" spellcheck="false"></textarea></label><div class="actions">'+button('json-open','Open JSON','class="primary"')+
        button('file','Choose file')+button('paste-json','Paste')+'</div>';break;
    case 'companion':
      title='Connect Companion';body='<p>Open <a href="/companion" target="_blank" rel="noopener">/companion</a> on a device that can reach the same EthLens server.</p>'+
        (pairing?'<div class="amount mono">'+(paired?'Connected':Date.now()>=pairing.codeExpires?'Code expired':escape(pairing.code))+'</div>'+
        '<p>The code is valid for two minutes. Sessions expire after 15 minutes.</p>'+button('disconnect','Disconnect'):
        button('pair','Generate pairing code','class="primary"'))+
        (remoteTarget?button('review','Review received target','class="primary"'):'');break;
    case 'received':
      title='Open companion target?';body='<p class="mono">'+escape(remoteTarget)+'</p><p>Back restores the current investigation.</p>'+
        '<div class="actions">'+button('accept','Open investigation','class="primary"')+button('reject','Dismiss target')+'</div>';break;
    case 'copy':
      title='Copy text';body='<p>Select and copy the text with the browser or a Bluetooth keyboard.</p><textarea id="copy-field" readonly>'+escape(inputBuffer)+'</textarea>';break;
    case 'wallet':
      title='Transfer history';body=segments('Direction','wallet-dir',walletDirection,[['in','Incoming'],['out','Outgoing']])+
        '<label>Token address (optional)<input id="wallet-token" value="'+escape(walletToken)+'"></label>'+
        '<div class="actions">'+button('wallet-refresh','Apply token filter')+button('wallet-next','Load more',walletPage?.hasMore?'':'disabled')+'</div>'+
        listHtml('Transfers',walletRows.map(e=>['open:'+e.hash,(e.amount??'Amount unavailable')+' '+(e.symbol??'Token')+' · '+shorten(e.hash)]));break;
    case 'catalog':{
      title='Loaded graph transfers';
      const offset=inspectPage*25,edges=state.graph.edges.slice(offset,offset+25);
      body='<p class="muted">'+state.graph.edges.length+' individual transfers in loaded data.</p>'+
        listHtml('Transfers',edges.map(e=>['edge:'+e.id,edgeName(e)+' · '+shorten(e.hash)]))+
        '<div class="actions">'+(inspectPage?button('inspect-page:'+(inspectPage-1),'Previous'):'')+
        (state.graph.edges.length>offset+25?button('inspect-page:'+(inspectPage+1),'Next'):'')+'</div>';
      break;
    }
    case 'groups':
      title='Address groups';body='<p class="muted">Labels are user annotations. Hop groups summarize graph distance.</p>'+
        button('group-clear','Show full graph')+listHtml('Groups',addressGroups().map(([name,nodes],i)=>['group:'+i,name+' · '+(nodes.size-1)+' addresses']));break;
    case 'annotation':{
      title='Label and cluster';const x=state.annotations[state.selection];
      body='<label>Address label<input id="label" maxlength="40" value="'+escape(x?.label??'')+'"></label>'+
        '<label>Cluster name<input id="cluster" maxlength="40" value="'+escape(x?.cluster??'')+'"></label>'+
        '<label>Node color<input id="node-color" type="color" value="'+escape(x?.color??'#b4a0ad')+'"></label>'+button('annotate','Apply label');
      break;
    }
    default:{
      const p=xrModal();if(!p)return;
      title=p.title;body=p.lines.map(l=>'<p>'+escape(l)+'</p>').join('')+
        '<div class="actions">'+p.actions.filter(x=>x.id!=='close').map(x=>button(x.id,x.text,x.disabled?'disabled':'')).join('')+'</div>';
    }
  }
  element('modal-title').textContent=title;element('modal-body').innerHTML=body;
}
function listHtml(title:string,items:string[][]){
  return '<h3>'+escape(title)+'</h3><div class="list">'+(items.length?items.map(([id,text])=>button(id,text)).join(''):'<span class="muted">None yet.</span>')+'</div>';
}
function xrModal():Panel|undefined{
  if(!modal)return;
  const a=(id:string,text:string,group='body'):Action=>({id,text,group});
  const closeAction=a('close','Close','footer');
  const slice=(items:Action[],page:number)=>items.slice(page*6,page*6+6);
  const pages=(items:Action[],page:number,prefix:string)=>[
    ...(page>0?[a(prefix+':'+(page-1),'Previous','footer')]:[]),
    ...((page+1)*6<items.length?[a(prefix+':'+(page+1),'Next','footer')]:[]),
  ];
  switch(modal){
    case 'quick':{
      const items=[...new Set([...bookmarks,...savedRecent])].map(v=>a('open:'+v,(bookmarks.includes(v)?'Saved ':'')+shorten(v),'list'));
      return {title:'Quick input',lines:[inputBuffer?shorten(inputBuffer):'Paste a target or choose a saved address.'],actions:[
        a('paste','Paste'),a('keyboard','Hex keyboard'),a('native-keyboard','Browser keyboard'),...(parseTarget(inputBuffer)?[a('quick-open','Open target')]:[]),
        ...slice(items,libraryPage),...pages(items,libraryPage,'modal-page'),closeAction]};
    }
    case 'keyboard':return {title:'Ethereum address or hash',lines:[inputBuffer.slice(0,39)||'0x',inputBuffer.slice(39),inputBuffer.length+' characters'],actions:[
      ...[...'0123456789abcdef'].map(k=>a('key:'+k,k,'keys')),a('key:0x','0x','edit'),a('key:del','Delete','edit'),a('key:clear','Clear','edit'),a('quick-open','Open target','edit'),a('quick','Back','footer'),closeAction]};
    case 'native':return {title:'Use browser keyboard',lines:['Exit XR to type or paste with the browser keyboard.','Reenter XR with the same investigation.'],
      actions:[a('native-exit','Exit XR and focus search'),a('keyboard','Hex keyboard'),closeAction]};
    case 'save':return {title:'Save snapshot',lines:[shorten(state.graph.rootAddress),state.graph.edges.length+' transfers · Stored in this browser'],
      actions:[a('write','Save snapshot'),closeAction]};
    case 'snapshots':{
      const items=library.map((s,k)=>a('load:'+k,s.snapshot.name.slice(0,27),'list'));
      return {title:'Snapshots',lines:[library.length+' saved investigations'],actions:[...slice(items,libraryPage),a('export','Export JSON','files'),a('import','Import JSON','files'),
        ...pages(items,libraryPage,'modal-page'),closeAction]};
    }
    case 'import':return {title:'Import JSON',lines:['Paste an EthLens snapshot from the clipboard.'],actions:[a('paste-import','Paste and open'),a('import-exit','Open file in browser'),closeAction]};
    case 'export':return {title:'Export JSON',lines:[state.graph.edges.length+' transfers · Version 1 snapshot'],actions:[a('download','Download JSON'),a('json-copy','Copy JSON'),closeAction]};
    case 'companion':return {title:'Connect Companion',lines:[
      'Open /companion on the same EthLens server.',
      pairing?(paired?'Paired':Date.now()>=pairing.codeExpires?'Code expired':'Pairing code  '+pairing.code):'Generate an eight-digit code.',
      'Each received target requires your confirmation.'],actions:[
      a(pairing?'disconnect':'pair',pairing?'Disconnect':'Generate code'),...(remoteTarget?[a('review','Review target')]:[]),closeAction]};
    case 'received':return {title:'Open companion target?',lines:[remoteTarget.slice(0,39),remoteTarget.slice(39),'Back restores the current investigation.'],
      actions:[a('accept','Open investigation'),a('reject','Dismiss target'),closeAction]};
    case 'settings':return {title:'Settings',lines:['Graphics quality · '+settings.quality,'Theme · '+settings.theme,
      'RPC · '+(settings.rpcMode==='custom'?'Custom Mainnet':'Backend'),'Configure the RPC URL and custom colors in browser view.'],actions:[
      ...modes.map(m=>a('quality:'+m,m,'quality')),a('theme-next','Switch theme','options'),a('motion','Toggle motion','options'),
      a('intensity','Motion intensity '+settings.motionIntensity,'options'),a('debug','Performance panel','options'),
      a('aggregate',settings.aggregate?'Show individual edges':'Aggregate edges','options'),a('budget','Depth / budget','options'),
      a('fixtures','Benchmark fixtures','options'),closeAction]};
    case 'fixtures':return {title:'Synthetic benchmarks',lines:['Node / edge counts · No RPC calls.'],actions:[
      ...[25,100,300,600].map(n=>a('fixture:'+n,n+' / '+n*2)),...(state.sample?[a('benchmark','Measure 12 seconds','report')]:[]),
      ...(benchmarkRuns.length?[a('bench-export','Export metrics','report')]:[]),closeAction]};
    case 'debug':return {title:'Performance',lines:metrics?metricLines(metrics):['Waiting for rendered frames.'],actions:[closeAction]};
    case 'budget':return {title:'Investigation and rendering budget',lines:[
      'Depth '+state.query.depth+' · Limit '+state.query.limit+' · Expansions '+state.query.maxExpansions,
      'Node budget '+settings.nodeBudget+' · Connection budget '+settings.edgeBudget],actions:[
      a('cycle-depth','Depth +'),a('cycle-limit','Limit +'),a('cycle-expansions','Expansions +'),
      a('cycle-nodes','Nodes +'),a('cycle-edges','Connections +'),closeAction]};
    case 'wallet':{
      const items=walletRows.map(e=>a('open:'+e.hash,(e.amount??'Unavailable')+' '+(e.symbol??'Token')+' · '+shorten(e.hash),'list'));
      return {title:'Transfer history',lines:[walletDirection==='in'?'Incoming':'Outgoing',walletRows.length+' loaded transfers'],actions:[
        a('wallet-dir:in','Incoming'),a('wallet-dir:out','Outgoing'),...(walletPage?.hasMore?[a('wallet-next','Load more')]:[]),
        ...slice(items,walletPageIndex),...pages(items,walletPageIndex,'wallet-page'),closeAction]};
    }
    case 'related':{
      const items=(edgeGroup.length>1?edgeGroup:related()).map(e=>a('edge:'+e.id,edgeName(e)+' · '+shorten(e.hash),'list'));
      return {title:'Individual transfers',lines:[items.length+' transfers'],actions:[...slice(items,inspectPage),...pages(items,inspectPage,'inspect-page'),closeAction]};
    }
    case 'catalog':{
      const length=state.graph.edges.length;
      const items=state.graph.edges.slice(inspectPage*6,inspectPage*6+6).map(e=>a('edge:'+e.id,edgeName(e)+' · '+shorten(e.hash),'list'));
      return {title:'Loaded graph transfers',lines:[length+' individual transfers'],actions:[...items,
        ...(inspectPage>0?[a('inspect-page:'+(inspectPage-1),'Previous','footer')]:[]),
        ...((inspectPage+1)*6<length?[a('inspect-page:'+(inspectPage+1),'Next','footer')]:[]),closeAction]};
    }
    case 'groups':{
      const items=addressGroups().map(([name,nodes],i)=>a('group:'+i,name+' · '+(nodes.size-1),'list'));
      return {title:'Address groups',lines:[items.length+' groups · Label or graph distance'],actions:[a('group-clear','Show full graph'),
        ...slice(items,libraryPage),...pages(items,libraryPage,'modal-page'),closeAction]};
    }
    case 'tokens':{
      const transfers=state.tx?.tokenTransfers??[];
      return {title:'Token transfers',lines:transfers.slice(inspectPage*5,inspectPage*5+5).map(v=>(v.amount??v.amountRaw+' raw')+' '+(v.symbol??shorten(v.tokenAddress))+' · '+shorten(v.to)),
        actions:[...(inspectPage>0?[a('inspect-page:'+(inspectPage-1),'Previous')]:[]),
          ...(transfers.length>(inspectPage+1)*5?[a('inspect-page:'+(inspectPage+1),'Next')]:[]),closeAction]};
    }
    case 'links':{
      const links=manualLinks(state.tx?.hash??requestedEdge?.hash??'').map(value=>a('open:'+value,shorten(value),'list'));
      return {title:'Manual transaction links',lines:['User annotations · No on-chain relationship is inferred.',links.length+' links'],
        actions:[...slice(links,libraryPage),...pages(links,libraryPage,'modal-page'),closeAction]};
    }
    case 'annotation':return {title:'Label and cluster',lines:['Edit the address label, color and cluster in browser view.'],actions:[a('annotate-exit','Open address tools'),closeAction]};
    case 'copy':return {title:'Copy text',lines:[inputBuffer.slice(0,39),inputBuffer.slice(39,77),'Clipboard access was unavailable.'],actions:[closeAction]};
    default:return undefined;
  }
}
async function walletLoad(append=false){
  const address=state.selection;
  if(!addr.test(address)||state.sample)return;
  if(!append){walletRows=[];walletPage=null;walletPageIndex=0;}
  walletAbort?.abort();const controller=walletAbort=new AbortController();
  try{
    const result=await api.transfers(address,state.query,walletDirection,controller.signal,append?walletPage?.nextPageKey??undefined:undefined,walletToken||undefined);
    controller.signal.throwIfAborted();walletPage=result;
    walletRows=[...new Map([...walletRows,...result.transfers].map(e=>[e.id,e])).values()];
    if(modal==='wallet'){paintModal();drawPanels();}
  }catch(e){if(!controller.signal.aborted)message(error(e));}
}
async function connect(){
  try{
    pairing=await relay<Pairing>('create',{});pollFailures=0;paired=false;remoteTarget='';
    companionAbort=new AbortController();poll();paintModal();drawPanels();
  }catch(e){message(error(e));}
}

if(location.pathname==='/companion') companionPage();
else start();
async function poll(){
  const pair=pairing, signal=companionAbort?.signal;
  if(!pair||signal?.aborted)return;
  if(Date.now()>pair.expires){await disconnect();message('Companion session expired.');return;}
  try{
    const result=await relay<Remote>('poll',{id:pair.id,token:pair.receiver},signal);
    if(pairing!==pair)return;
    const changed=paired!==result.paired;paired=result.paired;pollFailures=0;
    if(result.target&&validTarget(result.target)&&remoteTarget!==result.target){
      remoteTarget=result.target;show('received');message('Companion target received.');
    }else if(changed&&modal==='companion'){paintModal();drawPanels();}
  }catch(e){
    if(pairing!==pair)return;
    if(++pollFailures>=3){await disconnect();message(error(e));return;}
  }
  if(pairing===pair)pollId=window.setTimeout(poll,1600);
}
async function disconnect(){
  window.clearTimeout(pollId);companionAbort?.abort();
  const pair=pairing;pairing=undefined;paired=false;remoteTarget='';
  if(pair)await relay('disconnect',{id:pair.id,token:pair.receiver},AbortSignal.timeout(2500)).catch(()=>{});
}
async function incoming(accept:boolean){
  const target=remoteTarget,pair=pairing;
  if(!pair||!validTarget(target))return;
  try{await relay('ack',{id:pair.id,token:pair.receiver,target});}
  catch(e){message(error(e));return;}
  remoteTarget='';close();
  if(accept)await openTarget(target);
  else message('Companion target dismissed.');
}
async function leaveTo(name:string){
  if(immersive&&scene)await scene.xr();
  if(name==='search'){targetField().focus();return;}
  show(name);
}
async function act(id:string){
  try{
    const colon=id.indexOf(':'),key=colon>=0?id.slice(0,colon):id,value=colon>=0?id.slice(colon+1):'';
    switch(key){
      case 'category':case 'direction':
        state={...state,query:{...state.query,[key]:value}};render();return;
      case 'center':scene?.center();return;
      case 'zoom-in':scene?.zoom(.86);return;
      case 'zoom-out':scene?.zoom(1.16);return;
      case 'back':back();return;
      case 'reset':reset();return;
      case 'motion':motionOverride=true;settings.motion=settings.motion?0:1;persist();useSettings();render();return;
      case 'intensity':settings.motionIntensity=settings.motionIntensity>=1.5?.25:settings.motionIntensity+.25;persist();useSettings();render();return;
      case 'expand':await expand();return;
      case 'page':if(value==='in'||value==='out')await paginate(value);return;
      case 'open':await openTarget(value);return;
      case 'node':selectNode(value);return;
      case 'edge':{
        const edge=state.graph.edges.find(e=>e.id===value);if(edge){close();await selectEdge(edge);}return;
      }
      case 'xr':if(xrSupported&&scene){await scene.xr();}return;
      case 'copy':await copyText(value);return;
      case 'link':{
        const url=new URL(location.origin+'/');url.searchParams.set(hash.test(state.target)?'tx':'address',state.target);
        await copyText(url.href);return;
      }
      case 'quick':inputBuffer=targetField().value;show('quick');return;
      case 'keyboard':inputBuffer=element<HTMLInputElement>('quick-target')?.value??inputBuffer;show('keyboard');return;
      case 'key':
        inputBuffer=element<HTMLInputElement>('quick-target')?.value??inputBuffer;
        if(value==='del')inputBuffer=inputBuffer.slice(0,-1);
        else if(value==='clear')inputBuffer='';
        else if(value==='0x')inputBuffer='0x'+inputBuffer.replace(/^0x/,'');
        else inputBuffer=(inputBuffer+value).slice(0,66);
        paintModal();drawPanels();return;
      case 'quick-open':await openTarget((!immersive?element<HTMLInputElement>('quick-target')?.value:undefined)??inputBuffer);return;
      case 'paste':
        try{const raw=(await navigator.clipboard.readText()).trim();inputBuffer=parseTarget(raw)??raw.slice(0,2048);show('quick');}
        catch{if(immersive)show('native');else {element<HTMLInputElement>('quick-target')?.focus();message('Use the browser Paste command or a Bluetooth keyboard.');}}
        return;
      case 'native-keyboard':show('native');return;
      case 'native-exit':await leaveTo('search');return;
      case 'bookmark':{
        if(!addr.test(state.selection))return;
        const at=bookmarks.indexOf(state.selection);
        if(at>=0)bookmarks.splice(at,1);else{bookmarks.unshift(state.selection);bookmarks.splice(64);}
        writeLocal('bookmarks',bookmarks);render();return;
      }
      case 'save':case 'export':if(state.graph.rootAddress)show(key);else message('Open an investigation first.');return;
      case 'snapshots':show(key);await refreshLibrary();return;
      case 'write':{
        state.notes=immersive?state.notes:element<HTMLTextAreaElement>('save-notes')?.value??state.notes;
        const name=(!immersive?element<HTMLInputElement>('save-name')?.value.trim():null)||'Investigation '+shorten(state.graph.rootAddress);
        await storeSnapshot({id:crypto.randomUUID?.()??String(Date.now()),date:Date.now(),snapshot:asSnapshot(name)});
        close();message('Snapshot saved.');return;
      }
      case 'load':{
        const item=library[Number(value)];if(item){restore(item.snapshot);close();}return;
      }
      case 'remove':if(library[Number(value)]){await storeSnapshot(library[Number(value)].id);await refreshLibrary();}return;
      case 'download':downloadable('ethlens-investigation.json',exportData());message('Snapshot exported.');return;
      case 'json-copy':await copyText(JSON.stringify(exportData(),null,2));return;
      case 'import':show('import');return;
      case 'import-exit':await leaveTo('import');return;
      case 'file':element<HTMLInputElement>('import-file').click();return;
      case 'paste-json':element<HTMLTextAreaElement>('json-in').value=await navigator.clipboard.readText();return;
      case 'paste-import':restore(parseSnapshot(await navigator.clipboard.readText()));close();return;
      case 'json-open':restore(parseSnapshot(element<HTMLTextAreaElement>('json-in').value));close();return;
      case 'settings':show('settings');return;
      case 'quality':if(modes.includes(value as Quality)){settings.quality=value as Quality;persist();useSettings();render();}return;
      case 'theme-next':{
        const names=Object.keys(presetThemes) as (keyof typeof presetThemes)[];
        const theme=names[(names.indexOf(settings.theme as keyof typeof presetThemes)+1)%names.length];
        Object.assign(settings,presetThemes[theme],{theme});persist();useSettings();render();return;
      }
      case 'aggregate':settings.aggregate=!settings.aggregate;persist();useSettings();render();return;
      case 'rpc-apply':{
        customUrl=validateRpc(element<HTMLInputElement>('rpc-url').value.trim());sessionStorage.setItem('ethlens.rpc',customUrl);
        settings.rpcMode='custom';persist();paintModal();refreshBlock();message('Custom Mainnet RPC selected.');return;
      }
      case 'rpc-clear':customUrl='';sessionStorage.removeItem('ethlens.rpc');settings.rpcMode='backend';persist();paintModal();refreshBlock();return;
      case 'companion':show(remoteTarget?'received':'companion');return;
      case 'pair':await connect();return;
      case 'disconnect':await disconnect();show('companion');message('Companion disconnected.');return;
      case 'review':show('received');return;
      case 'accept':case 'reject':await incoming(key==='accept');return;
      case 'wallet':show('wallet');await walletLoad();return;
      case 'wallet-dir':walletDirection=value==='in'?'in':'out';await walletLoad();return;
      case 'wallet-next':await walletLoad(true);return;
      case 'wallet-refresh':{
        const token=element<HTMLInputElement>('wallet-token').value.trim();
        if(token&&!addr.test(token))throw Error('Enter a valid token address.');
        walletToken=token;await walletLoad();return;
      }
      case 'annotation':show('annotation');return;
      case 'annotate-exit':await leaveTo('annotation');return;
      case 'annotate':{
        const label=element<HTMLInputElement>('label').value.trim(),cluster=element<HTMLInputElement>('cluster').value.trim(),color=element<HTMLInputElement>('node-color').value;
        state.annotations={...state.annotations,[state.selection]:{label,color,cluster}};close();render();return;
      }
      case 'catalog':case 'tokens':case 'related':inspectPage=0;show(key);return;
      case 'links':show(key);return;
      case 'mark-link':{
        const current=state.tx?.hash??requestedEdge?.hash??'';
        if(!hash.test(current))return;
        if(!state.linkAnchor){state.linkAnchor=current;message('Transaction marked. Select another transfer to link it.');}
        else if(state.linkAnchor===current){state.linkAnchor='';message('Transaction mark cleared.');}
        else{
          if(!manualLinks(current).includes(state.linkAnchor)&&state.links.length<500){
            state.links=[...state.links,{from:state.linkAnchor,to:current}];
            message('Manual link added.');
          }else message('Link already exists or the annotation limit was reached.');
          state.linkAnchor='';
        }
        render();return;
      }
      case 'groups':show(key);return;
      case 'group':{
        const group=addressGroups()[Number(value)];
        if(group){[groupFocus,groupIds]=group;close();render();}
        return;
      }
      case 'group-clear':groupFocus='';groupIds=undefined;close();render();return;
      case 'modal-page':libraryPage=Number(value);drawPanels();return;
      case 'inspect-page':inspectPage=Number(value);paintModal();drawPanels();return;
      case 'wallet-page':walletPageIndex=Number(value);drawPanels();return;
      case 'budget':show(key);return;
      case 'cycle-depth':state.query.depth=state.query.depth%3+1;render();return;
      case 'cycle-limit':state.query.limit=state.query.limit>=20?5:state.query.limit+5;render();return;
      case 'cycle-expansions':state.query.maxExpansions=state.query.maxExpansions>=15?1:Math.min(15,state.query.maxExpansions+3);render();return;
      case 'cycle-nodes':settings.nodeBudget=settings.nodeBudget>=600?60:Math.min(600,settings.nodeBudget+60);persist();useSettings();render();return;
      case 'cycle-edges':settings.edgeBudget=settings.edgeBudget>=1200?120:Math.min(1200,settings.edgeBudget+120);persist();useSettings();render();return;
      case 'fixtures':show(key);return;
      case 'fixture':loadFixture(Number(value));close();return;
      case 'benchmark':startBenchmark();close();return;
      case 'bench-export':downloadable('ethlens-benchmarks.json',benchmarkRuns);return;
      case 'debug':settings.debug=true;persist();show(key);return;
      case 'close':close();return;
    }
  }catch(e){message(error(e));}
}
