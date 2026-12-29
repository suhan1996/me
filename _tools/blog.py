"""Read the full Politics of Code archive for standalone post pages."""

from pathlib import Path
from urllib.parse import urljoin

from bs4 import BeautifulSoup


def posts():
    """Yield posts in archive order, resolving paths relative to the archive."""
    source = Path("politicsofcode/index.html").read_text(encoding="utf-8")
    archive = BeautifulSoup(source, "html.parser")
    for article in archive.select("main > article.blog-post"):
        slug = article["id"]
        heading = article.find("h2", recursive=False)
        permalink = heading.find("a", recursive=False)
        if not permalink or permalink.get("href") != f"{slug}/":
            raise ValueError(f"Missing or incorrect archive permalink for {slug}")
        permalink.unwrap()
        heading.name = "h1"
        for subheading in article.find_all("h3"):
            subheading.name = "h2"

        for details in article.select("details#wechat"):
            details["open"] = ""
        for attr in ("src", "href"):
            for element in article.select(f"[{attr}]"):
                value = element[attr]
                if not value.startswith("#"):
                    element[attr] = urljoin("/politicsofcode/", value)

        yield {
            "slug": slug,
            "title": heading.get_text(strip=True),
            "date": article.select_one(".date time")["datetime"],
            "category": article.select_one(".date span").get_text(strip=True),
            "body": str(article),
        }
