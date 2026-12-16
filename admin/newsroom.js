'use strict';
const $ = id => document.getElementById(id);
let dbUrl='', publicKey='', token='', refreshToken='', passkeyClient=null, drafts=[], videos=[], activeTab='review', current=null, busy=false, privateChecks='';
const sections=['login','dashboard','editor'];
const passkeysAvailable=()=>location.protocol==='https:'&&location.hostname==='spoolandember.com'&&typeof PublicKeyCredential!=='undefined'&&typeof window.supabase?.createClient==='function';
function show(name){for(const id of sections) $(id).hidden=id!==name;$('logout').hidden=name==='login';$('passkeyRegister').hidden=name==='login'||!passkeysAvailable();$('passkeyLogin').hidden=!passkeysAvailable();window.scrollTo(0,0)}
function el(tag,text,cls){const node=document.createElement(tag);if(text!=null)node.textContent=String(text);if(cls)node.className=cls;return node}
function clear(id){$(id).replaceChildren()}
function link(url,title){try{const u=new URL(url);if(u.protocol!=='https:')return null;const a=el('a',title||u.hostname);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a}catch{return null}}
function date(value){const d=new Date(value);return Number.isFinite(+d)?d.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):''}
function config(){const url=new URL($('url').value.trim());const key=$('key').value.trim();if(url.protocol!=='https:'||!/^[a-z0-9]+\.supabase\.co$/.test(url.host)||!['','/','/rest/v1','/rest/v1/'].includes(url.pathname)||url.search||url.hash||url.username||url.password||!key.startsWith('sb_publishable_'))throw new Error('Use the Supabase project URL and the sb_publishable_ key.');dbUrl=url.origin;publicKey=key}
function reset(){authEpoch++;accessUntil=0;rememberedUntil=0;rememberedId='';token='';refreshToken='';passkeyClient=null;drafts=[];videos=[];current=null;privateChecks='';$('checks').textContent='';for(const id of ['items','metrics','sources'])clear(id);for(const id of ['headline','excerpt','body','password'])$(id).value='';$('notice').textContent='';$('editorMessage').textContent='';show('login')}
const rememberKey='spool-newsroom-session-v1', rememberMs=14*24*60*60*1000;
let accessUntil=0, rememberedUntil=0, rememberedId='', renewing=null, authEpoch=0;
const trustedSessionAvailable=()=>location.protocol==='https:'&&location.hostname==='spoolandember.com'&&!!navigator.locks;
function readRemembered(){
 if(!trustedSessionAvailable())return null;
 try{const x=JSON.parse(localStorage.getItem(rememberKey));return x?.origin===dbUrl&&typeof x.id==='string'&&x.id&&typeof x.refresh==='string'&&x.refresh&&Number.isFinite(x.until)&&x.until>Date.now()&&x.until<=Date.now()+rememberMs?x:null}catch{return null}
}
function forgetRemembered(){if(trustedSessionAvailable())try{localStorage.removeItem(rememberKey)}catch{}}
function lockSession(fn){return trustedSessionAvailable()?navigator.locks.request(rememberKey,fn):fn()}
function storeSession(s){
 if(!s?.access_token||!s?.refresh_token||!Number.isFinite(s.expires_in)||s.expires_in<=0)throw new Error('Sign-in did not return a usable session.');
 token=s.access_token;refreshToken=s.refresh_token;accessUntil=Date.now()+s.expires_in*1000;
}
function rememberSession(){
 if(!rememberedUntil||!trustedSessionAvailable())return;
 try{localStorage.setItem(rememberKey,JSON.stringify({origin:dbUrl,until:rememberedUntil,id:rememberedId,refresh:refreshToken}))}
 catch{rememberedUntil=0}
}
function renewSession(){
 if(renewing)return renewing;
 const epoch=authEpoch;
 renewing=lockSession(async()=>{if(epoch!==authEpoch)throw Error('Session changed.');
  const saved=rememberedUntil?readRemembered():null;
  const value=rememberedUntil?(saved?.id===rememberedId?saved.refresh:null):refreshToken;
  if(!value){if(epoch===authEpoch){reset();$('loginMessage').textContent='Your session expired. Please sign in again.'}throw Error('Session expired.')}
  const rsp=await fetch(dbUrl+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:publicKey,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:value}),cache:'no-store',redirect:'error'});
  if(epoch!==authEpoch)throw Error('Session changed.');
  if([400,401,403].includes(rsp.status)){if(rememberedUntil)forgetRemembered();reset();$('loginMessage').textContent='Your session expired. Please sign in again.';throw Error('Session expired.')}
  if(!rsp.ok)throw Error('Session renewal is temporarily unavailable. Try again shortly.');
  const data=await rsp.json();
  if(epoch!==authEpoch)throw Error('Session changed.');
  storeSession(data);rememberSession();
 }).finally(()=>{renewing=null});
 return renewing;
}
async function req(path,method='GET',payload,auth=true){
 const epoch=authEpoch;
 const headers={apikey:publicKey,Accept:'application/json'};
 if(auth){
  if(!token)throw Error('Please sign in again.');
  if(accessUntil&&accessUntil<=Date.now()+45000)await renewSession();
  if(epoch!==authEpoch||!token)throw Error('Session changed.');
  headers.Authorization='Bearer '+token;
 }
 if(payload!==undefined)headers['Content-Type']='application/json';
 const res=await fetch(dbUrl+path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload),cache:'no-store',redirect:'error'});
 if(auth&&epoch!==authEpoch)throw Error('Session changed.');
 if(auth&&res.status===401){accessUntil=Date.now();throw Error('Session needs renewal. Try again.')}
 if(!res.ok)throw Error('Request failed (HTTP '+res.status+'). Check credentials and editor setup.');
 if(res.status===204)return null;const text=await res.text();return text?JSON.parse(text):null;
}
async function rpc(name,payload={}){return req('/rest/v1/rpc/'+name,'POST',payload)}
function query(table,params){return req('/rest/v1/'+table+'?'+new URLSearchParams(params))}
function splitDraft(body){const content=String(body||'').replace(/^\s*HEADLINE:[^\n]*\n/i,'').replace(/^\s*EXCERPT:[^\n]*\n/i,'').trim();const match=content.match(/(?:^|\n)\s*(?:#{1,6}\s*)?\*{0,2}Editorial checks\*{0,2}\s*:?\s*/i);return match?{body:content.slice(0,match.index).trim(),checks:content.slice(match.index+match[0].length).trim()}:{body:content,checks:''}}
function pending(d){return d.status==='in_review'||d.status==='draft'}
function metric(value,label){const n=el('div',null,'metric');n.append(el('strong',value),el('span',label));return n}
async function load(){const [d,v]=await Promise.all([query('article_drafts',{select:'id,story_id,revision,headline,excerpt,status,created_at',order:'created_at.desc',limit:'100'}),query('source_videos',{select:'video_id,caption,creator_name,creator_handle,source_url,views,likes,last_seen_at',order:'last_seen_at.desc',limit:'100'})]);drafts=d;videos=v;clear('metrics');$('metrics').append(metric(drafts.filter(pending).length,'Awaiting review'),metric(drafts.filter(x=>x.status==='approved').length,'Approved'),metric(videos.length,'Recent trend leads'));$('asof').textContent='Latest 100 drafts and trends · refreshed '+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});render()}
function render(){clear('items');$('notice').textContent='';const names={review:'Awaiting review',trends:'Trend monitor',approved:'Approved articles',published:'Published articles',rejected:'Rejected articles',analytics:'Readership analytics',social:'Social Studio'};$('sectionTitle').textContent=names[activeTab];for(const b of document.querySelectorAll('[data-tab]'))b.classList.toggle('active',b.dataset.tab===activeTab);
if(activeTab==='analytics'){renderAnalytics();return}
if(activeTab==='social'){renderSocial();return}
if(activeTab==='trends'){for(const v of videos){const card=el('div',null,'card');card.append(el('div','TIKTOK TREND','badge'),el('h3',v.creator_name||v.creator_handle||'Trend lead'),el('p',v.caption||'No caption available'),el('p',(v.views==null?'Unknown':Number(v.views).toLocaleString())+' source views'));const a=link(v.source_url,'Open original video ↗');if(a)card.append(a);$('items').append(card)}}
else{const list=drafts.filter(x=>activeTab==='review'?pending(x):x.status===activeTab);for(const d of list){const card=el('button',null,'card');card.type='button';card.append(el('span',d.status.replace('_',' '),'badge'),el('h3',d.headline),el('p',d.excerpt),el('time',date(d.created_at)));card.addEventListener('click',()=>openDraft(d.id));$('items').append(card)}}
if(!$('items').children.length)$('items').append(el('p','Nothing in this section yet.','card'))}
async function openDraft(id){if(busy)return;busy=true;try{const rows=await query('article_drafts',{select:'*',id:'eq.'+id});if(!rows.length)throw Error('Draft no longer available.');current=rows[0];const related=await query('story_sources',{select:'video_id',story_id:'eq.'+current.story_id});clear('sources');$('sources').append(el('strong','Source material & citations'));for(const r of related){const source=videos.find(v=>v.video_id===r.video_id);if(source){const a=link(source.source_url,'Original TikTok ↗');if(a)$('sources').append(a)}}for(const c of Array.isArray(current.citations)?current.citations:[]){const a=link(c.url,c.title||'Web source');if(a)$('sources').append(a)}$('draftState').textContent=current.status.replace('_',' ');$('headline').value=current.headline;$('excerpt').value=current.excerpt;const split=splitDraft(current.body);privateChecks=split.checks;$('checks').textContent=privateChecks||'No editorial checks supplied.';$('body').value=split.body;const story=await query('stories',{select:'slug,category',id:'eq.'+current.story_id});$('category').value=story[0]?.category||'Culture';if(current.status==='published'&&story[0]){const published=await query('published_articles',{select:'body,category',slug:'eq.'+story[0].slug});if(published[0]){$('body').value=published[0].body;$('category').value=published[0].category}}$('editorMessage').textContent='';const canEdit=pending(current)||current.status==='approved';for(const id of ['headline','excerpt','body'])$(id).readOnly=!canEdit;$('category').disabled=!canEdit;for(const b of document.querySelectorAll('[data-action]'))b.disabled=b.dataset.action==='publish'?!canEdit:!pending(current);show('editor')}catch(e){$('notice').textContent=e.message}finally{busy=false}}
async function action(value){if(busy||!current||!$('editForm').reportValidity())return;const publishing=value==='publish';if(!pending(current)&&!(publishing&&current.status==='approved'))return;if(publishing&&!confirm('Publish this article publicly now? Review the public body and category first.'))return;if(value==='reject'&&!confirm('Reject this draft?'))return;busy=true;for(const button of document.querySelectorAll('[data-action]'))button.disabled=true;try{const fields={p_id:current.id,p_headline:$('headline').value,p_excerpt:$('excerpt').value};if(publishing){await rpc('newsroom_publish_draft',{...fields,p_public_body:$('body').value,p_category:$('category').value});activeTab='published'}else{await rpc('newsroom_review_draft',{...fields,p_action:value,p_body:$('body').value+(privateChecks?'\n\nEditorial checks: '+privateChecks:'')})}current=null;privateChecks='';$('checks').textContent='';for(const id of ['headline','excerpt','body'])$(id).value='';clear('sources');show('dashboard');await load();$('notice').textContent=publishing?'Article published!':value==='reject'?'Draft rejected.':'Draft saved.'}catch(e){$('editorMessage').textContent=e.message}finally{busy=false;for(const button of document.querySelectorAll('[data-action]'))button.disabled=!current||(button.dataset.action==='publish'?!pending(current)&&current.status!=='approved':!pending(current))}}
$('url').value='https://zukrfvefqtfuwsoygysx.supabase.co';
$('key').value='sb_publishable_le9NDP8ZVLCJF42DAWwK0g_wr62CrfB';
$('connection').hidden=true;
$('rememberEditor').disabled=!trustedSessionAvailable();
$('loginForm').addEventListener('submit',async e=>{
 e.preventDefault();if(busy)return;busy=true;const submit=e.currentTarget.querySelector('button[type=submit]');submit.disabled=true;$('loginMessage').textContent='Signing in…';
 const remember=$('rememberEditor').checked&&trustedSessionAvailable();
 try{
  config();
  const session=await req('/auth/v1/token?grant_type=password','POST',{email:$('email').value.trim(),password:$('password').value},false);$('password').value='';
  storeSession(session);
  if(await rpc('newsroom_is_editor')!==true)throw Error('This account is not authorized as an editor.');
  await load();
  if(trustedSessionAvailable())await lockSession(()=>{if(remember){rememberedId=crypto.randomUUID();rememberedUntil=Date.now()+rememberMs;rememberSession()}else forgetRemembered()});
  $('loginMessage').textContent='';show('dashboard')
 }catch(e){reset();$('loginMessage').textContent=e.message}
 finally{busy=false;submit.disabled=false}
});
$('logout').addEventListener('click',async()=>{
 if(busy)return;busy=true;
 try{if(token)await req('/auth/v1/logout?scope=local','POST',{})}catch{}
 finally{await lockSession(forgetRemembered);reset();$('loginMessage').textContent='Signed out.';busy=false}
});
window.addEventListener('storage',e=>{
 if(e.key===rememberKey&&rememberedUntil&&readRemembered()?.id!==rememberedId){reset();$('loginMessage').textContent='Signed out.'}
});
for(const button of document.querySelectorAll('[data-tab]'))button.addEventListener('click',()=>{activeTab=button.dataset.tab;render()});
for(const button of document.querySelectorAll('[data-action]'))button.addEventListener('click',()=>action(button.dataset.action));
$('editForm').addEventListener('submit',e=>e.preventDefault());
$('back').addEventListener('click',()=>{current=null;privateChecks='';$('checks').textContent='';for(const id of ['headline','excerpt','body'])$(id).value='';clear('sources');show('dashboard')});
$('refresh').addEventListener('click',async()=>{if(busy)return;busy=true;const b=$('refresh');b.disabled=true;b.textContent='Refreshing…';$('notice').textContent='Checking for new drafts and trends…';try{await load();$('notice').textContent='Up to date. '+drafts.filter(pending).length+' awaiting review · '+videos.length+' recent trends.'}catch(e){$('notice').textContent=e.message}finally{busy=false;b.disabled=false;b.textContent='Refresh ↻'}});
function getPasskeyClient(){if(!passkeysAvailable())throw Error('Passkeys require the secure custom domain and a compatible device.');config();if(!passkeyClient)passkeyClient=window.supabase.createClient(dbUrl,publicKey,{auth:{experimental:{passkey:true},persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});return passkeyClient}
$('passkeyLogin').addEventListener('click',async()=>{if(busy)return;busy=true;const b=$('passkeyLogin');b.disabled=true;$('loginMessage').textContent='Waiting for your passkey…';try{const client=getPasskeyClient();const {data,error}=await client.auth.signInWithPasskey();if(error)throw Error(error.message);storeSession(data.session);if(await rpc('newsroom_is_editor')!==true)throw Error('This account is not authorized as an editor.');await load();$('loginMessage').textContent='';show('dashboard')}catch(e){reset();$('loginMessage').textContent='Passkey sign-in failed: '+e.message+' You can still use your password.'}finally{busy=false;b.disabled=false}});
$('passkeyRegister').addEventListener('click',async()=>{if(busy||!token)return;busy=true;const button=$('passkeyRegister');button.disabled=true;try{const client=getPasskeyClient();if(!refreshToken)throw Error('Sign out and sign in with your password first.');const session=await client.auth.setSession({access_token:token,refresh_token:refreshToken});if(session.error)throw Error(session.error.message);storeSession(session.data.session);if(rememberedUntil)await lockSession(rememberSession);const {error}=await client.auth.registerPasskey();if(error)throw Error(error.message);alert('Passkey saved. Next time, choose Sign in with Face ID / passkey.')}catch(e){alert('Passkey setup failed: '+e.message)}finally{busy=false;button.disabled=false}});

let analyticsDays=30, analyticsRequest=0;
async function renderAnalytics(){
 const id=++analyticsRequest, session=token, root=$('items');
 const controls=el('div',null,'card'), select=el('select');
 for(const n of [7,30,90]){const o=el('option','Last '+n+' days');o.value=n;select.append(o)}
 select.value=analyticsDays;select.addEventListener('change',()=>{analyticsDays=Number(select.value);render()});
 controls.append(el('h3','Website readership'),select,el('p','Google Analytics reporting may be delayed by 24–48 hours.'));
 const output=el('div',null,'card');output.append(el('p','Loading readership…'));root.append(controls,output);
 try{
 const d=await req('/functions/v1/newsroom-analytics','POST',{days:analyticsDays});
 if(id!==analyticsRequest||session!==token||activeTab!=='analytics'||!output.isConnected)return;
 output.replaceChildren();
 const vals=d.overview?.rows?.[0]?.metricValues||[];
 const num=v=>Number(v||0).toLocaleString();
 const grid=el('div');grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:12px';
 [ ['Page views',num(vals[0]?.value)],['Unique visitors',num(vals[1]?.value)],['Sessions',num(vals[2]?.value)],['Engagement rate',(Number(vals[3]?.value||0)*100).toFixed(1)+'%'],['Avg. session',Math.round(Number(vals[4]?.value||0))+' sec'] ].forEach(([label,value])=>grid.append(metric(value,label)));
 output.append(grid);
 function section(title,rows,format){const c=el('div',null,'card');c.append(el('h3',title));if(!rows?.length)c.append(el('p','No reported data yet.'));else for(const row of rows)c.append(format(row));root.append(c)}
 const daily=d.daily?.rows||[], max=Math.max(1,...daily.map(r=>Number(r.metricValues[0].value)));
 section('Daily page views',daily,r=>{const day=r.dimensionValues[0].value;const n=Number(r.metricValues[0].value);const line=el('div');line.append(el('p',day.slice(4,6)+'/'+day.slice(6)+' · '+num(n)+' views'));const bar=el('div');bar.style.cssText='height:8px;border-radius:4px;background:#b77946;width:'+100*n/max+'%';line.append(bar);return line});
 section('Article views',d.articles?.rows,r=>{const p=el('p',r.dimensionValues[0].value+' · '+num(r.metricValues[0].value)+' views');const a=link(r.dimensionValues[1].value,'Open article');if(a)p.append(document.createTextNode(' · '),a);return p});
 section('Traffic sources',d.sources?.rows,r=>el('p',r.dimensionValues[0].value+' · '+num(r.metricValues[0].value)+' sessions'));
 section('Devices',d.devices?.rows,r=>el('p',r.dimensionValues[0].value+' · '+num(r.metricValues[0].value)+' visitors'));
 output.append(el('p','Retrieved '+new Date(d.updatedAt).toLocaleString()));
 }catch(e){if(output.isConnected&&session===token)output.replaceChildren(el('p','Analytics unavailable: '+e.message));}
}


let socialRequest=0;
async function renderSocial(){
 const id=++socialRequest, session=token, panel=el('div',null,'card');
 $('items').append(panel);panel.append(el('h3','Social Studio'),el('p','Editorial teasers from published stories. Review before sharing.'));
 try{
 const posts=await query('published_articles',{select:'slug,headline,excerpt,category,body',order:'published_at.desc',limit:'100'});
 if(id!==socialRequest||session!==token||activeTab!=='social'||!panel.isConnected)return;
 if(!posts.length){panel.append(el('p','Publish an article to get started.'));return}
 const picker=el('select'), platform=el('select'), output=el('div');
 picker.setAttribute('aria-label','Published article');platform.setAttribute('aria-label','Platform');
 posts.forEach((p,i)=>{const o=el('option',p.headline);o.value=i;picker.append(o)});
 for(const n of ['Instagram','Pinterest','TikTok']){const o=el('option',n);o.value=n;platform.append(o)}
 panel.append(el('label','Published article'),picker,el('label','Platform'),platform,output);
 function build(){
 const p=posts[Number(picker.value)], kind=platform.value, key='se-social-v2:'+p.slug+':'+kind;
 const url='https://spoolandember.com/articles/'+encodeURIComponent(p.slug)+'/';
 const words=String(p.excerpt||p.body||'').trim().split(/\s+/);
 const bodyWords=String(p.body||p.excerpt||'').replace(/\[([^\]]+)\]\s*\(https:\/\/[^)]+\)/g,'').replace(/https:\/\/\S+/g,'').replace(/\(\s*\)/g,'').trim().split(/\s+/);const excerpt=bodyWords.slice(0,75).join(' ')+(bodyWords.length>75?'…':'');
 const defaults={headline:p.headline,excerpt,caption:excerpt+'\n\nRead the full story: '+url+'\n\n#SpoolAndEmber #InternetCulture',images:['',''],approved:false};
 let state={...defaults};try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved)state={...defaults,...saved}}catch{}
 output.replaceChildren();
 const status=el('p'), controls=el('div'), canvas=el('canvas'), edit=el('textarea'), upload=el('input'), caption=el('textarea');
 let slide=0, revision=0, shareFiles=[];const count=kind==='Pinterest'?1:2;
 canvas.width=1080;canvas.height=kind==='Pinterest'?1620:kind==='TikTok'?1920:1350;canvas.style.cssText='width:100%;max-width:420px;height:auto;display:block;margin:12px auto';
 upload.type='file';upload.accept='image/jpeg,image/png,image/webp';edit.rows=4;caption.rows=6;caption.value=state.caption;
 function persist(){try{localStorage.setItem(key,JSON.stringify(state));status.textContent=state.approved?'Approved locally · not posted':'Awaiting review · saved on this device'}catch{status.textContent='Device storage full or unavailable. Changes are not saved.'}}
 function changed(){state.approved=false;shareFiles=[];shareButton.disabled=true;persist()}
 function button(label,fn,cls='quiet'){const b=el('button',label,cls);b.type='button';b.onclick=fn;return b}
 function draw(target=canvas,index=slide,done=()=>{}){
 const version=target===canvas?++revision:0,c=target.getContext('2d'),w=target.width,h=target.height,cover=index===0,photoH=Math.round(h*(cover?.58:.34));
 c.fillStyle='#111112';c.fillRect(0,0,w,h);
 if(!cover){c.textAlign='left';c.fillStyle='#f5f1e9';c.font='bold 36px Georgia';c.fillText('SPOOL & EMBER',76,100);c.fillStyle='#e28b60';c.font='bold 27px Arial';c.fillText('THE STORY BEHIND THE SCROLL',76,166);c.font='220px Georgia';c.fillText('“',62,365);let size=68,lines=[];const top=365,bottom=h-210;for(;size>=24;size-=2){c.font=size+'px Georgia';lines=[];let line='';for(const word of state.excerpt.split(/\s+/)){const t=line?line+' '+word:word;if(c.measureText(t).width>928&&line){lines.push(line);line=word}else line=t}if(line)lines.push(line);if(lines.length*size*1.25<=bottom-top&&lines.every(t=>c.measureText(t).width<=928))break}c.fillStyle='#f5f1e9';let yy=top+size;for(const line of lines){c.fillText(line,76,yy,928);yy+=size*1.25}c.strokeStyle='#b77946';c.lineWidth=3;c.beginPath();c.moveTo(76,h-160);c.lineTo(w-76,h-160);c.stroke();c.fillStyle='#c7c1bb';c.font='28px Arial';c.fillText('spoolandember.com',76,h-95);done();return;}

 function finish(){
 if(target===canvas&&version!==revision)return;
 const y=photoH+44;c.fillStyle='#f5f1e9';c.font='bold 34px Georgia';c.textAlign='center';c.fillText('SPOOL & EMBER',w/2,y);
 c.strokeStyle='#b77946';c.lineWidth=3;for(const [a,b] of [[65,340],[740,1015]]){c.beginPath();c.moveTo(a,y-12);c.lineTo(b,y-12);c.stroke()}
 const content=cover?state.headline.toUpperCase():state.excerpt;
 let size=cover?76:54,lines=[];const maxH=h-y-(cover?160:220);
 for(;size>=20;size-=2){c.font=(cover?'bold ':'')+size+'px '+(cover?'Arial':'Georgia');lines=[];let line='';for(const word of content.split(/\s+/)){const t=line?line+' '+word:word;if(c.measureText(t).width>940&&line){lines.push(line);line=word}else line=t}if(line)lines.push(line);if(lines.length*size*1.22<=maxH&&lines.every(t=>c.measureText(t).width<=940))break}
 if(!cover){c.textAlign='left';c.fillStyle='#e28b60';c.font='bold 27px Arial';c.fillText('THE STORY BEHIND THE SCROLL',70,y+65);c.font=size+'px Georgia'}c.textAlign=cover?'center':'left';c.fillStyle='#f5f1e9';let yy=cover?y+size+28+Math.max(0,(maxH-lines.length*size*1.22)/2):y+110+size;for(const line of lines){if(yy>h-110)break;c.fillText(line,cover?w/2:70,yy,940);yy+=size*1.22}
 c.textAlign='center';c.fillStyle='#e28b60';c.font='bold 30px Arial';if(cover)c.fillText(String(p.category||'Culture').toUpperCase(),w/2,h-68);c.fillStyle='#c7c1bb';c.font='24px Arial';c.fillText('spoolandember.com',w/2,h-30);done();
 }
 const src=state.images[index]||state.images[0];
 if(src){const im=new Image();im.onload=()=>{if(target===canvas&&version!==revision)return;const scale=Math.max(w/im.width,photoH/im.height);c.save();c.beginPath();c.rect(0,0,w,photoH);c.clip();c.drawImage(im,(w-im.width*scale)/2,cover?(photoH-im.height*scale)/2:0,im.width*scale,im.height*scale);c.restore();finish()};im.onerror=()=>{if(target===canvas)finish();else done(new Error('Image failed to load'))};im.src=src}
 else{c.fillStyle='#282526';c.fillRect(0,0,w,photoH);c.fillStyle='#b9b0aa';c.font='36px Arial';c.textAlign='center';c.fillText('ADD EDITORIAL IMAGE',w/2,photoH/2);finish()}
 }
 function select(i){slide=i;edit.value=i===0?state.headline:state.excerpt;upload.value='';draw()}
 for(let i=0;i<count;i++)controls.append(button(i===0?'1 · Title':'2 · Excerpt',()=>select(i)));
 edit.oninput=()=>{state[slide===0?'headline':'excerpt']=edit.value;changed();draw()};
 caption.oninput=()=>{state.caption=caption.value;changed()};
 upload.onchange=()=>{const file=upload.files[0];if(!file)return;const target=slide;const reader=new FileReader();reader.onload=()=>{const im=new Image();im.onload=()=>{const c=el('canvas'),scale=Math.min(1,1200/Math.max(im.width,im.height));c.width=Math.round(im.width*scale);c.height=Math.round(im.height*scale);c.getContext('2d').drawImage(im,0,0,c.width,c.height);state.images[target]=c.toDataURL('image/jpeg',.76);changed();draw()};im.src=reader.result};reader.readAsDataURL(file)};
 output.append(status,controls,canvas,el('label','Slide text'),edit,el('label','Upload rights-cleared editorial image'),upload,button('Remove image',()=>{state.images[slide]='';changed();draw()}),button('Restore article text',()=>{const field=slide===0?'headline':'excerpt';state[field]=defaults[field];changed();select(slide)}),button('Download current slide',()=>{if(!state.images[slide]&&!state.images[0]){alert('Add an editorial image first.');return}canvas.toBlob(blob=>{if(!blob)return;const a=el('a');a.href=URL.createObjectURL(blob);a.download=p.slug+'-'+kind+'-'+(slide+1)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)},'image/png')}),el('label','Caption'),caption,button('Copy caption',async()=>{try{await navigator.clipboard.writeText(caption.value)}catch{caption.focus();caption.select()}}));
 const shareButton=button('Share to '+kind,async()=>{try{if(!state.approved||!shareFiles.length)return;if(!navigator.canShare?.({files:shareFiles}))throw Error('File sharing unavailable. Use Download current slide instead.');await navigator.share({files:shareFiles});status.textContent='Share sheet completed · confirm publication in '+kind}catch(e){if(e.name!=='AbortError')alert(e.message)}},'primary');shareButton.disabled=true;
 async function prepareShare(){shareButton.disabled=true;shareFiles=[];const snapshot=JSON.stringify(state);try{const files=await Promise.all(Array.from({length:count},(_,i)=>new Promise((resolve,reject)=>{const target=el('canvas');target.width=canvas.width;target.height=canvas.height;draw(target,i,err=>{if(err){reject(err);return}target.toBlob(b=>b?resolve(new File([b],p.slug+'-'+(i+1)+'.png',{type:'image/png'})):reject(Error('Image export failed')),'image/png')})})));if(snapshot!==JSON.stringify(state)||!state.approved)return;shareFiles=files;shareButton.disabled=false;status.textContent='Approved · slides ready to share'}catch(e){status.textContent=e.message}}
 output.append(shareButton,el('p','Choose '+kind+' in the iPhone share sheet if available. Copy caption separately. Sharing does not confirm publication.'));
 const direct=el('input');direct.type='url';direct.value=url;direct.readOnly=true;direct.setAttribute('aria-label','Direct article URL');output.append(el('label','Direct article URL'),direct);const a=link(url,'Open article ↗');if(a)output.append(a);
 output.append(button('Copy article link',async()=>{try{await navigator.clipboard.writeText(url)}catch{prompt('Copy article URL',url)}}),button('Approve draft',()=>{if(!state.images[0]||!state.headline.trim()||(count===2&&!state.excerpt.trim())){alert('Add a cover image and complete the slide text first.');return}state.approved=true;persist();prepareShare()},'primary'),el('p','Drafts are saved on this device only. Direct posting, scheduling and cross-device sync are not connected.'));
 persist();select(0);if(state.approved&&state.images[0])prepareShare();
 }
 picker.onchange=build;platform.onchange=build;build();
 }catch(e){if(panel.isConnected)panel.append(el('p',e.message))}
}

show('login');
async function restoreEditor(){
 if(!trustedSessionAvailable())return;
 config();const saved=readRemembered();if(!saved)return;
 busy=true;$('loginMessage').textContent='Restoring this browser’s session…';
 try{rememberedUntil=saved.until;rememberedId=saved.id;await renewSession();
  if(await rpc('newsroom_is_editor')!==true){await lockSession(forgetRemembered);throw Error('This account is not authorized as an editor.')}
  await load();$('loginMessage').textContent='';show('dashboard')
 }catch(e){reset();$('loginMessage').textContent=e.message}finally{busy=false}
}
restoreEditor().catch(()=>{});
