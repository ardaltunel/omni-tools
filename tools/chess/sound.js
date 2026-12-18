(() => {
    "use strict";
    const key = "omni.chess.volume";
    const trimDb = -7;
    const maxGain = 10 ** (trimDb / 20);
    let volume = 50;
    let muted = false;
    try {
        const saved = JSON.parse(localStorage.getItem(key));
        // The previous version persisted its 35% default even without interaction.
        const oldDefault = saved?.volume === 35 && !saved.version;
        if (!oldDefault && saved?.volume > 0 && saved.volume <= 100) volume = Number(saved.volume);
        muted = saved?.muted === true;
    } catch { /* Storage may be disabled. */ }

    const outputLevel = () => muted ? 0 : maxGain * volume / 100;
    let context, output, tap;
    const controls = [];

    // Two low-pass stages soften the contact before the wood resonances decay.
    function createTap(ctx) {
        const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.16), ctx.sampleRate);
        const samples = buffer.getChannelData(0);
        const alpha = 1 - Math.exp(-2 * Math.PI * 1650 / ctx.sampleRate);
        let noise = 0, contact = 0;
        let seed = 421;
        for (let i = 0; i < samples.length; i++) {
            const t = i / buffer.sampleRate;
            const phase = 2 * Math.PI * t;
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            noise += alpha * (seed / 2147483648 - 1 - noise);
            contact += alpha * (noise - contact);
            const attack = 1 - Math.exp(-1100 * t);
            samples[i] = attack * (
                contact * 0.72 * Math.exp(-92 * t) +
                0.23 * Math.sin(phase * 246) * Math.exp(-48 * t) +
                0.15 * Math.sin(phase * 438) * Math.exp(-66 * t) +
                0.09 * Math.sin(phase * 811) * Math.exp(-83 * t) +
                0.05 * Math.sin(phase * 1280) * Math.exp(-125 * t)
            );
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
                output.gain.value = outputLevel();
                output.connect(context.destination);
                tap = createTap(context);
            }
            if (context.state === "suspended" || context.state === "interrupted") context.resume().catch(() => {});
        } catch { /* Audio is optional. */ }
    }

    function play(panel, capture) {
        if (panel !== "chess" || muted || document.hidden || !document.getElementById(panel).classList.contains("active")) return;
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
        if (capture) strike(1.16, 0.54, 0);
        strike(capture ? 0.9 : 1, 1, capture ? 0.038 : 0);
    }

    function refresh() {
        const level = muted ? 0 : volume;
        if (output) output.gain.setTargetAtTime(outputLevel(), context.currentTime, 0.01);
        for (const {button, range, label} of controls) {
            button.title = muted ? "Sesi aç" : "Sesi kapat";
            button.setAttribute("aria-label", button.title);
            button.setAttribute("aria-pressed", String(!muted));
            range.value = level;
            label.textContent = "%" + level;
        }
        try { localStorage.setItem(key, JSON.stringify({version: 2, volume, muted})); } catch {}
    }

    const panel = document.getElementById("chess");
    if (panel) {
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
