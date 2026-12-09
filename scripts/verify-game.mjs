import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createTestServer } from './test-server.mjs';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'extinction-game-'));
const {close,origin,storage}=await createTestServer(temp);
const db=storage.db;
let cookieA='',cookieB='',checks=0;
async function call(resource,body,who='A',status=200) {
  const headers=new Headers();
  if(who==='A'&&cookieA)headers.set('Cookie',cookieA);
  if(who==='B'&&cookieB)headers.set('Cookie',cookieB);
  if(body!==undefined)headers.set('Content-Type','application/json');
  const r=await fetch(origin+'/api/'+resource,{method:body===undefined?'GET':'POST',headers,body:body===undefined?undefined:JSON.stringify(body)});
  const data=await r.json();assert.equal(r.status,status,resource+' '+JSON.stringify(data));checks++;
  const cookie=r.headers.get('set-cookie');if(cookie){if(who==='A')cookieA=cookie.split(';')[0];if(who==='B')cookieB=cookie.split(';')[0];}
  return data;
}
try {
  const anonymous=await call('game');assert.equal(anonymous.xp,0);assert.equal(anonymous.missions.length,5);assert.equal(Object.keys(anonymous.challenges).length,6);assert.ok(Object.values(anonymous.challenges).every(x=>!Object.hasOwn(x,'answer')));
  await call('game/discover',{species_id:'guara',answer:0},null,401);
  const a=(await call('auth/demo',{})).user;
  const b=(await call('auth/demo',{},'B')).user;
  await call('game/claim',{mission_id:'primeiro-elo'},'A',409);
  await call('game/discover',{species_id:'__proto__',answer:0},'A',400);
  await call('game/discover',{species_id:'guara',answer:'0'},'A',400);
  await call('game/discover',{species_id:'guara',answer:1},'A',400);
  assert.equal((await call('game')).xp,0);
  const first=await call('game/discover',{species_id:'guara',answer:0,xp:999999});assert.equal(first.earned,40);assert.equal(first.game.xp,40);assert.equal(first.game.streak,1);
  assert.equal((await call('game/discover',{species_id:'guara',answer:0})).earned,0);
  assert.equal((await call('game/claim',{mission_id:'primeiro-elo'})).earned,30);
  assert.equal((await call('game/claim',{mission_id:'primeiro-elo'})).earned,0);
  assert.equal((await call('game')).xp,70);
  assert.equal((await call('game',undefined,'B')).xp,0);
  assert.equal((await call('game',undefined,null)).discoveries.length,0);
  const concurrent=await Promise.all([call('game/discover',{species_id:'mico',answer:1}),call('game/discover',{species_id:'mico',answer:1})]);assert.equal(concurrent.reduce((n,x)=>n+x.earned,0),40);
  for(const [species_id,answer] of [['onca',2],['arara',1],['tamandua',2],['araucaria',0]])await call('game/discover',{species_id,answer});
  await call('game/claim',{mission_id:'biodiversidade'});await call('game/claim',{mission_id:'album-completo'});
  const complete=await call('game');assert.equal(complete.xp,570);assert.equal(complete.level,4);assert.equal(complete.levelProgress,120);assert.equal(complete.discoveries.length,6);assert.equal(complete.badges.filter(x=>x.unlocked).length,3);
  const stamp=new Date().toISOString();
  await db.prepare('INSERT INTO posts(id,author_id,title,image,observed_at,created_at,client_id,is_demo) VALUES($1,$2,$3,$4,$5,$5,$1,1)').bind('game-fixture',a.id,'Observação sintética de teste','/species/guara.jpg',stamp).run();
  await call('game/claim',{mission_id:'primeiro-registro'},'A',409);
  await db.prepare('UPDATE posts SET is_demo=0 WHERE id=$1').bind('game-fixture').run();
  assert.equal((await call('game/claim',{mission_id:'primeiro-registro'})).earned,50);
  await call('game/claim',{mission_id:'ciencia-cidada'},'A',409);
  await db.prepare('UPDATE posts SET validated_by=$1 WHERE id=$2').bind(b.id,'game-fixture').run();
  assert.equal((await call('game/claim',{mission_id:'ciencia-cidada'})).earned,100);
  assert.equal((await call('game')).xp,720);
  await db.prepare('DELETE FROM users WHERE id=$1').bind(a.id).run();
  assert.equal((await db.prepare('SELECT COUNT(*)::integer n FROM expedition_cards WHERE user_id=$1').bind(a.id).first()).n,0);
  assert.equal((await db.prepare('SELECT COUNT(*)::integer n FROM expedition_claims WHERE user_id=$1').bind(a.id).first()).n,0);
  console.log(JSON.stringify({ok:true,checks,verified:['desafios e respostas no servidor','XP sem duplicação, inclusive concorrência','isolamento entre contas','missões e níveis persistentes','exemplos não contam como observações reais','conquistas e sequência','limpeza por exclusão da conta']}));
} finally {await close();await fs.rm(temp,{recursive:true,force:true});}
