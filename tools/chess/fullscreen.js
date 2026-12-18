(() => {
    const panel = document.getElementById("chess");
    const toggle = document.createElement("button");
    toggle.id = "chess-fullscreen";
    toggle.type = "button";
    toggle.innerHTML = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path/></svg>';
    panel.querySelector(".chess-volume").prepend(toggle);

    function sync() {
        const full = document.fullscreenElement === panel || panel.classList.contains("expanded");
        toggle.title = full ? "Tam ekrandan çık" : "Tam ekran";
        toggle.setAttribute("aria-label", toggle.title);
        toggle.querySelector("path").setAttribute("d", full
            ? "M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6"
            : "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6");
    }
    toggle.onclick = async () => {
        if (document.fullscreenElement === panel) return document.exitFullscreen();
        if (!panel.classList.contains("expanded") && document.fullscreenEnabled) {
            try { await panel.requestFullscreen(); return; }
            catch { /* Use the viewport when native fullscreen is blocked. */ }
        }
        panel.classList.toggle("expanded");
        sync();
    };
    document.addEventListener("fullscreenchange", sync);
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && panel.classList.contains("expanded")) {
            panel.classList.remove("expanded");
            sync();
        }
    });
    sync();
})();
