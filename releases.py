import json
import re
import subprocess
import sys
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urlunsplit
from urllib.request import Request, urlopen

CRUNCHYROLL = "https://www.crunchyroll.com/news/latest"
CRUNCHYROLL_HEADLINE = re.compile(
    r"(?:premier|release date|season\s+\d+|anime film|broadcast|streaming|release window|announced|lineup)",
    re.I,
)
ANIME_NEWS_PATH = re.compile(r"/news/(?:latest|announcements|seasonal-lineup)/\d{4}/\d{1,2}/\d{1,2}/")
SCRAPE_LIMIT = 4


class Document(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.meta = {}
        self.href = None
        self.label = []

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "a":
            self.href = values.get("href")
            self.label = []
        if tag == "meta":
            key = values.get("property") or values.get("name")
            if key and values.get("content"):
                self.meta[key] = values["content"]

    def handle_endtag(self, tag):
        if tag == "a" and self.href:
            self.links.append((self.href, " ".join(" ".join(self.label).split())))
            self.href = None

    def handle_data(self, data):
        if self.href:
            self.label.append(data)


def fetch(url):
    request = Request(url, headers={"User-Agent": "AnimeWoz/1.0 (public release headline index)"})
    with urlopen(request, timeout=8) as response:
        payload = response.read(4_000_000).decode("utf-8", errors="replace")
    document = Document()
    document.feed(payload)
    return document


def safe_crunchyroll_url(raw):
    parts = urlsplit(urljoin(CRUNCHYROLL, raw))
    if parts.scheme != "https" or parts.netloc != "www.crunchyroll.com":
        return None
    if not ANIME_NEWS_PATH.fullmatch(parts.path.rsplit("/", 1)[0] + "/"):
        return None
    return urlunsplit(("https", parts.netloc, parts.path, "", ""))


def headline_links(document):
    entries = {}
    for href, label in document.links:
        url = safe_crunchyroll_url(href)
        if not url or not CRUNCHYROLL_HEADLINE.search(url.rsplit("/", 1)[-1].replace("-", " ")):
            continue
        if url not in entries or len(entries[url]) < len(label):
            entries[url] = label
    return entries


def image_url(raw):
    parts = urlsplit(raw or "")
    allowed = {"www.crunchyroll.com", "a.storyblok.com", "img1.ak.crunchyroll.com", "static.crunchyroll.com"}
    return raw if parts.scheme == "https" and parts.netloc in allowed else None


def collect():
    entries = headline_links(fetch(CRUNCHYROLL))
    items = []
    for url, label in entries.items():
        try:
            article = fetch(url)
            headline = article.meta.get("og:title", label).removesuffix(" - Crunchyroll News")
            if not 12 <= len(headline) <= 165 or not CRUNCHYROLL_HEADLINE.search(headline):
                continue
            items.append({
                "title": headline,
                "source": "Crunchyroll News",
                "url": url,
                "art": image_url(article.meta.get("og:image")),
            })
        except (OSError, ValueError) as error:
            print(f"Skipped article: {error}", file=sys.stderr)
        if len(items) >= SCRAPE_LIMIT:
            break
    return items


def main():
    output = Path(sys.argv[1])
    subprocess.run(["node", str(Path(__file__).with_name("seo.cjs")), str(output.parent)], check=True)
    try:
        items = collect()
    except (OSError, ValueError) as error:
        print(f"::warning::Official feed unavailable: {error}")
        return
    if not items:
        print("::warning::No current release headlines. Keeping the bundled premiere selection.")
        return
    updated = {"checkedAt": datetime.now(timezone.utc).isoformat(), "items": items}
    output.write_text(json.dumps(updated, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Collected {len(items)} official release headlines.")


if __name__ == "__main__":
    main()
