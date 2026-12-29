"""Build static work pages and search metadata. Run from the repository root."""
import json
import re
import xml.etree.ElementTree as ET
from html import escape as esc
from pathlib import Path
from urllib.parse import urljoin

from bs4 import BeautifulSoup
from blog import posts
from poems import english_archive, poems

SITE = "https://nyu.sh"
CODE = "/portfolio/CreativeCoding/"
POETRY = "/portfolio/Poems/"
BLOG = "/politicsofcode/"
PHOTO = "/portfolio/photo/"
INDEX = "/work/"
PERSON = {"@type": "Person", "@id": SITE + "/#person", "name": "Su Han",
          "alternateName": ["Han Su", "苏汉"], "url": SITE + "/"}
NYU = "https://shanghai.nyu.edu/stories/alumni-voices-su-han-18"
MIT = "https://cmsw.mit.edu/profile/han-su/"
LABELS = {CODE: "Creative Coding", BLOG: "Politics of Code", POETRY: "苏汉的诗",
          POETRY + "english.html": "English poems", INDEX: "Work index"}
PAGES = {}


def file_for(path):
    return Path(path.lstrip("/") + ("index.html" if path.endswith("/") else ""))


def read(path):
    return BeautifulSoup(file_for(path).read_text(), "html.parser")


def descriptions(section):
    return json.loads(Path(f"_tools/{section}_descriptions.json").read_text())


def write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists() or path.read_text() != text:
        path.write_text(text)


def head(path, title, description, *, lang="en", kind="CollectionPage", images=(),
         section=None, work=None, alternate=None):
    """Create the page metadata and register its canonical URL for the sitemap."""
    if path in PAGES:
        raise ValueError("Duplicate path " + path)
    url = SITE + path
    images = list(dict.fromkeys(urljoin(url, src) for src in images))
    PAGES[path] = images
    page = {"@type": kind, "@id": url + "#page", "url": url, "name": title,
            "description": description, "inLanguage": lang,
            "isPartOf": {"@id": SITE + "/#website"}, "author": PERSON}
    graph = [page]
    if path == "/":
        profile = dict(PERSON, sameAs=[a["href"] for a in read(path).select("a[rel~=me]")] + [NYU, MIT],
                       alumniOf=[{"@type": "CollegeOrUniversity", "name": name}
                                 for name in ("NYU Shanghai", "Massachusetts Institute of Technology")])
        page["mainEntity"] = {"@id": profile["@id"]}
        graph.extend([profile, {"@type": "WebSite", "@id": SITE + "/#website", "url": url,
                                "name": "Su Han", "alternateName": ["苏汉", "Han Su", "nyu.sh"],
                                "publisher": {"@id": profile["@id"]}}])
    if images:
        page["image"] = images
    if work:
        page["mainEntity"] = {"@id": url + "#work", "author": PERSON, "url": url,
                              "mainEntityOfPage": {"@id": page["@id"]}, "inLanguage": lang,
                              "description": description, **work}
        if images:
            page["mainEntity"]["image"] = images
        trail = [("Su Han", "/"), (LABELS[section], section), (work["name"], path)]
        page["breadcrumb"] = {"@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": i, "name": name, "item": SITE + item}
            for i, (name, item) in enumerate(trail, 1)]}
    ogtype = "article" if work else "profile" if path == "/" else "website"
    tags = [
        f'<title>{esc(title)}</title>',
        f'<meta name="description" content="{esc(description)}">',
        f'<link rel="canonical" href="{url}">',
        '<meta name="robots" content="max-image-preview:large">',
        '<meta property="og:site_name" content="Su Han · 苏汉">',
        f'<meta property="og:type" content="{ogtype}">',
        f'<meta property="og:url" content="{url}">',
        f'<meta property="og:title" content="{esc(title if path != "/" else "Su Han · 苏汉 | Portfolio")}">',
        f'<meta property="og:description" content="{esc(description)}">',
    ]
    if alternate:
        zh, en = (alternate, path) if lang == "en" else (path, alternate)
        tags.extend([f'<link rel="alternate" hreflang="zh" href="{SITE}{zh}">',
                     f'<link rel="alternate" hreflang="en" href="{SITE}{en}">'])
    preview = next((img for img in images if not img.lower().endswith(".svg")), None)
    if preview:
        tags += [f'<meta property="og:image" content="{esc(preview)}">',
                 '<meta name="twitter:card" content="summary_large_image">']
    else:
        tags.append('<meta name="twitter:card" content="summary">')
    schema = json.dumps({"@context": "https://schema.org", "@graph": graph},
                        ensure_ascii=False, separators=(",", ":")).replace("<", r"\u003c")
    tags.append(f'<script type="application/ld+json">{schema}</script>')
    parent = section or {
        "/": "", "/portfolio/": "/", INDEX: "/", "/portfolio/AugmentedRealityMenu/": CODE,
    }.get(path, "/portfolio/")
    tags.extend(['<link rel="stylesheet" href="/main/navigation.css">',
                 f'<script defer src="/main/navigation.js" data-up="{parent}"></script>'])
    if section and section.startswith(POETRY):
        tags.append('<script defer src="/portfolio/Poems/js/translation.js"></script>')
    return "\n    ".join(tags)


