// Keep real links and native history, including the browser's page and scroll cache.
(() => {
    const script = document.currentScript;
    const up = script.dataset.up;
    const nav = window.navigation;
    // A quick second tap should go straight to the newly visible content.
    window.addEventListener('pagereveal', event => {
        const transition = event.viewTransition;
        if (!transition) return;
        const skip = () => transition.skipTransition();
        window.addEventListener('pointerdown', skip, true);
        transition.finished.finally(() => window.removeEventListener('pointerdown', skip, true));
    });
    const controls = document.createElement('div');
    controls.className = 'site-history';
    controls.setAttribute('role', 'group');
    controls.innerHTML = '<button type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12H4m7-7-7 7 7 7"/></svg></button>'
        + '<button type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button>';
    const [back, forward] = controls.children;
    document.body.append(controls);

    function previous() {
        const entry = nav?.currentEntry && nav.entries()[nav.currentEntry.index - 1];
        const url = nav ? entry?.url : document.referrer;
        if (!url || new URL(url).origin !== location.origin) return null;
        return new URL(url);
    }
    function hasPreview() {
        const state = history.state;
        return state?.reader || state?.project || state?.photo || state?.poemBack;
    }
    function refresh() {
        const zh = document.documentElement.lang.startsWith('zh');
        const hasBack = !!(hasPreview() || previous());
        controls.setAttribute('aria-label', zh ? '浏览导航' : 'Page navigation');
        back.title = hasBack ? (zh ? '后退' : 'Back') : (zh ? '返回上级' : 'Back to collection');
        forward.title = zh ? '前进' : 'Forward';
        for (const button of [back, forward]) button.setAttribute('aria-label', button.title);
        back.hidden = !up;
        forward.hidden = !nav?.canGoForward;
        controls.hidden = back.hidden && forward.hidden;
    }
    back.addEventListener('click', () => {
        if (hasPreview() || previous()) history.back();
        else if (up) location.assign(up);
    });
    forward.addEventListener('click', () => history.forward());

    // Following a link back to the previous collection should revive its exact view.
    document.addEventListener('click', event => {
        if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const link = event.target.closest('a[href]');
        if (!link || link.matches('[download], [target], .translation') || link.origin !== location.origin || link.hash) return;
        const prior = previous();
        if (!prior || link.pathname !== prior.pathname || link.search !== prior.search || link.pathname === location.pathname) return;
        event.preventDefault();
        history.back();
    });
    window.addEventListener('pageshow', refresh);
    window.addEventListener('popstate', refresh);
    new MutationObserver(refresh).observe(document.documentElement, {attributeFilter: ['lang']});
    nav?.addEventListener('currententrychange', refresh);
    refresh();
})();
