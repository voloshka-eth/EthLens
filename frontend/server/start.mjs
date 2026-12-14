import {createServer as createHttpServer, request} from 'node:http';
import {createServer as createHttpsServer} from 'node:https';
import {readFileSync,createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {companionRelay} from './companion.mjs';

const host=process.env.ETHLENS_HOST??'127.0.0.1';
const port=Number(process.env.ETHLENS_PORT??5173);
const upstream=new URL(process.env.ETHLENS_API??'http://127.0.0.1:80');
if(upstream.protocol!=='http:'||upstream.username||upstream.password)throw Error('ETHLENS_API must be an HTTP server URL without credentials.');
const cert=process.env.ETHLENS_CERT, key=process.env.ETHLENS_KEY;
if(Boolean(cert)!==Boolean(key))throw Error('Set both ETHLENS_CERT and ETHLENS_KEY.');
if(!cert&&!['127.0.0.1','localhost','::1'].includes(host))throw Error('LAN access requires trusted HTTPS.');
const dist=fileURLToPath(new URL('../dist/',import.meta.url));
const relay=companionRelay();
const publicTypes={'.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.html':'text/html; charset=utf-8'};
const rpcRoutes=/^\/api\/(?:blockchain\/block|transaction\/0x[0-9a-f]{64}|wallets\/0x[0-9a-f]{40}\/(?:balance|transfers)|graph\/wallet\/0x[0-9a-f]{40}|investigations\/0x[0-9a-f]{40})$/i;
function response(res,status,text){
  res.writeHead(status,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
  res.end(text);
}
async function route(req,res){
  const raw=req.url??'/';
  if(raw.length>4096)return response(res,414,'URL too long.');
  const url=new URL(raw,'http://localhost');
  const pathname=url.pathname;
  if(req.method!=='GET')return response(res,405,'Method not allowed.');
  if(rpcRoutes.test(pathname)){
    const proxy=request(upstream,{method:'GET',path:pathname.slice(4)+url.search,timeout:22_000},incoming=>{
      res.writeHead(incoming.statusCode??502,{'Content-Type':incoming.headers['content-type']??'application/json','Cache-Control':'no-store'});
      incoming.pipe(res);
    });
    proxy.on('timeout',()=>proxy.destroy());
    proxy.on('error',()=>{
      if(res.headersSent){res.destroy();return;}
      res.writeHead(502,{'Content-Type':'application/json','Cache-Control':'no-store'});
      res.end(JSON.stringify({message:'EthLens backend is unavailable.'}));
    });
    res.on('close',()=>proxy.destroy());
    proxy.end();return;
  }
  let file=pathname;
  if(['/','/companion'].includes(pathname))file='/index.html';
  if(file!=='/index.html'&&file!=='/orbit.svg'&&!/^\/assets\/[a-zA-Z0-9_.-]+\.(?:js|css)$/.test(file))return response(res,404,'Not found.');
  const path=join(dist,file.slice(1));
  try{
    const info=await stat(path);
    if(!info.isFile())return response(res,404,'Not found.');
    res.writeHead(200,{'Content-Type':publicTypes[file.slice(file.lastIndexOf('.'))],
      'Content-Length':info.size,'Cache-Control':file.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache',
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
    createReadStream(path).on('error',()=>res.destroy()).pipe(res);
  }catch{response(res,404,'Run npm run build first.');}
}
const handler=(req,res)=>relay(req,res,()=>route(req,res).catch(()=>response(res,400,'Invalid request.')));
const server=cert?createHttpsServer({cert:readFileSync(cert),key:readFileSync(key)},handler):createHttpServer(handler);
server.listen(port,host,()=>console.log('EthLens XR listening on '+(cert?'https':'http')+'://'+host+':'+port));
