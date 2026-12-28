(() => {
    "use strict";
    const panel = document.getElementById("link-preview-tester");
    if (!panel) return;
    const get = name => document.getElementById("link-preview-" + name);
    const shell = panel.querySelector(".lp-shell");
    const controls = panel.querySelectorAll("[data-card]");
    const button = panel.querySelector(".lp-submit span");
    let current, request, platform = "og";

    const fields = {
        pageTitle: ["title", "text"],
        description: ['meta[name="description"]', "content"],
        ogTitle: ['meta[property="og:title"],meta[name="og:title"]', "content"],
        ogDescription: ['meta[property="og:description"],meta[name="og:description"]', "content"],
        ogImage: ['meta[property="og:image"],meta[name="og:image"],meta[property="og:image:url"],meta[property="og:image:secure_url"]', "content"],
        ogType: ['meta[property="og:type"]', "content"],
        xTitle: ['meta[name="twitter:title"],meta[property="twitter:title"]', "content"],
        xDescription: ['meta[name="twitter:description"],meta[property="twitter:description"]', "content"],
        xImage: ['meta[name="twitter:image"],meta[property="twitter:image"],meta[name="twitter:image:src"]', "content"],
        card: ['meta[name="twitter:card"],meta[property="twitter:card"]', "content"],
        favicon: ['link[rel~="icon"]', "href"],
        canonical: ['link[rel="canonical"]', "href"]
    };

    function serviceUrl(url) {
        const endpoint = new URL("https://api.microlink.io/");
        endpoint.searchParams.set("url", url.href);
        endpoint.searchParams.set("meta", "false");
        for (const [name, [selector, attr]] of Object.entries(fields)) {
            endpoint.searchParams.set("data." + name + ".selector", selector);
            endpoint.searchParams.set("data." + name + ".attr", attr);
        }
        return endpoint;
    }

    function parse(doc, url) {
        const values = {};
        for (const [name, [selector, attr]] of Object.entries(fields)) {
            const node = doc.querySelector(selector);
            values[name] = (attr === "text" ? node?.textContent : node?.getAttribute(attr))?.trim();
        }
        return normalize(values, url);
    }

    function normalize(data, url) {
        function absolute(value) {
            if (!value) return "";
            try {
                const resolved = new URL(value, url);
                if (/^https?:$/.test(resolved.protocol)) return resolved.href;
            } catch {}
            return "";
        }
        const title = data.ogTitle || data.pageTitle;
        const description = data.ogDescription || data.description;
        const image = absolute(data.ogImage);
        return {
            host: new URL(url).hostname,
            og: { title, description, image },
            x: {
                title: data.xTitle || title,
                description: data.xDescription || description,
                image: absolute(data.xImage) || image
            },
            rows: [
                ["Başlık", title], ["Açıklama", description], ["Open Graph görseli", image],
                ["Site simgesi", absolute(data.favicon)], ["Kurallı URL", absolute(data.canonical)],
                ["X kartı", data.card], ["Open Graph türü", data.ogType]
            ],
            compact: data.card === "summary"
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
        get("state").textContent = current.remote ? "Microlink" : current.example ? "Yerel örnek" : card.title || card.description || card.image ? current.host : "Veri bulunamadı";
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
        get("error").hidden = get("results").hidden = get("alternative").hidden = true;
        get("live").textContent = "";
    }

    function fail(message) {
        get("error").textContent = message;
        get("error").hidden = false;
    }

    function offerAlternative(url) {
        const host = url.hostname;
        if (!host.includes(".") || /(^|\.)(localhost|local|internal|lan|home|test|invalid)$|^[\d.]+$/i.test(host) || url.port) {
            return fail("Adres tarayıcıdan okunamadı. Bağlantıyı ve sitenin erişim izinlerini kontrol edin.");
        }
        url.hash = "";
        get("alternative").hidden = false;
        get("address").textContent = url.href;
        get("remote").onclick = () => inspect(url, true);
    }

    get("input").addEventListener("input", clear);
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
        await inspect(url, false);
    });

    async function inspect(url, remote) {
        clear();
        const task = new AbortController();
        request = task;
        const timer = setTimeout(() => task.abort(), remote ? 30000 : 15000);
        busy(true);
        try {
            const response = await fetch(remote ? serviceUrl(url) : url, { credentials:"omit", referrerPolicy:"no-referrer", signal:task.signal });
            if (task !== request) return;
            if (remote) {
                if (response.status === 429) return fail("Microlink istek sınırına ulaştı. Daha sonra tekrar deneyin.");
                if (!response.ok) return fail("Microlink sayfayı okuyamadı. Adresi kontrol edip tekrar deneyin.");
                const result = await response.json();
                if (task !== request) return;
                const data = result.data;
                if (result.status !== "success" || !data || !Object.keys(fields).some(key => data[key])) {
                    return fail("Bu sayfada okunabilir paylaşım bilgisi bulunamadı.");
                }
                const resolved = new URL(data.url || url.href);
                if (!/^https?:$/.test(resolved.protocol)) throw new Error();
                return render({ ...normalize(data, resolved.href), remote: true });
            }
            if (!response.ok) return fail("Sunucu " + response.status + " yanıtı verdi. Bağlantıyı kontrol edin.");
            const html = await response.text();
            if (task !== request) return;
            render(parse(new DOMParser().parseFromString(html, "text/html"), response.url || url.href));
        } catch {
            if (task !== request) return;
            if (!remote) offerAlternative(url);
            else fail(task.signal.aborted ? "Microlink isteği zaman aşımına uğradı. Tekrar deneyin."
                : "Microlink üzerinden de önizleme alınamadı. Adresi kontrol edip daha sonra tekrar deneyin.");
        } finally {
            clearTimeout(timer);
            if (task === request) busy(false);
        }
    }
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