def collection(path, title, description, *, source=None, **kwargs):
    # Keep hand-written markup and interactive scripts intact.
    if source is None:
        source = file_for(path).read_text()
    meta = head(path, title, description, **kwargs)
    if '<!-- search:start -->' not in source:
        source = re.sub(r'^[ \t]*<(?:meta name="(?:keywords|description)"|link rel="canonical")[^>]*>\n', '', source, flags=re.M)
    source, count = re.subn(r'<!-- search:start -->.*?<!-- search:end -->|<title>.*?</title>',
                            lambda _: f'<!-- search:start -->\n    {meta}\n    <!-- search:end -->',
                            source, count=1, flags=re.S)
    if count != 1:
        raise ValueError("Missing title on " + path)
    write(file_for(path), source)


def projects():
    summaries = descriptions("project")
    for link in read(CODE).select("#og-grid a[data-title]"):
        title = link["data-title"]
        data = summaries[title]
        if link["href"] != data["slug"] + "/":
            raise ValueError("Check project slug for " + title)
        image = urljoin(CODE, link["data-largesrc"])
        date = link["data-year"] + " " + link["data-season"]
        text = esc(link["data-description"].strip())
        website = link.get("data-website")
        action = ""
        if website:
            label = ("Watch video" if "youtube.com/" in website else
                     "View source" if "github.com/" in website else "Visit website")
            action = f'<p><a class="visit" href="{esc(website)}">{label} ↗</a></p>'
        body = f"""<article class="project">
    <p class="date">{esc(date)}</p>
    <h1>{esc(title)}</h1>
    <img src="{esc(image)}" alt="{esc(title)}">
    <p>{text}</p>
    {action}
</article>"""
        yield {**data, "title": title, "date": date, "body": body}


def poem_body(item):
    content = BeautifulSoup(item["body"], "html.parser")
    for media in content.select("audio, video"):
        media["preload"] = "metadata"
    headings = content.find_all("h2")
    target, label = ("zh", "中文原文") if item["lang"] == "en" else ("en", "English")
    for i, heading in enumerate(headings, 1):
        fragment = ""
        if len(headings) > 1:
            heading["id"] = f"poem-{i}"
            fragment = "#" + heading["id"]
        switch = content.new_tag("a", href=item["alternate"] + fragment, hreflang=target, lang=target)
        switch["class"] = ["translation"]
        switch.string = label
        heading.find_next_sibling(class_="meta--full").append(switch)
    if len(headings) == 1 and headings[0].get_text(strip=True) == item["title"]:
        headings[0].name = "h1"
    else:
        heading = content.new_tag("h1")
        heading.string = item["title"]
        content.insert(0, heading)
    return f'<article class="poem">{content}</article>'


