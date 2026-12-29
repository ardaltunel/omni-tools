(() => {
    const targets = {
        "game-2048": null,
        "block-blast": null,
        "farkli-rengi-bul": null,
        "advanced-xox": null,
        "milyoner-bilgi-yarismasi": ".millionaire-toolbar",
        nebuu: null,
        numble: null,
        parolla: null,
        pisti: ".pisti-toolbar",
        sudoku: null,
        "password-game": null,
        tabu: null,
        "var-misin-yok-musun": ".deal-toolbar",
        wordle: null
    };

    let expanded;
    function sync(panel) {
        const button = panel.querySelector(".game-full-toggle");
        const full = document.fullscreenElement === panel || expanded === panel;
        panel.classList.toggle("game-full", full);
        button.title = full ? "Tam ekrandan çık" : "Tam ekran";
        button.setAttribute("aria-label", button.title);
        button.setAttribute("aria-pressed", String(full));
        button.querySelector("path").setAttribute("d", full
            ? "M9 3v6H3m12-6v6h6M3 15h6v6m6 0v-6h6"
            : "M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6");
    }

    function closeFallback() {
        if (!expanded) return;
        const panel = expanded;
        expanded = null;
        document.documentElement.classList.remove("game-viewport");
        sync(panel);
    }

    async function toggle(panel) {
        if (expanded) return closeFallback();
        if (document.fullscreenElement === panel) {
            await document.exitFullscreen();
            sync(panel);
            return;
        }
        if (document.fullscreenEnabled) {
            try {
                await panel.requestFullscreen();
                sync(panel);
                return;
            } catch { /* Some browsers allow only video fullscreen. */ }
        }
        if (!panel.classList.contains("active")) return;
        expanded = panel;
        document.documentElement.classList.add("game-viewport");
        sync(panel);
    }

    function mount(id) {
        if (!Object.hasOwn(targets, id)) return;
        const panel = document.getElementById(id);
        if (!panel || panel.querySelector(".game-full-toggle")) return;
        const host = targets[id] ? panel.querySelector(targets[id]) : panel;
        if (!host) return;
        const button = document.createElement("button");
        button.className = "game-full-toggle";
        button.type = "button";
        button.innerHTML = '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path/></svg>';
        button.addEventListener("click", () => toggle(panel));
        host.append(button);
        sync(panel);
        document.addEventListener("fullscreenchange", () => {
            if (document.fullscreenElement === panel || panel.classList.contains("game-full")) sync(panel);
        });
    }

    Object.keys(targets).forEach(mount);
    // Pişti builds its toolbar on first activation.
    document.addEventListener("tool-activated", ({ detail }) => {
        if (expanded && expanded.id !== detail.tool) closeFallback();
        mount(detail.tool);
    });
    document.addEventListener("keydown", event => {
        if (event.key === "Escape") closeFallback();
    });
})();
