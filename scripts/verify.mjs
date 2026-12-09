import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {indexedDB} from 'fake-indexeddb';
import {build} from 'esbuild';
import {createTestServer} from './test-server.mjs';
const temp=await fs.mkdtemp(path.join(os.tmpdir(),'bioelo-check-'));
const {close, origin, storage}=await createTestServer(temp);
const db=storage.db;
const mf={dispatchFetch:(url,init)=>fetch(new URL(new URL(url).pathname+new URL(url).search,origin),init)};
let checks=0;const pass=()=>checks++;
let completed = false;
let cookieA='',cookieB='';
async function call(resource,method='GET',body,who='A',expected=200){let headers=new Headers();if(who==='A'&&cookieA)headers.set('Cookie',cookieA);if(who==='B'&&cookieB)headers.set('Cookie',cookieB);if(who==='A')headers.set('oai-authenticated-user-id','synthetic-private-owner');let payload=body;if(body&&!(body instanceof FormData)){headers.set('Content-Type','application/json');payload=JSON.stringify(body);}if(body instanceof FormData){const request=new Request('https://bioelo.test/api/'+resource,{method,headers,body});headers=request.headers;payload=await request.arrayBuffer();}const r=await mf.dispatchFetch(origin+'/api/'+resource,{method,headers,body:payload});const text=await r.text();let data;try{data=JSON.parse(text);}catch{data={text};}assert.ok([expected].flat().includes(r.status),resource+' ('+r.status+') '+text.slice(0,300));const c=r.headers.get('set-cookie');if(c){if(who==='A')cookieA=c.split(';')[0];if(who==='B')cookieB=c.split(';')[0];assert.ok(c.includes('HttpOnly')&&c.includes('SameSite=Lax'));}pass();return data;}
function photoForm(values={}){const f=new FormData();Object.entries({title:'Registro verificado em teste',description:'Dados sintéticos de verificação.',observed_at:new Date().toISOString(),client_id:crypto.randomUUID(),sample_photo:'guara',...values}).forEach(([k,v])=>f.set(k,v));return f;}
try{
assert.equal((await call('species')).species.length,6);assert.equal((await call('feed')).posts.length,6);assert.equal((await call('me')).user,null);
await call('posts','POST',photoForm(),null,401);
const base={name:'Conta de verificação',email:'verify-a@example.invalid',birth:'2000-01-10',password:'Teste1234',confirm:'Teste1234'};
await call('auth/register','POST',{...base,name:'Ab'},'A',400);await call('auth/register','POST',{...base,birth:'2020-01-01'},'A',400);await call('auth/register','POST',{...base,birth:'2000-02-31'},'A',400);await call('auth/register','POST',{...base,confirm:'Outra1234'},'A',400);
const a=(await call('auth/register','POST',base)).user;assert.equal(a.role,'ADMIN');assert.ok(!('password' in a));
await call('auth/register','POST',base,'A',409);
const b=(await call('auth/register','POST',{...base,name:'Segunda conta',email:'verify-b@example.invalid'},'B')).user;assert.equal(b.role,'COMUM');
await call('posts','POST',photoForm({owner_id:a.id}),'B',403);
const missing=photoForm();missing.delete('title');await call('posts','POST',missing,'A',400);
await call('posts','POST',photoForm({observed_at:'3000-01-01T00:00:00Z'}),'A',400);
const invalid=photoForm();invalid.delete('sample_photo');invalid.set('photo',new File(['GIF89a'], 'wrong.gif',{type:'image/gif'}));await call('posts','POST',invalid,'A',400);
const f=photoForm();
const created=await call('posts','POST',f,'A',201);
const id=created.id;
assert.equal((await call('posts','POST',f)).id,id);
const withoutLocation = (await call('posts/'+id)).post;
assert.equal(withoutLocation.meeting_location,null);
assert.equal(withoutLocation.map_point,null);
assert.deepEqual(withoutLocation.species_ids,[]);
assert.ok(!Object.hasOwn(withoutLocation,'latitude') && !Object.hasOwn(withoutLocation,'longitude'));
assert.deepEqual((await call('posts/sample-guara')).post.map_point,[-15.658,-47.997]);
await call('posts/'+id,'PATCH',{title:'Edição indevida'},'B',403);await call('posts/'+id,'DELETE',{},'B',403);
await call('posts/'+id+'/like','POST',{active:true},'B');await call('posts/'+id+'/like','POST',{active:true},'B');assert.equal((await call('posts/'+id, 'GET',undefined,'B')).post.likes,1);
await call('posts/'+id+'/save','POST',{active:true},'B');assert.ok((await call('collection','GET',undefined,'B')).posts.some(p=>p.id===id&&p.saved));
await call('posts/'+id+'/comments','POST',{body:'Comentário de verificação.'},'B',201);assert.equal((await call('posts/'+id+'/comments')).comments.length,1);assert.equal((await call('me')).notifications.length,1);
await call('notifications','POST',{});assert.ok((await call('me')).notifications.every(n=>n.is_read));
await call('posts/'+id+'/validate','POST',{species_ids:['guara'],geo_approved:true},'B',403);
await call('expert-request','POST',{proof:'Vínculo acadêmico fictício usado somente no teste.'},'B');const r=(await call('admin')).requests[0];await call('admin/expert','POST',{id:r.id,approve:true});assert.equal((await call('me','GET',undefined,'B')).user.role,'CIENTISTA');
await call('posts/'+id+'/validate','POST',{species_ids:['guara','tamandua']},'B');assert.ok((await call('ranking')).ranking.some(x=>x.id===a.id&&x.count===1));assert.equal((await call('posts/'+id)).post.species_ids.length,2);
await call('posts/'+id+'/validate','POST',{species_ids:['guara'],geo_approved:false},'B');assert.equal((await call('posts/'+id)).post.geo_status,null);
await call('posts/'+id+'/validate','POST',{species_ids:['guara'],geo_approved:true},'B');
const blocked=await fetch(origin+'/api/posts/'+id+'/like',{method:'POST',headers:{'Origin':'https://foreign.example','Cookie':cookieB,'Content-Type':'application/json'},body:JSON.stringify({active:true})});assert.equal(blocked.status,403);pass();
await assert.rejects(db.batch([db.prepare("INSERT INTO settings(key,value) VALUES('rollback-check','temporary')"),db.prepare('INSERT INTO non_existing_table VALUES(1)')]));assert.equal(await db.prepare("SELECT value FROM settings WHERE key='rollback-check'").first(),null);pass();
await call('posts/'+id,'PATCH',{title:'Título corrigido',description:'Correção em teste.',meeting_location:'  Parque da Cidade  '});
const edited = (await call('posts/'+id)).post;
assert.equal(edited.validated_by,null);
assert.equal(edited.meeting_location,'Parque da Cidade');
await call('posts/'+id,'PATCH',{title:edited.title,description:edited.description,meeting_location:'   '});
assert.equal((await call('posts/'+id)).post.meeting_location,null);
await call('profile','PATCH',{name:'Ab',bio:''},'A',400);await call('profile','PATCH',{name:'Conta atualizada',bio:'x'.repeat(256)},'A',400);await call('profile','PATCH',{name:'Conta atualizada',bio:'Biografia de teste.'});assert.equal((await call('me')).user.bio,'Biografia de teste.');
const im=await fs.readFile('public/species/guara.jpg');const avatar=new FormData();avatar.set('photo',new File([im],'avatar.jpg',{type:'image/jpeg'}));const av=await call('profile/avatar','POST',avatar);const media=await mf.dispatchFetch('https://bioelo.test'+av.avatar);assert.equal(media.status,200);assert.ok((await media.arrayBuffer()).byteLength>1000);pass();
const upload = photoForm({ meeting_location: '  Parque da Cidade, Brasília  ', species_ids: '["guara"]' });
upload.delete('sample_photo');
upload.set('photo', new File([im], 'photo.jpg', { type: 'image/jpeg' }));
const concurrent = await Promise.all([
    call('posts', 'POST', upload, 'A', [200, 201]),
    call('posts', 'POST', upload, 'A', [200, 201]),
]);
assert.equal(concurrent[0].id, concurrent[1].id);
assert.equal(concurrent.filter(result => result.already_saved).length, 1);
const photo = concurrent[0];
const uploaded = (await call('posts/' + photo.id)).post;
assert.equal(uploaded.meeting_location, 'Parque da Cidade, Brasília');
assert.deepEqual(uploaded.species_ids, ['guara']);
assert.ok(uploaded.image.startsWith('/api/media/photos/'));
assert.equal((await fs.readdir(path.join(temp, 'media', 'photos', a.id))).length, 1);
const got = await mf.dispatchFetch('https://bioelo.test' + uploaded.image);
assert.equal(got.status, 200);
pass();
await call('identify','POST',{},'A',404);
await call('auth/recover','POST',{email:base.email},'A',503);
await call('profile/password','POST',{current:'errada',password:'Nova12345',confirm:'Nova12345'},'A',400);await call('profile/password','POST',{current:'Teste1234',password:'Nova12345',confirm:'Nova12345'});
await call('auth/logout','POST',{});await call('auth/login','POST',{email:base.email,password:'Teste1234'},'A',401);await call('auth/login','POST',{email:base.email,password:'Nova12345',remember:true});
for(let i=0;i<5;i++)await call('auth/login','POST',{email:'blocked@example.invalid',password:'Errada1234'},null,i===4?429:401);await call('auth/login','POST',{email:'blocked@example.invalid',password:'Errada1234'},null,429);
await call('posts/'+photo.id,'DELETE',{});const deleted=await mf.dispatchFetch('https://bioelo.test'+uploaded.image);assert.equal(deleted.status,404);pass();
// Real IndexedDB API semantics, 100 persisted photo drafts, and server-backed resynchronization.
await build({entryPoints:['lib/client.ts'],bundle:true,format:'esm',platform:'browser',outfile:path.join(temp,'client.mjs')});globalThis.indexedDB=indexedDB;const client=await import(pathToFileURL(path.join(temp,'client.mjs')).href);
for(let i=0;i<100;i++)await client.saveDraft({id:crypto.randomUUID(),owner:a.id,values:{title:'Rascunho '+i,description:'Verificação offline',city:'Brasília',state:'DF',latitude:'-15.6',longitude:'-47.9',observed_at:new Date().toISOString(),species_ids:'["guara"]',sample_photo:'guara'},photo:new File([im],'draft.jpg',{type:'image/jpeg'}),created_at:new Date().toISOString()});
let outbox=await client.drafts(a.id);assert.equal(outbox.length,100);assert.ok(outbox[0].photo.size>1000);const legacyForm=client.draftForm(outbox[0]);assert.equal(legacyForm.get('meeting_location'),'Brasília, DF');assert.ok(!legacyForm.has('latitude')&&!legacyForm.has('longitude'));await assert.rejects(client.saveDraft({id:crypto.randomUUID(),owner:a.id,values:{},photo:null,created_at:new Date().toISOString()}),/100/);pass();
for(const draft of outbox.slice(2))await client.deleteDraft(draft.id);
const originalFetch=globalThis.fetch;globalThis.fetch=async(url,init)=>{const headers=new Headers(init?.headers);headers.set('Cookie',cookieA);const request=new Request(new URL(url,'https://bioelo.test').href,{...init,headers});return originalFetch(new URL(new URL(request.url).pathname,origin),{method:request.method,headers:request.headers,body:await request.arrayBuffer()});};assert.equal(await client.syncDrafts(a),2);assert.equal((await client.drafts(a.id)).length,0);globalThis.fetch=originalFetch;const synchronized=(await call('collection')).posts.filter(p=>p.title.startsWith('Rascunho '));assert.equal(synchronized.length,2);assert.ok(synchronized.every(p=>p.meeting_location==='Brasília, DF'&&p.map_point===null));pass();
await call('profile','DELETE',{confirm:'EXCLUIR',password:'Nova12345'});assert.equal((await call('me')).user,null);assert.ok(!(await call('feed')).posts.some(p=>p.author_id===a.id));
const digest=await db.prepare('SELECT password FROM users WHERE id=$1').bind(b.id).first();assert.ok(digest.password.startsWith('$2'));pass();
await db.prepare(`INSERT INTO posts (id, author_id, title, image, observed_at, created_at, client_id)
    SELECT 'atlas-feed-test-' || n, $1, 'Registro sem coordenadas', '/species/guara.jpg', now(), now(), 'atlas-feed-test-' || n
    FROM generate_series(1, 41) n`).bind(b.id).run();
assert.ok((await call('feed')).posts.every(post => post.map_point === null));
const atlas = await call('atlas');
assert.equal(atlas.posts.length, 6);
assert.ok(atlas.posts.every(post => post.map_point?.length === 2 && post.geo_status === 'ok'));
console.log(JSON.stringify({ok:true,checks,verified:['cadastro e login','idade, e-mail e senha','JWT e BCrypt','mídia persistente','permissões','feed, curtidas e comentários','catálogo e salvos','especialista e ranking','perfil, foto e senha','exclusão e limpeza de mídia','100 rascunhos com foto','sincronização sem duplicação','local opcional em criação e edição','publicação sem espécie sugerida','rota de identificação removida']}));
completed = true;
} finally {
    try {
        await close(completed ? async postgres => {
            assert.ok(await postgres.prepare('SELECT id FROM users WHERE email=$1').bind('verify-b@example.invalid').first());
            const files = (await fs.readdir('server/migrations')).filter(name => name.endsWith('.sql')).sort();
            const { results } = await postgres.prepare('SELECT name FROM schema_migrations ORDER BY name').all();
            assert.deepEqual(results.map(row => row.name), files);
            console.log(JSON.stringify({ok:true,verified:['persistência em PostgreSQL após reiniciar','migração aplicada uma única vez']}));
        } : undefined);
    } finally {
        await fs.rm(temp,{recursive:true,force:true});
    }
}
