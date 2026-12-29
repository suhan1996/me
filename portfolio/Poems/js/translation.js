(() => {
    const links = 'article.poem a.translation';
    if (!document.querySelector(links) || !window.fetch) return;

    // The two editions share a player. Swap only the text around it so playback never stops.
    const player = document.querySelector('article.poem :is(audio, video)');
    const parts = [
        'head title', 'head meta[name="description"]', 'head meta[property^="og:"]',
        'head link[rel="canonical"]', 'head link[hreflang]', 'head script[type="application/ld+json"]',
        '.work-header', 'nav.continuation',
        player ? 'article.poem :is(h1, h2, .meta, p, audio > a, video > a)' : 'article.poem'
    ].join(', ');

    function edition(doc) {
        const media = doc.querySelector('article.poem :is(audio, video)');
        if (!doc.querySelector(links) || media?.getAttribute('src') !== player?.getAttribute('src')) {
            throw new Error('Mismatched poem');
        }
        return {
            lang: doc.documentElement.lang,
            label: media?.getAttribute('aria-label'),
            nodes: [...doc.querySelectorAll(parts)]
        };
    }

    let current = edition(document);
    const pages = new Map([[location.pathname, current]]);
    let request = 0;

    async function load(url) {
        if (pages.has(url.pathname)) return pages.get(url.pathname);
        const response = await fetch(url.pathname, {mode: 'same-origin'});
        if (!response.ok) throw new Error('Translation unavailable');
        const next = edition(new DOMParser().parseFromString(await response.text(), 'text/html'));
        if (next.nodes.length !== current.nodes.length ||
            next.nodes.some((n, i) => n.tagName !== current.nodes[i].tagName)) {
            throw new Error('Incompatible editions');
        }
        pages.set(url.pathname, next);
        return next;
    }

    const headingTop = link => link.closest('.meta').previousElementSibling.getBoundingClientRect().top;

    function show(next, position) {
        if (current === next) return;
        document.documentElement.lang = next.lang;
        current.nodes.forEach((node, i) => node.replaceWith(next.nodes[i]));
        if (player) player.setAttribute('aria-label', next.label);
        current = next;
        if (position) {
            const link = document.querySelectorAll(links)[position.index];
            link.focus({preventScroll: true});
            window.scrollBy({top: headingTop(link) - position.top, behavior: 'instant'});
        }
    }

    document.addEventListener('click', async event => {
        const link = event.target.closest(links);
        if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
            event.shiftKey || event.altKey || link.target || link.hasAttribute('download')) return;
        const url = new URL(link.href);
        if (url.origin !== location.origin) return;
        event.preventDefault();
        const id = ++request;
        try {
            const next = await load(url);
            if (id !== request) return;
            const position = {index: [...document.querySelectorAll(links)].indexOf(link), top: headingTop(link)};
            history.replaceState({...history.state, poem: position}, '');
            history.pushState({...history.state, poem: position, poemBack: true}, '', url);
            show(next, position);
        } catch {
            if (id === request) location.assign(url.href);
        }
    });

    // Both editions are cached before pushState, so history traversal is synchronous.
    window.addEventListener('popstate', event => {
        ++request;
        const next = pages.get(location.pathname);
        if (next) show(next, event.state?.poem);
        else if (event.state?.poem) location.reload();
    });
})();
