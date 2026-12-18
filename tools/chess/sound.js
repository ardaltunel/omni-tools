(() => {
    "use strict";
    const key = "omni.chess.volume";
    let volume = 50;
    let muted = false;
    try {
        const saved = JSON.parse(localStorage.getItem(key));
        if (saved?.volume > 0 && saved.volume <= 100) volume = Number(saved.volume);
        muted = saved?.muted === true;
    } catch { /* Storage may be disabled. */ }

    let context, output, tap;
    const controls = [];

    // A brief contact noise excites three damped resonances of the board.
    function createTap(ctx) {
        const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.21), ctx.sampleRate);
        const samples = buffer.getChannelData(0);
        let noise = 0;
        for (let i = 0; i < samples.length; i++) {
            const t = i / buffer.sampleRate;
            const phase = 2 * Math.PI * t;
            noise = 0.6 * noise + 0.4 * (2 * Math.random() - 1);
            const hit = Math.min(1, t * 1800) * (
                noise * 0.78 * Math.exp(-62 * t) +
                0.26 * Math.sin(phase * 284) * Math.exp(-34 * t) +
                0.18 * Math.sin(phase * 619) * Math.exp(-58 * t) +
                0.13 * Math.sin(phase * 1510) * Math.exp(-95 * t)
            );
            // Give the contact more body while keeping headroom for the second capture hit.
            samples[i] = 0.88 * Math.tanh(2.5 * hit);
        }
        return buffer;
    }

    function unlock() {
        try {
            if (!context) {
                const Audio = window.AudioContext || window.webkitAudioContext;
                if (!Audio) return;
                context = new Audio();
                output = context.createGain();
                output.gain.value = muted ? 0 : volume / 100;
                output.connect(context.destination);
                tap = createTap(context);
            }
            if (context.state === "suspended" || context.state === "interrupted") context.resume().catch(() => {});
        } catch { /* Audio is optional. */ }
    }

    function play(panel, capture) {
        if (muted || document.hidden || !document.getElementById(panel).classList.contains("active")) return;
        unlock();
        if (!tap) return;
        const now = context.currentTime;
        function strike(rate, level, delay) {
            const source = context.createBufferSource();
            const gain = context.createGain();
            source.buffer = tap;
            source.playbackRate.value = rate;
            gain.gain.value = level;
            source.connect(gain).connect(output);
            source.start(now + delay);
        }
        if (capture) strike(1.55, 0.65, 0);
        strike(capture ? 0.79 : 1, 1, capture ? 0.046 : 0);
    }

    function refresh() {
        const level = muted ? 0 : volume;
        if (output) output.gain.setTargetAtTime(level / 100, context.currentTime, 0.01);
        for (const {button, range, label} of controls) {
            button.title = muted ? "Sesi aç" : "Sesi kapat";
            button.setAttribute("aria-label", button.title);
            button.setAttribute("aria-pressed", String(!muted));
            range.value = level;
            label.textContent = "%" + level;
        }
        try { localStorage.setItem(key, JSON.stringify({volume, muted})); } catch {}
    }

    for (const panel of document.querySelectorAll(".chess-table")) {
        const control = document.createElement("div");
        control.className = "chess-volume";
        control.innerHTML = `
            <button type="button">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M3 9h4l5-4v14l-5-4H3Z"/>
                    <path class="waves" d="M16 8q3 4 0 8m3-11q5 7 0 14"/>
                    <path class="silent" d="m16 9 6 6m0-6-6 6"/>
                </svg>
            </button>
            <div><input type="range" min="0" max="100" aria-label="Taş sesi seviyesi"><span></span></div>`;
        const button = control.querySelector("button");
        const range = control.querySelector("input");
        controls.push({button, range, label: control.querySelector("span")});
        button.addEventListener("click", () => {
            muted = !muted;
            refresh();
            if (!muted) play(panel.id, false);
        });
        range.addEventListener("input", () => {
            muted = range.valueAsNumber === 0;
            if (!muted) volume = range.valueAsNumber;
            refresh();
        });
        range.addEventListener("change", () => play(panel.id, false));
        panel.addEventListener("pointerdown", unlock, { passive: true });
        panel.prepend(control);
    }
    refresh();
    window.chessSound = { play };
})();
