import app from'./app.js';
import{healthResponse}from'./health.js';
import{handleTournamentApi}from'./mtt-public.js';
import{gatePokerRequest,handleAuthApi}from'./auth.js';
import{handleAccessApi,finalizeHostedGame,hostedLobby}from'./access.js';
import{handleShopApi}from'./shop.js';
import{handleTelegramStarsApi}from'./telegram-stars.js';
import { handleCrashoutIdentityApi } from './crashout-identity.js';
import { handlePracticeApi } from './practice.js';
export{PokerTable}from'./app.js';
export{TournamentCoordinator}from'./tournament-coordinator.js';
export{TournamentChat}from'./tournament-chat.js';
export{PlayerAccount}from'./player-account.js';
export{AccessRegistry}from'./access-registry.js';
export{GameRegistry}from'./game-registry.js';

const SECURITY_HEADERS={
 'x-content-type-options':'nosniff',
 'x-frame-options':'DENY',
 'referrer-policy':'no-referrer',
 'permissions-policy':'camera=(), microphone=(), geolocation=(), payment=()'
};
export function hardenResponse(response){if(!response||response.status===101||response.webSocket)return response;const headers=new Headers(response.headers);for(const[key,value]of Object.entries(SECURITY_HEADERS))headers.set(key,value);return new Response(response.body,{status:response.status,statusText:response.statusText,headers})}

export default{async fetch(req,env,ctx){const u=new URL(req.url);if(u.pathname==='/api/health')return hardenResponse(healthResponse());const authResponse=await handleCrashoutIdentityApi(req,env)||await handleAuthApi(req,env);if(authResponse)return hardenResponse(authResponse);const practiceResponse=await handlePracticeApi(req,env);if(practiceResponse)return hardenResponse(practiceResponse);if(u.pathname==='/api/hosted-games'&&req.method==='GET')return hardenResponse(await hostedLobby(req,env));const accessResponse=await handleAccessApi(req,env);if(accessResponse)return hardenResponse(accessResponse);const starsResponse=await handleTelegramStarsApi(req,env);if(starsResponse)return hardenResponse(starsResponse);const shopResponse=await handleShopApi(req,env);if(shopResponse)return hardenResponse(shopResponse);const gated=await gatePokerRequest(req,env);if(gated.response)return hardenResponse(gated.response);const tournamentResponse=await handleTournamentApi(gated.request,env);let response=tournamentResponse||await app.fetch(gated.request,env,ctx);if(gated.hostKind)response=await finalizeHostedGame(env,gated,response);return hardenResponse(response)}};
