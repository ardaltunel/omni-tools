(() => {
    "use strict";
    const root = document.getElementById("typing");
    const get = id => root.querySelector("#ty-" + id);
    const input = get("input"), prompt = get("prompt");
    const modes = [...root.querySelectorAll("[data-limit]")];
    const texts = [
        "gece yarısı vapurun güvertesinde serin rüzgarı dinlerken uzaktaki şehir ışıkları suyun üzerinde dans ediyordu",
        "kırmızı bisikletini çınar ağacına yasladı ve kıyı boyunca koşan küçük köpeğin peşinden yürüdü",
        "güneş doğmadan yola çıkan ekip sisin içinden geçip dağın zirvesindeki gözlem evine ulaştı",
        "yağmur yavaşça dinerken eski kitapçının önünde duran çocuk gökyüzündeki gökkuşağını işaret etti",
        "ışıklar söndüğünde bütün salon sessizliğe gömüldü ve sahneden duyulan ilk nota herkesi büyüledi",
        "sıcak çayın kokusu mutfağa yayılırken pencerenin önündeki kedi gözlerini ağır ağır açtı",
        "son virajı dönen sürücü bitiş çizgisine doğru hızlanırken tribünlerden yükselen sesleri duydu",
        "küçük tekne dalgaların arasından süzülerek körfeze girdi ve ahşap iskelenin yanında durdu",
        "uzay istasyonunun geniş penceresinden görünen dünya uçsuz bucaksız karanlıkta mavi bir bilye gibiydi",
        "orman yolunda ilerlerken çam ağaçlarının arasından geçen güneş ışığı patikayı altın rengine boyadı",
        "yeni bir şarkı öğrenmek için önce ritmi dinle sonra gözlerini kapatıp melodiyi içinden tekrarla",
        "eski bir fotoğrafın arkasına yazılmış birkaç sözcük yıllar sonra unutulan bir yaz gününü hatırlattı"
    ];
    const city = document.createElement("div");
    city.className = "ty-city";
    for (let i = 0; i < 48; i++) {
        const tower = document.createElement("i");
        tower.style.cssText = "left:" + i * 2.1 + "%;width:2.2%;height:" + (3 + (i * 41 % 17)) + "%";
        city.append(tower);
    }
    root.querySelector(".ty-scene").append(city);
    const keys = new Map();
    for (const row of [
        [..."qwertyuıopğü", "⌫"], ["⇥", ..."asdfghjklşi","↵"],
        ["⇧", ..."zxcvbnmöç", "⇧"], ["Ctrl","Alt"," ","Alt Gr","Ctrl"]
    ]) {
        const line = document.createElement("div");
        line.className = "ty-row";
        for (const key of row) {
            const cap = document.createElement("kbd");
            cap.textContent = key === " " ? "Boşluk" : key.toLocaleUpperCase("tr");
            if (key === " ") cap.className = "ty-space";
            else if (!/^[a-zığüşöç]$/.test(key)) cap.className = "ty-wide";
            keys.set(key, cap);
            line.append(cap);
        }
        get("board").append(line);
    }
    let audio, level = 50, lastLevel = 50, limit = 0, last = -1, text, previous, started, timer, done;
    let attempts, errors, streak, peak, correct, next, best;
    const recordKey = () => "omni.typing.best." + limit;
    function tone(hz, duration = .055) {
        if (!level || !window.AudioContext) return;
        try {
            audio ||= new AudioContext();
            if (audio.state === "suspended") audio.resume().catch(() => {});
            const note = audio.createOscillator(), volume = audio.createGain();
            const at = audio.currentTime;
            note.frequency.value = hz;
            volume.gain.setValueAtTime(0, at);
            volume.gain.linearRampToValueAtTime(.032 * level / 50, at + .004);
            volume.gain.exponentialRampToValueAtTime(.0001, at + duration);
            note.connect(volume).connect(audio.destination);
            note.start(); note.stop(at + duration);
        } catch { setVolume(0); }
    }
    function appendText() {
        let index = Math.floor(Math.random() * texts.length);
        if (index === last) index = (index + 1) % texts.length;
        last = index;
        const part = (text ? " " : "") + texts[index];
        text += part;
        const fragment = document.createDocumentFragment();
        for (const char of part) {
            const span = document.createElement("span");
            span.textContent = char;
            fragment.append(span);
        }
        prompt.append(fragment);
        input.maxLength = text.length;
    }
    function cursor() {
        prompt.querySelector(".ty-current")?.classList.remove("ty-current");
        next?.classList.remove("ty-next");
        if (done) return;
        const current = prompt.children[previous.length];
        if (!current) return;
        current.classList.add("ty-current");
        next = keys.get(text[previous.length]);
        next?.classList.add("ty-next");
        const line = parseFloat(getComputedStyle(prompt).lineHeight);
        prompt.scrollTop = Math.max(0, current.offsetTop - prompt.firstElementChild.offsetTop - line);
    }
    function reset(focus = true) {
        clearInterval(timer);
        started = null;
        done = false;
        previous = text = input.value = "";
        attempts = errors = streak = peak = correct = best = 0;
        try { best = Number(localStorage.getItem(recordKey())) || 0; } catch {}
        get("best").textContent = best || "—";
        get("end").hidden = true;
        get("board").hidden = false;
        input.disabled = false;
        prompt.replaceChildren();
        appendText();
        if (limit) appendText();
        get("hint").textContent = "İlk harfle başla";
        update(0);
        cursor();
        if (focus) input.focus({ preventScroll: true });
    }
    function update(seconds) {
        const time = limit ? Math.ceil(Math.max(0, limit - seconds)) : Math.floor(seconds);
        const speed = Math.round(correct * 12 / Math.max(seconds, 1));
        get("clock").textContent = Math.floor(time / 60) + ":" + String(time % 60).padStart(2, "0");
        get("speed").textContent = speed;
        get("accuracy").textContent = attempts ? "%" + Math.round(100 * (attempts - errors) / attempts) : "—";
        get("errors").textContent = errors;
        get("streak").textContent = streak;
        get("bar").style.transform = "scaleX(" + (limit ? Math.max(0, 1 - seconds / limit) : previous.length / text.length) + ")";
        return speed;
    }
    function finish(early = false) {
        if (done || started === null) return;
        done = true;
        clearInterval(timer);
        const seconds = !early && limit ? limit : (performance.now() - started) / 1000;
        const speed = update(seconds);
        const record = !early && speed > best;
        if (record) {
            get("best").textContent = best = speed;
            try { localStorage.setItem(recordKey(), String(best)); } catch {}
        }
        input.disabled = true;
        cursor();
        get("board").hidden = true;
        get("end").hidden = false;
        get("title").textContent = early ? "Tur erken bitti" : record ? "Yeni rekor!" : "Tur tamamlandı";
        get("summary").textContent = speed + " kelime/dk · " + correct + " doğru karakter · En uzun seri " + peak;
        get("hint").textContent = early ? "Erken biten tur rekora sayılmaz" : "Süre " + seconds.toFixed(1).replace(".", ",") + " sn";
        tone(record ? 880 : 580, .32);
        get("retry").focus({ preventScroll: true });
        if (get("retry").getBoundingClientRect().bottom > innerHeight) get("retry").scrollIntoView({ block: "nearest" });
    }
    function tick() {
        if (!root.classList.contains("active")) return reset(false);
        const elapsed = (performance.now() - started) / 1000;
        if (limit && elapsed >= limit) finish();
        else update(elapsed);
    }
    function type(event) {
        if (done || event.isComposing) return;
        if (input.value.length > text.length) input.value = input.value.slice(0, text.length);
        if (limit && started !== null && performance.now() - started >= limit * 1000) return finish();
        const value = input.value.normalize("NFC");
        if (value === previous) return;
        if (started === null) {
            started = performance.now();
            timer = setInterval(tick, 100);
            get("hint").textContent = "Enter ile erken bitir";
        }
        let first = 0;
        while (first < previous.length && previous[first] === value[first]) first++;
        for (let i = first; i < previous.length; i++) {
            if (previous[i] === text[i]) correct--;
            prompt.children[i].className = "";
        }
        if (first < previous.length) streak = 0;
        let miss = false;
        for (let i = first; i < value.length; i++) {
            const right = value[i] === text[i];
            attempts++;
            if (right) { correct++; peak = Math.max(peak, ++streak); }
            else { errors++; streak = 0; miss = true; }
            prompt.children[i].className = right ? "ty-ok" : "ty-bad";
        }
        const cap = keys.get(value.length < previous.length ? "⌫" : value.at(-1));
        if (cap) {
            cap.classList.add("ty-hit");
            setTimeout(() => cap.classList.remove("ty-hit"), 100);
        }
        previous = input.value = value;
        if (limit && text.length - value.length < 90) appendText();
        cursor();
        if (!limit && value.length >= text.length) return finish();
        tone(miss ? 130 : streak && streak % 10 === 0 ? 740 : 370);
        tick();
    }
    input.addEventListener("input", type);
    input.addEventListener("compositionend", type);
    input.addEventListener("blur", () => { if (!done && started !== null) get("hint").textContent = "Devam etmek için metne dokun"; });
    input.addEventListener("focus", () => { if (!done && started !== null) get("hint").textContent = "Enter ile erken bitir"; });
    for (const name of ["paste","drop","cut"]) input.addEventListener(name, event => event.preventDefault());
    input.addEventListener("beforeinput", event => {
        if (event.isComposing) return;
        if (event.inputType === "insertLineBreak") { event.preventDefault(); finish(true); return; }
        if (!["insertText","deleteContentBackward","insertCompositionText"].includes(event.inputType)) event.preventDefault();
        input.setSelectionRange(input.value.length, input.value.length);
    });
    input.addEventListener("keydown", event => {
        if (event.isComposing) return;
        if (event.key === "Enter") { event.preventDefault(); finish(true); }
        if (["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(event.key)) event.preventDefault();
    });
    input.addEventListener("click", () => input.setSelectionRange(input.value.length, input.value.length));
    document.addEventListener("keydown", event => {
        if (!root.classList.contains("active") || done || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.target !== get("volume") && event.target.closest("textarea,input,select,[contenteditable]")) return;
        if (/^[a-zA-ZıİğĞşŞüÜöÖçÇ]$/.test(event.key)) input.focus({ preventScroll: true });
    });
    for (const mode of modes) mode.onclick = () => {
        if (limit !== Number(mode.dataset.limit)) {
            limit = Number(mode.dataset.limit);
            for (const item of modes) item.setAttribute("aria-pressed", String(mode === item));
            reset();
        } else if (!done) input.focus({ preventScroll:true });
    };
    get("reset").onclick = () => reset();
    get("retry").onclick = () => reset();
    const slider = get("volume"), speaker = get("sound");
    const audioPanel = speaker.parentElement;
    function setVolume(value) {
        level = value;
        if (level > 0) lastLevel = level;
        speaker.setAttribute("aria-pressed", String(level > 0));
        slider.value = String(level);
        get("level").value = "%" + level;
        try { localStorage.setItem("omni.typing.volume", JSON.stringify({ level, lastLevel })); } catch {}
    }
    try {
        const saved = JSON.parse(localStorage.getItem("omni.typing.volume"));
        if (Number.isInteger(saved?.level) && saved.level >= 0 && saved.level <= 100) {
            if (Number.isInteger(saved.lastLevel) && saved.lastLevel > 0 && saved.lastLevel <= 100) lastLevel = saved.lastLevel;
            setVolume(saved.level);
        }
    } catch {}
    slider.oninput = () => setVolume(slider.valueAsNumber);
    slider.onchange = () => tone(600);
    let openOnTap = false;
    speaker.onpointerdown = event => {
        openOnTap = event.pointerType !== "mouse" && !audioPanel.matches(":focus-within");
    };
    speaker.onclick = event => {
        if (openOnTap && event.detail) {
            openOnTap = false;
            speaker.focus({ preventScroll: true });
            return;
        }
        setVolume(level ? 0 : lastLevel);
        tone(600);
    };
    audioPanel.addEventListener("pointerleave", event => {
        if (event.pointerType === "mouse" && !event.buttons && audioPanel.contains(document.activeElement)
            && !document.activeElement.matches(":focus-visible")) document.activeElement.blur();
    });
    document.addEventListener("pointerdown", event => {
        if (!audioPanel.contains(event.target) && audioPanel.contains(document.activeElement)) document.activeElement.blur();
    });
    get("full").hidden = !document.fullscreenEnabled;
    get("full").onclick = async () => {
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await root.requestFullscreen();
        } catch { get("hint").textContent = "Tam ekran açılamadı"; }
    };
    document.addEventListener("fullscreenchange", () => {
        const title = document.fullscreenElement === root ? "Tam ekrandan çık" : "Tam ekran";
        get("full").setAttribute("aria-label", title);
        get("full").title = title;
    });
    document.addEventListener("tool-activated", event => {
        if (event.detail.tool !== "typing" && started !== null && !done) reset(false);
    });
    new ResizeObserver(cursor).observe(prompt);
    reset(false);
})();
