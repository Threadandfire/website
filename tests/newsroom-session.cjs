
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const code=fs.readFileSync(process.argv[2]||require('node:path').join(__dirname,'..','admin','newsroom.js'),'utf8');
const key='spool-newsroom-session-v1';
async function run(opts={}){
 let m=opts.cache||new Map(), calls=[], active=0;
 const mk=(id='')=>({id,hidden:false,disabled:false,value:'',checked:false,textContent:'',children:[],classList:{toggle(){}},addEventListener(e,fn){this[e]=fn},replaceChildren(){this.children=[]},append(...args){this.children.push(...args)},querySelector(){return mk()},reportValidity(){return true}});
 let els=new Map(); const el=id=>{if(!els.has(id))els.set(id,mk(id));return els.get(id)};
 const c=vm.createContext({crypto:require('node:crypto').webcrypto,URL,URLSearchParams,location:{hostname:'spoolandember.com',protocol:'https:'},navigator:{locks:{request:async(_,fn)=>fn()}},localStorage:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)},window:{scrollTo(){},addEventListener(){}}, document:{getElementById:el,querySelectorAll:()=>[],createElement:mk},fetch:async(u,o)=>{const p=new URL(u).pathname+new URL(u).search;calls.push({p,o});if(p.includes('grant_type=refresh_token')&&opts.fail)return {ok:false,status:opts.fail};const data=p.includes('/auth/v1/token')?{access_token:'fake-access',refresh_token:'fake-rotate-'+(++active),expires_in:3600}:p.includes('is_editor')?!opts.unauth:[];return {ok:true,status:200,json:async()=>data,text:async()=>JSON.stringify(data)};}});
 vm.runInContext(code,c);
 for(let k=0;k<5;k++)await new Promise(setImmediate);
 return {m,calls,el,c,login:async remember=>{el('rememberEditor').checked=remember;el('password').value='test-only';await el('loginForm').submit({currentTarget:el('loginForm'),preventDefault(){}});}};
}
(async()=>{
 const a=await run();assert.equal(a.calls.length,0);await a.login(false);assert.equal(a.m.has(key),false);assert.equal(a.el('dashboard').hidden,false);
 const b=await run();await b.login(true);let saved=JSON.parse(b.m.get(key));assert.match(saved.refresh,/^fake-rotate/);assert.equal(Object.keys(saved).sort().join(','),'id,origin,refresh,until');assert(!b.m.get(key).includes('test-only'));
 const cache=new Map(b.m), c=await run({cache});assert(c.calls[0].p.endsWith('grant_type=refresh_token')); assert.equal(c.el('dashboard').hidden,false);assert.equal(JSON.parse(cache.get(key)).until,saved.until);
 await vm.runInContext("accessUntil=1; Promise.all([query('x',{}),query('y',{})])",c.c);assert.equal(c.calls.filter(x=>x.p.includes('grant_type=refresh_token')).length,2);
 await c.el('logout').click();assert(!cache.has(key));assert.equal(c.el('login').hidden,false);
 const denied=await run({cache:new Map(b.m),fail:400});assert(!denied.m.has(key));assert.equal(denied.el('dashboard').hidden,true);
 const outage=await run({cache:new Map(b.m),fail:503});assert(outage.m.has(key));assert.equal(outage.el('dashboard').hidden,true);
 const unauthed=await run({cache:new Map(b.m),unauth:true});assert(!unauthed.m.has(key));assert.equal(unauthed.el('dashboard').hidden,true);
 const exp=await run({cache:new Map([[key,JSON.stringify({...saved,until:1})]])});assert.equal(exp.calls.length,0);assert.equal(exp.el('dashboard').hidden,true);
 console.log('PASS: no-op default, opt-in, restore/rotate, concurrent refresh, sign-out, revoked token, outage, editor gate, expiration');
})().catch(e=>{console.error(e);process.exitCode=1;});