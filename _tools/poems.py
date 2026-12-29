"""Read standalone poem pages from the same archives used by the animated grid."""

import json
import re
from itertools import islice
from pathlib import Path
from urllib.parse import urljoin

from bs4 import BeautifulSoup


def english_archive():
    """Use the Chinese grid as the source of ordering, line breaks, dates and media."""
    translations = {}
    for path in sorted(Path('_tools/translations').glob('*.json')):
        entries = json.loads(path.read_text(encoding='utf-8'))
        duplicates = translations.keys() & entries.keys()
        if duplicates:
            raise ValueError(f'Duplicate translation in {path}: {duplicates}')
        translations.update(entries)

    source = Path('portfolio/Poems/index.html').read_text(encoding='utf-8')
    doc = BeautifulSoup(source, 'html.parser')
    doc.html['lang'] = 'en'
    doc.h1.string = 'Poems by Su Han'
    doc.select_one('#menu-toggle span').string = 'Menu'
    doc.select_one('.sidebar .close-button')['aria-label'] = 'Close menu'
    home = doc.select_one('.codrops-icon--prev')
    home['title'] = home.span.string = 'Portfolio'
    doc.select_one('.content .close-button span').string = 'Close'
    chinese, english = doc.select('.codrops-demos a')
    del chinese['aria-current'], chinese['class']
    english['aria-current'] = 'page'
    english['class'] = ['current-demo']

    cards = doc.select('a.grid__item')
    articles = doc.select('article.content__item')
    if len(cards) != len(articles):
        raise ValueError('Poem cards and articles are out of sync')
    for card, article in zip(cards, articles):
        slug = card['href'].rstrip('/')
        if slug not in translations:
            raise ValueError(f'Missing English translation for {slug}')
        entry = translations.pop(slug)
        card['href'] = f'en/{slug}/'
        card.h2.string = entry['title']
        card.select_one('.category').string = entry['teaser']
        article['lang'] = 'en'
        for container in (card, article):
            for child in container.select('[lang]'):
                del child['lang']
            for date in container.select('.meta__date'):
                date.string = date.attrs.pop('data-en')
        headings, paragraphs = article.select('h2'), article.select('p')
        if len(headings) != len(entry['headings']) or len(paragraphs) != len(entry['paragraphs']):
            raise ValueError(f'Check translated headings and stanzas for {slug}')
        for heading, text in zip(headings, entry['headings']):
            heading.string = text
        for i, (p, text) in enumerate(zip(paragraphs, entry['paragraphs'])):
            if len(p.select('br')) != text.count('\n') or bool(p.get_text(strip=True)) != bool(text.strip()):
                raise ValueError(f'Check translated lines for {slug}, stanza {i + 1}')
            p.clear()
            for j, line in enumerate(text.split('\n')):
                if j:
                    p.append(doc.new_tag('br'))
                p.append(line)
            if i >= entry.get('prose_from', len(paragraphs)):
                p['class'] = ['prose-line']
        for media in article.select('audio, video'):
            media['aria-label'] = entry['title']
            action = 'Watch' if media.name == 'video' else 'Listen to'
            media.a.string = f"{action} {entry['title']}"
    if translations:
        raise ValueError(f'Unmatched translations: {list(translations)}')
    if re.search(r'[\u3400-\u9fff]', doc.select_one('#theGrid').get_text()):
        raise ValueError('Untranslated Chinese in English poem grid')
    return '\n'.join(line.rstrip() for line in str(doc).splitlines()) + '\n'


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
            prefix = 'en/' if filename == 'english.html' else ''
            if not re.fullmatch(prefix + r'[a-z0-9]+(?:-[a-z0-9]+)*/', href) or href in seen:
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
                'alternate': f'/{directory}/' + (href.removeprefix('en/') if prefix else 'en/' + href),
                'title': title,
                'date': date.get_text(strip=True) if date else '',
                'lang': lang,
                'body': article.decode_contents().strip(),
                'description': _description(title, lang, article),
            }
