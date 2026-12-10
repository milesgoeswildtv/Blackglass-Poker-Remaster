import{authenticatedIdentity}from'./auth.js';
import{isTerminalGameStatus}from'./game-registry.js';
import{MTT_MAX_PLAYERS}from'./mtt.js';

function json(data,status=200,headers={}){return new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json','cache-control':'no-store',...headers}})}
async function digest(value){const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(String(value||''))));return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')}
function registry(env){if(!env?.ACCESS_REGISTRY)throw Object.assign(Error('Private access registry unavailable.'),{status:503});return env.ACCESS_REGISTRY.get(env.ACCESS_REGISTRY.idFromName('crashout-access'))}
async function callRegistry(env,path,{method='POST',body}={}){const response=await registry(env).fetch(new Request('https://access.internal'+path,{method,headers:body?{'content-type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined})),data=await response.json().catch(()=>({}));if(!response.ok)throw Object.assign(Error(data.error||'Private access request failed.'),{status:response.status,data});return data}
function gameRegistry(env){if(!env?.GAME_REGISTRY)throw Object.assign(Error('Game registry unavailable.'),{status:503});return env.GAME_REGISTRY.get(env.GAME_REGISTRY.idFromName('crashout-games'))}
async function callGameRegistry(env,path,{method='POST',body}={}){const response=await gameRegistry(env).fetch(new Request('https://games.internal'+path,{method,headers:body?{'content-type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined})),data=await response.json().catch(()=>({}));if(!response.ok)throw Object.assign(Error(data.error||'Game registry request failed.'),{status:response.status,data});return data}
function gameObject(env,kind,code){if(kind==='table'){if(!env?.TABLES)throw Object.assign(Error('Poker table binding unavailable.'),{status:503});return env.TABLES.get(env.TABLES.idFromName(code))}if(kind==='tournament'){if(!env?.TOURNAMENTS)throw Object.assign(Error('Tournament binding unavailable.'),{status:503});return env.TOURNAMENTS.get(env.TOURNAMENTS.idFromName(code))}throw Object.assign(Error('Valid game kind required.'),{status:400})}
async function adminGameSummary(env,kind,code){const response=await gameObject(env,kind,code).fetch(new Request('https://game.internal/admin-summary')),data=await response.json().catch(()=>({}));if(!response.ok)throw Object.assign(Error(data.error||'Game could not be inspected.'),{status:response.status,data});return data}
async function snapshotGame(env,kind,code){const summary=await adminGameSummary(env,kind,code);await callGameRegistry(env,'/snapshot',{body:{kind,code,summary}});return summary}
async function recordGame(env,{kind,code,hostAccountId,hostName,status='lobby',listed=false}={}){if(!env?.GAME_REGISTRY||!cleanKind(kind)||cleanCode(code).length!==6)return null;try{return await callGameRegistry(env,'/record',{body:{kind,code:cleanCode(code),hostAccountId:String(hostAccountId||''),hostName:String(hostName||''),status,listed,createdAt:Date.now()}})}catch(error){console.error('game_registry_record_failed',{kind,code,error:error.message});return null}}
async function logAdminGameEvent(env,{kind,code,action,result,note}={}){try{return await callGameRegistry(env,'/event',{body:{kind,code,action,result,note,at:Date.now()}})}catch(error){console.error('game_registry_event_failed',{kind,code,action,error:error.message});return null}}
async function refreshedGames(env){const listed=await callGameRegistry(env,'/list',{method:'GET'}),games=Array.isArray(listed.games)?listed.games:[],active=games.filter(g=>!isTerminalGameStatus(g.status));await Promise.allSettled(active.map(g=>snapshotGame(env,g.kind,g.code)));return (await callGameRegistry(env,'/list',{method:'GET'})).games||[]}
function cleanCode(value){return String(value||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6)}
function cleanKind(value){return value==='tournament'?'tournament':value==='table'?'table':null}
function adminAllowed(req,env){const expected=String(env?.ACCESS_ADMIN_SECRET||''),header=String(req.headers.get('authorization')||''),token=header.startsWith('Bearer ')?header.slice(7):String(req.headers.get('x-crashout-admin-key')||'');return!!expected&&token===expected}
export async function handleAccessApi(req,env){
 const u=new URL(req.url);if(!u.pathname.startsWith('/api/access/'))return null;
 if(!/^\/api\/access\/admin\/games(?:\/|$)/.test(u.pathname)&&!['/api/access/shyst-admin/redeem','/api/access/admin/keys','/api/access/admin/player-return'].includes(u.pathname))return json({error:'Not found.'},404);
 let body={};if(req.method==='POST')try{body=await req.json()}catch{}
 try{
  if(u.pathname==='/api/access/shyst-admin/redeem'&&req.method==='POST'){
   const expected=String(env?.SHYST_ADMIN_BRIDGE_SECRET||''),provided=String(req.headers.get('authorization')||'');
   if(!expected||provided!=='Bearer '+expected)return json({ok:false,error:'Service authorization required.'},401);
   const key=typeof body.key==='string'?body.key.trim():'',accountId=typeof body.accountId==='string'?body.accountId.trim():'';
   if(key.length<12||key.length>100||!accountId||accountId.length>128)return json({ok:false,error:'Valid key and account id required.'},400);
   const fingerprint=await digest('shyst-admin|'+accountId);
   const prepared=await callRegistry(env,'/prepare',{body:{key,fingerprint}});
   if(prepared.type!=='shyst-admin')return json({ok:false,error:'This is not a SHYST Admin Key.'},403);
   const redeemed=await callRegistry(env,'/redeem',{body:{ticket:prepared.ticket,accountId}});
   if(redeemed.type!=='shyst-admin')return json({ok:false,error:'Key type mismatch.'},403);
   return json({ok:true,keyId:redeemed.keyId,alreadyBound:!!redeemed.alreadyBound});
  }
  if(u.pathname==='/api/access/admin/keys'){
   if(!adminAllowed(req,env))return json({error:'Admin access required.'},403);
   if(req.method==='POST'){
    if(body.type!=='shyst-admin')return json({error:'Only SHYST Admin Keys are available here.'},400);
    return json(await callRegistry(env,'/admin/generate',{body:{type:body.type,count:body.count}}),201);
   }
   if(req.method==='GET'){
    const result=await callRegistry(env,'/admin/list',{method:'GET'});
    return json({keys:(result.keys||[]).filter(key=>key.type==='shyst-admin')});
   }
  }
  if(u.pathname==='/api/access/admin/player-return'&&req.method==='GET'){
   if(!adminAllowed(req,env))return json({error:'Admin access required.'},403);
   if(!env.GAME_REGISTRY)return json({error:'Game registry is not configured.'},503);
   const stub=env.GAME_REGISTRY.get(env.GAME_REGISTRY.idFromName('poker-player-return'));
   return await stub.fetch(new Request('https://games.internal/player-return'));
  }
  if(u.pathname==='/api/access/admin/games'&&req.method==='GET'){
   if(!adminAllowed(req,env))return json({error:'Admin access required.'},403);if(!env?.GAME_REGISTRY)return json({error:'Game registry is not configured.'},503);return json({games:await refreshedGames(env)})
  }
  if(u.pathname==='/api/access/admin/games/lookup'&&req.method==='POST'){
   if(!adminAllowed(req,env))return json({error:'Admin access required.'},403);const code=cleanCode(body.code),requested=cleanKind(body.kind);if(code.length!==6)return json({error:'Valid six-character game code required.'},400);const kinds=requested?[requested]:['table','tournament'],found=[];
   for(const kind of kinds)try{const summary=await adminGameSummary(env,kind,code);await recordGame(env,{kind,code,hostAccountId:summary.hostAccountId,hostName:summary.hostName,status:summary.status});await callGameRegistry(env,'/snapshot',{body:{kind,code,summary}});found.push(summary)}catch(error){if(error.status!==404)console.error('admin_game_lookup_failed',{kind,code,error:error.message})}
   if(!found.length)return json({error:'Game could not be found.'},404);if(found.length>1)return json({error:'That code matches both a table and tournament.',games:found},409);return json({game:found[0]})
  }
  const adminGameMatch=u.pathname.match(/^\/api\/access\/admin\/games\/(table|tournament)\/([A-Z0-9]{6})(?:\/(control))?$/i);
  if(adminGameMatch){
   if(!adminAllowed(req,env))return json({error:'Admin access required.'},403);const kind=adminGameMatch[1].toLowerCase(),code=adminGameMatch[2].toUpperCase(),control=adminGameMatch[3];
   if(!control&&req.method==='GET'){const summary=await snapshotGame(env,kind,code);return json({game:summary})}
   if(control&&req.method==='POST'){const action=String(body.action||'').toLowerCase();if(!['pause','resume','end'].includes(action))return json({error:'Action must be pause, resume, or end.'},400);const stub=gameObject(env,kind,code),path=kind==='table'?'/admin-control':'/'+action,response=await stub.fetch(new Request('https://game.internal'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(kind==='table'?{action}:{now:Date.now()})})),result=await response.json().catch(()=>({}));await logAdminGameEvent(env,{kind,code,action,result:response.ok?'success':'failed',note:response.ok?'':String(result.error||'').slice(0,240)});if(!response.ok)return json({error:result.error||'Admin control failed.',details:result},response.status);const summary=await snapshotGame(env,kind,code);return json({ok:true,action,game:summary})}
   return json({error:'Method not allowed.'},405)
  }
  return json({error:'Not found.'},404)
 }catch(error){return json({error:error.message},error.status||400)}
}

export async function hostedLobby(req,env){
 if(!await authenticatedIdentity(req,env))return json({error:'Sign in through CrashØut NetwØrk to join a game.'},401);
 try{
  const {games}=await callGameRegistry(env,'/list',{method:'GET'});
  const candidates=(games||[]).filter(game=>game.listed&&game.status==='lobby').slice(0,40);
  const open=await Promise.all(candidates.map(async game=>{
   try{
    const details=await adminGameSummary(env,game.kind,game.code);
    const capacity=game.kind==='table'?(details.capacity||9):MTT_MAX_PLAYERS;
    const seated=Math.max(0,Number(details.playerCount??details.players?.length)||0);
    if(details.status!=='lobby'||details.registrationOpen===false||seated>=capacity)return null;
    return {kind:game.kind,code:game.code,host:details.hostName||game.hostName||'Host',seated,capacity};
   }catch{return null}
  }));
  return json({games:open.filter(Boolean)});
 }catch{return json({error:'Hosted games could not be loaded.'},503)}
}

export async function finalizeHostedGame(env,gated,response){
 if(!gated.identity||!gated.hostKind)return response;
 if(!response.ok)return response;
 const body=await response.clone().json().catch(()=>({}));
 const code=cleanCode(body.code);
 if(code)await recordGame(env,{kind:gated.hostKind,code,hostAccountId:gated.canonicalId,
  hostName:gated.identity.displayName,listed:gated.listed});
 return response;
}
