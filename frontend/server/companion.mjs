import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const targetPattern = /^0x(?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})$/;
const pairingLifetime = 120_000;
const sessionLifetime = 900_000;
const maxShareBytes = 256 * 1024;
const token = () => randomBytes(32).toString('hex');

export function companionRelay() {
  const sessions = new Map(), codes = new Map(), attempts = new Map();
  function reply(res, code, body) {
    res.writeHead(code, {'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
    res.end(JSON.stringify(body));
  }
  function remove(id, session) {
    sessions.delete(id);
    if(codes.get(session.code)===id)codes.delete(session.code);
  }
  return async (req, res, next) => {
    const path = req.url?.split('?')[0];
    if (!path?.startsWith('/relay/')) return next();
    const now = Date.now();
    for (const [id,s] of sessions) {
      if (s.expires <= now || (!s.sender && s.codeExpires <= now)) remove(id,s);
    }
    for (const [ip,entry] of attempts) if (entry.until <= now) attempts.delete(ip);
    const origin = req.headers.origin;
    const host = req.headers.host;
    if (req.method !== 'POST' || !origin || (origin !== 'http://'+host && origin !== 'https://'+host)
        || req.headers['sec-fetch-site'] === 'cross-site' || req.headers['content-type'] !== 'application/json') {
      return reply(res,403,{error:'Same-origin JSON requests only.'});
    }
    try {
      let raw = '';
      let bytes = 0;
      const maxBody=path==='/relay/share'?maxShareBytes+64*1024:1024;
      for await (const chunk of req) {
        bytes+=chunk.length;
        if(bytes>maxBody)return reply(res,413,{error:'Use the browser to download larger snapshots.'});
        raw += chunk;
      }
      const body = JSON.parse(raw);
      if (!body || typeof body !== 'object') return reply(res,400,{error:'Invalid request.'});
      if (path === '/relay/create' || path === '/relay/pair') {
        const ip = req.socket.remoteAddress;
        const key = path+':'+ip;
        if (!attempts.has(key) && attempts.size >= 1000) return reply(res,429,{error:'Try again in one minute.'});
        const entry = attempts.get(key) ?? {count:0,until:now+60_000};
        attempts.set(key,entry);
        if (++entry.count > (path.endsWith('pair') ? 8 : 10)) return reply(res,429,{error:'Try again in one minute.'});
      }
      if (path === '/relay/create') {
        if (sessions.size >= 128) return reply(res,503,{error:'Relay is full.'});
        let code;
        do { code = String(randomInt(10000000,100000000)); } while(codes.has(code));
        const id = token(), receiver = token();
        sessions.set(id,{code,codeExpires:now+pairingLifetime,expires:now+sessionLifetime,receiver,sender:null,pending:null,lastSend:0,shared:null});
        codes.set(code,id);
        return reply(res,200,{id,code,receiver,codeExpires:now+pairingLifetime,expires:now+sessionLifetime});
      }
      if (path === '/relay/pair') {
        const id = typeof body.code === 'string' && /^\d{8}$/.test(body.code) ? codes.get(body.code) : undefined;
        const s = sessions.get(id);
        if (!s || s.sender) return reply(res,404,{error:'Code is invalid or expired.'});
        s.sender = token();
        codes.delete(s.code);
        return reply(res,200,{id,sender:s.sender});
      }
      const s = typeof body.id === 'string' && sessions.get(body.id);
      const secret = path === '/relay/send'||path === '/relay/inbox' ? s?.sender : s?.receiver;
      if (!secret || typeof body.token !== 'string' || !/^[a-f0-9]{64}$/.test(body.token)
        || !timingSafeEqual(Buffer.from(secret,'hex'),Buffer.from(body.token,'hex'))) {
        return reply(res,401,{error:'Pairing disconnected or expired.'});
      }
      if (path === '/relay/send') {
        if (typeof body.target !== 'string' || !targetPattern.test(body.target)) return reply(res,400,{error:'Enter an Ethereum address or transaction hash.'});
        if (now-s.lastSend<2000 || s.pending) return reply(res,429,{error:'Wait for the previous message to be reviewed.'});
        s.pending = body.target.toLowerCase();
        s.lastSend = now;
        return reply(res,200,{sent:true});
      }
      if (path === '/relay/poll') return reply(res,200,{paired:!!s.sender,target:s.pending});
      if(path==='/relay/share'){
        const {type,value}=body;
        if(!s.sender)return reply(res,409,{error:'Connect a Companion first.'});
        if(typeof value!=='string'||!['text','snapshot'].includes(type))return reply(res,400,{error:'Invalid share payload.'});
        if(Buffer.byteLength(value,'utf8')>maxShareBytes)return reply(res,413,{error:'Use the browser to download larger snapshots.'});
        if(type==='text'&&(!value||value.length>2048))return reply(res,400,{error:'Invalid share text.'});
        if(type==='snapshot'){
          const snapshot=JSON.parse(value);
          if(snapshot?.version!==1||!Array.isArray(snapshot.graph?.nodes)||!Array.isArray(snapshot.graph?.edges)){
            return reply(res,400,{error:'Only EthLens investigation snapshots can be shared.'});
          }
        }
        s.shared={type,value};
        return reply(res,200,{shared:true});
      }
      if(path==='/relay/inbox'){
        const shared=s.shared;s.shared=null;
        return reply(res,200,{shared});
      }
      if (path === '/relay/ack') {
        if (body.target === s.pending) s.pending = null;
        return reply(res,200,{ok:true});
      }
      if (path === '/relay/disconnect') {
        remove(body.id,s);
        return reply(res,200,{ok:true});
      }
      return reply(res,404,{error:'Unknown action.'});
    } catch { if (!res.headersSent) reply(res,400,{error:'Invalid request.'}); }
  };
}
