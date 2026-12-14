"""Build the site and collect dated premiere announcements for GitHub Pages."""
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html import unescape
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

PUBLIC = 'https://1o1dude.github.io/AnimeWoz/release-feed.json'
RSS = {'animecorner.me': ('Anime Corner', '/feed/'),
       'anitrendz.net': ('Anime Trending', '/news/feed/')}
SHIKI = ('shikimori.io', 'shikimori.one')
HOSTS = {*SHIKI, *RSS}


def fetch(url):
    request = Request(url, headers={'User-Agent': 'AnimeWoz/1.0 (+https://1o1dude.github.io/AnimeWoz/)'})
    with urlopen(request, timeout=12) as response:
        return response.read(4000000)


def russian(raw):
    for row in json.loads(raw):
        title = row.get('topic_title') or ''
        if row.get('type') != 'Topics::NewsTopic' or not re.search(
            r'премьер|анонс|получит аниме|трейлер|экранизац|дата выхода|перенос', title, re.I):
            continue
        if not (row.get('linked_type') == 'Anime' or 'аниме' in title.lower()):
            continue
        linked = row.get('linked') or {}
        name = linked.get('russian')
        if name and title.count('«') == 1 and len(name) < 70:
            title = re.sub('«[^»]+»', lambda m: '«'+name+'»', title)
        yield title, row['url'], datetime.fromisoformat(row['created_at']), 'Shikimori'


def international(raw, source):
    for item in ET.fromstring(raw).findall('./channel/item'):
        title = unescape(item.findtext('title') or '')
        if not re.search(r'premiere|release date|anime announced|season \d|anime adaptation|debut|anime reveals|anime trailer', title, re.I):
            continue
        try:
            published = parsedate_to_datetime(item.findtext('pubDate') or '')
        except (ValueError,TypeError):
            continue
        yield title, item.findtext('link'), published, source


def collect(now, read=fetch):
    def select(rows):
        result = {}
        for title, url, stamp, source in rows:
            host = urlsplit(url or '')
            if host.scheme != 'https' or host.netloc not in HOSTS or not stamp.tzinfo:
                continue
            if host.netloc in SHIKI and not host.path.startswith('/forum/news/'):
                continue
            if not timedelta(0) <= now-stamp <= timedelta(days=7):
                continue
            title = ' '.join(title.split())
            if 12 <= len(title) <= 108:
                result[url] = dict(title=title, url=url, source=source,
                                   publishedAt=stamp.astimezone(timezone.utc).isoformat())
        return sorted(result.values(), key=lambda i:i['publishedAt'], reverse=True)[:4]

    sources = [('https://'+host+'/api/topics?forum=news&limit=30', russian) for host in SHIKI]
    for host, (name, path) in RSS.items():
        sources.append(('https://'+host+path, lambda raw,n=name: international(raw,n)))
    for url, parser in sources:
        try:
            items = select(parser(read(url)))
            if items:
                return {'checkedAt':now.isoformat(), 'items':items}
        except (OSError,ValueError,KeyError,AttributeError,TypeError,ET.ParseError) as err:
            print('Feed unavailable:', url, type(err).__name__)
    for backup in (lambda:read(PUBLIC), lambda:Path(__file__).with_name('release-feed.json').read_bytes()):
        try:
            old = json.loads(backup())
            items = select((i['title'],i['url'],datetime.fromisoformat(i['publishedAt']),i['source']) for i in old['items'])
            if items:
                return dict(checkedAt=old['checkedAt'],items=items,cached=True)
        except (OSError,ValueError,KeyError,AttributeError,TypeError):
            continue
    return {'items':[]}


def main():
    output = Path(sys.argv[1])
    subprocess.run(['node',str(Path(__file__).with_name('seo.cjs')),str(output.parent)], check=True)
    data = collect(datetime.now(timezone.utc))
    if not data['items'] or data.get('cached'):
        print('::warning::No fresh headlines. Using recent cached news or catalog highlights.')
    output.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    print('Release headlines:',len(data['items']))


if __name__ == '__main__':
    main()
