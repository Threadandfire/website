"""One reviewed correction to an already-public non-sensitive article, with a snapshot guard."""
import hashlib
import json
import os
from pathlib import Path
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

FIELDS = "body,sources,published_at,headline,excerpt,category"
correction = json.loads(Path("content/editorial-correction-2026-12-18.json").read_text())
def digest(row):
    return hashlib.sha256(json.dumps(row,sort_keys=True,ensure_ascii=False,separators=(",",":")).encode()).hexdigest()

def main():
    project = urlsplit(os.environ["SUPABASE_URL"].strip())
    if project.scheme != "https" or project.hostname != "zukrfvefqtfuwsoygysx.supabase.co" or project.username or project.password:
        raise SystemExit("Unexpected project; correction not applied.")
    key = os.environ["SUPABASE_SECRET_KEY"].strip()
    if not key.startswith("sb_secret_"): raise SystemExit("Missing existing database secret.")
    base = "https://" + project.hostname + "/rest/v1/published_articles?"
    headers = {"apikey":key,"Accept":"application/json","Content-Type":"application/json","Prefer":"return=representation"}
    def request(params, payload=None):
        req = Request(base+urlencode(params),headers=headers,
                      data=None if payload is None else json.dumps(payload).encode(),
                      method="GET" if payload is None else "PATCH")
        with urlopen(req,timeout=30) as response: return json.load(response)
    params={"slug":"eq."+correction["slug"],"select":FIELDS}
    rows=request(params)
    if len(rows)!=1: raise SystemExit("Expected exactly one published row.")
    row=rows[0]
    if digest(row)==correction["replacement_sha256"]:
        print("Reviewed correction already present.");return
    if digest(row)!=correction["expected_sha256"]:
        raise SystemExit("Published article changed since review; refusing to overwrite.")
    updated=request({**params,"body":"eq."+row["body"],"published_at":"eq."+row["published_at"]},correction["replacement"])
    if len(updated)!=1 or digest(updated[0])!=correction["replacement_sha256"]:
        raise SystemExit("Correction not verified.")
    if digest(request(params)[0])!=correction["replacement_sha256"]:
        raise SystemExit("Correction readback did not match.")
    print("Verified reviewed correction; URL, headline, excerpt, category and publication date unchanged.")
if __name__=="__main__": main()
