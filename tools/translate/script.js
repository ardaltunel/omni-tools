(() => {
    "use strict";
    const panel = document.getElementById("translate");
    const get = id => panel.querySelector("#" + id);
    const source = get("translate-lang-one"), target = get("translate-lang-two");
    const input = get("translate-text"), output = get("tr-result");
    const local = get("tr-local"), natural = get("tr-natural");
    const changes = get("tr-changes"), swap = get("tr-swap"), copy = get("tr-copy");
    const viewer = window.OmniImage;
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
        viewer.reset();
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
                if (viewer.file !== file) await viewer.open(file,signal);
                signal.throwIfAborted();
                input.value = "";
                refresh();
                status("Görsel okunuyor. İlk kullanımda dil dosyaları indiriliyor…");
                const data = await window.OmniOCR.recognize(file, source.value, signal, n => status("Metin okunuyor · %" + n));
                signal.throwIfAborted();
                const text = viewer.locate(data).join("\n") || core.cleanOCR(data.text);
                if (!text) throw Error("Metin bulunamadı. Daha net bir görsel veya farklı bir kaynak dili dene.");
                input.value = text;
                if (data.confidence < 65) warning = " Görseldeki metni kontrol et.";
                refresh();
            }
            const text = input.value.trim();
            const regions = viewer.texts;
            const overlay = regions.length && text === regions.join("\n");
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
            const hit = (!overlay || regions.length === 1) && natural.checked && core.lookup(text,from,to);
            if (hit) {
                detected = to === "tr" ? "en" : "tr";
                output.value = hit;
                if (overlay) viewer.complete([hit]);
                output.lang = to;
                get("tr-engine").textContent = label(detected) + " → " + label(to) + " · Yerel ifade sözlüğü";
                status("Çeviri hazır." + warning);
                return;
            }
            if (overlay && natural.checked) {
                const hits = regions.map(line => core.lookup(line,from,to));
                if (hits.every(Boolean)) {
                    viewer.complete(hits);
                    output.value = hits.join("\n");
                    output.lang = to;
                    detected = to === "tr" ? "en" : "tr";
                    get("tr-engine").textContent = "Yerel ifade sözlüğü";
                    status("Görsel çevrildi." + warning);
                    return;
                }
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
            const units = overlay ? regions : [text];
            const normalize = value => natural.checked ? core.normalize(value, from) : value;
            const results = [];
            // Keep a paragraph intact, including its line wraps. A service can
            // change line counts, so never assign a split response to wrong boxes.
            const translateUnit = async line => {
                const hit = natural.checked && core.lookup(line,from,to);
                if (hit) return hit;
                const parts = [];
                for (const chunk of core.split(normalize(line),from)) {
                    signal.throwIfAborted();
                    let value = chunk.body;
                    if (value && from !== to) {
                        if (api) value = await api.translate(value,{signal});
                        else {
                            const answer = await online(value,from,to,signal);
                            signal.throwIfAborted();
                            if (from === "auto" && answer.language && supports(answer.language)) {
                                from = answer.language;
                                if (from === to && ["tr","en"].includes(from)) {
                                    target.value = to = from === "tr" ? "en" : "tr";
                                    return translateUnit(line);
                                }
                                if (normalize(line) !== line) return translateUnit(line);
                            }
                            value = answer.result;
                        }
                    }
                    parts.push(value + chunk.gap);
                }
                return parts.join("");
            };
            // Resolve automatic language selection before parallel work.
            results.push(await translateUnit(units[0]));
            for (let i=1;i<units.length;i+=3) {
                signal.throwIfAborted();
                status("Görsel çevriliyor · " + i + " / " + units.length);
                results.push(...await Promise.all(units.slice(i,i+3).map(translateUnit)));
            }
            signal.throwIfAborted();
            if (from !== "auto") detected = from;
            const prepared = normalize(text);
            output.value = results.join("\n");
            output.lang = to;
            if (overlay) viewer.complete(results);
            else if (viewer.active && viewer.file) {
                viewer.mode(false);
                warning += " Metin bölgeleri bulunamadığı için sonuç metin olarak açıldı.";
            }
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
    function submit() {
        if (viewer.active && !viewer.file) { get("tr-file").click(); return; }
        if (viewer.active && viewer.file && (!viewer.texts.length || input.value !== viewer.texts.join("\n"))) return run(viewer.file);
        run();
    }
    get("translate-convert").onclick = submit;
    get("tr-close").onclick = () => {
        clearPending();
        viewer.close();
        input.value = "";
        refresh();
    };
    input.oninput = () => { if (viewer.file) { viewer.close(); viewer.mode(false); } if (local.checked) schedule(); else clearPending(); };
    input.onkeydown = event => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) { event.preventDefault(); run(); }
    };
    for (const el of [source,target,natural]) el.onchange = () => {
        if (viewer.active && viewer.file) {
            if (el === source || !viewer.texts.length) run(viewer.file);
            else schedule();
        }
        else if (output.value) schedule();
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
        if (viewer.active && viewer.file) { source.value = target.value; target.value = original; run(viewer.file); return; }
        if (viewer.file) { viewer.close(); viewer.mode(false); }
        if (output.value) input.value = output.value;
        source.value = target.value;
        target.value = original;
        clearPending();
        input.focus();
    };
    get("tr-clear").onclick = () => { if (viewer.file) { viewer.close(); viewer.mode(false); } input.value = ""; clearPending(); cache.clear(); input.focus(); };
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
