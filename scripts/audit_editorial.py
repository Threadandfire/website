"""Read-only review queue for published articles. No writes to Supabase or AI requests."""
import argparse
import collections
import json
import re
from pathlib import Path
from urllib.parse import urlsplit
from editorial_quality import word_count, independent_candidate, CHECKS
from build_seo import fetch_posts, safe_url, source_key

def audit(posts):
    body_counts = collections.Counter(str(p.get("body") or "").strip() for p in posts)
    rows = []
    for p in posts:
        body = str(p.get("body") or "")
        sources = {source_key(u):u for s in p.get("sources",[]) if isinstance(s,dict) and (u:=safe_url(s.get("url")))}
        raw_urls = [s.get("url","") for s in p.get("sources",[]) if isinstance(s,dict)]
        inline = [u for u in re.findall(r"\]\((https://[^\s)]+)\)",body) if safe_url(u)]
        urls = list(sources.values()) + inline
        count = word_count(body)
        issues = []
        if count < 350: issues.append("below editorial word target")
        if not urls: issues.append("no outbound source")
        if not any(independent_candidate(url) for url in urls): issues.append("no non-social source candidate")
        if any(re.search(r"/search/?$",urlsplit(url).path) for url in raw_urls + inline if isinstance(url,str)): issues.append("search-result URL; verify relevance")
        if CHECKS.search(body): issues.append("possible leaked editorial notes")
        if body_counts[body.strip()] > 1: issues.append("duplicate body")
        if re.search(r"\b(?:politic|election|race|racism|health|medical|violence|abuse|minor|crime|congress|senator|parole|attack|cannabis|court|memorial)\w*\b",str(p.get("headline") or ""),re.I):
            issues.append("sensitive subject review")
        rows.append(dict(slug=p["slug"],headline=p["headline"],words=count,source_count=len(sources),issues=issues))
    return rows

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--fixture",type=Path)
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    rows=audit(json.loads(args.fixture.read_text()) if args.fixture else fetch_posts())
    print(f"Editorial screening: {len(rows)} published stories (not a fact or rights check)")
    counts=collections.Counter(issue for r in rows for issue in r["issues"])
    for issue,count in sorted(counts.items()): print(f"{count}: {issue}")
    for r in sorted(rows,key=lambda x:x["words"]):
        if r["issues"]: print(f"{r['slug']} | {r['words']} words | {', '.join(r['issues'])} | {r['headline']}")
    if args.output: args.output.write_text(json.dumps(rows,ensure_ascii=False,indent=2))
if __name__=="__main__": main()