def layout(path, section, body, meta, lang="en", next_item=None):
    chinese = lang.startswith("zh")
    byline = "苏汉" if chinese else "Su Han" if section.startswith(POETRY) else "Su Han · 苏汉"
    index_label = "作品目录" if chinese else "Work index"
    navigation = f'<a href="{INDEX}">{index_label}</a>'
    if section == INDEX:
        navigation = '<a href="/portfolio/">Portfolio</a>'
    onward = ""
    if next_item:
        onward = f'<a href="{next_item["path"]}">{esc(next_item["title"])} →</a>'
    html = f"""<!doctype html>
<!-- Generated by _tools/build.py. Edit the collection source. -->
<html lang="{lang}">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    {meta}
    <link rel="icon" type="image/svg+xml" href="/main/sh.svg">
    <link rel="stylesheet" href="/politicsofcode/style.css">
    <link rel="stylesheet" href="/main/work.css?v=reader">
</head>
<body>
    <header class="work-header">
        <a href="/"><img src="/main/sh.svg" width="32" height="32" alt="">{byline}</a>
        <a href="{section}">{LABELS[section]}</a>
        {navigation}
    </header>
    <main>
        {body}
        <nav class="continuation" aria-label="{'继续阅读' if chinese else 'Explore more'}">
            <a href="{section}">← {LABELS[section]}</a>
            {onward}
        </nav>
    </main>
</body>
</html>"""
    write(file_for(path), "\n".join(line.rstrip() for line in html.splitlines()) + "\n")


def details(section, items):
    for item in items:
        item["path"] = urljoin(section, item["slug"] + "/")
    for i, item in enumerate(items):
        name, path, lang = item["title"], item["path"], item.get("lang", "en")
        work = {"@type": "CreativeWork", "name": name}
        body = item["body"]
        title = f"{name} | {LABELS[section]} · Su Han"
        if section == BLOG:
            work.update({"@type": "BlogPosting", "headline": name,
                         "datePublished": item["date"], "articleSection": item["category"]})
        elif section == CODE:
            work["genre"] = "Creative coding"
        else:
            body = poem_body(item)
            title = f"{name} | 苏汉的诗" if lang != "en" else f"{name} | Poems by Su Han"
            work["genre"] = "Poetry"
            if lang == "en":
                work["translationOfWork"] = {"@id": SITE + item["alternate"] + "#work"}
            media = BeautifulSoup(body, "html.parser").find(["audio", "video"])
            if media:
                work[media.name] = {"@type": media.name.capitalize() + "Object", "name": name,
                                    "contentUrl": urljoin(SITE + path, media["src"])}
        images = [img["src"] for img in BeautifulSoup(body, "html.parser").select("img[src]")]
        meta = head(path, title, item["description"], lang=lang, kind="WebPage",
                    section=section, work=work, images=images, alternate=item.get("alternate"))
        layout(path, section, body, meta, lang, items[(i + 1) % len(items)] if len(items) > 1 else None)


def work_index(groups, galleries):
    intro = f"""<div class="catalog">
    <h1>Su Han <span lang="zh-Hans">苏汉</span></h1>
    <p>I studied at <a href="{NYU}">NYU Shanghai</a> and <a href="{MIT}">MIT</a>, where you’ll also find me as Han Su.
    Here are my experiments with code, essays, poems and photographs.</p>
    <p class="links"><a href="https://privoce.com/">Privoce</a> <a href="https://voce.chat/">VoceChat</a> <a href="https://gridpilotai.co/">GridPilot</a></p>"""
    sections = []
    for section, items in groups:
        links = [f'<li><a href="{item["path"]}" lang="{item.get("lang", "en")}">{esc(item["title"])}</a>'
                 f'<span>{esc(item["date"])}</span></li>' for item in items]
        sections.append(f'<h2><a href="{section}">{LABELS[section]}</a></h2>\n<ul>\n' +
                        "\n".join(links) + "\n</ul>")
    photos = "\n".join(f'<li><a href="{path}">{esc(label)}</a></li>' for path, label in galleries)
    sections.append(f'<h2><a href="{PHOTO}">Photography</a></h2>\n<ul>{photos}</ul>')
    meta = head(INDEX, "Work Index | Su Han 苏汉",
                "Explore Su Han’s creative coding projects, Politics of Code essays, Chinese and English poems, songs and street photography in one index.")
    layout(INDEX, INDEX, intro + "\n".join(sections) + "</div>", meta)


