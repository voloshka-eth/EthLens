import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import test from 'node:test';
import {companionRelay} from '../server/companion.mjs';

test('pairing is single-use, session-isolated, validated, revocable and rate-limited',async()=>{
  const relay=companionRelay(),server=createServer((req,res)=>relay(req,res,()=>res.writeHead(404).end()));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const action=async (name,body,origin=url)=>{
    const res=await fetch(url+'/relay/'+name,{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
    return {status:res.status,...await res.json()};
  };
  try{
    assert.equal((await action('create',{},'https://example.test')).status,403);
    const first=await action('create',{}), second=await action('create',{});
    assert.match(first.code,/^[0-9]{8}$/);
    assert.ok(first.expires>first.codeExpires);
    const pair=await action('pair',{code:first.code});
    assert.equal(pair.id,first.id);
    assert.equal((await action('pair',{code:first.code})).status,404);
    assert.equal((await action('poll',{id:second.id,token:first.receiver})).status,401);
    assert.equal((await action('send',{id:first.id,token:pair.sender,target:'bad'})).status,400);
    const target='0x'+'E'.repeat(64), sender={id:first.id,token:pair.sender}, receiver={id:first.id,token:first.receiver};
    assert.equal((await action('send',{...sender,target,rpcUrl:'secret'})).status,200);
    assert.equal((await action('send',{...sender,target})).status,429);
    const pending=await action('poll',receiver);
    assert.deepEqual(pending,{status:200,paired:true,target:target.toLowerCase()});
    assert.equal((await action('poll',receiver)).target,target.toLowerCase());
    await action('ack',{...receiver,target:target.toLowerCase()});
    assert.equal((await action('poll',receiver)).target,null);
    assert.equal((await action('share',{...sender,type:'text',value:target})).status,401);
    assert.equal((await action('inbox',receiver)).status,401);
    assert.equal((await action('share',{...receiver,type:'snapshot',value:'{"name":"package"}'})).status,400);
    assert.equal((await action('share',{...receiver,type:'text',value:target})).status,200);
    assert.equal((await action('inbox',sender)).shared.value,target);
    assert.equal((await action('inbox',sender)).shared,null);
    const snapshot=JSON.stringify({version:1,graph:{nodes:[{id:'a'}],edges:[{id:'one'}]}});
    assert.equal((await action('share',{...receiver,type:'snapshot',value:snapshot})).status,200);
    assert.equal((await action('inbox',{...sender,id:second.id})).status,401);
    assert.deepEqual((await action('inbox',sender)).shared,{type:'snapshot',value:snapshot});
    assert.equal((await action('share',{...receiver,type:'snapshot',value:'a'.repeat(262145)})).status,413);
    await action('disconnect',receiver);
    assert.equal((await action('send',{...sender,target})).status,401);
    for(let i=0;i<6;i++)await action('pair',{code:'12341234'});
    assert.equal((await action('pair',{code:'12341234'})).status,429);
  }finally{await new Promise(resolve=>server.close(resolve));}
});
