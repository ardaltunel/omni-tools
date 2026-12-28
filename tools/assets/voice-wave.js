(() => {
    const status = document.getElementById("speech-status");
    const wave = document.querySelector("#speech .voice-wave");
    const sync = () => wave.classList.toggle("playing", status.textContent === "Seslendiriliyor");
    new MutationObserver(sync).observe(status, { childList: true });
    sync();
})();
