import{useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState}from'react';
const TURN_ACTIONS=new Set(['fold','check','call','raise','allin']);
export function useTableConnection(code,token,kind='table'){
 const[snapshot,setSnapshot]=useState(null),[error,setError]=useState(''),[realtime,setRealtime]=useState('connecting'),[expired,setExpired]=useState(false),[throwables,setThrowables]=useState([]),throwSeen=useRef(new Set()),base=kind==='practice'?'/api/practice':kind==='tournament'?`/api/tournaments/${code}/table`:`/api/tables/${code}`;
 const connection=useMemo(()=>({latest:null, deliveries:0, needsSync:true, hasStream:false, suspended:false}),[base,token]);
 const activeConnection=useRef(null);
 useLayoutEffect(()=>{
  activeConnection.current=connection;
  return()=>{activeConnection.current=null};
 },[connection]);
 const state=snapshot?.connection===connection?snapshot.state:null;
 const snapshotKind=snapshot?.connection===connection?snapshot.snapshotKind:'sync';
 const acceptState=useCallback((next,snapshotKind='sync')=>{
  if(!next||activeConnection.current!==connection)return;
  const before=connection.latest;
  if(before?.code===next.code){
   const older=Number.isFinite(next.tableRevision)&&Number.isFinite(before.tableRevision)
    ? next.tableRevision<before.tableRevision : next.handNumber<before.handNumber;
   if(older)return;
   if(!connection.needsSync&&next.tableRevision!=null&&next.tableRevision===before.tableRevision)return;
  }
  connection.latest=next;
  connection.deliveries++;
  const visible=document.visibilityState==='visible'&&!connection.suspended;
  const kind=visible&&!connection.needsSync?snapshotKind:'sync';
  connection.needsSync=!visible;
  setSnapshot({state:next,snapshotKind:kind,connection});
 },[connection]);
 const acceptThrowable=useCallback(event=>{if(!event?.id||!event?.throwableId||!event?.senderId||!event?.targetId)return;const seen=throwSeen.current;if(seen.has(event.id))return;seen.add(event.id);while(seen.size>120)seen.delete(seen.values().next().value);setThrowables(current=>[...current,event].slice(-18))},[]);
 const load=useCallback(async(force=false)=>{
  if(!force&&connection.hasStream&&!connection.needsSync)return null;
  const deliveries=connection.deliveries;
  try{
   const r=await fetch(`${base}?token=${encodeURIComponent(token)}`,{cache:'no-store'}),j=await r.json();
   if(activeConnection.current!==connection)return null;
   if(r.status===410){setExpired(true);setRealtime('closed');setError(j.error||'This game has closed.');return null}
   if(r.ok){if(deliveries===connection.deliveries)acceptState(j);setError('');return j}
   setError(j.error||'Table not found.');
  }catch{if(activeConnection.current===connection)setError('Connection interrupted. Reconnecting…')}
  return null;
 },[base,token,acceptState,connection]);
 const turnSerial=state?.turnSerial,turnTable=state?.code;
 const action=useCallback(async(type,amount=0,targetId,extra={})=>{
  const turn=TURN_ACTIONS.has(type)?{turnSerial,turnTable}:{};
  try{
   const r=await fetch(`${base}/action`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token,type,amount:Number(amount)||0,targetId,...extra,...turn})}),j=await r.json();
   if(activeConnection.current!==connection)return false;
   if(r.status===410){setExpired(true);setRealtime('closed');setError(j.error||'This game has closed.');return false}
   if(!r.ok){
    if(r.status===409&&j.code==='STALE_TURN')await load(true);
    if(activeConnection.current===connection)setError(j.error||'Action failed.');
    return false;
   }
   acceptState(j,'live');setError('');return true;
  }catch{
   if(activeConnection.current===connection)setError('Action could not reach the table. Try again.');
   return false;
  }
 },[base,token,acceptState,connection,load,turnSerial,turnTable]);
 const throwThrowable=useCallback(async(targetId,throwableId)=>{try{const r=await fetch(`${base}/throwable`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({token,targetId,throwableId})}),j=await r.json().catch(()=>({}));if(r.status===410){setExpired(true);setRealtime('closed');setError(j.error||'This game has closed.');return false}if(!r.ok){setError(j.error||'Could not throw that.');return false}if(j.event)acceptThrowable(j.event);setError('');return true}catch{setError('Throwable could not reach the table. Try again.');return false}},[base,token,acceptThrowable]);
 useEffect(()=>{throwSeen.current=new Set();setThrowables([])},[base,token]);
 useEffect(()=>{let ws,retry,fallback,heartbeat,dead=false,attempt=0,lastPong=Date.now();
  if(expired){setRealtime('closed');return()=>{dead=true}}
  if(!token){setRealtime('waiting');load();fallback=setInterval(load,12000);return()=>{dead=true;clearInterval(fallback)}}
  const stopSocket=()=>{clearInterval(heartbeat);heartbeat=null;try{ws?.close()}catch{}ws=null};
  const scheduleReconnect=(delayOverride)=>{if(dead)return;setRealtime('reconnecting');clearTimeout(retry);const delay=delayOverride??Math.min(12000,1500*Math.pow(1.7,Math.min(attempt++,5)));retry=setTimeout(connect,delay)};
  const connect=()=>{connection.hasStream=false;if(dead||!navigator.onLine)return scheduleReconnect();clearTimeout(retry);stopSocket();setRealtime(attempt?'reconnecting':'connecting');const proto=location.protocol==='https:'?'wss:':'ws:';const socket=new WebSocket(`${proto}//${location.host}${base}/ws?token=${encodeURIComponent(token)}`);ws=socket;let receivedSnapshot=false;socket.onopen=()=>{if(socket!==ws||dead)return;attempt=0;lastPong=Date.now();setRealtime('live');load();heartbeat=setInterval(()=>{if(socket!==ws||socket.readyState!==WebSocket.OPEN)return;if(Date.now()-lastPong>45000){try{socket.close(4000,'heartbeat timeout')}catch{}return}try{socket.send('ping')}catch{}},20000)};socket.onmessage=e=>{if(socket!==ws||dead)return;if(e.data==='pong'){lastPong=Date.now();return}try{const m=JSON.parse(e.data);if(m.type==='postgame-expired'){setExpired(true);setRealtime('closed');try{socket.close(4002,'postgame expired')}catch{};return}if(m.type==='throwable'&&m.event){lastPong=Date.now();acceptThrowable(m.event);return}if(m.type==='state'&&m.state){lastPong=Date.now();if(!receivedSnapshot)connection.needsSync=true;connection.hasStream=true;acceptState(m.state,receivedSnapshot?'live':'sync');receivedSnapshot=true;setError('');if(kind==='tournament'&&m.state.tableMove){setRealtime('moving');try{socket.close(4001,'table move')}catch{};return}setRealtime('live')}}catch{}};socket.onerror=()=>{try{socket.close()}catch{}};socket.onclose=e=>{if(socket!==ws||dead)return;clearInterval(heartbeat);heartbeat=null;ws=null;connection.needsSync=true;connection.hasStream=false;if(e.code===4002){setExpired(true);setRealtime('closed');return}if(kind==='tournament'&&e.code===4001){attempt=0;scheduleReconnect(150)}else scheduleReconnect()}};
  const wake=()=>{if(dead||document.visibilityState!=='visible')return;load();if(!ws||ws.readyState>WebSocket.OPEN){attempt=0;connect()}};
  const visibility=()=>{connection.needsSync=true;wake()};
  const suspend=()=>{connection.needsSync=true;connection.suspended=true};
  const activate=()=>{connection.suspended=false;visibility()};
  const shell=window.Telegram?.WebApp?.initData?window.Telegram.WebApp:null;
  load();connect();fallback=setInterval(()=>{if(!ws||ws.readyState!==WebSocket.OPEN)load()},12000);addEventListener('online',wake);document.addEventListener('visibilitychange',visibility);
  addEventListener('pagehide',suspend);addEventListener('pageshow',activate);
  shell?.onEvent?.('deactivated',suspend);shell?.onEvent?.('activated',activate);
  return()=>{dead=true;clearTimeout(retry);clearInterval(fallback);clearInterval(heartbeat);removeEventListener('online',wake);document.removeEventListener('visibilitychange',visibility);
   removeEventListener('pagehide',suspend);removeEventListener('pageshow',activate);
   shell?.offEvent?.('deactivated',suspend);shell?.offEvent?.('activated',activate);
   try{ws?.close(1000,'leaving table')}catch{}}},[base,token,kind,load,acceptState,acceptThrowable,expired,connection]);
 useEffect(()=>{setExpired(false)},[base,token]);
 return{state,snapshotKind,error,setError,realtime,action,throwables,throwThrowable,expired};
}
