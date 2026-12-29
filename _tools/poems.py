"""Read standalone poem pages from the same archives used by the animated grid."""

import re
from itertools import islice
from pathlib import Path
from urllib.parse import urljoin

from bs4 import BeautifulSoup


def _description(title, lang, article):
    """Quote complete opening lines, skipping the player and date labels."""
    prefix = f'“{title}” by Su Han. ' if lang == 'en' else f'苏汉《{title}》'
    lines = (line for p in article.select('p') for line in p.stripped_strings)
    excerpt = ''
    for line in islice(lines, 4):
        candidate = excerpt + ' / ' + line if excerpt else line
        if excerpt and len(prefix + candidate) > 148:
            break
        excerpt = candidate
    return prefix + '“' + excerpt + '”'


def poems():
    """Yield one entry per card, preserving each collection's titles and dates."""
    directory = Path('portfolio/Poems')
    seen = set()
    for filename in ('index.html', 'english.html'):
        path = directory / filename
        page = BeautifulSoup(path.read_text(encoding='utf-8'), 'html.parser')
        cards = page.select('a.grid__item')
        articles = page.select('article.content__item')
        if not cards or len(cards) != len(articles):
            raise ValueError(f'{path} has {len(cards)} cards and {len(articles)} poems')

        for card, article in zip(cards, articles):
            href = card['href']
            if not re.fullmatch(r'[a-z0-9]+(?:-[a-z0-9]+)*/', href) or href in seen:
                raise ValueError(f'Invalid or duplicate poem URL in {path}: {href}')
            seen.add(href)
            title = card.select_one('.title--preview').get_text(strip=True)
            date = card.select_one('.meta__date')
            lang = article.get('lang', page.html['lang'])
            for attr in ('src', 'href', 'poster'):
                for element in article.select(f'[{attr}]'):
                    element[attr] = urljoin(f'/{directory}/', element[attr])
            yield {
                'slug': href[:-1],
                'title': title,
                'date': date.get_text(strip=True) if date else '',
                'lang': lang,
                'body': article.decode_contents().strip(),
                'description': _description(title, lang, article),
            }
