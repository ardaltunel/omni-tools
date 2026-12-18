(() => {
    const panel = document.getElementById('yuzbir-okey');
    const frame = document.getElementById('okey-frame');
    function synchronize() {
        const active = panel.classList.contains('active');
        if (active && !frame.hasAttribute('src')) frame.src = frame.dataset.src;
        frame.contentWindow?.postMessage({ type: 'omni-okey-active', active }, location.origin);
    }
    new MutationObserver(synchronize).observe(panel, { attributes: true, attributeFilter: ['class'] });
    frame.addEventListener('load', synchronize);
    synchronize();
})();
