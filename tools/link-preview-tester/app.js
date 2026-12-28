(() => {
    "use strict";
    const panel = document.getElementById("link-preview-tester");
    if (!panel) return;
    const get = name => document.getElementById("link-preview-" + name);
    const shell = panel.querySelector(".lp-shell");
    const controls = panel.querySelectorAll("[data-card]");
    const button = panel.querySelector(".lp-submit span");
    let current, request, platform = "og";

    function parse(doc, url) {
        const meta = name => doc.querySelector('meta[property="' + name + '"],meta[name="' + name + '"]')?.content.trim() || "";
        const link = rel => doc.querySelector('link[rel~="' + rel + '"]')?.getAttribute("href");
        function absolute(value) {
            if (!value) return "";
            try {
                const resolved = new URL(value, url);
                if (/^https?:$/.test(resolved.protocol)) return resolved.href;
            } catch {}
            return "";
        }
        const title = meta("og:title") || doc.title.trim();
        const description = meta("og:description") || meta("description");
        const image = absolute(meta("og:image") || meta("og:image:url") || meta("og:image:secure_url"));
        return {
            host: new URL(url).hostname,
            og: { title, description, image },
            x: {
                title: meta("twitter:title") || title,
                description: meta("twitter:description") || description,
                image: absolute(meta("twitter:image") || meta("twitter:image:src")) || image
            },
            rows: [
                ["Başlık", title], ["Açıklama", description], ["Open Graph görseli", image],
                ["Site simgesi", absolute(link("icon"))], ["Kurallı URL", absolute(link("canonical"))],
                ["X kartı", meta("twitter:card")], ["Open Graph türü", meta("og:type")]
            ],
            compact: meta("twitter:card") === "summary"
        };
    }

    function showCard() {
        const card = current[platform];
        controls.forEach(control => control.setAttribute("aria-pressed", String(control.dataset.card === platform)));
        panel.querySelector(".link-preview-social-card").classList.toggle("is-compact", platform === "x" && current.compact);
        get("domain").textContent = current.host;
        get("card-title").textContent = card.title || "Başlık bulunamadı";
        get("card-description").textContent = card.description || "Açıklama bulunamadı.";
        const fallback = get("image-fallback");
        const image = get("image").cloneNode(false);
        image.removeAttribute("src");
        image.hidden = true;
        get("image").replaceWith(image);
        fallback.hidden = false;
        fallback.textContent = card.image ? "Görsel yükleniyor…" : "Görsel bulunamadı";
        if (card.image) {
            image.onload = () => {
                if (!image.isConnected) return;
                image.hidden = false;
                fallback.hidden = true;
            };
            image.onerror = () => {
                if (image.isConnected) fallback.textContent = "Görsel yüklenemedi";
            };
            image.src = card.image;
        }
        get("state").textContent = current.example ? "Yerel örnek" : card.title || card.description || card.image ? current.host : "Veri bulunamadı";
    }

    function render(data) {
        current = data;
        showCard();
        const missing = data.rows.filter(([, value]) => !value).length;
        get("meta-list").replaceChildren(...data.rows.map(([label, value]) => {
            const row = document.createElement("div");
            if (!value) row.className = "is-missing";
            const term = document.createElement("dt"), description = document.createElement("dd");
            term.textContent = label;
            description.textContent = value || "Eksik";
            row.append(term, description);
            return row;
        }));
        get("missing-count").classList.toggle("is-missing", missing > 0);
        get("missing-count").textContent = missing ? missing + " eksik" : "Tam";
        get("results").hidden = false;
        get("live").textContent = "Önizleme hazır. " + get("missing-count").textContent;
    }

    function busy(active) {
        shell.setAttribute("aria-busy", String(active));
        button.textContent = active ? "Kontrol ediliyor…" : "Önizlemeyi göster";
    }

    function clear() {
        request?.abort();
        request = null;
        busy(false);
        get("error").hidden = get("results").hidden = true;
        get("live").textContent = "";
    }

    function fail(message) {
        get("error").textContent = message;
        get("error").hidden = false;
    }

    get("form").addEventListener("submit", async event => {
        event.preventDefault();
        clear();
        const raw = get("input").value.trim();
        let url;
        try {
            if (!raw || /^(?!https?:)[a-z][a-z\d+.-]*:(?!\d)/i.test(raw)) throw new Error();
            url = new URL(/^https?:\/\//i.test(raw) ? raw : "https://" + raw);
            if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error();
        } catch {
            return fail("Geçerli bir web adresi girin. Örneğin https://ornek.com");
        }
        const task = new AbortController();
        request = task;
        const timer = setTimeout(() => task.abort(), 15000);
        busy(true);
        try {
            const response = await fetch(url, { credentials:"omit", referrerPolicy:"no-referrer", signal:task.signal });
            if (task !== request) return;
            if (!response.ok) return fail("Sunucu " + response.status + " yanıtı verdi. Bağlantıyı kontrol edin.");
            const html = await response.text();
            if (task !== request) return;
            render(parse(new DOMParser().parseFromString(html, "text/html"), response.url || url.href));
        } catch {
            if (task === request) fail(task.signal.aborted ? "İstek zaman aşımına uğradı. Tekrar deneyin."
                : "Sayfa okunamadı. Bağlantıyı kontrol edin. Site, tarayıcıdan erişimi kısıtlıyor olabilir (CORS).");
        } finally {
            clearTimeout(timer);
            if (task === request) busy(false);
        }
    });
    panel.querySelector("#lp-example").onclick = () => {
        clear();
        const url = document.querySelector('link[rel="canonical"]')?.href || document.baseURI;
        get("input").value = url;
        render({ ...parse(document, url), example: true });
    };
    controls.forEach(control => control.onclick = () => {
        platform = control.dataset.card;
        showCard();
    });
})();
