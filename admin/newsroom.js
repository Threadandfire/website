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
function reset(){token='';refreshToken='';passkeyClient=null;drafts=[];videos=[];current=null;privateChecks='';$('checks').textContent='';for(const id of ['items','metrics','sources'])clear(id);for(const id of ['headline','excerpt','body','password'])$(id).value='';$('notice').textContent='';$('editorMessage').textContent='';show('login')}
async function req(path,method='GET',payload,auth=true){const headers={apikey:publicKey,Accept:'application/json'};if(auth){if(!token)throw Error('Please sign in again.');headers.Authorization='Bearer '+token}if(payload!==undefined)headers['Content-Type']='application/json';const res=await fetch(dbUrl+path,{method,headers,body:payload===undefined?undefined:JSON.stringify(payload),cache:'no-store',redirect:'error'});if(res.status===401&&auth){reset();$('loginMessage').textContent='Your session expired. Please sign in again.';throw Error('Session expired.')}if(!res.ok)throw Error('Request failed (HTTP '+res.status+'). Check credentials and editor setup.');if(res.status===204)return null;const text=await res.text();return text?JSON.parse(text):null}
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
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;const submit=e.currentTarget.querySelector('button[type=submit]');submit.disabled=true;$('loginMessage').textContent='Signing in…';try{config();const session=await req('/auth/v1/token?grant_type=password','POST',{email:$('email').value.trim(),password:$('password').value},false);$('password').value='';token=session.access_token;refreshToken=session.refresh_token||'';if(!token)throw Error('Sign-in did not return a session.');if(await rpc('newsroom_is_editor')!==true)throw Error('This account is not authorized as an editor.');await load();$('loginMessage').textContent='';show('dashboard')}catch(e){reset();$('loginMessage').textContent=e.message}finally{busy=false;submit.disabled=false}});
$('logout').addEventListener('click',async()=>{try{if(token)await req('/auth/v1/logout','POST',{})}catch{}finally{reset();$('loginMessage').textContent='Signed out.'}});
for(const button of document.querySelectorAll('[data-tab]'))button.addEventListener('click',()=>{activeTab=button.dataset.tab;render()});
for(const button of document.querySelectorAll('[data-action]'))button.addEventListener('click',()=>action(button.dataset.action));
$('editForm').addEventListener('submit',e=>e.preventDefault());
$('back').addEventListener('click',()=>{current=null;privateChecks='';$('checks').textContent='';for(const id of ['headline','excerpt','body'])$(id).value='';clear('sources');show('dashboard')});
$('refresh').addEventListener('click',async()=>{if(busy)return;busy=true;const b=$('refresh');b.disabled=true;b.textContent='Refreshing…';$('notice').textContent='Checking for new drafts and trends…';try{await load();$('notice').textContent='Up to date. '+drafts.filter(pending).length+' awaiting review · '+videos.length+' recent trends.'}catch(e){$('notice').textContent=e.message}finally{busy=false;b.disabled=false;b.textContent='Refresh ↻'}});
function getPasskeyClient(){if(!passkeysAvailable())throw Error('Passkeys require the secure custom domain and a compatible device.');config();if(!passkeyClient)passkeyClient=window.supabase.createClient(dbUrl,publicKey,{auth:{experimental:{passkey:true},persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});return passkeyClient}
$('passkeyLogin').addEventListener('click',async()=>{if(busy)return;busy=true;const b=$('passkeyLogin');b.disabled=true;$('loginMessage').textContent='Waiting for your passkey…';try{const client=getPasskeyClient();const {data,error}=await client.auth.signInWithPasskey();if(error)throw Error(error.message);token=data.session?.access_token||'';refreshToken=data.session?.refresh_token||'';if(!token||await rpc('newsroom_is_editor')!==true)throw Error('This account is not authorized as an editor.');await load();$('loginMessage').textContent='';show('dashboard')}catch(e){reset();$('loginMessage').textContent='Passkey sign-in failed: '+e.message+' You can still use your password.'}finally{busy=false;b.disabled=false}});
$('passkeyRegister').addEventListener('click',async()=>{if(busy||!token)return;busy=true;const button=$('passkeyRegister');button.disabled=true;try{const client=getPasskeyClient();if(!refreshToken)throw Error('Sign out and sign in with your password first.');const session=await client.auth.setSession({access_token:token,refresh_token:refreshToken});if(session.error)throw Error(session.error.message);token=session.data.session?.access_token||token;refreshToken=session.data.session?.refresh_token||refreshToken;const {error}=await client.auth.registerPasskey();if(error)throw Error(error.message);alert('Passkey saved. Next time, choose Sign in with Face ID / passkey.')}catch(e){alert('Passkey setup failed: '+e.message)}finally{busy=false;button.disabled=false}});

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
 const id=++socialRequest, session=token, root=$('items'), panel=el('div',null,'card');
 panel.append(el('h3','Social Studio'),el('p','Create editable social drafts from published articles. Nothing is posted automatically.'));
 root.append(panel);
 try{
 const posts=await query('published_articles',{select:'slug,headline,excerpt,category,body',order:'published_at.desc',limit:'100'});
 if(id!==socialRequest||session!==token||activeTab!=='social'||!panel.isConnected)return;
 if(!posts.length){panel.append(el('p','Publish an article to get started.'));return}
 const picker=el('select');picker.setAttribute('aria-label','Published article');
 posts.forEach((p,i)=>{const o=el('option',p.headline);o.value=i;picker.append(o)});
 const platform=el('select');platform.setAttribute('aria-label','Social platform');
 for(const n of ['Instagram','Pinterest','TikTok']){const o=el('option',n);o.value=n;platform.append(o)}
 const output=el('div');const generate=el('button','Generate draft','primary');generate.type='button';
 panel.append(el('label','Published article'),picker,el('label','Platform'),platform,generate,output);
 function build(){
 const p=posts[Number(picker.value)], kind=platform.value;
 const url='https://spoolandember.com/#story/'+encodeURIComponent(p.slug);
 const tags='#SpoolAndEmber #InternetCulture #'+String(p.category||'Culture').replace(/[^a-z0-9]/gi,'');
 const caption=kind==='Pinterest'?p.headline+'\n'+p.excerpt+'\nRead the full story: '+url: p.excerpt+'\n\nRead the full story at Spool & Ember.\n'+url+'\n\n'+tags;
 output.replaceChildren();
 const slides=kind==='Instagram'?[p.headline,p.excerpt,'Read the full story at Spool & Ember']:kind==='Pinterest'?[p.headline]:[p.headline,p.excerpt,'Read the full story at Spool & Ember'];
 const fields=[];
 slides.forEach((s,i)=>{
 const label=el('label',kind==='TikTok'?'Scene '+(i+1):'Graphic '+(i+1));
 const input=el('textarea');input.rows=3;input.value=s;label.append(input);output.append(label);fields.push(input);
 const canvas=el('canvas');canvas.width=1080;canvas.height=kind==='Pinterest'?1620:kind==='TikTok'?1920:1350;canvas.style.cssText='width:100%;max-width:360px;height:auto;display:block;margin:12px auto';
 function draw(){
 const c=canvas.getContext('2d'), w=canvas.width,h=canvas.height;
 c.fillStyle='#151416';c.fillRect(0,0,w,h);c.fillStyle='#ff6048';c.fillRect(80,100,90,8);
 c.font='bold 38px Arial';c.fillStyle='#f7f4f0';c.fillText('SPOOL & EMBER',80,190);
 c.font='30px Arial';c.fillStyle='#ff6048';c.fillText(String(p.category||'CULTURE').toUpperCase(),80,270);
 const words=input.value.trim().split(/\s+/);let lines=[],size=76;
 for(;size>=24;size-=4){c.font='bold '+size+'px Georgia';lines=[];let line='';for(const word of words){const test=line?line+' '+word:word;if(c.measureText(test).width>920&&line){lines.push(line);line=word}else line=test}if(line)lines.push(line);if(lines.length*size*1.24<h-500&&lines.every(x=>c.measureText(x).width<=920))break}
 c.fillStyle='#f7f4f0';let y=350;for(const line of lines){if(y>h-130)break;c.fillText(line,80,y,920);y+=size*1.24}
 c.font='30px Arial';c.fillStyle='#aaa4a2';c.fillText('SPOOLANDEMBER.COM',80,h-85);
 }
 input.addEventListener('input',draw);draw();output.append(canvas);
 const save=el('button','Download PNG','quiet');save.type='button';save.onclick=()=>canvas.toBlob(blob=>{if(!blob)return;const a=el('a');a.href=URL.createObjectURL(blob);a.download=p.slug+'-'+kind.toLowerCase()+'-'+(i+1)+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)},'image/png');output.append(save);
 });
 const label=el('label','Editable caption');const area=el('textarea');area.rows=7;area.value=caption;label.append(area);output.append(label);
 const copy=el('button','Copy caption','quiet');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(area.value);copy.textContent='Copied'}catch{area.focus();area.select();copy.textContent='Select and copy manually'}};output.append(copy);
 output.append(el('p',kind==='TikTok'?'Storyboard frames only; video rendering and direct posting are not connected.':'Review the text and graphics before downloading. Direct posting is not connected.'));
 }
 generate.onclick=build;picker.onchange=()=>output.replaceChildren();platform.onchange=()=>output.replaceChildren();build();
 }catch(e){if(panel.isConnected)panel.append(el('p',e.message))}
}

show('login');
