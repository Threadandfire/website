import json, html, pathlib, re, urllib.request, urllib.parse, shutil
root=pathlib.Path("_site")
base="https://spoolandember.com"
db="https://zukrfvefqtfuwsoygysx.supabase.co"
key="sb_publishable_le9NDP8ZVLCJF42DAWwK0g_wr62CrfB"
esc=lambda x:html.escape(str(x or ""),quote=True)
def inline_links(text):
    parts=[]
    offset=0
    for m in re.finditer(r"\[([^\]\n]+)\]\s*\((https://[^\s)]+)\)",text):
        parts.append(esc(text[offset:m.start()]))
        try:
            u=urllib.parse.urlsplit(m.group(2))
            valid=u.scheme=="https" and bool(u.hostname) and not u.username and not u.password
        except ValueError:
            valid=False
        parts.append('<a href="'+esc(m.group(2))+'" target="_blank" rel="noopener noreferrer">'+esc(m.group(1))+'</a>' if valid else esc(m.group(0)))
        offset=m.end()
    parts.append(esc(text[offset:]))
    return "".join(parts)
def display_category(p):
    c=p.get("category")
    t=str(p.get("headline") or "")+" "+str(p.get("excerpt") or "")
    if c=="Food": return "Food & Drink"
    if c!="Culture": return c or "Internet Culture"
    if re.search(r"\bDakota Johnson\b",t,re.I): return "Celebrity & Entertainment"
    if re.search(r"\bMessi\b",t,re.I): return "Sports"
    if re.search(r"\b(?:Glopsicle|metalworking|welding|alphabet of mugs|Callahan)\b",t,re.I): return "Arts & Creativity"
    return "Internet Culture"
posts=[]
for offset in range(0,100000,100):
    q=urllib.parse.urlencode(dict(select="slug,headline,excerpt,body,category,sources,published_at",order="published_at.desc,slug.asc",limit=100,offset=offset))
    req=urllib.request.Request(db+"/rest/v1/published_articles?"+q,headers={"apikey":key,"Accept":"application/json"})
    with urllib.request.urlopen(req,timeout=30) as response: batch=json.load(response)
    if not isinstance(batch,list): raise ValueError("Invalid public feed")
    posts.extend(batch)
    if len(batch)<100: break
else: raise ValueError("Pagination limit reached")
if root.exists(): shutil.rmtree(root)
root.mkdir()
for name in ["index.html","robots.txt","CNAME","admin"]:
    p=pathlib.Path(name)
    if p.is_dir(): shutil.copytree(p,root/name)
    elif p.exists(): shutil.copy2(p,root/name)
home=pathlib.Path("index.html").read_text()
style=re.search(r"<style>(.*?)</style>",home,re.S).group(1)
urls=[base+"/"]
for p in posts:
    p={**p,"category":display_category(p)}
    slug=p["slug"]
    if not re.fullmatch(r"[a-z0-9-]+",slug): raise ValueError("Invalid slug")
    url=base+"/articles/"+slug+"/"
    urls.append(url)
    title=esc(p["headline"]); excerpt=esc(p["excerpt"])
    body="".join("<p>"+inline_links(t).replace("\n","<br>")+"</p>" for t in re.split(r"\n\s*\n",re.sub(r"\]\s*\(\s*(https://)",r"](\1",p["body"] or "")) if t.strip())
    sources=[]
    for s in p.get("sources") or []:
        u=s.get("url","")
        if urllib.parse.urlsplit(u).scheme=="https": sources.append('<li><a rel="noopener noreferrer" href="'+esc(u)+'">'+esc(s.get("title") or "Source")+'</a></li>')
    videohtml=""
    for source in p.get("sources") or []:
        u=urllib.parse.urlsplit(source.get("url") or "")
        m=re.search(r"/video/(\d{10,25})(?:/|$)",u.path)
        if u.scheme=="https" and u.hostname in ("www.tiktok.com","tiktok.com","m.tiktok.com") and m:
            videohtml='<div class="video-embed"><iframe loading="lazy" title="Original TikTok video" src="https://www.tiktok.com/player/v1/'+m.group(1)+'?autoplay=0" allow="fullscreen" allowfullscreen></iframe><a href="'+esc(source["url"])+'" rel="noopener noreferrer" target="_blank">Watch on TikTok ↗</a></div>'
            break
    sourcehtml="<h2>Sources</h2><ul>"+"".join(sources)+"</ul>" if sources else ""
    schema=json.dumps({"@context":"https://schema.org","@type":"Article","headline":p["headline"],"description":p["excerpt"],"datePublished":p["published_at"],"mainEntityOfPage":url,"publisher":{"@type":"Organization","name":"Spool & Ember"}},ensure_ascii=False).replace("<","\\u003c")
    analytics=json.dumps({"article_slug":slug,"article_title":p["headline"],"article_category":p["category"]}).replace("<","\\u003c")
    page=f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>{title} | Spool &amp; Ember</title><meta name="description" content="{excerpt}"><link rel="canonical" href="{url}"><meta property="og:type" content="article"><meta property="og:title" content="{title}"><meta property="og:description" content="{excerpt}"><meta property="og:url" content="{url}"><script type="application/ld+json">{schema}</script><style>{style}</style><script async src="https://www.googletagmanager.com/gtag/js?id=G-G3P2VDPKQ6"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments)}}gtag('js',new Date());gtag('config','G-G3P2VDPKQ6');gtag('event','article_view',{analytics});</script></head><body><header class="mast"><div class="wrap"><a href="/" class="logo">SPOOL <em>&amp;</em> EMBER</a></div></header><main><article class="article"><a class="back" href="/">← Back to the magazine</a><div class="eyebrow">{esc(p['category'])} / Editorial</div><h1>{title}</h1><p class="lead">{excerpt}</p><div class="meta">Spool &amp; Ember · {esc(str(p['published_at'])[:10])}</div>{videohtml}<div class="article-body">{body}{sourcehtml}</div></article></main><footer class="footer"><div class="wrap">SPOOL &amp; EMBER</div></footer></body></html>"""
    dest=root/"articles"/slug
    dest.mkdir(parents=True,exist_ok=True)
    (dest/"index.html").write_text(page,encoding="utf-8")
(root/"sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join("<url><loc>"+esc(u)+"</loc></url>" for u in urls)+"</urlset>\n")
(root/".nojekyll").touch()
# Preserve dynamic navigation for freshly published stories until the next build.
print(f"Generated {len(posts)} article pages")

# Link generated pages from the homepage while retaining instant access to new stories.
slugs=json.dumps([p["slug"] for p in posts])
home=home.replace("function card(p)", "const staticSlugs=new Set("+slugs+");function storyHref(p){return staticSlugs.has(p.slug)?'/articles/'+p.slug+'/':'#story/'+p.slug}function card(p)")
home=home.replace("'#story/'+esc(p.slug)", "storyHref(p)") if False else home
home=home.replace('href="#story/\'+esc(p.slug)+\'"', 'href="\'+esc(storyHref(p))+\'"')
home=home.replace('href="#story/\'+esc(hero.slug)+\'"', 'href="\'+esc(storyHref(hero))+\'"')
(root/"index.html").write_text(home,encoding="utf-8")
