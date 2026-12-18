(function initPasswordGameApp() {
    "use strict";

    const engine = window.PasswordGameEngine;
    const rules = window.PasswordGameRules;
    const utils = window.PasswordGameUtils;
    const panel = document.getElementById("password-game");
    if (!engine || !rules || !utils || !panel) return;

    const STORAGE_KEY = "omni-password-game-stats-v1";
    const get = (id) => document.getElementById(id);
    const elements = {
        play: get("password-game-play"),
        result: get("password-game-result"),
        time: get("password-game-time"),
        progress: get("password-game-progress"),
        errors: get("password-game-errors"),
        sound: get("password-game-sound"),
        input: get("password-game-input"),
        toggle: get("password-game-toggle"),
        length: get("password-game-length"),
        dial: panel.querySelector(".pg-dial"),
        volume: get("pg-volume"),
        finish: get("password-game-finish"),
        rules: get("password-game-rules"),
        resultKicker: get("password-game-result-kicker"),
        resultTitle: get("password-game-result-title"),
        resultCopy: get("password-game-result-copy"),
        resultRules: get("password-game-result-rules"),
        resultTime: get("password-game-result-time"),
        resultLength: get("password-game-result-length"),
        resultErrors: get("password-game-result-errors"),
        replay: get("password-game-replay"),
        share: get("password-game-share"),
        home: get("password-game-home"),
        shareStatus: get("password-game-share-status"),
        live: get("password-game-live"),
    };

    const defaultStats = Object.freeze({ totalGames: 0, completedGames: 0, bestRule: 0, fastestSeconds: 0, dailyStreak: 0, lastPlayedDate: "" });
    let stats = loadStats();
    let audioContext = null;
    let volume = 50;
    let muted = false;
    try {
        const saved = JSON.parse(localStorage.getItem("omni.vault.audio"));
        if (Number.isInteger(saved?.volume) && saved.volume > 0 && saved.volume <= 100) volume = saved.volume;
        muted = saved?.muted === true;
    } catch { /* Optional preference. */ }
    let game = createEmptyGame();

    function createEmptyGame() {
        return {
            active: false,
            context: null,
            unlocked: 1,
            errors: 0,
            startedAt: 0,
            elapsedSeconds: 0,
            timer: null,
            previousStatuses: new Map(),
            revealToken: 0,
            newRuleId: 1,
            brokenRuleIds: new Set(),
            resultData: null,
        };
    }

    function loadStats() {
        try {
            const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
            if (!parsed || typeof parsed !== "object") return { ...defaultStats };
            return {
                totalGames: Math.max(0, Number(parsed.totalGames) || 0),
                completedGames: Math.max(0, Number(parsed.completedGames) || 0),
                bestRule: Math.max(0, Math.min(30, Number(parsed.bestRule) || 0)),
                fastestSeconds: Math.max(0, Number(parsed.fastestSeconds) || 0),
                dailyStreak: Math.max(0, Number(parsed.dailyStreak) || 0),
                lastPlayedDate: typeof parsed.lastPlayedDate === "string" ? parsed.lastPlayedDate : "",
            };
        } catch {
            return { ...defaultStats };
        }
    }

    function saveStats() {
        const safeStats = {
            totalGames: stats.totalGames,
            completedGames: stats.completedGames,
            bestRule: stats.bestRule,
            fastestSeconds: stats.fastestSeconds,
            dailyStreak: stats.dailyStreak,
            lastPlayedDate: stats.lastPlayedDate,
        };
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(safeStats)); } catch { /* İstatistikler olmadan devam edilir. */ }
    }

    function updateDailyStreak() {
        const today = new Date();
        const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
        if (stats.lastPlayedDate === todayKey) return;
        const yesterday = new Date(today);
        yesterday.setDate(today.getDate() - 1);
        const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
        stats.dailyStreak = stats.lastPlayedDate === yesterdayKey ? stats.dailyStreak + 1 : 1;
        stats.lastPlayedDate = todayKey;
    }

    function createSeed() {
        if (window.crypto?.getRandomValues) {
            const values = new Uint32Array(2);
            window.crypto.getRandomValues(values);
            return `${values[0]}-${values[1]}`;
        }
        return `${Date.now()}-${Math.random()}`;
    }

    function createSolvableContext() {
        for (let attempt = 0; attempt < 12; attempt += 1) {
            const context = engine.createGameContext({ seed: createSeed() });
            if (engine.verifySolvable(context).solvable) return context;
        }
        return engine.createGameContext({ seed: "omni-guvenli-yedek" });
    }

    function startGame() {
        stopTimer();
        game = createEmptyGame();
        game.active = true;
        game.context = createSolvableContext();
        game.startedAt = Date.now();
        stats.totalGames += 1;
        updateDailyStreak();
        stats.bestRule = Math.max(stats.bestRule, 1);
        saveStats();

        elements.input.value = "";
        elements.input.type = "text";
        elements.toggle.textContent = "Gizle";
        elements.toggle.setAttribute("aria-pressed", "true");
        elements.result.hidden = true;
        elements.play.hidden = false;
        elements.shareStatus.textContent = "";
        updateSound();
        renderGame();
        game.timer = window.setInterval(updateTimer, 250);
        if (window.matchMedia("(pointer: fine)").matches) elements.input.focus({ preventScroll: true });
        playTone("new");
    }

    function stopTimer() {
        if (game.timer) window.clearInterval(game.timer);
        game.timer = null;
    }

    function updateTimer() {
        if (!game.active) return;
        game.elapsedSeconds = Math.floor((Date.now() - game.startedAt) / 1000);
        elements.time.textContent = utils.formatTime(game.elapsedSeconds);
    }

    function evaluateCurrent(countErrors) {
        const results = engine.evaluateRules(elements.input.value, game.context, game.unlocked);
        const broken = new Set();
        if (countErrors) {
            results.forEach((result) => {
                if (game.previousStatuses.get(result.id) === true && !result.passed) {
                    game.errors += 1;
                    broken.add(result.id);
                }
            });
        }
        results.forEach((result) => game.previousStatuses.set(result.id, result.passed));
        if (broken.size) playTone("error");
        game.brokenRuleIds = broken;
        return results;
    }

    function renderGame(results = evaluateCurrent(false)) {
        const length = utils.characters(elements.input.value).length;
        elements.length.textContent = `${length} karakter`;
        const passed = results.filter(result => result.passed).length;
        elements.progress.textContent = `${passed} / ${rules.length}`;
        elements.errors.textContent = String(game.errors);
        elements.dial.setAttribute("aria-valuenow", String(passed));
        elements.dial.style.setProperty("--turn", `${passed * 360 / rules.length}deg`);
        elements.dial.classList.toggle("is-open", passed === rules.length);
        elements.time.textContent = utils.formatTime(game.elapsedSeconds);
        renderRules(results);
        const allActivePass = results.length === game.unlocked && results.every((result) => result.passed);
        elements.finish.disabled = game.unlocked < 30 || !allActivePass;
    }

    function renderRules(results) {
        const resultMap = new Map(results.map((result) => [result.id, result.passed]));
        const fragment = document.createDocumentFragment();
        const visibleRules = rules.slice(0, game.unlocked).reverse();
        visibleRules.sort((first, second) => {
            const firstPassed = resultMap.get(first.id) === true;
            const secondPassed = resultMap.get(second.id) === true;
            if (firstPassed === secondPassed) return 0;
            return firstPassed ? 1 : -1;
        });
        visibleRules.forEach((rule) => {
            const passed = resultMap.get(rule.id) === true;
            const card = document.createElement("article");
            const icon = document.createElement("span");
            const copy = document.createElement("div");
            const number = document.createElement("span");
            const title = document.createElement("h4");
            const description = document.createElement("p");

            card.className = `password-game-rule${passed ? " is-passed" : ""}${rule.id === game.unlocked ? " is-latest" : ""}${rule.id === game.newRuleId ? " is-new" : ""}${game.brokenRuleIds.has(rule.id) ? " is-broken" : ""}`;
            card.dataset.ruleId = String(rule.id);
            icon.className = "password-game-rule-icon";
            icon.setAttribute("aria-hidden", "true");
            icon.textContent = passed ? "✓" : "×";
            copy.className = "password-game-rule-copy";
            number.textContent = `Kural ${rule.id}`;
            title.textContent = rule.title;
            description.textContent = rule.description(game.context);
            copy.append(number, title, description);

            if (rule.id === 15) copy.append(createColorPuzzle());
            card.append(icon, copy);
            fragment.append(card);
        });
        elements.rules.replaceChildren(fragment);
        if (game.newRuleId || game.brokenRuleIds.size) elements.rules.scrollTop = 0;
        game.newRuleId = 0;
        game.brokenRuleIds = new Set();
    }

    function createColorPuzzle() {
        const wrap = document.createElement("div");
        const swatch = document.createElement("span");
        wrap.className = "password-game-color-puzzle";
        swatch.className = "password-game-color-swatch";
        swatch.style.background = game.context.color.hex;
        swatch.setAttribute("aria-label", `${game.context.color.name} renk örneği`);
        wrap.append(swatch);
        game.context.colorOptions.forEach((color) => {
            const option = document.createElement("span");
            option.className = "password-game-color-option";
            option.textContent = color.hex;
            wrap.append(option);
        });
        return wrap;
    }

    function handlePasswordInput() {
        if (!game.active) return;
        game.revealToken += 1;
        const token = game.revealToken;
        const results = evaluateCurrent(true);
        renderGame(results);
        unlockNextRule(token);
    }

    function unlockNextRule(token) {
        if (!game.active || token !== game.revealToken || game.unlocked >= 30) return;
        const currentResults = engine.evaluateRules(elements.input.value, game.context, game.unlocked);
        if (!currentResults.every((result) => result.passed)) return;
        window.setTimeout(() => {
            if (!game.active || token !== game.revealToken) return;
            game.unlocked += 1;
            game.newRuleId = game.unlocked;
            stats.bestRule = Math.max(stats.bestRule, game.unlocked);
            saveStats();
            playTone("new");
            elements.live.textContent = `Kural ${game.unlocked} açıldı: ${rules[game.unlocked - 1].title}.`;
            const results = evaluateCurrent(false);
            renderGame(results);
            unlockNextRule(token);
        }, 220);
    }

    function showResult() {
        if (!game.context) return;
        stopTimer();
        game.active = false;
        game.elapsedSeconds = Math.floor((Date.now() - game.startedAt) / 1000);
        const passwordLength = utils.characters(elements.input.value).length;
        game.resultData = { completed: true, rules: 30, elapsedSeconds: game.elapsedSeconds, errors: game.errors, length: passwordLength };
        elements.input.value = "";
        elements.input.type = "password";

        {
            stats.completedGames += 1;
            stats.bestRule = 30;
            if (!stats.fastestSeconds || game.elapsedSeconds < stats.fastestSeconds) stats.fastestSeconds = game.elapsedSeconds;
        }
        saveStats();

        elements.play.hidden = true;
        elements.result.hidden = false;
        elements.resultKicker.textContent = "Oyun Tamamlandı";
        elements.resultTitle.textContent = "ŞİFRE USTASI!";
        elements.resultCopy.textContent = "Tüm kuralları aynı anda yerine getirmeyi başardın.";
        elements.resultRules.textContent = `${game.resultData.rules} / 30`;
        elements.resultTime.textContent = utils.formatTime(game.elapsedSeconds);
        elements.resultLength.textContent = String(passwordLength);
        elements.resultErrors.textContent = String(game.errors);
        elements.shareStatus.textContent = "";
        playTone("complete");
    }

    function finishGame() {
        if (!game.active || game.unlocked !== 30 || !engine.allRulesPass(elements.input.value, game.context)) return;
        showResult();
    }

    function createShareText() {
        const result = game.resultData;
        if (!result) return "";
        return `🔐 Şifre Oyunu\n\n${result.rules}/30 kuralı tamamladım!\n⏱ ${utils.formatTime(result.elapsedSeconds)}\n❌ ${result.errors} hata\n\nSen kaç kurala dayanabilirsin?`;
    }

    async function copyShareText(text) {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            return;
        }
        const helper = document.createElement("textarea");
        helper.value = text;
        helper.setAttribute("readonly", "");
        helper.style.position = "fixed";
        helper.style.opacity = "0";
        document.body.append(helper);
        helper.select();
        document.execCommand("copy");
        helper.remove();
    }

    async function shareResult() {
        const text = createShareText();
        if (!text) return;
        try {
            if (navigator.share) {
                await navigator.share({ title: "Şifre Oyunu", text });
                elements.shareStatus.textContent = "Sonuç paylaşıldı.";
                return;
            }
            await copyShareText(text);
            elements.shareStatus.textContent = "Sonuç panoya kopyalandı.";
        } catch (error) {
            if (error?.name !== "AbortError") elements.shareStatus.textContent = "Paylaşım tamamlanamadı.";
        }
    }

    function playTone(type) {
        if (muted) return;
        try {
            audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
            const oscillator = audioContext.createOscillator();
            const gain = audioContext.createGain();
            const frequencies = { new: 620, error: 180, complete: 840 };
            oscillator.frequency.value = frequencies[type] || 440;
            oscillator.type = type === "error" ? "triangle" : "sine";
            gain.gain.setValueAtTime(.0001, audioContext.currentTime);
            gain.gain.exponentialRampToValueAtTime(.035 * volume / 100, audioContext.currentTime + .01);
            gain.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + (type === "complete" ? .34 : .14));
            oscillator.connect(gain).connect(audioContext.destination);
            oscillator.start();
            oscillator.stop(audioContext.currentTime + (type === "complete" ? .35 : .15));
        } catch { /* Ses desteği yoksa oyun sessiz devam eder. */ }
    }

    function leaveGame() {
        game.revealToken += 1;
        stopTimer();
        elements.input.value = "";
        elements.input.type = "password";
        elements.play.hidden = true;
        elements.result.hidden = true;
        game.active = false;
        game.context = null;
    }

    elements.input.addEventListener("input", handlePasswordInput);
    elements.toggle.addEventListener("click", () => {
        const show = elements.input.type === "password";
        elements.input.type = show ? "text" : "password";
        elements.toggle.textContent = show ? "Gizle" : "Göster";
        elements.toggle.setAttribute("aria-pressed", String(show));
        elements.input.focus({ preventScroll: true });
    });
    function updateSound() {
        elements.sound.setAttribute("aria-pressed", String(!muted));
        elements.sound.setAttribute("aria-label", muted ? "Sesi aç" : "Sesi kapat");
        elements.volume.value = muted ? 0 : volume;
        elements.volume.nextElementSibling.textContent = "%" + elements.volume.value;
        try { localStorage.setItem("omni.vault.audio", JSON.stringify({ volume, muted })); } catch {}
    }

    elements.sound.addEventListener("click", () => {
        muted = !muted;
        updateSound();
        playTone("new");
    });
    elements.volume.addEventListener("input", () => {
        muted = elements.volume.valueAsNumber === 0;
        if (!muted) volume = elements.volume.valueAsNumber;
        updateSound();
    });
    elements.volume.addEventListener("change", () => playTone("new"));
    elements.finish.addEventListener("click", finishGame);
    elements.replay.addEventListener("click", startGame);
    elements.share.addEventListener("click", shareResult);
    elements.home.addEventListener("click", () => document.querySelector(".brand")?.click());
    document.addEventListener("tool-activated", (event) => {
        if (event.detail?.tool === "password-game") {
            if (!game.context) startGame();
        } else leaveGame();
    });
    document.querySelector(".brand")?.addEventListener("click", leaveGame);
    new MutationObserver(() => { if (!panel.classList.contains("active") && (game.active || elements.input.value)) leaveGame(); }).observe(panel, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("pagehide", leaveGame);
    window.addEventListener("pageshow", () => { if (panel.classList.contains("active") && !game.context) startGame(); });
    if (panel.classList.contains("active")) startGame();

}());
