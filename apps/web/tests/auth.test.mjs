import test from 'node:test';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {readFileSync} from 'node:fs';
import {issueCode,verifyCode,readSession,endSession,readCookie,sessionCookie,safeReturnPath,generateCode,normalizeEmail,MAX_ATTEMPTS,CODE_TTL_MS,SESSION_TTL_MS} from '../lib/auth.mjs';
const {Miniflare}=createRequire(import.meta.resolve('wrangler/package.json'))('miniflare');
const SECRET='test-secret';
async function withDb(fn){const mf=new Miniflare({modules:true,script:"export default {fetch(){return new Response('ok')}}",d1Databases:['DB'],cf:false});
 try{const db=await mf.getD1Database('DB');for(const stmt of readFileSync(new URL('../drizzle/0008_auth_sessions.sql',import.meta.url),'utf8').split('--> statement-breakpoint'))await db.prepare(stmt).run();await fn(db);}finally{await mf.dispose();}}

test('email code sign-in creates a verified session that can be read and ended',()=>withDb(async db=>{
 const t=1_000_000;const {email,code}=await issueCode(db,'  Caleb@Example.com ',SECRET,t);
 assert.equal(email,'caleb@example.com');assert.match(code,/^\d{6}$/);
 const stored=await db.prepare('SELECT code_hash FROM auth_codes').first();assert.ok(!stored.code_hash.includes(code),'code is stored hashed');
 const {token,user}=await verifyCode(db,'caleb@example.com',code,SECRET,t+1000);
 assert.equal(user.email,'caleb@example.com');assert.match(user.userId,/^u_/);
 assert.deepEqual(await readSession(db,token,t+2000),user);
 await assert.rejects(()=>verifyCode(db,email,code,SECRET,t+3000),e=>e.status===401,'codes are single use');
 assert.equal(await readSession(db,'forged-token',t),null);
 assert.equal(await readSession(db,token,t+1000+SESSION_TTL_MS+1),null,'sessions expire');
 await endSession(db,token);assert.equal(await readSession(db,token,t+2000),null);
 const again=await issueCode(db,email,SECRET,t+60_000);const second=await verifyCode(db,email,again.code,SECRET,t+61_000);
 assert.equal(second.user.userId,user.userId,'same email keeps the same account');
}));

test('legacy user rows keep their id so existing memberships survive',()=>withDb(async db=>{
 await db.prepare('INSERT INTO users (id,email,name,created_at) VALUES (?,?,?,?)').bind('chatgpt-user-123','dad@example.com','Dad',1).run();
 const {code}=await issueCode(db,'dad@example.com',SECRET,10);const {user}=await verifyCode(db,'dad@example.com',code,SECRET,20);
 assert.deepEqual(user,{userId:'chatgpt-user-123',email:'dad@example.com',fullName:'Dad',displayName:'Dad'});
}));

test('wrong, expired and brute-forced codes are rejected',()=>withDb(async db=>{
 const {email,code}=await issueCode(db,'a@b.co',SECRET,0);const wrong=code==='000000'?'111111':'000000';
 for(let i=0;i<MAX_ATTEMPTS;i++)await assert.rejects(()=>verifyCode(db,email,wrong,SECRET,1),e=>e.status===401);
 await assert.rejects(()=>verifyCode(db,email,code,SECRET,2),e=>e.status===401,'locked after max attempts');
 const fresh=await issueCode(db,email,SECRET,40_000);
 await assert.rejects(()=>verifyCode(db,email,fresh.code,SECRET,40_000+CODE_TTL_MS+1),e=>e.status===401,'expired');
 await assert.rejects(()=>verifyCode(db,email,'12ab56',SECRET,40_001),e=>e.status===401);
 await assert.rejects(()=>issueCode(db,email,undefined,0),e=>e.status===503,'requires AUTH_SECRET');
}));

test('code sending is rate limited per email',()=>withDb(async db=>{
 await issueCode(db,'r@x.io',SECRET,0);
 await assert.rejects(()=>issueCode(db,'r@x.io',SECRET,5_000),e=>e.status===429,'30s resend gap');
 for(let i=1;i<5;i++)await issueCode(db,'r@x.io',SECRET,i*31_000);
 await assert.rejects(()=>issueCode(db,'r@x.io',SECRET,5*31_000),e=>e.status===429,'5 per 15 minutes');
 await issueCode(db,'r@x.io',SECRET,16*60_000);
}));

test('helpers reject bad input and unsafe redirects',()=>{
 assert.throws(()=>normalizeEmail('nope'));assert.throws(()=>normalizeEmail('a@b'));
 for(let i=0;i<50;i++)assert.match(generateCode(),/^\d{6}$/);
 assert.equal(readCookie('a=1; __Host-ff_session=tok; b=2'),'tok');assert.equal(readCookie('x=1'),null);
 assert.match(sessionCookie('tok'),/HttpOnly; Secure; SameSite=Lax/);
 for(const bad of ['https://evil.com','//evil.com','/\\evil.com','javascript:alert(1)','/api/auth/verify'])assert.equal(safeReturnPath(bad),'/');
 assert.equal(safeReturnPath('/?tab=leagues&joinLeague=X'),'/?tab=leagues&joinLeague=X');
});

test('Google ID token claims are checked before a session is created',()=>withDb(async db=>{
 const {readGoogleIdToken,createSession,pkceChallenge}=await import('../lib/auth.mjs');
 const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');const tok=c=>`${b64({alg:'RS256'})}.${b64(c)}.sig`;
 const good={iss:'https://accounts.google.com',aud:'cid',exp:2_000_000,email:'Dad@Gmail.com',email_verified:true,name:'Dad'};
 assert.deepEqual(readGoogleIdToken(tok(good),'cid',1_000_000_000),{email:'dad@gmail.com',name:'Dad'});
 for(const bad of [{...good,aud:'other'},{...good,iss:'https://evil.com'},{...good,exp:1},{...good,email_verified:false}])assert.throws(()=>readGoogleIdToken(tok(bad),'cid',1_000_000_000),e=>e.status===401);
 assert.throws(()=>readGoogleIdToken('garbage','cid'),e=>e.status===401);
 const a=await createSession(db,'dad@gmail.com','Dad',5);const {code}=await issueCode(db,'dad@gmail.com',SECRET,6);const b=await verifyCode(db,'dad@gmail.com',code,SECRET,7);
 assert.equal(a.user.userId,b.user.userId,'Google and email code share one account');assert.equal(b.user.displayName,'Dad');
 assert.equal(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
}));