def sitemap():
    root = ET.Element("urlset", xmlns="http://www.sitemaps.org/schemas/sitemap/0.9",
                      **{"xmlns:image": "http://www.google.com/schemas/sitemap-image/1.1"})
    for path, images in PAGES.items():
        node = ET.SubElement(root, "url")
        ET.SubElement(node, "loc").text = SITE + path
        for image in images:
            ET.SubElement(ET.SubElement(node, "image:image"), "image:loc").text = image
    ET.indent(root)
    write(Path("sitemap.xml"), ET.tostring(root, encoding="unicode", xml_declaration=True) + "\n")


def build():
    collection("/", "Portfolio | 苏汉",
               "Su Han (苏汉), also known as Han Su, studied at NYU Shanghai and MIT. Explore creative coding, photography, poetry and the Politics of Code blog.",
               kind="ProfilePage")
    collection("/portfolio/", "Interactive Portfolio | Su Han 苏汉",
               "Explore Su Han’s interactive portfolio, from Privoce and GridPilot to creative coding, Chinese poems, photography and Politics of Code.")
    collection(CODE, "Creative Coding 创意编程 | Su Han 苏汉",
               "Projects by Su Han in interactive media, web art, human-computer interaction and augmented reality, including Zoo, Rhyme Master and Webber.")
    collection(BLOG, "Politics of Code | Su Han 苏汉",
               "Essays by Su Han on how technology shapes public life, from AI products and private messaging to digital identity and internet governance.", kind="Blog")
    collection(POETRY, "苏汉的诗与歌词",
               "苏汉的中文诗歌与歌词，收录《春水》《瓦尔登湖》《厄尔尼诺》《就一下》《思念》等作品，附英译、歌曲录音及视频。",
               lang="zh-Hans", alternate=POETRY + "english.html")
    collection(POETRY + "english.html", "Poems and Lyrics in Translation | Su Han",
               "Read Su Han’s poems, lyrics and prose in English translation, with links to the Chinese originals, recordings and videos.",
               source=english_archive(), alternate=POETRY)
    collection("/portfolio/AugmentedRealityMenu/", "Augmented Reality Menu Demo | Su Han 苏汉",
               "An interactive restaurant menu prototype by Su Han. Open the menu to explore dish descriptions and the augmented reality demo.", kind="WebPage")
    galleries = []
    for page in ("", "blackandwhite.html", "color.html", "culture.html", "faces.html"):
        path = PHOTO + page
        doc = read(path)
        title = doc.title.string
        galleries.append((path, title.split(" | ")[0]))
        collection(path, title, doc.select_one('meta[name="description"]')["content"],
                   kind="ImageGallery", images=[a["href"] for a in doc.select('a[href^="img/original/"]')])
    articles = list(posts())
    summaries = descriptions("post")
    for item in articles:
        item["description"] = summaries[item["slug"]]
    verses = list(poems())
    groups = [(CODE, list(projects())), (BLOG, articles),
              (POETRY, [v for v in verses if v["lang"] != "en"]),
              (POETRY + "english.html", [v for v in verses if v["lang"] == "en"])]
    for section, items in groups:
        details(section, items)
    work_index(groups, galleries)
    sitemap()
    print(f"Built {len(PAGES)} canonical pages.")


if __name__ == "__main__":
    build()
