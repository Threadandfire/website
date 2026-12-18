import json, pathlib, subprocess, tempfile, unittest
from html.parser import HTMLParser
from xml.etree import ElementTree as ET
from datetime import datetime, timedelta, timezone

class Document(HTMLParser):
    def __init__(self, path):
        super().__init__(); self.tags=[]; self.feed(path.read_text())
    def handle_starttag(self,tag,attrs): self.tags.append((tag,dict(attrs)))

class PublicMagazineTest(unittest.TestCase):
    def test_public_build(self):
        now=datetime.now(timezone.utc)
        titles=["Billie Eilish’s time capsule","TikTok’s latest haircut fixation","Cincinnati’s School District Built a Parking Lot","Caleb Hammer’s Financial Audit","Why musical roads keep going viral","When a Rugby Clip Turns Into a Safety Tech Moment","H Is for… Callahan’s Alphabet Mugs","Christmas Sourdough Clip","The Vegas Rental","A TikTok Status Reversal"]
        categories=["Celebrity & Entertainment","Fashion & Beauty","Society","Money & Business","Technology","Sports","Arts & Creativity","Food & Drink","Lifestyle","Internet Culture"]
        posts=[dict(slug=f"fixture-{i}",headline=t,excerpt="Context for a reader.",body="An original article with a [source](https://example.org).\n\nA second paragraph.",category="Culture",sources=[{"url":"https://www.tiktok.com/@test/video/1234567890123456789","title":"Original TikTok"},{"url":"https://example.org/research?utm_source=x","title":"Source"},{"url":"https://example.org/research","title":"Research"},{"url":"https://support.tiktok.com/en/search?searchTerm=irrelevant","title":"Not evidence"}],published_at=(now-timedelta(days=i*9)).isoformat()) for i,t in enumerate(titles)]
        with tempfile.TemporaryDirectory() as td:
            fixture=pathlib.Path(td)/"fixture.json"; fixture.write_text(json.dumps(posts))
            subprocess.run(["python3","scripts/build_seo.py","--fixture",str(fixture)],check=True)
        root=pathlib.Path("_site")
        for path in ["about","contact","privacy","terms","editorial-policy","archive"]:
            self.assertTrue((root/path/"index.html").is_file())
        home=Document(root/"index.html")
        self.assertFalse(any(t=="iframe" for t,a in home.tags))
        self.assertTrue(any(t=="a" and a.get("href")=="/archive/" for t,a in home.tags))
        for i,category in enumerate(categories):
            p=root/"articles"/f"fixture-{i}"/"index.html"
            doc=Document(p)
            self.assertTrue(any(t=="meta" and a.get("name")=="se-article-category" and a.get("content")==category for t,a in doc.tags),category)
            self.assertTrue(any(t=="a" and a.get("href")=="/privacy/" for t,a in doc.tags))
            self.assertTrue(any(t=="button" and a.get("data-tiktok-video")=="1234567890123456789" for t,a in doc.tags))
            self.assertFalse(any(t=="iframe" or (t=="script" and "googletagmanager.com" in a.get("src","")) for t,a in doc.tags))
            self.assertEqual(sum(t=="a" and a.get("href")=="https://example.org/research" for t,a in doc.tags),1)
            self.assertFalse(any(t=="a" and "/en/search?" in a.get("href","") for t,a in doc.tags))
        self.assertEqual(len(ET.parse(root/"sitemap.xml").getroot()),17)
        privacy=(root/"privacy/index.html").read_text()
        self.assertIn("spoolandember@gmail.com",privacy)
        self.assertIn("Google Analytics",privacy)
        self.assertIn("spoolandember@gmail.com",(root/"contact/index.html").read_text())
        archive=Document(root/"archive/index.html")
        self.assertEqual(sum(t=="a" and a.get("href","").startswith("/articles/") for t,a in archive.tags),10)
        # Public analytics initialization is consent gated, not loaded unconditionally.
        self.assertIn("if (choice === 'allow') start();",(root/"assets/public-site.js").read_text())

if __name__=="__main__": unittest.main()
