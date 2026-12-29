// One invite for both entry paths. Existing long PeerJS links remain valid.
window.OmniRoomCode = (() => {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    function create(prefix) {
        const bytes = crypto.getRandomValues(new Uint8Array(8));
        return prefix + "-" + Array.from(bytes, b => alphabet[b % 32]).join("");
    }
    function invite(prefix) {
        const id = location.hash.slice(5);
        if (!location.hash.startsWith("#oda=") || !id.startsWith(prefix + "-")) return null;
        const code = id.slice(prefix.length + 1);
        return /^[a-f0-9]{32}$/.test(code) || /^[A-HJ-NP-Z2-9]{8}$/.test(code) ? id : null;
    }
    function mount(prefix, ui, join) {
        const entry = document.createElement("form");
        entry.className = "room-code-entry";
        entry.innerHTML = `<input type="text" aria-label="Oda kodu" placeholder="Oda kodu" maxlength="12"
            autocomplete="off" autocapitalize="characters" spellcheck="false" required>
            <button type="submit">Kodla katıl</button>`;
        const input = entry.querySelector("input");
        input.oninput = () => input.setCustomValidity("");
        entry.onsubmit = event => {
            event.preventDefault();
            const code = input.value.replace(/[\s-]/g, "").toUpperCase();
            if (!/^[A-HJ-NP-Z2-9]{8}$/.test(code)) {
                input.setCustomValidity("8 karakterli oda kodunu girin.");
                input.reportValidity();
                return;
            }
            input.value = "";
            join(prefix + "-" + code);
        };
        const share = document.createElement("div");
        share.className = "room-code-share";
        share.innerHTML = '<label>Oda kodu<input aria-label="Oda kodu" readonly></label><button type="button">Kodu kopyala</button>';
        const code = share.querySelector("input");
        const copy = share.querySelector("button");
        copy.onclick = async () => {
            try {
                await navigator.clipboard.writeText(code.value);
                copy.textContent = "Kopyalandı";
            } catch {
                code.select();
                copy.textContent = "Kodu seçip kopyala";
            }
        };
        ui("link").before(share);
        if (prefix === "pisti") ui("settings").after(entry);
        else ui("create").after(entry);
        return {
            entry,
            show(id) {
                code.value = id.slice(prefix.length + 1);
                copy.textContent = "Kodu kopyala";
            }
        };
    }
    return {create, invite, mount};
})();
