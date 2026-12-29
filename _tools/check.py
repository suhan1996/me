"""Check the generated sitemap and its pages offline. Run from the repo root."""

import json
import re
from functools import lru_cache
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from xml.etree import ElementTree as ET

from bs4 import BeautifulSoup

NS = {
    "s": "http://www.sitemaps.org/schemas/sitemap/0.9",
    "image": "http://www.google.com/schemas/sitemap-image/1.1",
}


@lru_cache(None)
def names(directory):
    # GitHub Pages treats case as significant even when the local disk does not.
    return {entry.name for entry in directory.iterdir()}


def site_file(url):
    parts = urlsplit(url)
    if parts.scheme != "https" or parts.netloc != "nyu.sh":
        raise ValueError(f"Expected an HTTPS URL on nyu.sh: {url}")
    path = unquote(parts.path)
    target = Path(".")
    for name in (path + ("index.html" if path.endswith("/") else "")).split("/")[1:]:
        if not target.is_dir() or name not in names(target):
            raise ValueError(f"Missing file or incorrect case: {url}")
        target /= name
    if target.is_dir():
        raise ValueError(f"Directory URL needs a trailing slash: {url}")
    return target


def check_page(url, doc, titles):
    if len(doc.select("head title")) != 1 or not doc.title.get_text(strip=True):
        raise ValueError("Expected one nonempty title")
    title = " ".join(doc.title.get_text().split())
    if title in titles:
        raise ValueError(f"Same title as {titles[title]}: {title}")
    titles[title] = url
    descriptions = doc.select('meta[name="description" i]')
    if len(descriptions) != 1 or not descriptions[0].get("content", "").strip():
        raise ValueError("Expected one nonempty description")
    if [a.get("href") for a in doc.select('link[rel~="canonical" i]')] != [url]:
        raise ValueError("Canonical must match the sitemap URL")
    for tag in doc.select("meta[name]"):
        if tag["name"].lower() in ("robots", "googlebot", "bingbot"):
            if re.search(r"\b(noindex|none)\b", tag.get("content", ""), re.I):
                raise ValueError(f"Indexing disabled by {tag}")

    scripts = doc.select('script[type="application/ld+json" i]')
    if not scripts:
        raise ValueError("Missing JSON-LD")
    for script in scripts:
        data = json.loads(script.string or "")
        nodes = data.get("@graph", [data]) if isinstance(data, dict) else data
        if not isinstance(nodes, list) or not nodes or not all(isinstance(n, dict) and n for n in nodes):
            raise ValueError("Expected a nonempty JSON-LD graph")

    for tag in doc.select('a[href], img[src], video[src], audio[src], source[src], link[rel~="stylesheet" i][href]'):
        ref = tag.get("href", tag.get("src", "")).strip()
        if ref.startswith("#"):
            continue
        dest = urljoin(url, ref)
        parts = urlsplit(dest)
        if parts.scheme in ("http", "https") and parts.hostname == "nyu.sh":
            site_file(dest)


def main():
    root = ET.parse("sitemap.xml")
    urls = [item.findtext("s:loc", "", NS).strip() for item in root.findall("s:url", NS)]
    images = root.findall(".//image:loc", NS)
    if not urls or len(set(urls)) != len(urls):
        raise SystemExit("Empty sitemap or duplicate URLs")
    errors, titles = [], {}
    for url in urls:
        try:
            path = site_file(url)
            if path.suffix.lower() == ".html":
                check_page(url, BeautifulSoup(path.read_text(encoding="utf-8"), "html.parser"), titles)
        except (ValueError, OSError) as error:
            errors.append(f"{url} — {error}")
    for image in images:
        try:
            site_file((image.text or "").strip())
        except (ValueError, OSError) as error:
            errors.append(str(error))
    if errors:
        raise SystemExit("\n".join(errors))
    print(f"Verified {len(urls)} sitemap URLs, {len(titles)} HTML pages and {len(images)} image URLs.")


if __name__ == "__main__":
    main()
