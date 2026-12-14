import {spawn} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {createConnection, createServer} from 'node:net';
import {resolve} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {parseEnv} from 'node:util';

const root=fileURLToPath(new URL('../',import.meta.url));
const backend=resolve(root,'backend');
const frontend=resolve(root,'frontend');
const npm=process.env.npm_execpath;
const demo=process.argv.includes('--demo');
const host=process.env.ETHLENS_HOST??'127.0.0.1';
const port=Number(process.env.ETHLENS_PORT??5173);
const children=new Set();
let stopping=false;

function stop(code){
  if(stopping)return;
  stopping=true;
  process.exitCode=code;
  for(const child of children)child.kill();
}
process.on('SIGINT',()=>stop(130));
if(process.platform==='win32')process.on('SIGBREAK',()=>stop(130));
process.on('SIGTERM',()=>stop(143));

function run(cwd,args,env=process.env){
  if(stopping)return Promise.resolve();
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,args,{cwd,env,stdio:'inherit'});
    children.add(child);
    child.once('error',reject);
    child.once('close',(code,signal)=>{
      children.delete(child);
      if(stopping||code===0)resolve();
      else reject(Error(`${args.at(-1)} exited with ${signal??code}.`));
    });
  });
}

function checkPort(host,port){
  return new Promise((resolve,reject)=>{
    const check=createServer();
    check.once('error',error=>reject(Error(`Could not open ${host}:${port} (${error.code}). Check port availability and permissions.`)));
    check.listen(port,host,()=>check.close(resolve));
  });
}

async function waitForPort(host,port){
  for(let attempt=0;attempt<80&&!stopping;attempt++){
    const ready=await new Promise(resolve=>{
      const socket=createConnection({host,port});
      const finish=online=>{socket.destroy();resolve(online);};
      socket.once('connect',()=>finish(true));
      socket.once('error',()=>finish(false));
      socket.setTimeout(300,()=>finish(false));
    });
    if(ready)return;
    await delay(150);
  }
  if(!stopping)throw Error(`The server at ${host}:${port} did not start in time.`);
}

async function prepare(directory){
  if(!existsSync(resolve(directory,'node_modules','.package-lock.json')))await run(directory,[npm,'ci']);
  await run(directory,[npm,'run','build']);
}

async function start(){
  if(!npm)throw Error('Run npm start or npm run demo from the repository root.');
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('ETHLENS_PORT must be between 1 and 65535.');

  if(!demo){
    const envFile=resolve(backend,'.env');
    const rpc=process.env.ETH_RPC_URL??(existsSync(envFile)?parseEnv(readFileSync(envFile,'utf8')).ETH_RPC_URL:'');
    if(!rpc?.trim()||rpc.includes('YOUR_ALCHEMY_API_KEY')){
      throw Error('Copy backend/.env.example to backend/.env and set ETH_RPC_URL, or run npm run demo without a key.');
    }
  }

  const frontendEnv={...process.env};
  for(const key of ['ETHLENS_CERT','ETHLENS_KEY']){
    if(frontendEnv[key])frontendEnv[key]=resolve(root,frontendEnv[key]);
  }
  if(Boolean(frontendEnv.ETHLENS_CERT)!==Boolean(frontendEnv.ETHLENS_KEY)){
    throw Error('Set both ETHLENS_CERT and ETHLENS_KEY to enable HTTPS.');
  }
  if(!frontendEnv.ETHLENS_CERT&&!['localhost','127.0.0.1','::1'].includes(host)){
    throw Error('Wi-Fi access requires ETHLENS_CERT and ETHLENS_KEY.');
  }

  if(!demo)await checkPort('127.0.0.1',80);
  await checkPort(host,port);
  await Promise.all(demo?[prepare(frontend)]:[prepare(backend),prepare(frontend)]);
  if(stopping)return;

  const servers=[];
  if(!demo){
    servers.push(run(backend,['dist/main.js']));
    await Promise.race([waitForPort('127.0.0.1',80),...servers]);
    if(stopping)return;
  }
  servers.push(run(frontend,['server/start.mjs'],frontendEnv));
  const connectHost=host==='0.0.0.0'?'127.0.0.1':host==='::'?'::1':host;
  await Promise.race([waitForPort(connectHost,port),...servers]);
  if(stopping)return;

  const protocol=frontendEnv.ETHLENS_CERT?'https':'http';
  const browserHost=host==='0.0.0.0'||host==='::'?'localhost':host.includes(':')?`[${host}]`:host;
  console.log(`\nEthLens: ${protocol}://${browserHost}:${port}/${demo?'?fixture=25':''}`);
  console.log('Press Ctrl+C to stop EthLens.\n');

  await Promise.race(servers);
  stop(1);
}

try{
  await start();
}catch(error){
  if(!stopping)console.error(`EthLens: ${error.message}`);
  stop(1);
}
