import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {shorten, type Edge, type Graph, type Snapshot} from './model';

export type Quality='Ultra Performance'|'Performance'|'Balanced'|'Quality'|'Auto';
export const levels=['Ultra Performance','Performance','Balanced','Quality'] as const;
const profiles=[
  {nodes:60,edges:100,labels:2,hz:12,scale:.66,foveation:1,pixel:1,segments:3},
  {nodes:120,edges:240,labels:5,hz:20,scale:.79,foveation:.8,pixel:1,segments:4},
  {nodes:300,edges:600,labels:8,hz:30,scale:.91,foveation:.55,pixel:1.35,segments:6},
  {nodes:600,edges:1200,labels:12,hz:40,scale:1,foveation:.3,pixel:1.7,segments:8},
];
const MAX_NODES=600, MAX_EDGES=1200, LABEL_COUNT=12;
export interface Action { id:string;text:string;active?:boolean;group?:string;disabled?:boolean }
export interface Panel {title:string;lines:string[];actions:Action[]}
export interface SceneOptions {
  quality:Quality;motion:number;nodeBudget:number;edgeBudget:number;aggregate:boolean;accent:string;eth:string;token:string;
}
export interface Pick {node?:string;edges?:Edge[];action?:string}
interface VisibleNode {id:string;base:T.Vector3;position:T.Vector3;phase:number;radius:number}
interface EdgeBin {from:VisibleNode;to:VisibleNode;edges:Edge[];color:T.Color;curve:number;token:boolean;selected:boolean}
interface ButtonBounds {action:Action;x:number;y:number;w:number;h:number}
export interface Metrics {
  fps:number;frame:number;p50:number;p95:number;p99:number;cpu:number;calls:number;triangles:number;
  nodes:number;edges:number;geometries:number;textures:number;quality:string;layout:number;samples:number;
}
const rgb=(hex:number)=>new T.Color(hex);
class SpatialPanel {
  readonly canvas=document.createElement('canvas');
  readonly texture=new T.CanvasTexture(this.canvas);
  readonly mesh:T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>;
  readonly buttons:ButtonBounds[]=[];
  private key='';
  constructor(w:number,h:number,readonly width:number,readonly height:number){
    this.canvas.width=w;this.canvas.height=h;
    this.texture.colorSpace=T.SRGBColorSpace;
    this.texture.generateMipmaps=false;this.texture.minFilter=T.LinearFilter;
    this.mesh=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:this.texture}));
  }
  update(panel:Panel,accent:string){
    const key=JSON.stringify([panel,accent]);if(key===this.key)return;this.key=key;
    const c=this.canvas.getContext('2d')!,w=this.canvas.width,h=this.canvas.height;
    c.fillStyle='#24171c';c.fillRect(0,0,w,h);
    c.fillStyle=accent;c.fillRect(0,0,w,8);
    c.fillStyle='#fff0e2';c.font='600 33px system-ui';c.fillText(panel.title,24,51,w-48);
    c.font='23px system-ui';
    let y=83;
    for(const text of panel.lines.slice(0,7)){c.fillText(text,24,y,w-48);y+=29;}
    this.buttons.length=0;
    let x=24,last='';
    y=Math.min(y+9,h-73);
    for(const action of panel.actions){
      const size=Math.max(68,c.measureText(action.text).width+29);
      if(x+size>w-20||(last&&action.group&&action.group!==last)){x=24;y+=49;}
      if(y+44>h)break;
      c.beginPath();c.roundRect(x,y,size,42,7);
      c.fillStyle=action.active?'#79413b':action.disabled?'#242025':'#3e2a2e';c.fill();
      c.strokeStyle=action.active?'#e1a98a':'#80585b';c.stroke();
      c.fillStyle=action.disabled?'#c2afad':'#fff0e2';c.fillText(action.text,x+14,y+28,size-25);
      this.buttons.push({action,x,y,w:size,h:42});x+=size+8;last=action.group??'';
    }
    this.texture.needsUpdate=true;
  }
  getAction(uv:T.Vector2){
    const x=uv.x*this.canvas.width,y=(1-uv.y)*this.canvas.height;
    return this.buttons.find(b=>!b.action.disabled&&x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)?.action.id;
  }
  dispose(){this.texture.dispose();this.mesh.geometry.dispose();this.mesh.material.dispose();}
}
export class InvestigationScene {
  readonly renderer:T.WebGLRenderer;
  readonly scene=new T.Scene();
  readonly camera=new T.PerspectiveCamera(43,1,.05,110);
  readonly graphRoot=new T.Group();
  readonly xrRig=new T.Group();
  readonly controls:OrbitControls;
  private desk=new T.Group();
  private nodes:T.InstancedMesh;
  private arrows:T.InstancedMesh;
  private indicators:T.InstancedMesh;
  private ring:T.Mesh<T.TorusGeometry,T.MeshBasicMaterial>;
  private brackets:T.LineSegments;
  private grid:T.GridHelper;
  private edges:T.LineSegments;
  private edgePositions=new Float32Array(MAX_EDGES*8*6);
  private edgeColors=new Float32Array(MAX_EDGES*8*6);
  private labels:T.Sprite[]=[];
  private backgroundCanvas=document.createElement('canvas');
  private backgroundTexture=new T.CanvasTexture(this.backgroundCanvas);
  private labelIds:string[]=[];
  private positions=new Map<string,T.Vector3>();
  private visible:VisibleNode[]=[];
  private bins:EdgeBin[]=[];
  private graph:Graph|null=null;
  private viewKey='';
  private selected='';
  private selectedEdge='';
  private annotations:Snapshot['annotations']={};
  private options:SceneOptions={quality:'Auto',motion:0,nodeBudget:600,edgeBudget:1200,aggregate:true,accent:'#420303',eth:'#e9bb83',token:'#c7b9ef'};
  private autoLevel=1;
  private frames=new Float32Array(360);
  private cpuFrames=new Float32Array(360);
  private cursor=0;
  private samples=0;
  private lastFrame=0;
  private frameTime=0;
  private lastMotion=-1;
  private lastStats=0;
  private qualityWindows=0;
  private lastLayout=0;
  private dirty=true;
  private forceSampling=false;
  private benchmarkFrames=new Float32Array(3000);
  private benchmarkCpu=new Float32Array(3000);
  private benchmarkCount=0;
  private savedCamera=new T.Vector3();
  private observer:ResizeObserver;
  private animation=new T.Object3D();
  private raycaster=new T.Raycaster();
  private direction=new T.Vector3();
  private origin=new T.Vector3();
  private temp=new T.Vector3();
  private axis=new T.Vector3(0,1,0);
  private normal=new T.Vector3();
  private localGrip=new T.Vector3();
  private previousGrip=new T.Vector3();
  private ndc=new T.Vector2();
  private hits:T.Intersection[]=[];
  private dock=new SpatialPanel(1120,400,2.52,.9);
  private inspector=new SpatialPanel(650,690,1.05,1.115);
  private xrPanel=new SpatialPanel(940,680,1.61,1.165);
  private controllers:T.Group[]=[];
  private grips=[false,false];
  private grabbing=-1;
  private previousGripSpan=0;
  private secondGrip=new T.Vector3();
  private pressedAtX=0;
  private pressedAtY=0;
  private xrButtonChanged=0;
  private xrScale=1;
  private rootColor=rgb(0xd04739);
  private peerColor=rgb(0xc3b2be);
  private selectedColor=rgb(0xf5bd77);
  private disposed=false;
  onPick:(pick:Pick)=>void=()=>{};
  onMetrics:(metrics:Metrics)=>void=()=>{};
  onVisibility:(nodes:number,edges:number,total:number,groups:number)=>void=()=>{};
  onSession:(active:boolean)=>void=()=>{};

