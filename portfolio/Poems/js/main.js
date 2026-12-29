// The grid and both editions share a reader. Keep real links for direct visits,
// opening in a separate tab and browsers that cannot load the other edition.
(() => {
    const grid = document.querySelector('.grid');
    const content = document.querySelector('.content');
    const scroller = content.querySelector('.scroll-wrap');
    const close = content.querySelector('.close-button');
    const sidebar = document.querySelector('.sidebar');
    const menu = document.getElementById('menu-toggle');
    const articles = [...content.querySelectorAll('article')];
    const cards = () => [...grid.querySelectorAll('.grid__item')];
    const slugs = cards().map(card => card.getAttribute('href').replace(/^en\//, ''));
    const paths = new Map([...sidebar.querySelectorAll('nav a')].map(a => [a.lang, a.pathname]));
    const editions = new Map();
    let current = -1;
    let sequence = 0;

    // Only text and navigation change. Leave the actual players in the document.
    function edition(doc) {
        const lang = doc.documentElement.lang;
        const works = [...doc.querySelectorAll('article.content__item')];
        const texts = [...doc.querySelectorAll([
            'title', 'head meta[name="description"]', 'head meta[property^="og:"]',
            'link[rel="canonical"]', 'script[type="application/ld+json"]',
            '.sidebar h1', '.codrops-demos', '.codrops-icon--prev', '#menu-toggle span',
            '.content .close-button span', '.grid__item', 'article h2', 'article .meta--full',
            'article p', 'article video a', 'article audio a'
        ].join(','))];
        const links = [...doc.querySelectorAll('.grid__item')];
        if (works.length !== slugs.length || links.length !== slugs.length ||
            links.some((a, i) => a.getAttribute('href').replace(/^en\//, '') !== slugs[i])) {
            throw new Error('Incompatible poem archives');
        }
        works.forEach((work, i) => {
            work.querySelector('h2').id = 'title-' + i;
            const parts = work.querySelectorAll('.meta--full');
            parts.forEach((meta, j) => {
                const fragment = parts.length > 1 ? '#poem-' + (j + 1) : '';
                const bookmark = doc.createElement('a');
                bookmark.rel = 'bookmark';
                bookmark.href = links[i].getAttribute('href') + fragment;
                bookmark.textContent = { 'zh-Hans': '单页阅读', 'zh-Hant': '單頁閱讀', en: 'Permalink' }[work.lang];
                const translation = doc.createElement('a');
                translation.className = 'translation';
                translation.href = (lang === 'en' ? '' : 'en/') + slugs[i] + fragment;
                translation.lang = translation.hreflang = lang === 'en' ? 'zh' : 'en';
                translation.textContent = lang === 'en' ? '中文原文' : 'English';
                meta.append(bookmark, translation);
            });
        });
        return {
            lang, texts, languages: works.map(article => article.lang),
            labels: works.map(article => article.querySelector('h2').textContent),
            menuLabel: doc.querySelector('.sidebar .close-button').getAttribute('aria-label'),
            closeLabel: doc.querySelector('.content .close-button span').textContent
        };
    }

    let active = edition(document);
    editions.set(location.pathname, active);
    async function load(path) {
        if (editions.has(path)) return editions.get(path);
        const response = await fetch(path, {mode: 'same-origin'});
        if (!response.ok) throw new Error('Cannot load translated archive');
        const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
        const next = edition(doc);
        if (next.texts.length !== active.texts.length ||
            next.texts.some((node, i) => node.tagName !== active.texts[i].tagName)) {
            throw new Error('Incompatible translations');
        }
        editions.set(path, next);
        return next;
    }

    function switchLanguage(next) {
        if (active === next) return;
        const lines = current < 0 ? cards() : [...articles[current].querySelectorAll('h2, p')];
        const anchor = lines.findIndex(line => line.getBoundingClientRect().bottom > 0);
        const top = lines[anchor]?.getBoundingClientRect().top;
        active.texts.forEach((node, i) => node.replaceWith(next.texts[i]));
        document.documentElement.lang = next.lang;
        sidebar.querySelector('.close-button').setAttribute('aria-label', next.menuLabel);
        close.setAttribute('aria-label', next.closeLabel);
        articles.forEach((article, i) => {
            article.lang = next.languages[i];
            article.querySelector('video, audio')?.setAttribute('aria-label', next.labels[i]);
        });
        active = next;
        if (anchor >= 0) {
            const replacement = current < 0 ? cards()[anchor] : articles[current].querySelectorAll('h2, p')[anchor];
            const dy = replacement.getBoundingClientRect().top - top;
            if (current < 0) window.scrollBy(0, dy);
            else scroller.scrollTop += dy;
        }
    }

    function toggleMenu(open) {
        sidebar.classList.toggle('sidebar--open', open);
        menu.setAttribute('aria-expanded', String(open));
    }
    function render() {
        const next = editions.get(location.pathname);
        if (!next) return location.reload();
        switchLanguage(next);
        toggleMenu(false);
        const index = slugs.indexOf(history.state?.reader);
        if (current === index) return;
        const last = current;
        if (last >= 0) {
            articles[last].querySelector('audio, video')?.pause();
            articles[last].classList.remove('content__item--show');
        }
        current = index;
        const open = index >= 0;
        document.body.classList.toggle('view-single', open);
        document.body.classList.toggle('noscroll', open);
        grid.inert = open;
        content.classList.toggle('content--show', open);
        close.classList.toggle('close-button--show', open);
        if (open) {
            const article = articles[index];
            article.classList.add('content__item--show');
            content.setAttribute('aria-labelledby', article.querySelector('h2').id);
            scroller.scrollTop = 0;
            close.focus({preventScroll: true});
        } else if (last >= 0) {
            cards()[last].focus({preventScroll: true});
        }
    }

    function dismiss() {
        if (current >= 0) history.go(-(history.state?.readerDepth || 1));
    }
    menu.addEventListener('click', () => toggleMenu(true));
    sidebar.querySelector('.close-button').addEventListener('click', () => {
        toggleMenu(false);
        menu.focus();
    });
    close.setAttribute('aria-label', active.closeLabel);
    close.addEventListener('click', dismiss);
    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || event.defaultPrevented || document.fullscreenElement) return;
        if (sidebar.classList.contains('sidebar--open')) toggleMenu(false);
        else dismiss();
    });
    document.addEventListener('click', async event => {
        if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const link = event.target.closest('.grid__item, .codrops-demos a, .meta--full .translation');
        if (!link) return;
        event.preventDefault();
        const request = ++sequence;
        if (link.matches('.grid__item')) {
            const reader = slugs[cards().indexOf(link)];
            history.pushState({...history.state, reader, readerDepth: 1}, '');
            render();
            return;
        }
        const lang = link.lang === 'en' ? 'en' : 'zh-Hans';
        const path = paths.get(lang);
        if (active.lang === lang) return toggleMenu(false);
        try {
            await load(path);
            if (request !== sequence) return;
            const state = {...history.state};
            if (state.reader) state.readerDepth++;
            history.pushState(state, '', path);
            render();
        } catch {
            if (request === sequence) location.assign(link.href);
        }
    });
    window.addEventListener('popstate', () => {
        ++sequence;
        render();
    });
    render();
})();
