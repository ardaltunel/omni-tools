(function registerRoulette(initialize) {
    "use strict";

    const panel = document.getElementById("roulette");
    if (!panel || !window.OmniRouletteCore || !window.OmniRouletteWheel
        || !window.OmniRouletteLayout || !window.OmniRouletteAudio || !window.OmniGameWallet) return;
    if (panel.classList.contains("active")) {
        initialize(panel, window.OmniRouletteCore);
        return;
    }
    function onActivation(event) {
        if (event.detail?.tool !== "roulette") return;
        document.removeEventListener("tool-activated", onActivation);
        initialize(panel, window.OmniRouletteCore);
    }
    document.addEventListener("tool-activated", onActivation);
})(function initializeRoulette(panel, core) {
    "use strict";

    const get = (name) => document.getElementById(`roulette-${name}`);
    const app = get("app");
    const table = get("table");
    const chips = get("chips");
    const status = get("status");
    const wallet = window.OmniGameWallet;
    const denominations = [1, 5, 25, 50, 100, 500, 1000, 5000, 10000];
    const layout = window.OmniRouletteLayout;
    const colors = { red: "Kırmızı", black: "Siyah", green: "Yeşil" };
    const format = new Intl.NumberFormat("tr-TR");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const initialWallet = wallet.read("roulette");
    const saved = initialWallet.snapshot || {};
    const wheel = window.OmniRouletteWheel.create(get("wheel"), { onRelease: spin });
    let walletBalance = initialWallet.balance;
    let walletRevision = initialWallet.revision;
    let walletBusy = false;
    let placingChip = false;
    const queuedChips = [];
    let walletOperation = Promise.resolve();
    let state = alignBalance(core.restoreState(saved.game) || core.createState(), walletBalance);
    let selectedChip = denominations.includes(saved.chip) ? saved.chip : 25;
    let muted = saved.muted === true;
    let soundVolume = Number.isFinite(saved.volume) ? Math.max(0, Math.min(1, saved.volume)) : 0.45;
    const audio = window.OmniRouletteAudio.create({ volume: soundVolume, muted });
    let spinToken = 0;
    let drag = null;
    let dragScrollFrame = 0;
    let ignoreChipClick = false;
    let tickTime = 0;
    let currentLayout = null;
    let classic = false;
    const mode = get("layout-mode");
    const moreChips = get("more-chips");
    let focusedBet = "straight:0";
    const tableButtons = buildTable();
    const farEdge = table.ownerDocument?.createElement("i");
    if (farEdge) {
        farEdge.className = "roulette-far-edge";
        farEdge.setAttribute("aria-hidden", "true");
        table.append(farEdge);
    }
    buildChips();
    mode?.addEventListener("click", () => {
        classic = !classic;
        applyTableLayout();
    });
    moreChips?.addEventListener("click", () => {
        app.classList.toggle("high-chips", !app.classList.contains("high-chips"));
        updateChipPage();
    });

    function updateChipPage() {
        if (!moreChips) return;
        const high = app.classList.contains("high-chips");
        const hiddenSelection = high !== (selectedChip >= 500);
        moreChips.textContent = (high ? "1–100" : "500+") + (hiddenSelection ? "\n✓ " + chipLabel(selectedChip) : "");
        moreChips.classList.toggle("is-selected", hiddenSelection);
        moreChips.setAttribute("aria-label", high ? "Küçük çipleri göster" : "Büyük çipleri göster");
    }
    app.classList.toggle("high-chips", selectedChip >= 500);
    updateChipPage();
    applyTableLayout();
    const tableObserver = new ResizeObserver(applyTableLayout);
    tableObserver.observe(table);

    function alignBalance(game, balance) {
        const available = Math.floor(balance);
        const bets = !game.pending && core.totalBet(game) > available ? {} : game.bets;
        const undoStack = game.undoStack.filter((entry) => Object.values(entry).reduce((sum, amount) => sum + amount, 0) <= available);
        const repeatIndex = game.repeatIndex < 0 ? -1 : undoStack.indexOf(game.undoStack[game.repeatIndex]);
        return { ...game, balance: available, bets, undoStack, repeatIndex };
    }

    function save(next = state, delta = 0, required = Math.max(0, -delta)) {
        if (walletBusy) return Promise.resolve(false);
        walletBusy = true;
        const revision = walletRevision;
        const snapshot = { game: core.serializeState(next), chip: selectedChip, muted, volume: soundVolume };
        render();
        walletOperation = wallet.commit("roulette", { revision, delta, required, snapshot }).then((result) => {
            walletBusy = false;
            walletBalance = result.balance;
            walletRevision = result.revision;
            if (!result.ok) {
                adoptSavedGame(alignBalance(core.restoreState(result.snapshot?.game) || core.createState(), walletBalance), result.snapshot || {});
                status.textContent = result.reason === "funds" ? "Ortak bakiyen bu bahis için yeterli değil." : "Oyun ortak cüzdandaki güncel kayıttan yenilendi.";
                return false;
            }
            state = alignBalance(core.restoreState(result.snapshot.game), walletBalance);
            render();
            return !syncSavedGame();
        }).catch(() => {
            walletBusy = false;
            syncSavedGame();
            render();
            status.textContent = "Ortak cüzdan güncellenemedi. Tekrar dene.";
            return false;
        });
        return walletOperation;
    }

    function adoptSavedGame(restored, snapshot) {
        spinToken += 1;
        clearResultStage();
        delete app.dataset.reveal;
        audio.stopSpin();
        wheel.cancel();
        cancelDrag();
        state = restored;
        selectedChip = denominations.includes(snapshot.chip) ? snapshot.chip : selectedChip;
        app.classList.toggle("high-chips", selectedChip >= 500);
        muted = snapshot.muted === true;
        soundVolume = Number.isFinite(snapshot.volume) ? Math.max(0, Math.min(1, snapshot.volume)) : soundVolume;
        audio.setMuted(muted);
        audio.setVolume(soundVolume);
        render();
        if (state.pending) animatePending();
        else {
            if (state.history[0]) wheel.showResult(state.history[0].number);
            status.textContent = "Oyun diğer sekmedeki kayıttan güncellendi.";
        }
    }

    function syncSavedGame() {
        if (walletBusy) return false;
        const current = wallet.read("roulette");
        const changed = current.revision !== walletRevision;
        const balanceChanged = current.balance !== walletBalance;
        walletBalance = current.balance;
        walletRevision = current.revision;
        if (changed) {
            adoptSavedGame(alignBalance(core.restoreState(current.snapshot?.game) || core.createState(), walletBalance), current.snapshot || {});
            return true;
        }
        const normalized = alignBalance(state, walletBalance);
        if (JSON.stringify(normalized) !== JSON.stringify(state)) {
            state = normalized;
            render();
        } else if (balanceChanged) render();
        return false;
    }

    function buildTable() {
        return layout.createLayout("landscape").spots.map((spot) => {
            const button = document.createElement("button");
            const label = document.createElement("span");
            const marker = document.createElement("span");
            button.type = "button";
            button.className = `roulette-table-bet${spot.kind === "junction" ? " roulette-junction" : ""}`;
            button.dataset.betId = spot.id;
            button.dataset.label = spot.label;
            button.dataset.betType = spot.type;
            button.tabIndex = spot.id === focusedBet ? 0 : -1;
            if (spot.color) button.dataset.color = spot.color;
            label.textContent = spot.shortLabel;
            marker.className = "roulette-stake-marker";
            marker.hidden = true;
            marker.setAttribute("aria-hidden", "true");
            button.append(label, marker);
            if (spot.type === "straight") {
                const pin = document.createElement("span");
                pin.className = "roulette-result-pin";
                pin.setAttribute("aria-hidden", "true");
                button.append(pin);
            }
            table.append(button);
            return button;
        });
    }

    // Keep direct taps separate from the precise line/corner targets of the classic table.
    function compactLayout() {
        const outside = ["low", "even", "black", "red", "odd", "high"];
        const spots = layout.createLayout("portrait").spots.filter(spot => spot.kind === "cell").map(spot => {
            const index = spot.numbers[0] - 1;
            const group = Number(spot.id.split(":")[1]) - 1;
            let col, row, width;
            if (spot.type === "straight" && index >= 0) {
                col = index % 6; row = 1 + Math.floor(index / 6); width = 1;
            } else if (spot.type === "straight") {
                col = 0; row = 0; width = 1.5;
            } else if (spot.type === "column") {
                col = (group + 1) * 1.5; row = 0; width = 1.5;
            } else if (spot.type === "dozen") {
                col = group * 2; row = 7; width = 2;
            } else {
                col = outside.indexOf(spot.id); row = 8; width = 1;
            }
            return { ...spot, x: col + width / 2, y: row + .5, width, height: 1,
                shortLabel: spot.type === "column" ? `${group + 1}. sütun` : spot.shortLabel };
        });
        return { orientation: "compact", width: 6, height: 9, unitWidth: 54, unitHeight: 46, aspectRatio: 6 / 9, spots };
    }

    function applyTableLayout() {
        const width = table.clientWidth || table.getBoundingClientRect().width;
        if (!width) return;
        // Match the CSS container, independent of the table insets.
        const shortLandscape = window.matchMedia("(orientation:landscape) and (max-height:520px) and (min-width:480px)").matches;
        const mobile = !shortLandscape && (app.clientWidth || width) <= 590;
        const lineBet = mobile && Object.keys(state.bets).some(id =>
            ["split", "street", "corner", "sixline", "trio", "firstfour"].includes(core.getBet(id)?.type));
        if (lineBet) classic = true;
        const orientation = mobile ? (classic ? "portrait" : "compact") : "landscape";
        if (mode) {
            mode.textContent = classic ? "Hızlı masa" : "Klasik masa";
            mode.disabled = !!lineBet || state.phase === "spinning";
            if (lineBet) mode.textContent = "Çizgi bahsi";
        }
        if (currentLayout?.orientation === orientation) return;
        cancelDrag();
        currentLayout = orientation === "compact" ? compactLayout() : layout.createLayout(orientation);
        table.dataset.orientation = orientation;
        table.style.aspectRatio = String(currentLayout.aspectRatio);
        const positions = new Map(currentLayout.spots.map((spot) => [spot.id, spot]));
        if (!positions.has(focusedBet)) focusedBet = "straight:0";
        tableButtons.forEach((button) => {
            const spot = positions.get(button.dataset.betId);
            button.hidden = !spot;
            if (!spot) return;
            button.tabIndex = spot.id === focusedBet ? 0 : -1;
            if (button.firstElementChild) button.firstElementChild.textContent = spot.shortLabel;
            button.style.left = `${(spot.x - spot.width / 2) / currentLayout.width * 100}%`;
            button.style.top = `${(spot.y - spot.height / 2) / currentLayout.height * 100}%`;
            button.style.width = `${spot.width / currentLayout.width * 100}%`;
            button.style.height = `${spot.height / currentLayout.height * 100}%`;
        });
    }

    function betAtPoint(event) {
        if (!currentLayout) return null;
        const bounds = table.getBoundingClientRect();
        let x = (event.clientX - bounds.left) / bounds.width;
        let y = (event.clientY - bounds.top) / bounds.height;
        // The projected row width grows linearly from the far rail to the near rail.
        // Measure the actual corners so zoom, CSS breakpoints and reduced motion agree.
        if (currentLayout.orientation === "landscape" && farEdge) {
            const ratio = farEdge.getBoundingClientRect().width / bounds.width;
            const width = ratio + y * (1 - ratio);
            if (!(width > 0)) return null;
            x = .5 + (x - .5) / width;
            y /= width;
        }
        return layout.hitTest(currentLayout, x * currentLayout.width, y * currentLayout.height)?.id || null;
    }

    function chipLabel(amount) {
        return amount >= 1000 && amount % 1000 === 0 ? `${amount / 1000}K` : format.format(amount);
    }

    function buildChips() {
        denominations.forEach((amount) => {
            const button = document.createElement("button");
            button.className = "roulette-chip";
            button.type = "button";
            button.dataset.rouletteChip = amount;
            button.setAttribute("aria-label", `${amount} kredilik çip`);
            button.title = `${format.format(amount)} sanal kredi`;
            button.textContent = chipLabel(amount);
            chips.append(button);
        });
    }

    function render() {
        const spinning = state.phase === "spinning" || walletBusy;
        wheel.setInteractive(!spinning && panel.classList.contains("active") && !document.hidden);
        app.dataset.phase = state.phase;
        if (table.ownerDocument) {
            applyTableLayout();
            updateChipPage();
        }
        get("balance").textContent = format.format(walletBalance);
        get("total").textContent = format.format(state.pending?.stake ?? core.totalBet(state)) + " kredi";
        const latest = state.history[0];
        const repeatedLayout = Object.keys(state.lastBets).length === Object.keys(state.bets).length
            && Object.entries(state.lastBets).every(([id, amount]) => state.bets[id] === amount);
        get("spin").disabled = spinning || !core.totalBet(state);
        get("undo").disabled = spinning || !state.undoStack.length;
        get("clear").disabled = spinning || !core.totalBet(state);
        get("repeat").disabled = spinning || !Object.keys(state.lastBets).length
            || repeatedLayout || Object.values(state.lastBets).reduce((sum, amount) => sum + amount, 0) > state.balance;
        const stake = core.totalBet(state);
        get("all-in").disabled = spinning || !stake || stake >= state.balance;
        get("refill").hidden = spinning || !wallet.canRefill();
        get("sound").disabled = walletBusy;
        get("volume").disabled = walletBusy;
        updateSoundControls();
        chips.querySelectorAll(".roulette-chip").forEach((button) => {
            const amount = Number(button.dataset.rouletteChip);
            const selected = amount === selectedChip;
            button.classList.toggle("is-selected", selected);
            button.setAttribute("aria-pressed", String(selected));
            button.disabled = spinning;
        });
        const activeBets = state.pending?.bets || state.bets;
        tableButtons.forEach((button) => {
            const id = button.dataset.betId;
            const bet = core.getBet(id);
            const amount = activeBets[id] || 0;
            const marker = button.querySelector(".roulette-stake-marker");
            button.disabled = spinning && !placingChip;
            marker.hidden = !amount;
            const { layers, count } = core.chipStack(state, id);
            const previousCount = Number(marker.dataset.count || 0);
            marker.dataset.count = String(count);
            marker.textContent = amount ? chipLabel(layers[0]) : "";
            if (amount && marker.style?.setProperty) {
                const denomination = value => denominations.findLast(unit => unit <= value) || 1;
                marker.dataset.rouletteChip = denomination(layers[0]);
                marker.style.setProperty("--stack", String(layers.length - 1));
                marker.style.setProperty("--label-size", Math.min(0.31, 1.12 / marker.textContent.length));
                layers.slice(1).forEach((value, index) => {
                    const layer = document.createElement("i");
                    layer.dataset.rouletteChip = denomination(value);
                    layer.style.setProperty("--layer", index + 1);
                    marker.append(layer);
                });
                if (count > 5) {
                    const badge = document.createElement("b");
                    badge.textContent = "×" + count;
                    marker.append(badge);
                }
                if (previousCount && count > previousCount && !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) {
                    marker.animate?.([{ transform: "translateY(-35%)" }, { transform: "translateY(4%)", offset: 0.72 },
                        { transform: "none" }], { duration: 170, easing: "ease-out" });
                }
            }
            button.classList.toggle("has-bet", amount > 0);
            button.classList.toggle("is-winner", Boolean(state.phase === "betting" && latest && id === `straight:${latest.number}`));
            const description = `${button.dataset.label}, ${bet.payoutMultiplier - 1}:1${amount ? `, bahis ${format.format(amount)} kredi, ${count} çip` : ""}`;
            button.setAttribute("aria-label", description);
            button.title = description;
        });
        renderHistory();
        highlightBet(null);
    }

    function updateSoundControls() {
        get("sound").setAttribute("aria-pressed", String(!muted));
        get("sound").setAttribute("aria-label", muted ? "Oyun seslerini aç" : "Oyun seslerini kapat");
        get("sound").title = muted ? "Sesi aç" : "Sesi kapat";
        get("sound").dataset.muted = String(muted || soundVolume === 0);
        get("volume").value = String(Math.round(soundVolume * 100));
        get("volume-value").textContent = `%${get("volume").value}`;
    }

    function renderHistory() {
        const latest = state.history[0];
        const newest = get("history-newest");
        newest.replaceChildren();
        if (latest) {
            const label = document.createElement("span");
            const number = document.createElement("span");
            label.className = "roulette-history-latest";
            label.textContent = "SON";
            label.setAttribute("aria-hidden", "true");
            number.className = "roulette-history-number";
            number.textContent = latest.number;
            number.setAttribute("aria-hidden", "true");
            newest.dataset.color = latest.color;
            newest.title = `${latest.number} · ${colors[latest.color]} · Ödeme ${format.format(latest.payout)} kredi`;
            newest.setAttribute("aria-label", `Son sonuç. ${newest.title}`);
            newest.append(label, number);
        }
        const entries = state.history.slice(1).map((entry) => {
            const item = document.createElement("li");
            const number = document.createElement("span");
            item.dataset.color = entry.color;
            number.className = "roulette-history-number";
            number.textContent = entry.number;
            number.setAttribute("aria-hidden", "true");
            item.append(number);
            item.title = `${entry.number} · ${colors[entry.color]} · Ödeme ${format.format(entry.payout)} kredi`;
            item.setAttribute("aria-label", item.title);
            return item;
        });
        const history = get("history");
        const newestId = String(latest?.id || "");
        history.replaceChildren(...entries);
        history.hidden = entries.length === 0;
        if (history.dataset.newest !== newestId) history.scrollLeft = 0;
        history.dataset.newest = newestId;
        get("history-row").hidden = !latest;
        get("history-row").dataset.hasPrevious = String(entries.length > 0);
        get("empty-history").hidden = Boolean(latest);
    }

    function highlightBet(id) {
        const bet = core.getBet(id);
        const numbers = bet?.numbers || [];
        const spot = currentLayout?.spots.find((candidate) => candidate.id === id);
        get("bet-preview").textContent = bet
            ? `${spot?.label || bet.label} · ${bet.payoutMultiplier - 1}:1 · ${format.format(selectedChip)} kredi`
            : "İç çizgilerde 2 veya 4, dış çizgide 3 veya 6 sayı.";
        tableButtons.forEach((button) => {
            const straight = core.getBet(button.dataset.betId);
            button.classList.toggle("is-covered", straight.type === "straight" && numbers.includes(straight.numbers[0]));
            button.classList.toggle("is-target", id === button.dataset.betId);
        });
    }

    function changeBet(update, message, chip = false) {
        if (walletBusy || syncSavedGame()) return false;
        const next = update(state);
        if (!next) {
            status.textContent = "Bu bahis için yeterli sanal kredi yok.";
            return false;
        }
        placingChip = chip;
        save(next).then((accepted) => {
            if (accepted) status.textContent = message;
            if (!chip) return;
            placingChip = false;
            if (!accepted || document.hidden || !panel.classList.contains("active")) queuedChips.length = 0;
            while (queuedChips.length && !placingChip) {
                const queued = queuedChips.shift();
                addBet(queued.id, queued.amount);
            }
        });
        return true;
    }

    function addBet(id, amount = selectedChip) {
        if (state.phase !== "betting" || !core.getBet(id)) return false;
        const bet = core.getBet(id);
        if (placingChip && walletBusy) {
            queuedChips.push({ id, amount });
            return true;
        }
        if (!changeBet((game) => core.addBet(game, id, amount), `${bet.label} bahsine ${format.format(amount)} kredi eklendi.`, true)) return false;
        playSound("chip");
        return true;
    }

    function playSound(kind) {
        if (muted || soundVolume === 0 || !panel.classList.contains("active") || document.hidden) return;
        audio.play(kind);
    }

    function clearResultStage() {
        delete app.dataset.resultStage;
        table.querySelector?.(".is-landing")?.classList.remove("is-landing");
    }

    async function presentResult(number, token) {
        const visible = () => token === spinToken && !document.hidden &&
            panel.classList.contains("active") && !motion.matches;
        if (!app.animate || !visible()) return;
        const target = tableButtons.find(button => button.dataset.betId === `straight:${number}`);
        app.dataset.resultStage = "pocket";
        status.textContent = `${number} · ${colors[core.getColor(number)]}`;
        await new Promise(resolve => window.setTimeout(resolve, 1050));
        if (!visible()) return;

        // Follow the actual camera transition, even when the viewport changes mid-spin.
        app.dataset.resultStage = "return";
        const camera = app.querySelector(".roulette-table-scroll");
        await Promise.allSettled(camera.getAnimations().map(animation => animation.finished));
        if (!visible()) return;

        app.dataset.resultStage = "drop";
        target.classList.add("is-landing");
        const pin = target.querySelector(".roulette-result-pin");
        await Promise.allSettled(pin.getAnimations().map(animation => animation.finished));
    }

    async function animatePending() {
        if (!state.pending) return;
        const pendingId = state.pending.id;
        const number = state.pending.number;
        const token = ++spinToken;
        delete app.dataset.reveal;
        status.textContent = "Bahisler kapandı. Çark ve top dönüyor…";
        render();
        if (panel.classList.contains("active") && !document.hidden && !motion.matches) audio.startSpin();
        let finished;
        let ballPhase = "orbiting";
        try {
            finished = await wheel.spin(number, {
                reducedMotion: motion.matches,
                onTick({ phase }) {
                    const now = performance.now();
                    if (phase !== ballPhase && (phase === "dropping" || phase === "pocket") && now - tickTime > 150) {
                        tickTime = now;
                        playSound("bounce");
                    }
                    ballPhase = phase;
                },
            });
        } catch {
            // The generated result still stands if a graphics device stops rendering.
            wheel.showResult(number);
        }
        await walletOperation;
        if (token !== spinToken || finished?.cancelled || state.pending?.id !== pendingId) return;
        audio.stopSpin();
        try {
            await presentResult(number, token);
        } catch {
            // Visual effects must never prevent settlement.
        }
        if (token !== spinToken || state.pending?.id !== pendingId) return;
        await walletOperation;
        if (token !== spinToken || syncSavedGame()) return;
        const settlement = core.settleSpin(state);
        if (!settlement) return;
        const accepted = await save(settlement.state, settlement.result.payout);
        if (token !== spinToken) return;
        clearResultStage();
        if (!accepted) return;
        get("wheel").setAttribute("aria-label", `Rulet çarkı. Sonuç ${number}, ${colors[core.getColor(number)]}.`);
        const result = settlement.result;
        status.textContent = `${number} · ${colors[core.getColor(number)]} · Ödeme ${format.format(result.payout)} kredi. Net ${result.net >= 0 ? "+" : "−"}${format.format(Math.abs(result.net))}.`;
        if (app.animate && !motion.matches) {
            app.dataset.reveal = "true";
            window.setTimeout(() => { if (token === spinToken) delete app.dataset.reveal; }, 2300);
        }
        playSound(result.net > 0 ? "win" : "lose");
    }

    function spin() {
        if (walletBusy || !panel.classList.contains("active") || document.hidden) return false;
        audio.unlock();
        if (syncSavedGame()) return false;
        if (state.phase !== "betting") return false;
        if (!core.totalBet(state)) {
            status.textContent = "Tur başlatmak için masaya çip yerleştir.";
            return false;
        }
        cancelDrag();
        try {
            const next = core.beginSpin(state);
            if (!next) return false;
            save(next, -next.pending.stake, next.pending.stake).then((accepted) => {
                if (!accepted) return;
                animatePending();
                if (app.getBoundingClientRect?.().top < -60) app.scrollIntoView({ block: "start", behavior: motion.matches ? "instant" : "smooth" });
            });
            return true;
        } catch {
            status.textContent = "Güvenli rastgele sayı üretimi kullanılamıyor. Güncel bir tarayıcıda tekrar dene.";
            return false;
        }
    }

    function startDrag(event) {
        const button = event.target.closest(".roulette-chip");
        if (!button || button.disabled || !event.isPrimary || event.button !== 0 || drag) return;
        audio.unlock();
        ignoreChipClick = false;
        const bounds = button.getBoundingClientRect();
        drag = {
            button, amount: Number(button.dataset.rouletteChip), pointerId: event.pointerId,
            x: event.clientX, y: event.clientY, clientX: event.clientX, clientY: event.clientY, ghost: null,
            width: bounds.width, height: bounds.height,
            offsetX: event.clientX - bounds.left, offsetY: event.clientY - bounds.top,
        };
        button.setPointerCapture(event.pointerId);
    }

    function moveDrag(event) {
        if (event.pointerId !== drag?.pointerId) return;
        drag.clientX = event.clientX;
        drag.clientY = event.clientY;
        if (!drag.ghost) {
            if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
            const ghost = drag.button.cloneNode(true);
            ghost.removeAttribute("id");
            ghost.classList.add("roulette-chip-ghost");
            ghost.setAttribute("aria-hidden", "true");
            ghost.tabIndex = -1;
            ghost.style.width = `${drag.width}px`;
            ghost.style.height = `${drag.height}px`;
            // A query container establishes a containing block for fixed descendants.
            // Keep the live chip in the viewport, outside the app's query containers.
            (document.fullscreenElement === app || app.classList.contains("expanded") ? app : document.body).append(ghost);
            drag.ghost = ghost;
            drag.button.classList.add("is-dragging");
        }
        drag.ghost.style.transform = `translate3d(${event.clientX - drag.offsetX}px, ${event.clientY - drag.offsetY}px, 0)`;
        previewDragBet();
        if (!dragScrollFrame) dragScrollFrame = requestAnimationFrame(scrollDrag);
    }

    function previewDragBet() {
        const target = betAtPoint(drag);
        if (drag.target === target) return;
        drag.target = target;
        highlightBet(target);
    }

    function scrollDrag() {
        dragScrollFrame = 0;
        if (!drag?.ghost) return;
        const edge = 64;
        const bottom = window.innerHeight - edge;
        const speed = drag.clientY < edge ? -Math.min(16, (edge - drag.clientY) / 3)
            : drag.clientY > bottom ? Math.min(16, (drag.clientY - bottom) / 3) : 0;
        if (!speed) return;
        const previous = window.scrollY;
        window.scrollBy({ top: speed, behavior: "instant" });
        if (window.scrollY === previous) return;
        previewDragBet();
        dragScrollFrame = requestAnimationFrame(scrollDrag);
    }

    function cancelDrag() {
        if (dragScrollFrame) cancelAnimationFrame(dragScrollFrame);
        dragScrollFrame = 0;
        if (!drag) return;
        const { button, ghost, pointerId } = drag;
        drag = null;
        ghost?.remove();
        button.classList.remove("is-dragging");
        if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
        highlightBet(null);
    }

    function finishDrag(event) {
        if (event.pointerId !== drag?.pointerId) return;
        const { ghost, amount } = drag;
        const target = betAtPoint(event);
        ignoreChipClick = Boolean(ghost);
        cancelDrag();
        if (ghost && target) {
            const previousChip = selectedChip;
            selectedChip = amount;
            if (!addBet(target, amount)) {
                selectedChip = previousChip;
                render();
            }
        }
    }

    chips.addEventListener("pointerdown", startDrag);
    chips.addEventListener("pointermove", moveDrag);
    chips.addEventListener("pointerup", finishDrag);
    for (const name of ["lostpointercapture", "pointercancel"]) {
        chips.addEventListener(name, (event) => {
            if (event.pointerId === drag?.pointerId) cancelDrag();
        });
    }
    chips.addEventListener("click", (event) => {
        const chip = event.target.closest(".roulette-chip");
        if (!chip || (event.detail > 0 && ignoreChipClick)) return;
        if (walletBusy || syncSavedGame()) return;
        selectedChip = Number(chip.dataset.rouletteChip);
        render();
        save();
        status.textContent = `${format.format(selectedChip)} kredilik çip seçildi. Bir bahis alanına dokun veya çipi sürükle.`;
    });
    table.addEventListener("click", (event) => {
        const button = event.target.closest(".roulette-table-bet");
        const id = event.detail === 0 ? button?.dataset.betId : betAtPoint(event);
        if (!id) return;
        audio.unlock();
        focusedBet = id;
        tableButtons.forEach((target) => { target.tabIndex = target.dataset.betId === id ? 0 : -1; });
        addBet(id);
    });
    table.addEventListener("pointermove", (event) => {
        if (!drag && state.phase === "betting" && event.pointerType !== "touch") highlightBet(betAtPoint(event));
    });
    table.addEventListener("pointerleave", () => { if (!drag) highlightBet(null); });
    table.addEventListener("focusin", (event) => {
        const button = event.target.closest(".roulette-table-bet");
        if (button) highlightBet(button.dataset.betId);
    });
    table.addEventListener("focusout", (event) => {
        if (!table.contains(event.relatedTarget)) highlightBet(null);
    });
    table.addEventListener("keydown", (event) => {
        const directions = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
        const direction = directions[event.key];
        const button = event.target.closest(".roulette-table-bet");
        if (!direction || !button || state.phase !== "betting") return;
        event.preventDefault();
        const start = currentLayout.spots.find((spot) => spot.id === button.dataset.betId);
        const candidates = currentLayout.spots.map((spot) => {
            const dx = (spot.x - start.x) * currentLayout.unitWidth;
            const dy = (spot.y - start.y) * currentLayout.unitHeight;
            const forward = dx * direction[0] + dy * direction[1];
            const sideways = Math.abs(dx * direction[1] - dy * direction[0]);
            return { spot, forward, distance: Math.hypot(dx, dy) + sideways * 3 };
        }).filter((candidate) => candidate.forward > 0.1).sort((a, b) => a.distance - b.distance);
        if (!candidates.length) return;
        focusedBet = candidates[0].spot.id;
        tableButtons.forEach((target) => {
            target.tabIndex = target.dataset.betId === focusedBet ? 0 : -1;
            if (target.tabIndex === 0) target.focus({ preventScroll: true });
        });
    });
    get("spin").addEventListener("click", spin);
    get("undo").addEventListener("click", () => changeBet(core.undoBet, "Son bahis değişikliği geri alındı."));
    get("clear").addEventListener("click", () => changeBet(core.clearBets, "Bahisler temizlendi."));
    get("repeat").addEventListener("click", () => changeBet(core.repeatBets, "Önceki turun bahisleri yerleştirildi."));
    get("all-in").addEventListener("click", () => {
        if (changeBet(core.allIn, "Tüm bakiye masada. Çarkı çevir veya geri al.")) playSound("chip");
    });
    get("refill").addEventListener("click", async () => {
        if (walletBusy) return;
        walletBusy = true;
        render();
        const result = await wallet.refill();
        walletBusy = false;
        syncSavedGame();
        render();
        status.textContent = result.ok ? "Ortak cüzdana 10.000 sanal kredi yüklendi." : "Ortak cüzdan şu anda yeniden doldurulamıyor.";
    });
    get("sound").addEventListener("click", () => {
        if (walletBusy || syncSavedGame()) return;
        audio.unlock();
        muted = !muted;
        audio.setMuted(muted);
        save();
        updateSoundControls();
        if (!muted) playSound("chip");
    });
    get("volume").addEventListener("input", (event) => {
        if (walletBusy) return;
        const nextVolume = Math.max(0, Math.min(1, Number(event.currentTarget.value) / 100));
        syncSavedGame();
        audio.unlock();
        soundVolume = nextVolume;
        audio.setVolume(soundVolume);
        updateSoundControls();
        save();
    });
    get("volume").addEventListener("change", () => playSound("chip"));
    get("volume").closest(".roulette-volume-control").addEventListener("pointerleave", (event) => {
        if (event.pointerType === "mouse" && event.currentTarget.contains(document.activeElement)) document.activeElement.blur();
    });
    function updateFull() {
        const active = document.fullscreenElement === app || app.classList.contains("expanded");
        get("full").title = active ? "Tam ekrandan çık" : "Tam ekran";
        get("full").setAttribute("aria-label", get("full").title);
        get("full").setAttribute("aria-pressed", String(active));
    }
    get("full").addEventListener("click", async () => {
        if (document.fullscreenElement === app) await document.exitFullscreen();
        else if (app.classList.contains("expanded")) app.classList.remove("expanded");
        else try { await app.requestFullscreen(); } catch { app.classList.add("expanded"); }
        updateFull();
    });
    document.addEventListener("fullscreenchange", updateFull);
    document.addEventListener("keydown", event => {
        if (!panel.classList.contains("active") || event.key !== "Escape") return;
        app.classList.remove("expanded");
        updateFull();
    });
    window.addEventListener("blur", cancelDrag);
    window.addEventListener("pagehide", cancelDrag);
    wallet.subscribe(syncSavedGame);
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) syncSavedGame();
        wheel.setInteractive(!walletBusy && !document.hidden && panel.classList.contains("active") && state.phase === "betting");
        if (document.hidden) {
            cancelDrag();
            audio.stopSpin();
        }
        else if (panel.classList.contains("active") && state.phase === "spinning" && !app.dataset.resultStage && !motion.matches) audio.startSpin();
    });
    new MutationObserver(() => {
        if (panel.classList.contains("active")) syncSavedGame();
        wheel.setInteractive(!walletBusy && panel.classList.contains("active") && !document.hidden && state.phase === "betting");
        if (!panel.classList.contains("active")) {
            cancelDrag();
            audio.stopSpin();
        } else if (state.phase === "spinning" && !app.dataset.resultStage && !motion.matches) audio.startSpin();
    })
        .observe(panel, { attributes: true, attributeFilter: ["class"] });

    render();
    if (state.pending) animatePending();
    else {
        if (state.history[0]) wheel.showResult(state.history[0].number);
        status.textContent = "Çip seç, bahsini yerleştir ve çarkı çevir.";
    }
});
