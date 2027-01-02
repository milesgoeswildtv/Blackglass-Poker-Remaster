import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTournamentTerms, scaledTournamentBlinds, tournamentPrizes, validPayout } from '../shared/tournament-terms.js';

test('free and CØIN events scale blinds from the same deterministic starting point',()=>{
 for(const [stack,small,big] of [[100,2,5],[250,5,13],[500,10,25],[1000,20,50],[2500,50,125],[5000,100,250],[10000,200,500]]){
  assert.deepEqual(scaledTournamentBlinds(stack)[0],[small,big]);
  const free=normalizeTournamentTerms({mode:'free',startingChips:stack});
  const coin=normalizeTournamentTerms({mode:'coin',buyIn:stack,maxPlayers:12,shares:[5000,3000,2000]});
  assert.deepEqual(free.blindStructure,coin.blindStructure);
  assert.equal(free.shares,undefined);
  assert.equal(coin.minPlayers,3);
 }
});

test('allocation must fund every paid spot and give the winner a whole CØIN profit',()=>{
 const terms={mode:'coin',buyIn:100,shares:[5000,3000,2000]};
 assert.equal(validPayout(100,2,[5000,5000]),false);
 assert.equal(validPayout(100,3,[5000,5000]),true);
 assert.throws(()=>normalizeTournamentTerms({...terms,maxPlayers:2}),/positive percentages/);
 assert.throws(()=>normalizeTournamentTerms({...terms,shares:[4900,5100]}),/finishing order/);
 assert.throws(()=>normalizeTournamentTerms({...terms,shares:[3333,3333,3333]}),/exactly 100/);
 assert.throws(()=>normalizeTournamentTerms({...terms,shares:[9999,1],maxPlayers:2}),/winner makes a profit/);
 assert.deepEqual(tournamentPrizes(1000,10,terms.shares),[5000,3000,2000]);
 assert.deepEqual(tournamentPrizes(101,3,[3334,3333,3333]),[101,101,101]);
 assert.deepEqual(tournamentPrizes(101,4,[5000,3000,2000]),[202,121,81]);
});
