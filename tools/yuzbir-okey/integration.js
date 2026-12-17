(() => {
    const panel = document.getElementById('yuzbir-okey');
    const frame = document.getElementById('okey-frame');
    const shell = document.getElementById('okey-frame-shell');
    function synchronize() {
        const active = panel.classList.contains('active');
        if (active && !frame.hasAttribute('src')) frame.src = frame.dataset.src;
        frame.contentWindow?.postMessage({ type: 'omni-okey-active', active }, location.origin);
    }
    new MutationObserver(synchronize).observe(panel, { attributes: true, attributeFilter: ['class'] });
    frame.addEventListener('load', synchronize);
    const fullscreen = document.getElementById('okey-fullscreen');
    function setExpanded(expanded) {
        shell.classList.toggle('okey-expanded', expanded);
        fullscreen.textContent = expanded ? 'Küçült' : 'Tam ekran';
    }
    fullscreen.addEventListener('click', async () => {
        if (shell.classList.contains('okey-expanded')) return setExpanded(false);
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await shell.requestFullscreen();
        } catch {
            setExpanded(true);
        }
    });
    synchronize();
})();
