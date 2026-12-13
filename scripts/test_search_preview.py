from html.parser import HTMLParser
from pathlib import Path
class Head(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta={}
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=="meta":
            self.meta[a.get("name",a.get("property"))]=a.get("content")
p=Head()
p.feed(Path("site/index.html").read_text())
assert p.meta["robots"]=="noindex,nofollow"
for k in ("description","og:title","og:description","twitter:title","twitter:description","twitter:card"):
    assert p.meta.get(k),k
assert "NBA games" in p.meta["description"]
assert 'X-Robots-Tag = "noindex, nofollow"' in Path("netlify.toml").read_text()
assert "Disallow: /" in Path("site/robots.txt").read_text()
print("PASS: search metadata and three preview indexing safeguards")
