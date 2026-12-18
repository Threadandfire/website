(() => {
  'use strict';
  const data = JSON.parse(document.getElementById('magazine-data').textContent);
  const rules = data.rules;
  const staticSlugs = new Set(data.posts.map(p=>p.slug));
  const esc = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const safeUrl = value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}};
  const date = v=>new Date(v).toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric',timeZone:'UTC'});
  const age = p=>Math.max(0, Math.floor((Date.now()-Date.parse(p.published_at))/86400000));
  const path = p=>staticSlugs.has(p.slug)?'/articles/'+p.slug+'/':'#story/'+p.slug;
  function category(p) {
    const title=String(p.headline||'');
    for (const rule of rules.rules) if (new RegExp(rule.pattern,'i').test(title)) return rule.category;
    const c=p.category;
    return c==='Food'?'Food & Drink':c==='Culture'?'Internet Culture':rules.categories.includes(c)?c:'Internet Culture';
  }
  let posts=data.posts.slice(), filter='All', shown=24;
  const app=document.getElementById('app'), nav=document.getElementById('nav');
  function card(p){return '<article class="story"><a href="'+esc(path(p))+'"><div class="eyebrow">'+esc(p.category)+' · Editorial</div><h3>'+esc(p.headline)+'</h3><p>'+esc(p.excerpt)+'</p><div class="meta">'+esc(date(p.published_at))+' · Read story →</div></a></article>'}
  function section(label,list){return list.length?'<div class="section-head"><h2>'+esc(label)+'</h2><span>'+list.length+' stories</span></div><section class="stories">'+list.map(card).join('')+'</section>':''}
  function updateNav(){
    const available = new Set(posts.map(p=>p.category));
    for(const b of nav.querySelectorAll('[data-filter]')){
      b.hidden = !['All','Archive'].includes(b.dataset.filter)&&!available.has(b.dataset.filter);
      b.classList.toggle('active',b.dataset.filter===filter);
      b.setAttribute('aria-pressed',String(b.dataset.filter===filter));
    }
  }
  function home(){
    updateNav();
    const heading=filter==='All'?'The internet, examined.':filter==='Archive'?'The archive.':filter+'.';
    const intro='<section class="intro"><div class="eyebrow">Spool &amp; Ember / Digital Edition</div><h1>'+esc(heading)+'</h1><p>'+ (filter==='Archive'?'Explore previous editions and discover stories you may have missed.':'Behind every viral moment, there’s a bigger conversation. We follow the stories behind the scroll.')+'</p></section>';
    if(filter==='Archive'){
      const groups=[[7,13,'1 week ago'],[14,20,'2 weeks ago'],[21,27,'3 weeks ago'],[28,30,'1 month ago'],[31,Infinity,'Earlier editions']];
      const dated=groups.map(([lo,hi,label])=>section(label,posts.filter(p=>age(p)>=lo&&age(p)<=hi))).join('');
      app.innerHTML='<div class="wrap">'+intro+(dated||section('Recent stories',posts))+'</div>';
      return;
    }
    let list=filter==='All'?posts.filter(p=>age(p)<7):posts.filter(p=>p.category===filter);
    if(filter==='All'&&!list.length) list=posts.slice(0,24);
    if(!list.length){app.innerHTML='<div class="wrap">'+intro+'<p class="empty">No stories in this section. <a href="/#archive">Explore the archive.</a></p></div>';return}
    const hero=list[0];
    app.innerHTML='<div class="wrap">'+intro+'<div class="hero"><a class="hero-copy" href="'+esc(path(hero))+'"><div class="eyebrow">The lead story · '+esc(hero.category)+'</div><h2>'+esc(hero.headline)+'</h2><p class="summary">'+esc(hero.excerpt)+'</p><div class="meta">'+esc(date(hero.published_at))+'</div><span class="cta">Explore the story →</span></a></div>'+section('Worth a closer look',list.slice(1,shown))+((list.length>shown||filter==='All')?'<nav class="edition-navigation" aria-label="More stories">'+(list.length>shown?'<button type="button" class="story-load" data-more>Show more stories <span aria-hidden="true">↓</span></button>':'')+(filter==='All'?'<a class="archive-link" href="#archive">Browse earlier editions <span aria-hidden="true">→</span></a>':'')+'</nav>':'')+'</div>';
  }
  function inlineLinks(text){
    text=String(text).replace(/\]\s*\(\s*(https:\/\/)/g,']($1)');
    let out='',offset=0;
    for(const m of text.matchAll(/\[([^\]\n]+)\]\s*\((https:\/\/[^\s)]+)\)/g)){
      out+=esc(text.slice(offset,m.index));const url=safeUrl(m[2]);
      out+=url?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(m[1])+'</a>':esc(m[0]);offset=m.index+m[0].length;
    }
    return out+esc(text.slice(offset));
  }
  function sourceKey(url){const u=new URL(url);for(const k of [...u.searchParams.keys()]) if(/^utm_/i.test(k)||['fbclid','gclid'].includes(k))u.searchParams.delete(k);u.hash='';return u.href.replace(/\/$/,'')}
  function sources(p){
    const unique=new Map();
    for(const s of Array.isArray(p.sources)?p.sources:[]){
      const url=safeUrl(s.url);if(!url)continue;
      const key=sourceKey(url),title=s.title&&s.title!=='Source'?s.title:new URL(url).hostname;
      if(!unique.has(key)||unique.get(key).title===new URL(url).hostname)unique.set(key,{url,title});
    }
    return [...unique.values()];
  }
  function video(p){
    for(const s of sources(p)){const u=new URL(s.url),m=u.pathname.match(/\/video\/(\d{10,25})(?:\/|$)/);
      if(['www.tiktok.com','tiktok.com','m.tiktok.com'].includes(u.hostname)&&m)return '<section class="video-box"><h2>Original video</h2><p>Load this TikTok player to view the source video. TikTok may collect information when it loads.</p><button class="action" data-tiktok-video="'+m[1]+'">Load TikTok video</button><a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">Watch on TikTok ↗</a></section>';
    } return '';
  }
  function article(p){
    const body=String(p.body||'').split(/\n\s*\n/).filter(x=>x.trim()).map(x=>'<p>'+inlineLinks(x.trim()).replace(/\n/g,'<br>')+'</p>').join('');
    const links=sources(p).map(s=>'<li><a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.title)+' ↗</a></li>').join('');
    app.innerHTML='<article class="article"><a class="back" href="/">← Back to the magazine</a><div class="eyebrow" style="margin-top:28px">'+esc(p.category)+' / Editorial</div><h1>'+esc(p.headline)+'</h1><p class="lead">'+esc(p.excerpt)+'</p><div class="meta">Spool &amp; Ember · '+esc(date(p.published_at))+'</div><div class="article-body">'+body+video(p)+(links?'<h2>Sources</h2><ul class="source-list">'+links+'</ul>':'')+'</div></article>';
  }
  function track(p){
    document.title=p?p.headline+' | Spool & Ember':'Spool & Ember | The internet, examined.';
    window.SETrack?.({location:location.origin+(p?'/#story/'+p.slug:'/'),title:document.title,article:p?{article_slug:p.slug,article_title:p.headline,article_category:p.category}:null});
  }
  function route(){
    const m=location.hash.match(/^#story\/([a-z0-9-]+)$/);
    if(m){
      if(staticSlugs.has(m[1])){location.replace('/articles/'+m[1]+'/');return}
      const p=posts.find(x=>x.slug===m[1]);
      if(p&&p.body){article(p);track(p)}
      else app.innerHTML='<div class="wrap empty"><p>This story is not available yet.</p><a class="back" href="/">← Back to the magazine</a></div>';
    }else{
      if(location.hash==='#archive')filter='Archive';
      else if(location.hash.startsWith('#category/')){try{const c=decodeURIComponent(location.hash.slice(10));filter=rules.categories.includes(c)&&posts.some(p=>p.category===c)?c:'All'}catch{filter='All'}}
      else filter='All';
      home();track(null);
    }
    window.scrollTo(0,0);
  }
  nav.addEventListener('click',e=>{
    const b=e.target.closest('[data-filter]');if(!b)return;
    filter=b.dataset.filter;shown=24;
    const hash=filter==='Archive'?'#archive':filter==='All'?'':'#category/'+encodeURIComponent(filter);
    if(location.hash===hash)route();else location.hash=hash;
  });
  app.addEventListener('click',e=>{if(e.target.closest('[data-more]')){shown+=24;home()}});
  window.addEventListener('hashchange',()=>{shown=24;route()});
  route();
  async function load(){
    try {
      const db='https://zukrfvefqtfuwsoygysx.supabase.co';
      const key='sb_publishable_le9NDP8ZVLCJF42DAWwK0g_wr62CrfB';
      const res=await fetch(db+'/rest/v1/published_articles?select=slug,headline,excerpt,body,category,sources,published_at&order=published_at.desc,slug.asc&limit=100',{headers:{apikey:key,Accept:'application/json'},cache:'no-store',redirect:'error'});
      if(!res.ok)throw Error(res.status);
      const recent=await res.json();if(!Array.isArray(recent))throw Error('Invalid feed');
      // Keep older static pages and merge recent stories, including newly published stories.
      const merged=new Map(posts.map(p=>[p.slug,p]));
      for(const p of recent){if(/^[a-z0-9-]+$/.test(p.slug))merged.set(p.slug,{...p,category:category(p)})}
      posts=[...merged.values()].sort((a,b)=>Date.parse(b.published_at)-Date.parse(a.published_at)||a.slug.localeCompare(b.slug));
      route();
    }catch{ /* Static build remains readable if the live feed is unavailable. */ }
  }
  load();
})();