  constructor(private host:HTMLElement){
    this.renderer=new T.WebGLRenderer({antialias:false,powerPreference:'high-performance',alpha:false});
    this.renderer.setClearColor(0x1e0e13);
    this.backgroundCanvas.width=256;this.backgroundCanvas.height=192;
    this.backgroundTexture.colorSpace=T.SRGBColorSpace;
    this.backgroundTexture.generateMipmaps=false;this.backgroundTexture.minFilter=T.LinearFilter;
    this.setBackdrop();
    this.renderer.xr.enabled=true;
    host.appendChild(this.renderer.domElement);
    const solid=new T.OctahedronGeometry(1,0);
    const data=solid.attributes.normal;
    const colors=new Float32Array(data.count*3);
    const light=new T.Vector3(-.6,.8,.65).normalize();
    const normal=new T.Vector3();
    for(let i=0;i<data.count;i++){
      const shade=.39+.61*Math.max(0,normal.fromBufferAttribute(data,i).dot(light));
      colors.set([shade,shade*.97,shade*.92],i*3);
    }
    solid.setAttribute('color',new T.BufferAttribute(colors,3));
    this.nodes=new T.InstancedMesh(solid,new T.MeshBasicMaterial({vertexColors:true}),MAX_NODES);
    this.arrows=new T.InstancedMesh(new T.ConeGeometry(.029,.073,4),new T.MeshBasicMaterial(),MAX_EDGES);
    this.indicators=new T.InstancedMesh(new T.OctahedronGeometry(.025,0),new T.MeshBasicMaterial({color:0xffe6bb}),8);
    const stroke=new T.BufferGeometry();
    stroke.setAttribute('position',new T.BufferAttribute(this.edgePositions,3).setUsage(T.DynamicDrawUsage));
    stroke.setAttribute('color',new T.BufferAttribute(this.edgeColors,3).setUsage(T.DynamicDrawUsage));
    this.edges=new T.LineSegments(stroke,new T.LineBasicMaterial({vertexColors:true}));
    this.ring=new T.Mesh(new T.TorusGeometry(1,.018,4,36),new T.MeshBasicMaterial({color:0xf2bc8f}));
    this.ring.rotation.set(1.02,.37,.45);
    const corners:number[]=[];
    for(const x of [-1,1]) for(const y of [-1,1]) corners.push(x*.7,y,0,x,y,0,x,y,0,x,y*.7,0);
    const bracketGeometry=new T.BufferGeometry();
    bracketGeometry.setAttribute('position',new T.Float32BufferAttribute(corners,3));
    this.brackets=new T.LineSegments(bracketGeometry,new T.LineBasicMaterial({color:0xffddaa}));
    this.graphRoot.add(this.brackets);
    this.grid=new T.GridHelper(16,26,0x563037,0x3e242c);
    this.grid.position.set(0,-2.1,-2);
    this.graphRoot.add(this.edges,this.nodes,this.arrows,this.indicators,this.ring);
    this.scene.add(this.graphRoot,this.grid,this.desk,this.xrRig);
    for(let i=0;i<LABEL_COUNT;i++){
      const canvas=document.createElement('canvas');canvas.width=256;canvas.height=48;
      const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.generateMipmaps=false;map.minFilter=T.LinearFilter;
      const sprite=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false}));
      sprite.scale.set(.93,.175,1);sprite.visible=false;this.labels.push(sprite);this.graphRoot.add(sprite);
    }
    this.camera.position.set(0,0,9.3);
    this.controls=new OrbitControls(this.camera,this.renderer.domElement);
    this.controls.enableDamping=false;this.controls.minDistance=2;this.controls.maxDistance=28;
    this.controls.addEventListener('change',this.changed);
    this.savedCamera.copy(this.camera.position);
    this.xrRig.add(this.dock.mesh,this.inspector.mesh,this.xrPanel.mesh);
    this.dock.mesh.position.set(0,.84,-2.3);this.dock.mesh.rotation.x=-.24;
    this.inspector.mesh.position.set(1.36,1.59,-2.62);this.inspector.mesh.rotation.y=-.29;
    this.xrPanel.mesh.position.set(0,1.6,-1.92);
    this.xrPanel.mesh.visible=false;this.xrRig.visible=false;
    const handleGeometry=new T.CylinderGeometry(.026,.022,.105,6);
    const handleMaterial=new T.MeshBasicMaterial({color:0xb18a80});
    for(let i=0;i<2;i++){
      const controller=this.renderer.xr.getController(i);
      this.controllers.push(controller);
      const ray=new T.Line(new T.BufferGeometry().setFromPoints([new T.Vector3(),new T.Vector3(0,0,-1)]),new T.LineBasicMaterial({color:0xf0c7b2}));
      ray.scale.z=5;controller.add(ray);this.xrRig.add(controller);
      const handle=new T.Mesh(handleGeometry,handleMaterial);
      handle.position.set(0,-.038,.018);handle.rotation.x=.39;controller.add(handle);
      controller.addEventListener('select',()=>{const result=this.controllerHit(i);if(result)this.onPick(result);});
      controller.addEventListener('squeezestart',()=>this.setGrip(i,true));
      controller.addEventListener('squeezeend',()=>this.setGrip(i,false));
      controller.addEventListener('disconnected',()=>this.setGrip(i,false));
    }
    this.renderer.xr.addEventListener('sessionstart',this.sessionStart);
    this.renderer.xr.addEventListener('sessionend',this.sessionEnd);
    this.renderer.domElement.addEventListener('pointerdown',this.pointerDown);
    this.renderer.domElement.addEventListener('pointerup',this.pointerUp);
    this.observer=new ResizeObserver(this.resize);
    this.observer.observe(host);
    this.renderer.setAnimationLoop(this.frame);
    this.resize();
  }
  private profile(){return profiles[this.level()];}
  private setBackdrop(){
    const c=this.backgroundCanvas.getContext('2d')!;
    const base=rgb(0x240e17).lerp(new T.Color(this.options.accent),.43);
    const g=c.createRadialGradient(114,98,10,121,90,153);
    g.addColorStop(0,'#'+base.getHexString());g.addColorStop(.52,'#211019');g.addColorStop(1,'#130d13');
    c.fillStyle=g;c.fillRect(0,0,256,192);
    this.backgroundTexture.needsUpdate=true;
    this.scene.background=this.renderer.xr.isPresenting?rgb(0x241018):this.backgroundTexture;
  }
  private level(){return this.options.quality==='Auto'?this.autoLevel:Math.max(0,levels.indexOf(this.options.quality));}
  private changed=()=>{this.dirty=true;};
  private resize=()=>{
    if(this.renderer.xr.isPresenting)return;
    const w=this.host.clientWidth,h=this.host.clientHeight;
    if(!w||!h)return;
    this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,this.profile().pixel));
    this.renderer.setSize(w,h,false);this.dirty=true;
  };
  setOptions(next:SceneOptions){
    const previous=this.options;this.options={...next};
    if(previous.quality!==next.quality){
      this.autoLevel=1;this.qualityWindows=0;
      if(this.renderer.xr.isPresenting)this.renderer.xr.setFoveation(this.profile().foveation);
      this.resize();
    }
    if(previous.accent!==next.accent){
      this.setBackdrop();
      this.rootColor.set(next.accent).lerp(rgb(0xff6c4a),.64);
    }
    if(this.graph)this.rebuild();
  }
  setGraph(graph:Graph,key:string,selection:string,edge:string,annotations:Snapshot['annotations']){
    if(graph===this.graph&&key===this.viewKey&&selection===this.selected&&edge===this.selectedEdge&&annotations===this.annotations)return;
    const structural=this.viewKey!==key||graph.nodes.some(node=>!this.positions.has(node.id));
    if(this.viewKey!==key){this.positions.clear();this.viewKey=key;}
    this.graph=graph;this.selected=selection;this.selectedEdge=edge;this.annotations=annotations;
    if(structural)this.layout();
    this.rebuild();
  }
  private layout(){
    const t=performance.now(),graph=this.graph!;
    // Keep occupied slots on expansion. Allocate deterministic concentric tiers.
    const adjacency=new Map<string,string[]>();
    for(const edge of graph.edges){
      for(const [a,b] of [[edge.source,edge.target],[edge.target,edge.source]]){
        let peers=adjacency.get(a);if(!peers)adjacency.set(a,peers=[]);peers.push(b);
      }
    }
    const ordered=[graph.rootAddress], seen=new Set(ordered);
    for(let i=0;i<ordered.length;i++)for(const peer of adjacency.get(ordered[i])??[]){
      if(!seen.has(peer)){seen.add(peer);ordered.push(peer);}
    }
    for(const node of graph.nodes)if(!seen.has(node.id)){seen.add(node.id);ordered.push(node.id);}
    for(const id of ordered){
      if(this.positions.has(id))continue;
      const i=this.positions.size, angle=(i-1)*2.39996323+.48;
      const radius=i?Math.min(18,.66+.245*Math.sqrt(i)+.08*Math.min(i,8)):0;
      this.positions.set(id,new T.Vector3(Math.cos(angle)*radius*1.52,Math.sin(angle)*radius*.85,i?Math.sin(i*1.77)*.42:0));
    }
    this.lastLayout=performance.now()-t;
  }
  private rebuild(){
    const graph=this.graph!,profile=this.profile(),maxNodes=Math.min(profile.nodes,this.options.nodeBudget);
    const maxEdges=Math.min(profile.edges,this.options.edgeBudget);
    const byId=new Map<string,VisibleNode>();
    const focused=graph.edges.find(e=>e.id===this.selectedEdge);
    const prioritized=new Set([graph.rootAddress,this.selected,focused?.source,focused?.target,...graph.nodes.map(n=>n.id)]);
    for(const id of prioritized){
      if(!id||byId.size>=maxNodes)continue;
      const base=this.positions.get(id);if(!base)continue;
      byId.set(id,{id,base,position:base.clone(),phase:byId.size*1.73,radius:id===graph.rootAddress?.33:id===this.selected?.239:.157});
    }
    this.visible=[...byId.values()];
    const bins=new Map<string,EdgeBin>();
    const transferEdges=focused?[focused,...graph.edges.filter(e=>e.id!==focused.id)]:graph.edges;
    for(const edge of transferEdges){
      const from=byId.get(edge.source),to=byId.get(edge.target);if(!from||!to)continue;
      const token=edge.category==='erc20';
      const key=this.options.aggregate?JSON.stringify([edge.source,edge.target,token,edge.tokenAddress]):edge.id;
      const bin=bins.get(key);
      if(bin){bin.edges.push(edge);continue;}
      if(bins.size>=maxEdges)continue;
      const highlight=edge.id===this.selectedEdge;
      const color=new T.Color(token?this.options.token:this.options.eth).multiplyScalar(highlight?1:.66);
      bins.set(key,{from,to,edges:[edge],color,curve:((bins.size%5)-2)*.048,token,selected:highlight});
    }
    this.bins=[...bins.values()];
    this.nodes.count=this.visible.length;
    this.arrows.count=this.bins.length;
    for(let i=0;i<this.visible.length;i++){
      const node=this.visible[i];
      const annotation=this.annotations[node.id];
      const c=node.id===graph.rootAddress?this.rootColor:
        node.id===this.selected?this.selectedColor:annotation?new T.Color(annotation.color):this.peerColor;
      this.nodes.setColorAt(i,c);
    }
    if(this.nodes.instanceColor)this.nodes.instanceColor.needsUpdate=true;
    for(let i=0;i<this.bins.length;i++)this.arrows.setColorAt(i,this.bins[i].color);
    if(this.arrows.instanceColor)this.arrows.instanceColor.needsUpdate=true;
    const panelLabels=this.visible.slice(0,profile.labels);
    for(let i=0;i<this.labels.length;i++){
      const sprite=this.labels[i],node=panelLabels[i];sprite.visible=!!node;
      if(!node)continue;
      const title=node.id===graph.rootAddress?'ROOT':this.annotations[node.id]?.label||shorten(node.id);
      if(this.labelIds[i]===title)continue;this.labelIds[i]=title;
      const map=sprite.material.map!,c=(map.image as HTMLCanvasElement).getContext('2d')!;
      c.clearRect(0,0,256,48);c.fillStyle='#281a20';c.beginPath();c.roundRect(2,2,252,44,12);c.fill();
      c.fillStyle='#ffe3cb';c.font='500 23px monospace';c.textAlign='center';c.textBaseline='middle';c.fillText(title,128,24,236);
      map.needsUpdate=true;
    }
    this.grid.visible=this.level()>0;
    this.lastMotion=-1;
    this.updateGeometry(0);
    this.nodes.computeBoundingSphere();
    const bound=this.nodes.boundingSphere;
    if(bound){
      bound.radius+=.3;
      this.edges.geometry.boundingSphere=bound;
      this.arrows.boundingSphere=bound;
    }
    this.indicators.frustumCulled=false;
    this.onVisibility(this.visible.length,this.bins.reduce((n,b)=>n+b.edges.length,0),graph.edges.length,this.bins.length);
    this.dirty=true;
  }
  private edgePoint(bin:EdgeBin,f:number,out:T.Vector3){
    out.lerpVectors(bin.from.position,bin.to.position,f);
    if(bin.from===bin.to){
      out.x+=.22*Math.sin(Math.PI*2*f);
      out.y+=.21*(1-Math.cos(Math.PI*2*f));
    }else{
      out.y+=Math.sin(Math.PI*f)*bin.curve;
    }
  }
  private updateGeometry(time:number){
    for(let i=0;i<this.visible.length;i++){
      const n=this.visible[i];
      n.position.copy(n.base);
      if(i>0&&i<32&&this.options.motion)n.position.y+=Math.sin(time*.00085+n.phase)*this.options.motion*.032;
      this.animation.position.copy(n.position);this.animation.scale.setScalar(n.radius);
      this.animation.rotation.set(.22,.31+i*.39,.04);this.animation.updateMatrix();
      this.nodes.setMatrixAt(i,this.animation.matrix);
      if(i<this.labels.length){
        this.labels[i].position.copy(n.position);this.labels[i].position.y-=n.radius+.12;
      }
      if(n.id===this.selected){
        this.brackets.position.copy(n.position);this.brackets.position.z+=n.radius*.78;
        this.brackets.scale.setScalar(n.radius*1.14);
      }
    }
    this.nodes.instanceMatrix.needsUpdate=true;
    const root=this.visible[0];
    this.ring.visible=!!root;
    this.brackets.visible=!!this.selected&&this.visible.some(this.isSelectedNode);
    if(root){this.ring.position.copy(root.position);this.ring.scale.setScalar(root.radius*1.35);}
    const segments=this.profile().segments;
    let offset=0,animated=0;
    for(let i=0;i<this.bins.length;i++){
      const bin=this.bins[i];
      for(let j=0;j<segments;j++){
        this.edgePoint(bin,j/segments,this.temp);
        this.edgePoint(bin,(j+(bin.token?.64:1))/segments,this.direction);
        this.temp.toArray(this.edgePositions,offset);this.direction.toArray(this.edgePositions,offset+3);
        bin.color.toArray(this.edgeColors,offset);bin.color.toArray(this.edgeColors,offset+3);offset+=6;
      }
      this.edgePoint(bin,.74,this.temp);this.edgePoint(bin,.70,this.direction);
      this.direction.subVectors(this.temp,this.direction).normalize();
      if(this.direction.lengthSq()<.001)this.direction.set(0,1,0);
      this.animation.position.copy(this.temp);
      this.animation.scale.setScalar(bin.selected?1.46:1);
      this.animation.quaternion.setFromUnitVectors(this.axis,this.direction);
      this.animation.updateMatrix();this.arrows.setMatrixAt(i,this.animation.matrix);
      if(this.options.motion&&bin.selected&&animated<1){
        this.edgePoint(bin,(time*.00024+i*.1)%1,this.animation.position);
        this.animation.scale.setScalar(1);this.animation.updateMatrix();this.indicators.setMatrixAt(animated++,this.animation.matrix);
      }
    }
    this.indicators.count=animated;
    if(animated)this.indicators.instanceMatrix.needsUpdate=true;
    this.arrows.instanceMatrix.needsUpdate=true;
    this.edges.geometry.setDrawRange(0,offset/3);
    this.edges.geometry.attributes.position.needsUpdate=true;
    this.edges.geometry.attributes.color.needsUpdate=true;
  }
  private isSelectedNode=(node:VisibleNode)=>node.id===this.selected;
  setPanels(dock:Panel,inspect:Panel,modal?:Panel){
    this.dock.update(dock,this.options.accent);this.inspector.update(inspect,this.options.accent);
    this.xrPanel.mesh.visible=!!modal;
    if(modal)this.xrPanel.update(modal,this.options.accent);
    this.dirty=true;
  }
  center(){
    this.graphRoot.rotation.set(0,0,0);
    if(this.renderer.xr.isPresenting){
      this.graphRoot.position.set(-.42,1.65,-3.15);this.graphRoot.scale.setScalar(.91);
    }else{
      this.graphRoot.position.set(0,0,0);this.graphRoot.scale.setScalar(1);
      this.controls.target.set(0,0,0);this.camera.position.set(0,0,9.3);this.controls.update();
    }
    this.dirty=true;
  }
  zoom(factor:number){
    if(this.renderer.xr.isPresenting)this.graphRoot.scale.setScalar(T.MathUtils.clamp(this.graphRoot.scale.x*factor,.25,3));
    else{this.camera.position.sub(this.controls.target).multiplyScalar(factor).add(this.controls.target);this.controls.update();}
    this.dirty=true;
  }
  async xr(){
    const current=this.renderer.xr.getSession();
    if(current){await current.end();return;}
    this.xrScale=this.profile().scale;
    this.renderer.xr.setFramebufferScaleFactor(this.xrScale);
    this.renderer.xr.setReferenceSpaceType('local-floor');
    const session=await navigator.xr!.requestSession('immersive-vr',{optionalFeatures:['local-floor','bounded-floor','dom-overlay'],domOverlay:{root:document.body}});
    try{await this.renderer.xr.setSession(session);}catch(error){await session.end();throw error;}
    const hz=session as XRSession & {supportedFrameRates?:Float32Array;updateTargetFrameRate?:(value:number)=>Promise<void>};
    if(hz.supportedFrameRates?.includes(72))void hz.updateTargetFrameRate?.(72).catch(()=>{});
  }
  private sessionStart=()=>{
    this.savedCamera.copy(this.camera.position);
    this.controls.enabled=false;this.xrRig.visible=true;
    this.renderer.xr.setFoveation(this.profile().foveation);
    this.setBackdrop();this.center();this.resetStats();this.onSession(true);
  };
  private sessionEnd=()=>{
    this.xrRig.visible=false;this.grabbing=-1;this.grips.fill(false);this.previousGripSpan=0;this.controls.enabled=true;
    this.graphRoot.position.set(0,0,0);this.graphRoot.rotation.set(0,0,0);this.graphRoot.scale.setScalar(1);
    this.camera.position.copy(this.savedCamera);this.controls.update();
    this.setBackdrop();this.resize();this.resetStats();this.onSession(false);
  };
  private setGrip(index:number,pressed:boolean){
    this.grips[index]=pressed;
    this.grabbing=pressed?index:this.grips[1-index]?1-index:-1;
    this.previousGripSpan=0;
    if(this.grabbing>=0)this.controllers[this.grabbing].getWorldPosition(this.previousGrip);
  }
  private pointerDown=(e:PointerEvent)=>{this.pressedAtX=e.clientX;this.pressedAtY=e.clientY;};
  private pointerUp=(e:PointerEvent)=>{
    if(e.button!==0||Math.hypot(e.clientX-this.pressedAtX,e.clientY-this.pressedAtY)>6)return;
    const rect=this.renderer.domElement.getBoundingClientRect();
    this.ndc.set((e.clientX-rect.left)/rect.width*2-1,-((e.clientY-rect.top)/rect.height)*2+1);
    this.raycaster.setFromCamera(this.ndc,this.camera);
    const pick=this.pickGraph();if(pick)this.onPick(pick);
  };
  private controllerHit(index:number){
    const c=this.controllers[index];c.updateWorldMatrix(true,false);
    this.raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
    this.raycaster.ray.direction.set(0,0,-1).transformDirection(c.matrixWorld);
    if(this.xrPanel.mesh.visible)return this.hitPanel(this.xrPanel);
    return this.hitPanel(this.dock)||this.hitPanel(this.inspector)||this.pickGraph();
  }
  private hitPanel(panel:SpatialPanel):Pick|undefined {
    this.hits.length=0;this.raycaster.intersectObject(panel.mesh,false,this.hits);
    if(!this.hits.length)return;
    const uv=this.hits[0].uv, action=uv&&panel.getAction(uv);
    return action?{action}:{};
  }
  private pickGraph():Pick|undefined {
    this.graphRoot.updateWorldMatrix(true,false);
    const ray=this.raycaster.ray;
    this.origin.copy(ray.origin);this.direction.copy(ray.direction).add(ray.origin);
    this.graphRoot.worldToLocal(this.origin);this.graphRoot.worldToLocal(this.direction);
    ray.set(this.origin,this.direction.sub(this.origin).normalize());
    let best=Infinity,choice:VisibleNode|undefined;
    for(const n of this.visible){
      const distance=ray.distanceSqToPoint(n.position);
      if(distance>n.radius*n.radius*1.15)continue;
      const depth=this.temp.subVectors(n.position,ray.origin).dot(ray.direction);
      if(depth>=0&&depth<best){best=depth;choice=n;}
    }
    if(choice)return {node:choice.id};
    let connection:EdgeBin|undefined;
    best=.087**2;
    for(const bin of this.bins){
      for(let i=0;i<4;i++){
        this.edgePoint(bin,i/4,this.temp);this.edgePoint(bin,(i+1)/4,this.normal);
        const d=ray.distanceSqToSegment(this.temp,this.normal);
        if(d<best){best=d;connection=bin;}
      }
    }
    if(connection)return {edges:connection.edges};
  }
  private resetStats(){this.cursor=0;this.samples=0;this.lastFrame=0;this.lastStats=0;this.qualityWindows=0;}
  benchmark(enabled:boolean){
    this.forceSampling=enabled;this.dirty=true;
    if(enabled){this.benchmarkCount=0;this.resetStats();return undefined;}
    return this.benchmarkCount>1?this.metricsFor(this.benchmarkFrames,this.benchmarkCpu,this.benchmarkCount):undefined;
  }
  private metricsFor(intervals:Float32Array,cpuTimes:Float32Array,count:number):Metrics{
    const sorted=intervals.slice(0,count).sort(),info=this.renderer.info;
    const p=(quantile:number)=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*quantile))];
    let total=0,cpu=0;
    for(let i=0;i<count;i++){total+=intervals[i];cpu+=cpuTimes[i];}
    const mean=total/count;
    return {fps:1000/mean,frame:mean,p50:p(.5),p95:p(.95),p99:p(.99),cpu:cpu/count,calls:info.render.calls,
      triangles:info.render.triangles,nodes:this.visible.length,edges:this.bins.length,geometries:info.memory.geometries,
      textures:info.memory.textures,quality:levels[this.level()],layout:this.lastLayout,samples:count};
  }
  private frame=(time:number)=>{
    const xr=this.renderer.xr.isPresenting;
    const render=xr||this.dirty||!!this.options.motion||this.forceSampling;
    if(!render){this.lastFrame=0;return;}
    const begin=performance.now();
    const dt=this.lastFrame?time-this.lastFrame:0;this.lastFrame=time;
    if(xr){
      if(this.grabbing>=0){
        this.controllers[this.grabbing].getWorldPosition(this.localGrip);
        if(this.grips[0]&&this.grips[1]){
          this.controllers[1-this.grabbing].getWorldPosition(this.secondGrip);
          const span=this.localGrip.distanceTo(this.secondGrip);
          if(this.previousGripSpan>.06&&span>.06)this.zoom(span/this.previousGripSpan);
          this.previousGripSpan=span;
        }else this.graphRoot.position.add(this.temp.subVectors(this.localGrip,this.previousGrip));
        this.previousGrip.copy(this.localGrip);
      }
      const session=this.renderer.xr.getSession();
      if(session){
        const step=Math.min(dt,40);
        for(const input of session.inputSources){
          const horizontal=input.gamepad?.axes[2]??0;
          const vertical=input.gamepad?.axes[3]??0;
          if(Math.abs(horizontal)>.3)this.graphRoot.rotateY(horizontal*step*.0016);
          if(Math.abs(vertical)>.3)this.zoom(Math.exp(-vertical*step*.0015));
          const button=input.gamepad?.buttons;
          if(button?.[4]?.pressed&&time-this.xrButtonChanged>650){this.xrButtonChanged=time;this.onPick({action:'expand'});}
          if(button?.[5]?.pressed&&time-this.xrButtonChanged>650){this.xrButtonChanged=time;this.onPick({action:'back'});}
        }
      }
    }
    if(this.options.motion>0&&time-this.lastMotion>=1000/this.profile().hz){
      this.updateGeometry(time);this.lastMotion=time;
    }
    this.renderer.render(this.scene,this.camera);this.dirty=false;
    if(dt>0){
      const cpu=performance.now()-begin;
      this.frames[this.cursor]=dt;this.cpuFrames[this.cursor]=cpu;
      this.cursor=(this.cursor+1)%this.frames.length;this.samples=Math.min(this.frames.length,this.samples+1);
      if(this.forceSampling&&this.benchmarkCount<this.benchmarkFrames.length){
        this.benchmarkFrames[this.benchmarkCount]=dt;this.benchmarkCpu[this.benchmarkCount++]=cpu;
      }
    }
    if(time-this.lastStats>=2000&&this.samples>=15){
      this.lastStats=time;
      const metrics=this.metricsFor(this.frames,this.cpuFrames,this.samples);
      this.onMetrics(metrics);
      if(xr&&this.options.quality==='Auto'&&this.samples>=100){
        const hz=(this.renderer.xr.getSession() as XRSession & {frameRate?:number})?.frameRate??72;
        const budget=1000/hz;
        const step=metrics.p95>budget*1.28?-1:metrics.p95<budget*1.08&&metrics.cpu<budget*.48?1:0;
        this.qualityWindows=step===0?0:Math.sign(this.qualityWindows)===step?this.qualityWindows+step:step;
        if(this.qualityWindows<=-2||this.qualityWindows>=5){
          const level=T.MathUtils.clamp(this.autoLevel+step,0,2);
          this.qualityWindows=0;
          if(level!==this.autoLevel){this.autoLevel=level;this.renderer.xr.setFoveation(this.profile().foveation);if(this.graph)this.rebuild();}
        }
      }
    }
  };
  dispose(){
    if(this.disposed)return;this.disposed=true;
    void this.renderer.xr.getSession()?.end().catch(()=>{});
    this.renderer.setAnimationLoop(null);this.observer.disconnect();this.controls.dispose();
    this.renderer.domElement.removeEventListener('pointerdown',this.pointerDown);
    this.renderer.domElement.removeEventListener('pointerup',this.pointerUp);
    this.renderer.xr.removeEventListener('sessionstart',this.sessionStart);this.renderer.xr.removeEventListener('sessionend',this.sessionEnd);
    for(const panel of [this.dock,this.inspector,this.xrPanel]){panel.dispose();panel.mesh.removeFromParent();}
    for(const label of this.labels)label.material.map?.dispose();
    const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>();
    this.scene.traverse(obj=>{
      if(obj instanceof T.Mesh||obj instanceof T.Line||obj instanceof T.Sprite){
        if(!(obj instanceof T.Sprite))geometries.add(obj.geometry);
        for(const material of Array.isArray(obj.material)?obj.material:[obj.material])materials.add(material);
        if(obj instanceof T.InstancedMesh)obj.dispose();
      }
    });
    geometries.forEach(geometry=>geometry.dispose());materials.forEach(material=>material.dispose());
    this.backgroundTexture.dispose();this.renderer.dispose();this.renderer.domElement.remove();
  }
}
