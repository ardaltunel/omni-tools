(() => {
    "use strict";
    const panel = document.getElementById("translate");
    const get = id => panel.querySelector("#" + id);
    const source = get("translate-lang-one"), target = get("translate-lang-two");
    const input = get("translate-text"), output = get("tr-result");
    const local = get("tr-local"), natural = get("tr-natural");
    const changes = get("tr-changes"), swap = get("tr-swap"), copy = get("tr-copy");
    const core = window.OmniTranslate;
    let job, detected, translator, detector, debounce;
    const cache = new Map();
    const names = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["tr"], {type:"language"}) : null;
    const label = code => names?.of(code) || code;
    const codeOf = code => code === "zh" ? "zh-CN" : code;
    const supports = code => Array.from(source.options).some(option => option.value === code);
    for (const select of [source, target]) {
        for (const option of select.options) if (option.value !== "auto") option.text = label(option.value);
        const rest = Array.from(select.options).sort((a,b) => a.text.localeCompare(b.text,"tr"));
        const value = select.value;
        for (const code of ["auto","tr","en"]) {
            const option = rest.find(o => o.value === code);
            if (option) select.append(option);
        }
        select.append(...rest.filter(o => !["auto","tr","en"].includes(o.value)));
        select.value = value;
    }

    function status(message, error = false) {
        get("translate-status").textContent = message;
        get("translate-status").classList.toggle("error", error);
    }
    function refresh() {
        get("tr-count").textContent = input.value.length.toLocaleString("tr") + " karakter";
        swap.disabled = source.value === "auto" && !detected;
        copy.disabled = !output.value;
    }
    function clearPending() {
        clearTimeout(debounce);
        job?.abort();
        output.value = "";
        detected = null;
        changes.hidden = true;
        changes.querySelector("p").textContent = "";
        get("tr-engine").textContent = "";
        get("translate-convert").removeAttribute("aria-busy");
        status("");
        refresh();
    }

    async function detect(text, signal) {
        if (source.value !== "auto") return source.value;
        if ("LanguageDetector" in window) {
            try {
                if (!detector && await LanguageDetector.availability() === "available") {
                    detector = await LanguageDetector.create();
                }
                const [match] = await detector?.detect(text.slice(0, 1200), {signal}) || [];
                const code = codeOf(match?.detectedLanguage);
                if (match?.confidence >= .65 && supports(code)) return code;
            } catch { signal.throwIfAborted(); }
        }
        if (core.lookup(text,"en","tr")) return "en";
        if (core.lookup(text,"tr","en")) return "tr";
        if (/[ğışİĞŞ]/u.test(text) || /\b(merhaba|benim|gibi|ama|için|lütfen|bugün|herkez)\b/iu.test(text)) return "tr";
        if (/\b(the|this|that|please|you|hello|good morning|welcome|thank|i'm|i'll|we're|it's|don't|let's)\b/i.test(text)) return "en";
        return "auto";
    }

    async function device(from, to, signal) {
        if (!window.Translator || from === "auto") return null;
        const pair = {sourceLanguage:from, targetLanguage:to};
        const key = from + "/" + to;
        if (translator?.key === key) return translator.api;
        const state = await Translator.availability(pair);
        if (state !== "available" && (!local.checked || state === "unavailable")) return null;
        signal.throwIfAborted();
        if (state !== "available") status("Cihaz için dil paketi hazırlanıyor…");
        const api = await Translator.create(pair);
        if (signal.aborted) { api.destroy(); signal.throwIfAborted(); }
        translator?.api.destroy();
        translator = {key, api};
        return api;
    }

    async function online(text, from, to, signal) {
        const key = JSON.stringify([from,to,text]);
        signal.throwIfAborted();
        if (cache.has(key)) return cache.get(key);
        const params = new URLSearchParams({client:"gtx",sl:from,tl:to,dt:"t",q:text});
        const controller = new AbortController();
        const stop = () => controller.abort();
        signal.addEventListener("abort", stop, {once:true});
        const timer = setTimeout(stop, 14000);
        try {
            const response = await fetch("https://translate.googleapis.com/translate_a/single?" + params, {
                signal:controller.signal, credentials:"omit", referrerPolicy:"no-referrer", cache:"no-store"
            });
            if (!response.ok) throw Error();
            const data = await response.json();
            const result = data[0].map(row => typeof row?.[0] === "string" ? row[0] : "").join("");
            if (!result.trim()) throw Error();
            signal.throwIfAborted();
            const item = {result, language:codeOf(data[2])};
            if (cache.size >= 32) cache.delete(cache.keys().next().value);
            cache.set(key, item);
            return item;
        } catch {
            throw Error("Çevrimiçi çeviri tamamlanamadı. Bağlantını kontrol edip tekrar dene.");
        } finally {
            clearTimeout(timer);
            signal.removeEventListener("abort", stop);
        }
    }

    async function run(file = null, knownSource = null) {
        clearPending();
        job = new AbortController();
        const {signal} = job;
        let warning = "";
        get("translate-convert").setAttribute("aria-busy","true");
        try {
            if (file) {
                status("Görsel okunuyor. İlk kullanımda dil dosyaları indiriliyor…");
                const data = await window.OmniOCR.recognize(file, source.value, signal, n => status("Metin okunuyor · %" + n));
                signal.throwIfAborted();
                const text = core.cleanOCR(data.text);
                if (!text) throw Error("Metin bulunamadı. Daha net bir görsel veya farklı bir kaynak dili dene.");
                input.value = text;
                if (data.confidence < 65) warning = " Görseldeki metni kontrol et.";
                refresh();
            }
            const text = input.value.trim();
            if (!text) { input.focus(); throw Error("Çevirmek için metin gir."); }
            if (text.length > 30000) throw Error("Tek seferde en fazla 30.000 karakter çevrilebilir.");
            status("Çeviri hazırlanıyor…");
            let from = knownSource || await detect(text,signal);
            signal.throwIfAborted();
            let to = target.value;
            // In auto mode a screenshot in the current target language
            // needs the reverse direction, not a copy of the input.
            if (from === to && source.value === "auto" && ["tr","en"].includes(from)) {
                target.value = to = from === "tr" ? "en" : "tr";
            }
            const hit = natural.checked && core.lookup(text,from,to);
            if (hit) {
                detected = to === "tr" ? "en" : "tr";
                output.value = hit;
                output.lang = to;
                get("tr-engine").textContent = label(detected) + " → " + label(to) + " · Yerel ifade sözlüğü";
                status("Çeviri hazır." + warning);
                return;
            }
            let api;
            if (from !== to) {
                try { api = await device(from,to,signal); }
                catch { signal.throwIfAborted(); }
                signal.throwIfAborted();
                if (!api && local.checked) throw Error(from === "auto"
                    ? "Cihazda çeviri için kaynak dilini seçip Çevir’e bas."
                    : "Bu dil çifti cihazda hazır değil. Dil paketini indirmek için desteklenen tarayıcıda Çevir’e bas.");
            }
            let prepared = natural.checked ? core.normalize(text, from) : text;
            const chunks = core.split(prepared,from);
            const results = [];
            for (const [i,chunk] of chunks.entries()) {
                signal.throwIfAborted();
                if (!chunk.body) { results.push(chunk.gap); continue; }
                if (chunks.length > 1) status("Çevriliyor · " + (i+1) + " / " + chunks.length);
                let value;
                const phrase = natural.checked && core.lookup(chunk.body,from,to);
                if (phrase) value = phrase;
                else if (from === to) value = chunk.body;
                else if (api) value = await api.translate(chunk.body,{signal});
                else {
                    const answer = await online(chunk.body,from,to,signal);
                    signal.throwIfAborted();
                    value = answer.result;
                    if (from === "auto" && answer.language && supports(answer.language)) {
                        from = answer.language;
                        if (from === to && ["tr","en"].includes(from)) {
                            target.value = from === "tr" ? "en" : "tr";
                            return run(null,from);
                        }
                        if (natural.checked) {
                            const corrected = core.normalize(chunk.body,from);
                            if (corrected !== chunk.body) value = (await online(corrected,from,to,signal)).result;
                            prepared = core.normalize(text,from);
                            for (const remaining of chunks.slice(i+1)) remaining.body = core.normalize(remaining.body,from);
                        }
                    }
                }
                results.push(value + chunk.gap);
            }
            signal.throwIfAborted();
            if (from !== "auto") detected = from;
            output.value = results.join("");
            output.lang = to;
            changes.hidden = prepared === text;
            if (!changes.hidden) changes.querySelector("p").textContent = prepared;
            const provider = from === to ? "Aynı dil" : api ? "Cihazda" : "Google Çeviri";
            get("tr-engine").textContent = [detected && label(detected),label(to)].filter(Boolean).join(" → ") + " · " + provider;
            status((from === to ? "Kaynak ve hedef dil aynı." : "Çeviri hazır.") + warning);
        } catch (error) {
            if (!signal.aborted) status((error.name === "Error" ? error.message : "Çeviri yapılamadı. Tekrar dene.") + warning,true);
        } finally {
            if (!signal.aborted) { get("translate-convert").removeAttribute("aria-busy"); refresh(); }
        }
    }

    const active = () => panel.classList.contains("active");
    function schedule() {
        clearPending();
        if (input.value.trim()) debounce = setTimeout(() => run(), 600);
    }
    get("translate-convert").onclick = () => run();
    input.oninput = () => { if (local.checked) schedule(); else clearPending(); };
    input.onkeydown = event => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); run(); }
    };
    for (const el of [source,target,natural]) el.onchange = () => {
        if (output.value) schedule();
        else clearPending();
    };
    function privacy() {
        get("tr-privacy").textContent = (local.checked
            ? "Görsel ve metin cihazında işlenir. Dil paketleri için internet gerekebilir."
            : "Görsel cihazında okunur. Yerel çeviri hazır değilse metin Google Çeviri’ye gönderilir.") +
            " Otomatik görsel okuma Türkçe ve İngilizce içindir. Diğer dillerde kaynak dilini seç.";
    }
    try { local.checked = localStorage.getItem("omni-translate-local") === "1"; } catch {}
    local.onchange = () => {
        clearPending();
        privacy();
        try { localStorage.setItem("omni-translate-local",local.checked ? "1" : "0"); } catch {}
    };
    swap.onclick = () => {
        const original = detected || source.value;
        if (original === "auto") return;
        if (output.value) input.value = output.value;
        source.value = target.value;
        target.value = original;
        clearPending();
        input.focus();
    };
    get("tr-clear").onclick = () => { input.value = ""; clearPending(); cache.clear(); input.focus(); };
    copy.onclick = async () => {
        try { await navigator.clipboard.writeText(output.value); status("Çeviri kopyalandı."); }
        catch { output.focus(); output.select(); status("Kopyalamak için Ctrl+C veya ⌘C kullan."); }
    };
    const picker = get("tr-file");
    get("tr-upload").onclick = () => picker.click();
    picker.onchange = () => { if (picker.files[0]) run(picker.files[0]); picker.value = ""; };
    function receive(event, transfer) {
        if (!active() || !transfer) return;
        const image = Array.from(transfer.files).find(f => f.type.startsWith("image/"));
        if (image) { event.preventDefault(); run(image); }
    }
    document.addEventListener("paste", event => receive(event,event.clipboardData));
    panel.ondragover = event => {
        if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); panel.classList.add("is-dragging"); }
    };
    panel.ondragleave = () => panel.classList.remove("is-dragging");
    panel.ondrop = event => {
        event.preventDefault();
        panel.classList.remove("is-dragging");
        receive(event,event.dataTransfer);
    };
    document.addEventListener("tool-activated", () => {
        if (active()) return;
        clearTimeout(debounce);
        job?.abort();
        window.OmniOCR.release();
        translator?.api.destroy();
        translator = null;
        get("translate-convert").removeAttribute("aria-busy");
        status("");
    });
    refresh();
    privacy();
})();
