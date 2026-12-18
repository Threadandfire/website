"""Build the public magazine, evergreen archive, policies and crawlable article pages."""
import argparse
import html
import hashlib
import json
import pathlib
import re
import shutil
import urllib.parse
import urllib.request
from datetime import datetime, timezone

BASE = "https://spoolandember.com"
DB = "https://zukrfvefqtfuwsoygysx.supabase.co"
KEY = "sb_publishable_le9NDP8ZVLCJF42DAWwK0g_wr62CrfB"
ROOT = pathlib.Path("_site")
RULES = json.loads(pathlib.Path("content/categories.json").read_text())
POLICIES = json.loads(pathlib.Path("content/policies.json").read_text())
esc = lambda x: html.escape(str(x or ""), quote=True)
def asset_url(name):
    digest = hashlib.sha256((pathlib.Path("assets")/name).read_bytes()).hexdigest()[:12]
    return f"/assets/{name}?v={digest}"
def safe_json(x):
    return json.dumps(x, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c").replace(">", "\\u003e").replace("&", "\\u0026")

HEADER = '<a class="skip-link" href="#app">Skip to content</a><header class="mast"><div class="wrap"><a href="/" class="logo">SPOOL <em>&amp;</em> EMBER</a><span class="strap">Internet culture, under the microscope.</span></div></header>'
FOOTER = """<footer class="footer"><div class="wrap"><span>SPOOL &amp; EMBER © 2026<br>Independent internet culture magazine</span><nav class="footer-links" aria-label="Publication information"><a href="/about/">About</a><a href="/contact/">Contact</a><a href="/privacy/">Privacy Policy</a><a href="/terms/">Terms of Use</a><a href="/editorial-policy/">Editorial &amp; Corrections</a><a href="/archive/">Archive</a><button type="button" data-cookie-settings>Cookie settings</button></nav></div></footer>
<aside id="consent-banner" class="consent" aria-label="Cookie settings" hidden><strong>Your privacy choices</strong><p>We use optional analytics to understand what readers enjoy. You can allow analytics or decline it and continue reading. See our <a href="/privacy/">Privacy Policy</a>.</p><div class="consent-actions"><button class="action" type="button" data-analytics-choice="deny">Decline analytics</button><button class="action primary" type="button" data-analytics-choice="allow">Allow analytics</button></div></aside>"""

def safe_url(value):
    if not isinstance(value, str): return ""
    try:
        u = urllib.parse.urlsplit(value)
        # A TikTok help-center search results URL is not a source document.
        if u.hostname == "support.tiktok.com" and re.fullmatch(r"/[a-zA-Z-]+/search/?", u.path):
            return ""
        return value if u.scheme == "https" and u.hostname and not u.username and not u.password else ""
    except ValueError:
        return ""

def source_key(url):
    u = urllib.parse.urlsplit(url)
    query = urllib.parse.urlencode([(k,v) for k,v in urllib.parse.parse_qsl(u.query,keep_blank_values=True) if not k.lower().startswith("utm_") and k not in ("fbclid","gclid")])
    return urllib.parse.urlunsplit((u.scheme,u.netloc.lower(),u.path.rstrip("/"),query,""))

def unique_sources(items):
    unique = {}
    for s in items or []:
        if not isinstance(s,dict): continue
        url = safe_url(s.get("url"))
        if not url: continue
        host = urllib.parse.urlsplit(url).hostname
        title = s.get("title") or host
        if title.strip().lower() == "source": title = host
        key = source_key(url)
        if key not in unique or unique[key]["title"] == host:
            unique[key] = {"url":url,"title":title}
    return list(unique.values())

def inline_links(text):
    parts=[]; offset=0
    text=re.sub(r"\]\s*\(\s*(https://)",r"](\1",text)
    for m in re.finditer(r"\[([^\]\n]+)\]\s*\((https://[^\s)]+)\)",text):
        parts.append(esc(text[offset:m.start()]))
        url=safe_url(m.group(2))
        parts.append(f'<a href="{esc(url)}" target="_blank" rel="noopener noreferrer">{esc(m.group(1))}</a>' if url else esc(m.group(0)))
        offset=m.end()
    parts.append(esc(text[offset:]))
    return "".join(parts)

def display_category(p):
    title = str(p.get("headline") or "")
    for rule in RULES["rules"]:
        if re.search(rule["pattern"],title,re.I): return rule["category"]
    c = p.get("category")
    if c == "Food": return "Food & Drink"
    if c == "Culture": return "Internet Culture"
    return c if c in RULES["categories"] else "Internet Culture"

def fmt_date(value):
    try: return datetime.fromisoformat(value.replace("Z","+00:00")).strftime("%B %d, %Y").replace(" 0"," ")
    except (AttributeError, ValueError): return str(value)[:10]

def fetch_posts():
    posts=[]
    for offset in range(0,100000,100):
        q=urllib.parse.urlencode(dict(select="slug,headline,excerpt,body,category,sources,published_at",order="published_at.desc,slug.asc",limit=100,offset=offset))
        req=urllib.request.Request(DB+"/rest/v1/published_articles?"+q,headers={"apikey":KEY,"Accept":"application/json"})
        with urllib.request.urlopen(req,timeout=30) as response: batch=json.load(response)
        if not isinstance(batch,list): raise ValueError("Invalid public feed")
        posts.extend(batch)
        if len(batch)<100: return posts
    raise ValueError("Pagination limit reached")

def page_head(title, description, url, extra="", article=False):
    typ="article" if article else "website"
    return f'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#0b0b0d"><title>{esc(title)} | Spool &amp; Ember</title><meta name="description" content="{esc(description)}"><link rel="canonical" href="{esc(url)}"><meta property="og:type" content="{typ}"><meta property="og:site_name" content="Spool &amp; Ember"><meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(description)}"><meta property="og:url" content="{esc(url)}"><link rel="stylesheet" href="{asset_url("site.css")}">{extra}<script defer src="{asset_url("public-site.js")}"></script></head><body>'

def write_page(rel, page):
    dest=ROOT/rel/"index.html"
    dest.parent.mkdir(parents=True,exist_ok=True)
    dest.write_text(page,encoding="utf-8")

def video_box(sources):
    for s in sources:
        u = urllib.parse.urlsplit(s["url"])
        m = re.search(r"/video/(\d{10,25})(?:/|$)",u.path)
        if u.hostname in ("www.tiktok.com","tiktok.com","m.tiktok.com") and m:
            return f'<section class="video-box"><h2>Original video</h2><p>Load this TikTok player to view the source video. TikTok may collect information when it loads.</p><button type="button" class="action" data-tiktok-video="{m.group(1)}">Load TikTok video</button><a href="{esc(s["url"])}" target="_blank" rel="noopener noreferrer">Watch on TikTok ↗</a></section>'
    return ""

def article_card(p):
    return f'<article class="story"><a href="/articles/{esc(p["slug"])}/"><div class="eyebrow">{esc(p["category"])} · Editorial</div><h3>{esc(p["headline"])}</h3><p>{esc(p["excerpt"])}</p><div class="meta">{esc(fmt_date(p["published_at"]))} · Read story →</div></a></article>'

def build(posts):
    # Do not silently publish an empty or malformed feed on a production failure.
    if not posts: raise ValueError("No published articles returned")
    posts=[{**p,"category":display_category(p),"sources":unique_sources(p.get("sources"))} for p in posts]
    slugs=[p["slug"] for p in posts]
    if len(slugs)!=len(set(slugs)) or not all(re.fullmatch(r"[a-z0-9-]+",s) for s in slugs): raise ValueError("Invalid or duplicate article slug")
    posts.sort(key=lambda p:(p["published_at"],p["slug"]),reverse=True)
    if ROOT.exists(): shutil.rmtree(ROOT)
    ROOT.mkdir()
    for name in ["robots.txt","CNAME","admin","assets"]:
        p=pathlib.Path(name)
        if p.is_dir(): shutil.copytree(p,ROOT/name)
        elif p.exists(): shutil.copy2(p,ROOT/name)
    urls=[BASE+"/"]
    for policy in POLICIES:
        url=BASE+"/"+policy["slug"]+"/"
        urls.append(url)
        write_page(policy["slug"],page_head(policy["title"],policy["description"],url)+HEADER+f'<main id="app"><article class="article policy"><a class="back" href="/">← Back to the magazine</a><h1>{esc(policy["title"])}</h1><div class="article-body">{policy["body"]}</div></article></main>'+FOOTER+"</body></html>")
    for p in posts:
        slug=p["slug"]; url=BASE+"/articles/"+slug+"/"; urls.append(url)
        title=p["headline"]; excerpt=p["excerpt"]
        body="".join("<p>"+inline_links(t).replace("\n","<br>")+"</p>" for t in re.split(r"\n\s*\n",p["body"] or "") if t.strip())
        sources=p["sources"]
        sourcehtml='<h2>Sources</h2><ul class="source-list">'+''.join(f'<li><a href="{esc(s["url"])}" target="_blank" rel="noopener noreferrer">{esc(s["title"])} ↗</a></li>' for s in sources)+'</ul>' if sources else ""
        schema=safe_json({"@context":"https://schema.org","@type":"Article","headline":title,"description":excerpt,"datePublished":p["published_at"],"mainEntityOfPage":url,"author":{"@type":"Organization","name":"Spool & Ember","url":BASE+"/about/"},"publisher":{"@type":"Organization","name":"Spool & Ember","url":BASE}})
        extra=f'<script type="application/ld+json">{schema}</script><meta name="se-article-slug" content="{esc(slug)}"><meta name="se-article-category" content="{esc(p["category"])}">'
        related=[q for q in posts if q["category"]==p["category"] and q["slug"]!=slug][:3]
        relatedhtml='<section class="related"><h2>More to explore</h2><ul>'+''.join(f'<li><a href="/articles/{esc(q["slug"])}/">{esc(q["headline"])}</a></li>' for q in related)+'</ul></section>' if related else ""
        page=page_head(title,excerpt,url,extra,article=True)+HEADER+f'<main id="app"><article class="article"><a class="back" href="/">← Back to the magazine</a><div class="eyebrow" style="margin-top:28px">{esc(p["category"])} / Editorial</div><h1>{esc(title)}</h1><p class="lead">{esc(excerpt)}</p><div class="meta">Spool &amp; Ember · {esc(fmt_date(p["published_at"]))}</div><div class="article-body">{body}{video_box(sources)}{sourcehtml}{relatedhtml}</div></article></main>'+FOOTER+"</body></html>"
        write_page("articles/"+slug,page)
    # Initial HTML stays readable for crawlers and readers even without JS or a live feed.
    hero=posts[0]
    categories=set(p["category"] for p in posts)
    categoryhtml="".join(f'<button data-filter="{esc(c)}" aria-pressed="false"{"" if c in categories else " hidden"}>{esc(c)}</button>' for c in RULES["categories"])
    intro='<section class="intro"><div class="eyebrow">Spool &amp; Ember / Digital Edition</div><h1>The internet, examined.</h1><p>Behind every viral moment, there’s a bigger conversation. We follow the stories behind the scroll.</p></section>'
    herohtml=f'<div class="hero"><a class="hero-copy" href="/articles/{esc(hero["slug"])}/"><div class="eyebrow">The lead story · {esc(hero["category"])}</div><h2>{esc(hero["headline"])}</h2><p class="summary">{esc(hero["excerpt"])}</p><div class="meta">{esc(fmt_date(hero["published_at"]))}</div><span class="cta">Explore the story →</span></a></div>'
    body='<div class="wrap">'+intro+herohtml+'<div class="section-head"><h2>Worth a closer look</h2></div><section class="stories">'+''.join(article_card(p) for p in posts[1:24])+'</section><nav class="edition-navigation" aria-label="More stories"><a class="archive-link" href="/archive/">Browse earlier editions <span aria-hidden="true">→</span></a></nav></div>'
    metadata=[{k:p[k] for k in ("slug","headline","excerpt","category","published_at")} for p in posts]
    template=pathlib.Path("index.html").read_text()
    for token,value in {"<!--HEADER-->":HEADER,"<!--FOOTER-->":FOOTER,"<!--CATEGORIES-->":categoryhtml,"<!--HOME-->":body,"<!--MAGAZINE_DATA-->":safe_json({"posts":metadata,"rules":RULES})}.items():
        if template.count(token)!=1: raise ValueError("Missing or duplicate template marker: "+token)
        template=template.replace(token,value)
    for name in ("site.css","public-site.js","magazine.js"):
        template=template.replace(f'"/assets/{name}"',f'"{asset_url(name)}"')
    (ROOT/"index.html").write_text(template,encoding="utf-8")
    archiveurl=BASE+"/archive/"; urls.append(archiveurl)
    archivehtml='<div class="wrap"><section class="intro"><div class="eyebrow">Spool &amp; Ember / Digital Edition</div><h1>The archive.</h1><p>Browse every published edition.</p></section>'
    months={}
    for p in posts: months.setdefault(p["published_at"][:7],[]).append(p)
    for month,items in months.items():
        label=datetime.strptime(month,"%Y-%m").strftime("%B %Y")
        archivehtml+=f'<div class="section-head"><h2>{esc(label)}</h2><span>{len(items)} stories</span></div><section class="stories">'+''.join(article_card(p) for p in items)+"</section>"
    archivehtml+='</div>'
    write_page("archive",page_head("Archive","All published Spool & Ember stories, organized by month.",archiveurl)+HEADER+'<main id="app">'+archivehtml+'</main>'+FOOTER+"</body></html>")
    (ROOT/"sitemap.xml").write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+''.join("<url><loc>"+esc(u)+"</loc></url>" for u in urls)+"</urlset>\n",encoding="utf-8")
    (ROOT/".nojekyll").touch()
    # Read-only editorial diagnostic; no story is changed automatically.
    short=[p for p in posts if len(re.findall(r"\b\w+\b", re.sub(r"https://[^\s)]+","",p.get("body") or "")))<350]
    print(f"Generated {len(posts)} article pages, {len(POLICIES)} policy pages and an archive")
    print("Categories: "+json.dumps({c:sum(p["category"]==c for p in posts) for c in RULES["categories"]}))
    print(f"Editorial review: {len(short)} stories under the 350-word target; {sum(not p['sources'] for p in posts)} stories without outbound sources.")
    for p in short: print("Review short story:",p["slug"],p["headline"][:100])

if __name__=="__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--fixture",type=pathlib.Path,help="Local testing only: read published-article JSON instead of requesting the live feed.")
    args=parser.parse_args()
    build(json.loads(args.fixture.read_text()) if args.fixture else fetch_posts())
