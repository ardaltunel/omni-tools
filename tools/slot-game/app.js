(function initializeSlotGame() {
    "use strict";

    const engine = window.OmniSlotGameEngine;
    const wallet = window.OmniGameWallet;
    const app = document.getElementById("slot-game-app");
    if (!engine || !wallet || !app) return;

    const WALLET_GAME_ID = "slot-game";
    const initialWallet = wallet.read(WALLET_GAME_ID);
    let walletRevision = initialWallet.revision;
    let walletPending = false;
    let pendingSettingsSave = false;
    let roundSerial = 0;
    let skippedSerial = -1;
    let finishStep = null;
    const elements = {
        autoButton: document.getElementById("slot-game-auto"),
        autoCount: document.getElementById("slot-game-auto-count"),
        autoCountMenu: document.getElementById("slot-game-auto-menu"),
        autoCountOptions: Array.from(document.querySelectorAll("[data-slot-auto-count]")),
        autoCountValue: document.getElementById("slot-game-auto-count-value"),
        balance: document.getElementById("slot-game-balance"),
        bet: document.getElementById("slot-game-bet"),
        betDown: document.getElementById("slot-game-bet-down"),
        betHud: document.getElementById("slot-game-bet-hud"),
        betUp: document.getElementById("slot-game-bet-up"),
        buyBonus: document.getElementById("slot-game-buy-bonus"),
        buyClose: Array.from(document.querySelectorAll("[data-slot-buy-close]")),
        buyConfirm: document.getElementById("slot-game-buy-confirm"),
        buyConfirmCost: document.getElementById("slot-game-buy-confirm-cost"),
        buyCost: document.getElementById("slot-game-buy-cost"),
        buyDialog: document.querySelector(".slot-game-buy-dialog"),
        buyModal: document.getElementById("slot-game-buy-modal"),
        cascadeCount: document.getElementById("slot-game-cascade-count"),
        celebration: document.getElementById("slot-game-celebration"),
        celebrationLabel: document.getElementById("slot-game-celebration-label"),
        celebrationValue: document.getElementById("slot-game-celebration-value"),
        collected: document.getElementById("slot-game-collected"),
        effects: document.getElementById("slot-game-effects"),
        freeMultiplier: document.getElementById("slot-game-free-multiplier"),
        freeSpins: document.getElementById("slot-game-free-spins"),
        freeStat: document.getElementById("slot-game-free-stat"),
        grid: document.getElementById("slot-game-grid"),
        machine: app.querySelector(".slot-game-machine"),
        message: document.getElementById("slot-game-message"),
        multiplierLegend: document.getElementById("slot-game-multiplier-legend"),
        paytable: document.getElementById("slot-game-paytable"),
        phase: document.getElementById("slot-game-phase"),
        phaseDot: document.getElementById("slot-game-phase-dot"),
        sound: document.getElementById("slot-game-sound"),
        volume: document.getElementById("slot-game-volume"),
        volumeValue: document.getElementById("slot-game-volume-value"),
        spin: document.getElementById("slot-game-spin"),
        spinSubtitle: document.getElementById("slot-game-spin-subtitle"),
        statusTitle: document.getElementById("slot-game-status-title"),
        turbo: document.getElementById("slot-game-turbo"),
        win: document.getElementById("slot-game-win"),
        winDetail: document.getElementById("slot-game-win-detail"),
    };

    const SYMBOL_ART = Object.freeze(Object.fromEntries(
        ['spark','orbit','moon','prism','bloom','sigil','rune','nova','gateway'].map(id =>
            [id, `<i class="slot-gem slot-gem-${id}" aria-hidden="true"></i>`])
    ));

    const saved = loadSavedState(initialWallet.snapshot);
    const state = engine.createState({
        balance: initialWallet.balance,
        bet: saved.bet,
        freeSpins: saved.freeSpins,
        freeMultiplier: saved.freeMultiplier,
        cycleWin: saved.cycleWin,
    });
    state.lastWin = saved.lastWin;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let currentGrid = engine.createGrid();
    let turboEnabled = saved.turboEnabled;
    let autoRemaining = 0;
    let autoCount = parseAutoCount(elements.autoCount.dataset.value);
    let nextSpinTimer = 0;
    let soundEnabled = saved.soundEnabled;
    let soundVolume = saved.soundVolume;
    let audioContext = null;
    const activeSounds = new Set();
    function silenceAudio() {
        activeSounds.forEach(source => { try { source.stop(); } catch {} });
        activeSounds.clear();
    }
    let presentationBusy = false;
    let durableRoundState = null;
    const volumeControl = elements.sound.closest('.slot-game-audio-controls');
    volumeControl.addEventListener('pointerleave', event => {
        if (event.pointerType === 'mouse' && volumeControl.contains(document.activeElement)) document.activeElement.blur();
    });
    let audioBus = null;
    app.addEventListener('pointerdown', () => getAudioContext(), { once: true });
    let buyModalOpen = false;

    function loadSavedState(snapshot) {
        const fallback = {
            balance: engine.STARTING_BALANCE,
            bet: 100,
            freeSpins: 0,
            freeMultiplier: 0,
            lastWin: 0,
            soundEnabled: true,
            soundVolume: 70,
            turboEnabled: false,
        };
        try {
            const value = snapshot && typeof snapshot === "object" ? snapshot : {};
            const freeSpins = Number.isInteger(value.freeSpins) && value.freeSpins >= 0 ? value.freeSpins : 0;
            return {
                balance: Number.isFinite(value.balance) && value.balance >= 0 ? value.balance : fallback.balance,
                bet: engine.BET_OPTIONS.includes(value.bet) ? value.bet : fallback.bet,
                freeSpins,
                cycleWin: Number.isFinite(value.cycleWin) ? value.cycleWin : 0,
                freeMultiplier: 0,
                lastWin: Number.isFinite(value.lastWin) && value.lastWin >= 0 ? value.lastWin : 0,
                soundEnabled: typeof value.soundEnabled === "boolean" ? value.soundEnabled : true,
                soundVolume: Number.isFinite(value.soundVolume) ? Math.min(100, Math.max(0, Math.round(value.soundVolume / 5) * 5)) : fallback.soundVolume,
                turboEnabled: typeof value.turboEnabled === "boolean" ? value.turboEnabled : false,
            };
        } catch {
            return fallback;
        }
    }

    function savedEnvelope(persisted) {
        return {
            version: 2,
            balance: persisted.balance,
            bet: persisted.bet,
            freeSpins: persisted.freeSpins,
            freeMultiplier: persisted.freeMultiplier,
            cycleWin: persisted.cycleWin,
            lastWin: persisted.lastWin,
            soundEnabled,
            soundVolume,
            turboEnabled,
        };
    }

    function adoptWallet(record) {
        const restored = loadSavedState(record.snapshot);
        finishStep?.();
        roundSerial += 1;
        window.clearTimeout(nextSpinTimer);
        nextSpinTimer = 0;
        autoRemaining = 0;
        durableRoundState = null;
        presentationBusy = false;
        pendingSettingsSave = false;
        Object.assign(state, engine.createState({
            balance: record.balance, bet: restored.bet,
            cycleWin: restored.cycleWin, freeSpins: restored.freeSpins, freeMultiplier: restored.freeMultiplier,
        }), { lastWin: restored.lastWin });
        walletRevision = record.revision;
        soundEnabled = restored.soundEnabled;
        soundVolume = restored.soundVolume;
        turboEnabled = restored.turboEnabled;
        elements.machine.classList.remove("is-spinning", "is-hit");
        elements.celebration.hidden = true;
        elements.turbo.setAttribute("aria-pressed", String(turboEnabled));
        elements.turbo.classList.toggle("is-active", turboEnabled);
        elements.turbo.querySelector("small").textContent = turboEnabled ? "Açık" : "Kapalı";
        updateSoundButton();
        updateHud();
    }

    function syncWallet() {
        if (walletPending) return false;
        const record = wallet.read(WALLET_GAME_ID);
        if (record.revision !== walletRevision) {
            adoptWallet(record);
            return true;
        }
        state.balance = record.balance;
        if (durableRoundState) durableRoundState.balance = record.balance;
        return false;
    }

    function handleWalletChange() {
        if (walletPending) return;
        const changedGame = syncWallet();
        updateHud();
        if (changedGame) syncVisibility();
    }

    async function commitCheckpoint(checkpoint, delta, required = 0) {
        if (walletPending) return { ok: false, reason: "busy" };
        walletPending = true;
        updateControls();
        try {
            const result = await wallet.commit(WALLET_GAME_ID, {
                revision: walletRevision, delta: engine.roundMoney(delta), required,
                snapshot: savedEnvelope(checkpoint),
            });
            if (result.ok) {
                walletRevision = result.revision;
                checkpoint.balance = result.balance;
            } else adoptWallet(wallet.read(WALLET_GAME_ID));
            return result;
        } catch {
            adoptWallet(wallet.read(WALLET_GAME_ID));
            return { ok: false, reason: "storage" };
        } finally {
            walletPending = false;
            syncWallet();
            updateControls();
        }
    }

    async function saveState() {
        if (walletPending || presentationBusy || state.isSpinning) {
            pendingSettingsSave = true;
            return;
        }
        pendingSettingsSave = false;
        await commitCheckpoint(state, 0);
        if (pendingSettingsSave) saveState();
    }

    function flushSettingsSave() {
        if (pendingSettingsSave) saveState();
    }

    function getAudioContext() {
        if (!soundEnabled || soundVolume <= 0) return null;
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;
        if (!audioContext) {
            try { audioContext = new AudioContextClass(); } catch { return null; }
            audioBus = audioContext.createGain();
            audioBus.connect(audioContext.destination);
        }
        audioBus.gain.setTargetAtTime(soundVolume / 100, audioContext.currentTime, .025);
        if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
        return audioContext;
    }

    function scheduleTone(context, options) {
        const startAt = context.currentTime + (options.delay || 0);
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = options.type || "sine";
        oscillator.frequency.setValueAtTime(options.frequency, startAt);
        if (options.endFrequency) {
            oscillator.frequency.exponentialRampToValueAtTime(options.endFrequency, startAt + options.duration);
        }
        gain.gain.setValueAtTime(0.0001, startAt);
        gain.gain.exponentialRampToValueAtTime(options.volume ?? 0.035, startAt + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, startAt + options.duration);
        oscillator.connect(gain);
        gain.connect(audioBus);
        oscillator.start(startAt);
        oscillator.stop(startAt + options.duration + 0.02);
        activeSounds.add(oscillator);
        oscillator.onended = () => { activeSounds.delete(oscillator); oscillator.disconnect(); gain.disconnect(); };
    }

    function playSound(cue, detail = 0) {
        if ((presentationBusy && skippedSerial === roundSerial) || document.hidden || !document.getElementById("slot-game").classList.contains("active")) return;
        const context = getAudioContext();
        if (!context) return;
        const play = (frequency, delay, duration, volume, endFrequency) =>
            scheduleTone(context, { frequency, delay, duration, volume, endFrequency });
        const scale = [392, 440, 523.25, 587.33, 659.25, 784];
        function bell(hz, delay, length, level) {
            play(hz, delay, length, level);
            play(hz * 2, delay + .008, length * .45, level * .16);
            play(hz, delay + .105, length * .8, level * .16);
        }
        if (cue === "land") {
            const note = scale[detail];
            play(note * .62, 0, .115, .028, note);
            play(note / 2, 0, .098, .019, 104);
        } else if (cue === "spin") {
            play(185, 0, .32, .022, 555);
            play(245, .06, .28, .016, 740);
        } else if (cue === "pop") {
            [330,494,392,587,659].forEach((hz,i) => play(hz, i * .037, .14, .022, hz * 2.1));
        } else if (cue === "cascade") {
            const root = scale[Math.min(detail, 5)];
            [1,1.25,1.5].forEach((ratio,i) => bell(root * ratio, i * .07, .4, .024));
        } else if (cue === "miss") {
            play(246,0,.18,.01,196);
        } else {
            const melody = {
                toggle: [523,659], win: [523,659,784,1047],
                multiplier: [392,587,784,988], free: [440,523,659,784,659,1047],
                big: [392,494,587,784,988,1175], mega: [330,392,523,659,784,1047,784,1319]
            }[cue] || [];
            melody.forEach((hz,i) => bell(hz, i * .093, .52, .027));
            if (melody.length >= 4) play(melody[0]/2, 0, .72, .027);
        }
    }

    function updateSoundButton() {
        const audible = soundEnabled && soundVolume > 0;
        elements.sound.setAttribute("aria-pressed", String(audible));
        elements.sound.setAttribute("aria-label", audible ? "Oyun sesini kapat" : "Oyun sesini aç");
        elements.volume.value = String(soundVolume);
        elements.volumeValue.textContent = `${soundVolume}%`;
        elements.volume.setAttribute("aria-valuetext", `${soundVolume}%`);
    }

    function formatCredit(value) {
        return new Intl.NumberFormat("tr-TR", {
            minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
            maximumFractionDigits: 2,
        }).format(value);
    }

    function symbolLabel(cell) {
        if (cell.kind === "scatter") return "Lolipop bonus sembolü";
        if (cell.kind === "multiplier") return `${cell.value} kat çarpan küresi`;
        return engine.SYMBOLS.find((symbol) => symbol.id === cell.id)?.label || "Sembol";
    }

    function symbolMarkup(cell) {
        if (cell.kind === "multiplier") {
            return `<span class="slot-game-multiplier-value" data-digits="${String(cell.value).length}"><strong>${cell.value}</strong><small>x</small></span>`;
        }
        return `<span class="slot-game-symbol-art">${SYMBOL_ART[cell.id] || SYMBOL_ART.spark}</span>`;
    }

    // Keep the outgoing board separate so only the result is exposed to screen readers.
    function clearBoard(previous, fast) {
        const layer = document.createElement("div");
        layer.className = "slot-outgoing";
        layer.setAttribute("aria-hidden", "true");
        layer.append(...previous);
        elements.grid.append(layer);
        previous.forEach((cell, index) => {
            const column = index % engine.COLUMNS;
            const row = Math.floor(index / engine.COLUMNS);
            const animation = cell.animate([
                { transform: "translateY(0)", opacity: 1 },
                { transform: "translateY(-7%) scale(1.025,.98)", offset: .22, easing: "cubic-bezier(.44,0,.78,.58)" },
                { transform: "translateY(515%) scale(.94,1.08)", opacity: 0 }
            ], { duration: fast ? 88 : 340, delay: column * (fast ? 9 : 52) + (engine.ROWS - row - 1) * (fast ? 1 : 7), fill: "both" });
            if (column === engine.COLUMNS - 1 && row === 0) animation.onfinish = () => layer.remove();
        });
    }

    function dropJewels(previous, grid, incoming) {
        const board = elements.grid;
        if (skippedSerial === roundSerial || reducedMotion.matches || !board.animate || !incoming.size) return;
        const fast = turboEnabled;
        const full = incoming.size === engine.ROWS * engine.COLUMNS;
        const cells = Array.from(board.children);
        const starts = new Map(previous.map(cell => [cell.dataset.uid, Number(cell.dataset.row)]));
        if (full && previous.length) clearBoard(previous, fast);
        // A new jewel starts immediately above the surviving stack, in its own slot.
        const gaps = grid[0].map((_, col) => grid.filter(row => incoming.has(row[col].uid)).length);
        const serial = roundSerial;
        cells.forEach((cell, index) => {
            const col = index % engine.COLUMNS;
            const row = Math.floor(index / engine.COLUMNS);
            const jewel = grid[row][col];
            const distance = incoming.has(jewel.uid) ? gaps[col] : row - starts.get(cell.dataset.uid);
            if (!(distance > 0)) return;
            const wave = full ? 175 + col * 48 : col * 19;
            const delay = wave + (engine.ROWS - row - 1) * 14;
            const duration = 340 + Math.sqrt(distance) * 95;
            const tilt = ((row * 7 + col * 5) % 9) - 4;
            const animation = cell.animate([
                { transform: `translateY(-${100 * distance}%) rotate(${tilt}deg)`, easing: "cubic-bezier(.36,.02,.73,.46)" },
                { transform: "translateY(4%) scale(1.085,.90)", offset: .65, easing: "cubic-bezier(.18,.76,.35,1)" },
                { transform: "translateY(-6%) scale(.98,1.035)", offset: .79, easing: "ease-in-out" },
                { transform: "translateY(.7%) scale(1.012,.985)", offset: .92 },
                { transform: "none" }
            ], { delay: delay * (fast ? .19 : 1), duration: duration * (fast ? .25 : 1), fill: "backwards" });
            if (full && row === engine.ROWS - 1 && (!fast || col === engine.COLUMNS - 1)) {
                animation.onfinish = () => {
                    if (cell.isConnected && serial === roundSerial) playSound("land", col);
                };
            }
        });
    }

    function renderGrid(grid, options = {}) {
        elements.grid.querySelector(".slot-outgoing")?.remove();
        elements.grid.classList.toggle("is-fast", turboEnabled);
        const previous = Array.from(elements.grid.children);
        elements.grid.innerHTML = grid.map((row, rowIndex) => row.map((cell, columnIndex) => `
            <div class="slot-game-cell is-${cell.kind} symbol-${cell.id}"
                role="gridcell" data-row="${rowIndex}" data-column="${columnIndex}" data-uid="${cell.uid}"
                aria-label="${symbolLabel(cell)}">
                ${symbolMarkup(cell)}
            </div>
        `).join("")).join("");
        dropJewels(previous, grid, new Set(options.incomingUids || []));
    }

    function renderReferencePanels() {
        elements.multiplierLegend.innerHTML = engine.MULTIPLIER_VALUES
            .map((value) => `<span class="is-${value}">${value}x</span>`)
            .join("");

        elements.paytable.innerHTML = engine.SYMBOLS.slice().reverse().map((symbol) => `
            <div class="slot-game-pay-row">
                <span class="slot-game-pay-icon symbol-${symbol.id}">${SYMBOL_ART[symbol.id]}</span>
                <span>${symbol.label}</span>
                <strong>${symbol.pays.map(formatCredit).join(" / ")}×</strong>
            </div>
        `).join("");
    }

    function updateHud(summary = null) {
        state.balance = wallet.read(WALLET_GAME_ID).balance;
        const bonusCost = engine.bonusBuyCost(state.bet);
        elements.balance.textContent = formatCredit(state.balance);
        elements.bet.textContent = formatCredit(state.bet);
        elements.betHud.textContent = formatCredit(state.bet);
        elements.win.textContent = formatCredit(state.lastWin);
        elements.freeSpins.textContent = String(state.freeSpins);
        app.classList.toggle("bonus-round", state.freeSpins > 0 || summary?.mode === "free");
        elements.freeMultiplier.textContent = "Toplam " + formatCredit(state.cycleWin);
        elements.buyCost.textContent = formatCredit(bonusCost);
        elements.buyConfirmCost.textContent = formatCredit(bonusCost);
        elements.freeStat.classList.toggle("is-active", state.freeSpins > 0 || summary?.mode === "free");

        if (summary?.totalWin > 0) {
            elements.winDetail.textContent = summary.appliedMultiplier > 1
                ? `${formatCredit(summary.baseWin)} × ${summary.appliedMultiplier}`
                : `${summary.mode === "free" ? "Ücretsiz dönüş" : "Dönüş"} kazancı`;
        } else {
            elements.winDetail.textContent = state.isSpinning
                ? "Semboller düşüyor"
                : state.lastWin > 0
                    ? "Son dönüş kazancı"
                    : "Dönüş için hazır";
        }
        updateControls();
    }

    function updateControls() {
        const sequencePending = Boolean(nextSpinTimer) || presentationBusy || walletPending;
        const betLocked = state.isSpinning || state.freeSpins > 0 || autoRemaining > 0 || sequencePending || buyModalOpen;
        const autoCountLocked = state.isSpinning || autoRemaining > 0 || state.freeSpins > 0 || sequencePending || buyModalOpen;
        const bonusUnavailable = state.balance < engine.bonusBuyCost(state.bet);
        const betIndex = engine.BET_OPTIONS.indexOf(state.bet);
        elements.betDown.disabled = betLocked || betIndex <= 0;
        elements.betUp.disabled = betLocked || betIndex >= engine.BET_OPTIONS.length - 1;
        elements.spin.disabled = !presentationBusy && (state.isSpinning || autoRemaining > 0 || sequencePending || buyModalOpen);
        elements.spin.setAttribute("aria-label", presentationBusy ? "Animasyonu geç" : "Dönüş başlat");
        elements.spin.classList.toggle("can-skip", presentationBusy);
        elements.autoCount.disabled = autoCountLocked;
        elements.autoCountOptions.forEach((option) => { option.disabled = autoCountLocked; });
        if (autoCountLocked) closeAutoCountMenu();
        elements.autoButton.disabled = autoRemaining === 0 && (state.isSpinning || state.freeSpins > 0 || sequencePending || buyModalOpen);
        elements.buyBonus.disabled = betLocked || bonusUnavailable;
        elements.buyBonus.classList.toggle("is-unavailable", bonusUnavailable);
        elements.buyBonus.title = bonusUnavailable ? "Bu bahis için sanal bakiye yetersiz" : "10 ücretsiz dönüş ödülünü satın al";
        elements.buyConfirm.disabled = presentationBusy || !engine.canBuyBonus(state);
        elements.autoButton.textContent = autoRemaining > 0 ? `Durdur · ${formatAutoCount(autoRemaining)}` : "Otomatik";
        elements.autoButton.classList.toggle("is-active", autoRemaining > 0);
        elements.spinSubtitle.textContent = state.freeSpins > 0
            ? `${state.freeSpins} ücretsiz`
            : autoRemaining > 0
                ? `${formatAutoCount(autoRemaining)} otomatik`
                : "Başlat";
    }

    function setPhase(label, active = false) {
        elements.phase.textContent = label;
        elements.phaseDot.classList.toggle("is-active", active);
        app.dataset.phase = active ? "spinning" : "idle";
    }

    function setStatus(title, message) {
        elements.statusTitle.textContent = title;
        elements.message.textContent = message;
    }

    function closeAutoCountMenu(returnFocus = false) {
        if (elements.autoCountMenu.hidden) return;
        elements.autoCountMenu.hidden = true;
        elements.autoCount.setAttribute("aria-expanded", "false");
        if (returnFocus) elements.autoCount.focus();
    }

    function openAutoCountMenu() {
        if (elements.autoCount.disabled) return;
        elements.autoCountMenu.hidden = false;
        elements.autoCount.setAttribute("aria-expanded", "true");
        elements.autoCountOptions.find((option) => parseAutoCount(option.dataset.slotAutoCount) === autoCount)?.focus();
    }

    function setAutoCount(value) {
        const nextValue = parseAutoCount(value);
        if (![10, 25, 50, 100, Infinity].includes(nextValue)) return;
        autoCount = nextValue;
        elements.autoCount.dataset.value = Number.isFinite(autoCount) ? String(autoCount) : "infinite";
        elements.autoCountValue.textContent = formatAutoCount(autoCount);
        elements.autoCountOptions.forEach((option) => {
            option.setAttribute("aria-checked", String(parseAutoCount(option.dataset.slotAutoCount) === autoCount));
        });
        closeAutoCountMenu(true);
    }

    function parseAutoCount(value) {
        return value === "infinite" ? Infinity : Number(value) || 100;
    }

    function formatAutoCount(value) {
        return Number.isFinite(value) ? String(value) : "Sonsuz";
    }

    function timing(normal, turbo) {
        if (reducedMotion.matches) return 20;
        return turboEnabled ? turbo : normal;
    }

    function wait(milliseconds) {
        if (skippedSerial === roundSerial) return Promise.resolve();
        return new Promise(resolve => {
            const timer = window.setTimeout(finish, milliseconds);
            function finish() {
                clearTimeout(timer);
                finishStep = null;
                resolve();
            }
            finishStep = finish;
        });
    }

    function skipPresentation() {
        if (!presentationBusy) return;
        skippedSerial = roundSerial;
        finishStep?.();
        stage.querySelectorAll(".sugar-flying").forEach(el => el.remove());
        elements.grid.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
        elements.effects.replaceChildren();
    }

    const counterFormat = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
    function countCredits(target, start, end, duration) {
        if (skippedSerial === roundSerial || reducedMotion.matches || document.hidden || start === end) {
            target.textContent = formatCredit(end);
            return Promise.resolve();
        }
        return new Promise(resolve => {
            const began = performance.now();
            let frame;
            const timer = setTimeout(finish, duration + 60);
            function finish() {
                clearTimeout(timer);
                cancelAnimationFrame(frame);
                target.textContent = formatCredit(end);
                finishStep = null;
                resolve();
            }
            function tick(now) {
                const progress = Math.min(1, Math.max(0, (now - began) / duration));
                if (progress >= 1) return finish();
                const amount = start + (end - start) * (1 - (1 - progress) ** 2);
                target.textContent = counterFormat.format(Math.floor(amount * 100) / 100);
                frame = requestAnimationFrame(tick);
            }
            finishStep = finish;
            tick(began);
        });
    }

    function openBonusModal() {
        if (syncWallet() || walletPending) return;
        if (!engine.canBuyBonus(state)) {
            setStatus("Ödül alınamıyor", `${formatCredit(engine.bonusBuyCost(state.bet))} sanal kredi gerekli.`);
            return;
        }
        buyModalOpen = true;
        elements.buyModal.hidden = false;
        updateControls();
        window.requestAnimationFrame(() => elements.buyDialog.focus());
    }

    function closeBonusModal(returnFocus = true) {
        if (!buyModalOpen) return;
        buyModalOpen = false;
        elements.buyModal.hidden = true;
        updateControls();
        if (returnFocus) elements.buyBonus.focus();
    }

    function createBonusTriggerGrid() {
        const grid = engine.createGrid();
        grid.forEach((row, rowIndex) => {
            row.forEach((cell, columnIndex) => {
                if (cell.kind !== "scatter") return;
                const symbol = engine.SYMBOLS[(rowIndex * engine.COLUMNS + columnIndex) % engine.SYMBOLS.length];
                grid[rowIndex][columnIndex] = engine.createCell("regular", symbol.id);
            });
        });
        [
            [0, 1],
            [1, 4],
            [3, 0],
            [4, 5],
        ].forEach(([row, column]) => {
            grid[row][column] = engine.createCell("scatter", "gateway");
        });
        return grid;
    }

    async function purchaseBonus() {
        if (!buyModalOpen || presentationBusy || walletPending || syncWallet()) return;
        const checkpoint = structuredClone(state);
        const purchase = engine.buyBonus(checkpoint);
        if (!purchase) {
            closeBonusModal(false);
            setStatus("Ödül alınamadı", "Sanal bakiyeni ve etkin oyun durumunu kontrol et.");
            updateHud();
            return;
        }

        presentationBusy = true;
        const serial = ++roundSerial;
        const receipt = await commitCheckpoint(checkpoint, -purchase.cost, purchase.cost);
        if (!receipt.ok || serial !== roundSerial) {
            closeBonusModal(false);
            presentationBusy = false;
            setStatus("Ödül alınamadı", "Ortak bakiyeyi ve güncel oyun kaydını kontrol ederek tekrar dene.");
            updateHud();
            return;
        }
        Object.assign(state, checkpoint);
        closeBonusModal(false);
        stopAuto();
        try {
            currentGrid = createBonusTriggerGrid();
            const incomingUids = currentGrid.flat().map((cell) => cell.uid);
            elements.collected.querySelector("strong").textContent = "x1";
            elements.collected.classList.remove("is-powered");
            elements.cascadeCount.textContent = "4 lolipop";
            setPhase("Ödül satın alındı", true);
            setStatus("Bonus açılıyor", `${formatCredit(purchase.cost)} sanal kredi karşılığında ${purchase.freeSpins} ücretsiz dönüş hazırlanıyor…`);
            elements.machine.classList.add("is-spinning");
            renderGrid(currentGrid, { incomingUids });
            playSound("spin");
            updateHud();
            await wait(timing(1080, 245));
            if (serial !== roundSerial) return;
            elements.machine.classList.remove("is-spinning");
            elements.grid.querySelectorAll(".is-scatter").forEach((cell) => cell.classList.add("is-feature-trigger"));
            createBurst(30);
            await wait(timing(460, 100));
            if (serial !== roundSerial) return;
            await showCelebration("ÖDÜL AÇILDI", `${purchase.freeSpins} ÜCRETSİZ DÖNÜŞ`, "free");
            if (serial !== roundSerial) return;
            setPhase("Bonus başladı");
            setStatus("Bonus başladı", `Satın alınan ${purchase.freeSpins} ücretsiz dönüş otomatik olarak başlıyor.`);
        } catch (error) {
            console.error("Slot Game bonus presentation error:", error);
        } finally {
            if (serial !== roundSerial) return;
            presentationBusy = false;
            elements.machine.classList.remove("is-spinning");
            elements.celebration.hidden = true;
            updateHud();
            flushSettingsSave();
            scheduleNextSpin(timing(700, 160));
        }
    }

    function createBurst(amount = 18) {
        if (skippedSerial === roundSerial || reducedMotion.matches) return;
        elements.effects.replaceChildren();
        const fragment = document.createDocumentFragment();
        for (let index = 0; index < amount; index += 1) {
            const particle = document.createElement("i");
            particle.style.setProperty("--particle-x", `${10 + (Math.random() * 80)}%`);
            particle.style.setProperty("--particle-y", `${12 + (Math.random() * 76)}%`);
            particle.style.setProperty("--particle-shift", `${-70 + (Math.random() * 140)}px`);
            particle.style.setProperty("--particle-delay", `${Math.random() * 140}ms`);
            fragment.appendChild(particle);
        }
        elements.effects.appendChild(fragment);
        elements.effects.classList.remove("is-bursting");
        void elements.effects.offsetWidth;
        elements.effects.classList.add("is-bursting");
    }

    function markWinningCells(positions) {
        positions.forEach(({ row, column }) => {
            elements.grid.querySelector(`[data-row="${row}"][data-column="${column}"]`)?.classList.add("is-winning");
        });
    }

    function markExplodingCells(positions) {
        if (skippedSerial === roundSerial) return;
        playSound("pop");
        const colors = ["#ffdf31", "#956cff", "#73ee69", "#ff4b54", "#5cdfff", "#ff446a", "#f561c1", "#ee6eff"];
        const fragment = document.createDocumentFragment();
        for (const { row, column } of positions) {
            const cell = elements.grid.children[row * engine.COLUMNS + column];
            cell.classList.add("is-exploding");
            if (reducedMotion.matches || turboEnabled) continue;
            const color = colors[engine.SYMBOLS.findIndex(symbol => cell.classList.contains("symbol-" + symbol.id))];
            for (let i = 0; i < 6; i++) {
                const chip = document.createElement("b");
                chip.className = "sugar-chip";
                const angle = (i + row * .23 + column * .47) * Math.PI / 3;
                const radius = 5 + i % 3;
                chip.style.left = (column + .5) * 100 / engine.COLUMNS + "%";
                chip.style.top = (row + .5) * 100 / engine.ROWS + "%";
                chip.style.setProperty("--dx", Math.cos(angle) * radius + "cqmin");
                chip.style.setProperty("--dy", Math.sin(angle) * radius + "cqmin");
                chip.style.setProperty("--c", color || "#ff9ee3");
                fragment.append(chip);
            }
        }
        elements.effects.replaceChildren(fragment);
    }

    async function collectOrbs(result, summary, serial) {
        if (!result.multiplierTotal || summary.mode !== "free") return;
        const counter = elements.collected.querySelector("strong");
        let sum = 0;
        for (const { uid, value } of result.collectedMultipliers) {
            const cell = elements.grid.querySelector(`[data-uid="${uid}"]`);
            cell?.classList.add("is-collected");
            if (cell && skippedSerial !== serial && !reducedMotion.matches) {
                const from = cell.getBoundingClientRect();
                const to = counter.getBoundingClientRect();
                const dx = to.left + to.width / 2 - from.left - from.width / 2;
                const dy = to.top + to.height / 2 - from.top - from.height / 2;
                const orb = document.createElement("span");
                orb.className = "sugar-flying";
                orb.textContent = "×" + value;
                // Move above the grid clip using stage-local coordinates.
                const rect = stage.getBoundingClientRect();
                stage.append(orb);
                orb.style.left = from.left + from.width / 2 - rect.left + "px";
                orb.style.top = from.top + from.height / 2 - rect.top + "px";
                const flight = orb.animate([{transform:"scale(.7)"}, {transform:`translate(${dx*.48}px,${dy*.48-42}px) scale(1.16)`},
                    {transform:`translate(${dx}px,${dy}px) scale(.55)`, opacity:0}], { duration:timing(350,90), easing:"ease-in-out" });
                flight.onfinish = flight.oncancel = () => orb.remove();
                playSound("multiplier");
                await wait(timing(330,85));
                if (serial !== roundSerial) return;
            }
            sum += value;
            counter.textContent = "×" + sum;
        }
        elements.collected.classList.add("is-powered");
        if (summary.baseWin > 0 && skippedSerial !== serial) {
            setPhase(formatCredit(summary.baseWin) + " × " + sum, true);
            await wait(timing(520,130));
        }
    }

    async function animateRound(result, context, summary, serial = roundSerial) {
        const allInitialUids = result.initialGrid.flat().map((cell) => cell.uid);
        elements.machine.classList.add("is-spinning");
        renderGrid(result.initialGrid, { incomingUids: allInitialUids });
        setPhase(context.mode === "free" ? "Ücretsiz dönüş" : "Dönüyor", true);
        setStatus(context.mode === "free" ? "Ücretsiz dönüş" : "Dönüyor", "Şekerler düşüyor…");
        await wait(timing(1080, 245));
        if (serial !== roundSerial) return;
        elements.machine.classList.remove("is-spinning");

        let runningBaseWin = 0;
        for (const step of result.steps) {
            elements.cascadeCount.textContent = `Zincirleme düşüş ${step.index}`;
            setPhase(`Zincir ${step.index}`, true);
            runningBaseWin = engine.roundMoney(runningBaseWin + step.cascadeWin);
            if (skippedSerial === serial) break;
            setStatus(step.wins.map(win => win.count + " " + win.label).join(" · "), formatCredit(step.cascadeWin));
            const tag = document.createElement("span");
            tag.className = "sugar-award";
            tag.textContent = "+" + formatCredit(step.cascadeWin);
            elements.effects.replaceChildren(tag);
            elements.winDetail.textContent = `${step.wins.map((win) => `${win.count} ${win.label}`).join(" · ")}`;
            markWinningCells(step.removedPositions);
            playSound("cascade", step.index);
            elements.machine.classList.add("is-hit");
            if (!reducedMotion.matches) elements.win.animate?.([
                { scale: "1" }, { scale: "1.12", color: "#fff5b7", offset: .35 }, { scale: "1" }
            ], { duration: timing(420, 100), easing: "ease-in-out" });
            await countCredits(elements.win, runningBaseWin - step.cascadeWin, runningBaseWin, timing(505, 125));
            if (serial !== roundSerial) return;
            markExplodingCells(step.removedPositions);
            await wait(timing(375, 105));
            if (serial !== roundSerial) return;
            elements.effects.replaceChildren();
            elements.machine.classList.remove("is-hit");
            renderGrid(step.nextGrid, { incomingUids: step.incomingUids });
            await wait(timing(730, 195));
            if (serial !== roundSerial) return;
        }

        if (!result.steps.length) {
            elements.cascadeCount.textContent = "Zincirleme düşüş 0";
            await wait(timing(260, 60));
            if (serial !== roundSerial) return;
        }
        currentGrid = result.finalGrid;
        renderGrid(currentGrid);
        await collectOrbs(result, summary, serial);
        if (serial !== roundSerial) return;
        await countCredits(elements.win, runningBaseWin, summary.totalWin, timing(490, 130));
    }

    async function showCelebration(label, value, tier = "big", serial = roundSerial) {
        if (skippedSerial === serial) return;
        elements.celebration.dataset.tier = tier;
        elements.celebrationLabel.textContent = label;
        const numeric = typeof value === "number";
        elements.celebrationValue.textContent = numeric ? "0" : value;
        elements.celebrationValue.style.setProperty("--digits", numeric ? formatCredit(value).length : value.length);
        elements.celebration.hidden = false;
        elements.celebration.classList.remove("is-visible");
        void elements.celebration.offsetWidth;
        elements.celebration.classList.add("is-visible");
        playSound(tier === "epic" ? "mega" : tier);
        createBurst(tier === "mega" ? 34 : 24);
        if (numeric && !reducedMotion.matches) {
            for (let i = 0; i < 22; i++) {
                const coin = document.createElement("b");
                coin.className = "sugar-coin";
                coin.style.left = ((i % 2 ? 79 : 1) + (i * 7) % 17) + "%";
                coin.style.animationDelay = (i * 71) + "ms";
                elements.effects.append(coin);
            }
        }
        if (numeric) {
            const duration = tier === "epic" ? 2700 : tier === "mega" ? 2100 : 1500;
            await countCredits(elements.celebrationValue, 0, value, timing(duration, 430));
            if (serial !== roundSerial) return;
        }
        await wait(reducedMotion.matches ? 950 : timing(1050, 360));
        if (serial !== roundSerial) return;
        elements.celebration.classList.remove("is-visible");
        await wait(timing(180, 30));
        if (serial !== roundSerial) return;
        elements.celebration.hidden = true;
        elements.effects.replaceChildren();
    }

    function scheduleNextSpin(delay) {
        if (nextSpinTimer) window.clearTimeout(nextSpinTimer);
        nextSpinTimer = 0;
        if (!document.getElementById('slot-game').classList.contains('active') || document.hidden) return;
        nextSpinTimer = window.setTimeout(() => {
            nextSpinTimer = 0;
            updateControls();
            if (!document.getElementById('slot-game').classList.contains('active') || document.hidden) return;
            if (walletPending) scheduleNextSpin(delay);
            else runSpin();
        }, delay);
        updateControls();
    }

    function stopAuto() {
        autoRemaining = 0;
        if (nextSpinTimer && state.freeSpins === 0) {
            window.clearTimeout(nextSpinTimer);
            nextSpinTimer = 0;
        }
        updateControls();
    }

    function syncVisibility() {
        syncWallet();
        if (!document.getElementById('slot-game').classList.contains('active') || document.hidden) {
            skipPresentation();
            autoRemaining = 0;
            window.clearTimeout(nextSpinTimer);
            nextSpinTimer = 0;
            updateControls();
        } else if (state.freeSpins > 0 && !state.isSpinning && !presentationBusy && !nextSpinTimer) {
            scheduleNextSpin(timing(850, 180));
        }
    }
    document.addEventListener('tool-activated', syncVisibility);
    document.addEventListener('visibilitychange', syncVisibility);

    async function runSpin() {
        if (state.isSpinning || nextSpinTimer || presentationBusy || walletPending || buyModalOpen || syncWallet()) return;
        const willUsePaidSpin = state.freeSpins === 0;
        let adjustedBet = null;
        if (willUsePaidSpin && state.balance < state.bet) {
            adjustedBet = engine.reduceBetToBalance(state);
        }
        if (adjustedBet) {
            setPhase("Bahis ayarlandı");
            setStatus("Bahis bakiyene uyarlandı", `${formatCredit(adjustedBet.previousBet)} yerine ${formatCredit(adjustedBet.bet)} sanal krediyle dönüş başlatılıyor.`);
        }
        const checkpoint = structuredClone(state);
        const context = engine.startRound(state);
        if (!context) {
            stopAuto();
            setPhase("Bakiye yetersiz");
            setStatus("Bahis bakiyeyi aşıyor", "Oynamaya devam etmek için daha düşük bir bahis seç.");
            updateHud();
            return;
        }

        presentationBusy = true;
        const serial = ++roundSerial;
        let roundCommitted = false;
        if (willUsePaidSpin && autoRemaining > 0) autoRemaining -= 1;

        try {
            const cellFactory = context.mode === "free" ? engine.createFreeSpinCell : engine.createRandomCell;
            const initialGrid = engine.createGrid(Math.random, cellFactory);
            const result = engine.resolveCascades(initialGrid, context.bet, Math.random, { cellFactory, mode: context.mode });
            durableRoundState = structuredClone(state);
            const summary = engine.settleRound(durableRoundState, result, context);
            const cost = context.mode === "paid" ? context.bet : 0;
            const receipt = await commitCheckpoint(durableRoundState, summary.totalWin - cost, cost);
            if (!receipt.ok || serial !== roundSerial) {
                presentationBusy = false;
                durableRoundState = null;
                stopAuto();
                setPhase("Dönüş başlamadı");
                setStatus("Oyun kaydı güncellendi", "Ortak bakiye veya bu oyunun kaydı değişti. Güncel durumdan tekrar döndürebilirsin.");
                updateHud();
                return;
            }
            roundCommitted = true;
            playSound("spin");
            elements.celebration.hidden = true;
            elements.collected.querySelector("strong").textContent = "x1";
            elements.collected.classList.remove("is-powered");
            elements.cascadeCount.textContent = "Zincirleme düşüş 0";
            updateHud();
            await animateRound(result, context, summary, serial);
            if (serial !== roundSerial) return;
            Object.assign(state, durableRoundState);
            durableRoundState = null;
            updateHud(summary);
            if (summary.totalWin > 0) setPhase(summary.maxWin ? "Kazanç sınırı" : "Kazandın");

            if (summary.awardedFreeSpins > 0) {
                elements.grid.querySelectorAll(".is-scatter").forEach(cell => cell.classList.add("is-feature-trigger"));
                const extra = summary.mode === "free";
                await showCelebration(extra ? "EK DÖNÜŞ" : "ÜCRETSİZ DÖNÜŞLER",
                    `${extra ? "+" : ""}${summary.awardedFreeSpins} DÖNÜŞ`, "free");
                if (serial !== roundSerial) return;
            }

            const winRatio = summary.totalWin / context.bet;
            if (summary.maxWin || winRatio >= 100) {
                await showCelebration(summary.maxWin ? "AZAMİ KAZANÇ" : "DEVASA KAZANÇ", summary.totalWin, "epic");
            } else if (winRatio >= 50) {
                await showCelebration("MEGA KAZANÇ", summary.totalWin, "mega");
            } else if (winRatio >= 20) {
                await showCelebration("BÜYÜK KAZANÇ", summary.totalWin, "big");
            } else if (summary.totalWin > 0) {
                playSound("win");
            } else if (!summary.awardedFreeSpins) {
                playSound("miss");
            }

            if (serial !== roundSerial) return;
            if (summary.awardedFreeSpins > 0) {
                const message = summary.mode === "free" ? "+5 ek dönüş" : "Bonus başladı";
                setPhase(message);
                setStatus(message, `${summary.scatterCount} lolipop ${summary.awardedFreeSpins} ücretsiz dönüş kazandırdı.`);
            } else if (summary.totalWin > 0) {
                setPhase(summary.mode === "free" ? "Bonus kazancı" : "Kazandın");
                setStatus("Kazandın", `${result.steps.length} zincirleme düşüş sonunda ${formatCredit(summary.totalWin)} sanal kredi kazandın.`);
            } else if (summary.freeSessionEnded) {
                setPhase("Bonus bitti");
                setStatus("Bonus bitti", "Ücretsiz dönüşler tamamlandı.");
            } else {
                setPhase("Tekrar dene");
                setStatus("Eşleşme yok", "Bu dönüşte eşleşme yok. Yeni bir dizilim için tekrar döndür.");
            }

            if (summary.freeSessionEnded && !summary.maxWin) {
                await showCelebration("BONUS TOPLAMI", summary.cycleWin, "free");
                if (serial !== roundSerial) return;
                setPhase("Bonus bitti");
                setStatus("Toplam " + formatCredit(summary.cycleWin), "Bonus tamamlandı.");
            }
            if (result.capped) {
                setStatus("Zincirleme düşüş sınırı", "Uzun zincir güvenli şekilde tamamlandı ve kazancın hesabına eklendi.");
            }

        } catch (error) {
            if (serial !== roundSerial) return;
            Object.assign(state, durableRoundState || (roundCommitted ? state : checkpoint));
            durableRoundState = null;
            state.isSpinning = false;
            stopAuto();
            elements.machine.classList.remove('is-spinning', 'is-hit');
            elements.celebration.hidden = true;
            setPhase("Oyun durdu");
            setStatus(roundCommitted ? "Dönüş sonucu kaydedildi" : "Dönüş tamamlanamadı", roundCommitted
                ? "Kazanç ve ücretsiz dönüşler ortak hesaba işlendi. Oyuna devam edebilirsin."
                : "Beklenmeyen bir sorun oluştu. Lütfen tekrar dene.");
            console.error("Slot Game spin error:", error);
            presentationBusy = false;
            updateHud();
            flushSettingsSave();
            return;
        }

        presentationBusy = false;
        updateHud();
        flushSettingsSave();
        if (state.freeSpins > 0) {
            scheduleNextSpin(timing(850, 180));
        } else if (autoRemaining > 0) {
            scheduleNextSpin(timing(720, 150));
        }
    }

    function changeBet(direction) {
        if (presentationBusy || walletPending || nextSpinTimer || autoRemaining > 0 || buyModalOpen || syncWallet()) return;
        const currentIndex = engine.BET_OPTIONS.indexOf(state.bet);
        const nextIndex = Math.min(engine.BET_OPTIONS.length - 1, Math.max(0, currentIndex + direction));
        if (engine.setBet(state, engine.BET_OPTIONS[nextIndex])) {
            setStatus("Bahis güncellendi", `${formatCredit(state.bet)} sanal krediyle oynamaya hazırsın.`);
            updateHud();
            saveState();
        }
    }

    elements.spin.addEventListener("click", () => presentationBusy ? skipPresentation() : runSpin());
    elements.grid.parentElement.addEventListener("click", skipPresentation);
    elements.buyBonus.addEventListener("click", openBonusModal);
    elements.buyConfirm.addEventListener("click", purchaseBonus);
    elements.buyClose.forEach((button) => button.addEventListener("click", () => closeBonusModal()));
    elements.sound.addEventListener("click", () => {
        soundEnabled = !(soundEnabled && soundVolume > 0);
        if (soundEnabled) {
            if (soundVolume === 0) soundVolume = 70;
            updateSoundButton();
            playSound("toggle");
        } else {
            silenceAudio();
            updateSoundButton();
        }
        saveState();
    });
    elements.volume.addEventListener("input", () => {
        soundVolume = Math.min(100, Math.max(0, Number(elements.volume.value) || 0));
        if (audioBus) audioBus.gain.setTargetAtTime(soundVolume / 100, audioContext.currentTime, .025);
        soundEnabled = soundVolume > 0;
        if (!soundEnabled) silenceAudio();
        updateSoundButton();
        saveState();
    });
    elements.volume.addEventListener("change", () => {
        if (soundEnabled && soundVolume > 0) playSound("toggle");
    });
    elements.betDown.addEventListener("click", () => changeBet(-1));
    elements.betUp.addEventListener("click", () => changeBet(1));
    elements.turbo.addEventListener("click", () => {
        turboEnabled = !turboEnabled;
        elements.turbo.setAttribute("aria-pressed", String(turboEnabled));
        elements.turbo.classList.toggle("is-active", turboEnabled);
        elements.turbo.querySelector("small").textContent = turboEnabled ? "Açık" : "Kapalı";
        saveState();
    });
    elements.autoCount.addEventListener("click", () => {
        if (elements.autoCountMenu.hidden) openAutoCountMenu();
        else closeAutoCountMenu();
    });
    elements.autoCountOptions.forEach((option) => {
        option.addEventListener("click", () => setAutoCount(option.dataset.slotAutoCount));
    });
    elements.autoButton.addEventListener("click", () => {
        if (autoRemaining > 0) {
            stopAuto();
            setStatus("Otomatik dönüş durduruldu", "Devam eden dönüş tamamlandıktan sonra seri sona erecek.");
            return;
        }
        autoRemaining = autoCount;
        closeAutoCountMenu();
        const autoSpinMessage = Number.isFinite(autoRemaining)
            ? `${autoRemaining} dönüşlük seri başladı. İstediğin anda durdurabilirsin.`
            : "Sonsuz dönüş serisi başladı. İstediğin anda durdurabilirsin.";
        setStatus("Otomatik dönüş etkin", autoSpinMessage);
        updateControls();
        runSpin();
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && buyModalOpen) {
            event.preventDefault();
            closeBonusModal();
            return;
        }
        if (event.key === "Escape" && !elements.autoCountMenu.hidden) {
            event.preventDefault();
            closeAutoCountMenu(true);
            return;
        }
        if (event.code !== "Space" || event.ctrlKey || event.metaKey || event.altKey) return;
        if (!document.getElementById("slot-game")?.classList.contains("active")) return;
        if (buyModalOpen || guide?.open) return;
        const focus = document.activeElement;
        if (focus !== elements.spin && (focus?.matches("button,select,input,textarea,a") || focus?.isContentEditable)) return;
        event.preventDefault();
        if (event.repeat) return;
        if (presentationBusy) skipPresentation();
        else runSpin();
    });
    document.addEventListener("pointerdown", (event) => {
        if (!elements.autoCountMenu.hidden && !event.target.closest(".slot-game-auto-picker")) closeAutoCountMenu();
    });

    const stage = document.querySelector(".sugar-stage");
    const guide = document.querySelector(".sugar-help");
    const full = document.querySelector(".sugar-full");
    document.querySelector(".sugar-info")?.addEventListener("click", () => guide.showModal());
    full?.addEventListener("click", async () => {
        if (document.fullscreenElement === stage) await document.exitFullscreen();
        else if (stage.classList.contains("expanded")) stage.classList.remove("expanded");
        else try { await stage.requestFullscreen(); } catch { stage.classList.add("expanded"); }
        updateFull();
    });
    function updateFull() {
        const expanded = document.fullscreenElement === stage || stage.classList.contains("expanded");
        full.setAttribute("aria-label", expanded ? "Tam ekrandan çık" : "Tam ekran");
        full.setAttribute("aria-pressed",String(expanded));
    }
    document.addEventListener("fullscreenchange", updateFull);
    document.addEventListener("keydown",event=>{
        if(event.key==="Escape" && stage?.classList.contains("expanded") && !guide.open && !event.defaultPrevented){
            stage.classList.remove("expanded");
            updateFull();
        }
    });
    renderReferencePanels();
    renderGrid(currentGrid);
    elements.turbo.setAttribute("aria-pressed", String(turboEnabled));
    elements.turbo.classList.toggle("is-active", turboEnabled);
    elements.turbo.querySelector("small").textContent = turboEnabled ? "Açık" : "Kapalı";
    updateSoundButton();
    updateHud();
    wallet.subscribe(handleWalletChange);
    window.addEventListener("pagehide", saveState);
    syncVisibility();
})();
