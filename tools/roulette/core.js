(function initRouletteCore(root, factory) {
    "use strict";

    const core = factory();
    if (typeof module === "object" && module.exports) module.exports = core;
    else root.OmniRouletteCore = core;
})(typeof globalThis !== "undefined" ? globalThis : window, function createRouletteCore() {
    "use strict";

    const STARTING_BALANCE = 10000;
    const HISTORY_LIMIT = 20;
    const UNDO_LIMIT = 50;
    const VISIBLE_CHIPS = 12;
    const SNAPSHOT_VERSION = 1;
    const WHEEL_ORDER = Object.freeze([
        0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10,
        5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26,
    ]);
    const RED_NUMBERS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

    function validNumber(number) {
        return Number.isInteger(number) && number >= 0 && number <= 36;
    }

    function getColor(number) {
        if (!validNumber(number)) return null;
        if (number === 0) return "green";
        return RED_NUMBERS.has(number) ? "red" : "black";
    }

    const POCKETS = Object.freeze(WHEEL_ORDER.map((number) => Object.freeze({ number, color: getColor(number) })));

    function defineBets() {
        const bets = [];
        const add = (type, numbers, multiplier, id = `${type}:${numbers.join("-")}`, label = numbers.join(" / ")) => {
            bets.push(Object.freeze({ id, type, numbers: Object.freeze(numbers), payoutMultiplier: multiplier, label }));
        };
        for (let number = 0; number <= 36; number += 1) add("straight", [number], 36);
        for (let number = 1; number <= 3; number += 1) add("split", [0, number], 18);
        for (let first = 1; first <= 34; first += 3) {
            add("street", [first, first + 1, first + 2], 12);
            for (let column = 0; column < 2; column += 1) add("split", [first + column, first + column + 1], 18);
            if (first > 31) continue;
            add("sixline", Array.from({ length: 6 }, (_, offset) => first + offset), 6);
            for (let column = 0; column < 3; column += 1) add("split", [first + column, first + column + 3], 18);
            for (let column = 0; column < 2; column += 1) {
                add("corner", [first + column, first + column + 1, first + column + 3, first + column + 4], 9);
            }
        }
        add("trio", [0, 1, 2], 12);
        add("trio", [0, 2, 3], 12);
        add("firstfour", [0, 1, 2, 3], 9);
        for (let index = 1; index <= 3; index += 1) {
            add("dozen", Array.from({ length: 12 }, (_, offset) => (index - 1) * 12 + offset + 1), 3, `dozen:${index}`, `${index}. 12`);
            add("column", Array.from({ length: 12 }, (_, offset) => index + offset * 3), 3, `column:${index}`, `${index}. sütun`);
        }
        const nonzero = Array.from({ length: 36 }, (_, index) => index + 1);
        add("red", nonzero.filter((number) => RED_NUMBERS.has(number)), 2, "red", "Kırmızı");
        add("black", nonzero.filter((number) => !RED_NUMBERS.has(number)), 2, "black", "Siyah");
        add("even", nonzero.filter((number) => number % 2 === 0), 2, "even", "Çift");
        add("odd", nonzero.filter((number) => number % 2 === 1), 2, "odd", "Tek");
        add("low", nonzero.slice(0, 18), 2, "low", "1–18");
        add("high", nonzero.slice(18), 2, "high", "19–36");
        return Object.freeze(bets);
    }

    const BET_DEFINITIONS = defineBets();
    const BETS_BY_ID = new Map(BET_DEFINITIONS.map((bet) => [bet.id, bet]));

    function getBet(id) {
        return BETS_BY_ID.get(id) || null;
    }

    function isMoney(amount) {
        return Number.isSafeInteger(amount) && amount >= 0;
    }

    function sumBets(bets) {
        return Object.values(bets).reduce((sum, amount) => sum + amount, 0);
    }

    function readBets(value) {
        if (!value || typeof value !== "object" || Array.isArray(value)) return null;
        const bets = {};
        for (const [id, amount] of Object.entries(value)) {
            if (!getBet(id) || !isMoney(amount) || amount === 0) return null;
            bets[id] = amount;
        }
        return isMoney(sumBets(bets)) ? bets : null;
    }

    function evaluateBets(bets, number) {
        const winningBets = [];
        let payout = 0;
        for (const [id, amount] of Object.entries(bets)) {
            const bet = getBet(id);
            if (bet.numbers.includes(number)) {
                const betPayout = amount * bet.payoutMultiplier;
                payout += betPayout;
                winningBets.push({ id, amount, payout: betPayout });
            }
        }
        return { payout, winningBets };
    }

    function calculatePayout(bets, number) {
        const validBets = readBets(bets);
        if (!validBets || !validNumber(number)) return null;
        const { payout } = evaluateBets(validBets, number);
        return isMoney(payout) ? payout : null;
    }

    function secureRandomInt(max, cryptoSource = globalThis.crypto) {
        if (!Number.isSafeInteger(max) || max < 1 || max > 0x100000000) throw new RangeError("Rastgele sayı aralığı geçersiz.");
        if (!cryptoSource || typeof cryptoSource.getRandomValues !== "function") throw new Error("Güvenli rastgele sayı üretimi kullanılamıyor.");
        const sample = new Uint32Array(1);
        const limit = 0x100000000 - (0x100000000 % max);
        do {
            cryptoSource.getRandomValues(sample);
        } while (sample[0] >= limit);
        return sample[0] % max;
    }

    function createState(options = {}) {
        return {
            balance: isMoney(options.balance) ? options.balance : STARTING_BALANCE,
            bets: {},
            lastBets: {},
            lastLayers: {}, lastCounts: {}, baseStacks: {},
            repeatIndex: -1,
            undoStack: [],
            phase: "betting",
            pending: null,
            history: [],
            nextSpinId: 1,
        };
    }

    function totalBet(state) {
        return state?.bets ? sumBets(state.bets) : 0;
    }

    function changeBets(state, bets) {
        if (!state || state.phase !== "betting" || !bets || sumBets(bets) > state.balance || sameBets(state.bets, bets)) return null;
        const undoStack = [...state.undoStack, { ...state.bets }].slice(-UNDO_LIMIT);
        const shift = state.undoStack.length === UNDO_LIMIT ? 1 : 0;
        // Retain the stack at the new undo boundary when the oldest move expires.
        const baseStacks = shift ? stacksFor({ ...state, bets: undoStack[0], undoStack: state.undoStack.slice(0, 1) }) : state.baseStacks;
        return { ...state, bets, undoStack, baseStacks, repeatIndex: Math.max(-1, state.repeatIndex - shift) };
    }

    function setBet(state, id, amount) {
        if (!state || !getBet(id) || !isMoney(amount)) return null;
        const bets = { ...state.bets };
        if (amount === 0) delete bets[id];
        else bets[id] = amount;
        if (!isMoney(sumBets(bets))) return null;
        return changeBets(state, bets);
    }

    function addBet(state, id, amount) {
        if (!state || !isMoney(amount) || amount === 0) return null;
        return setBet(state, id, (state.bets[id] || 0) + amount);
    }

    function undoBet(state) {
        if (!state || state.phase !== "betting" || !state.undoStack.length) return null;
        const bets = state.undoStack[state.undoStack.length - 1];
        return { ...state, bets: { ...bets }, repeatIndex: state.repeatIndex === state.undoStack.length - 1 ? -1 : state.repeatIndex, undoStack: state.undoStack.slice(0, -1) };
    }

    function clearBets(state) {
        return totalBet(state) ? changeBets(state, {}) : null;
    }

    function repeatBets(state) {
        const next = state && sumBets(state.lastBets) ? changeBets(state, { ...state.lastBets }) : null;
        return next && { ...next, repeatIndex: next.undoStack.length - 1 };
    }

    function allIn(state) {
        const stake = totalBet(state);
        if (!stake || state.phase !== "betting" || stake >= state.balance) return null;

        // Distribute whole credits by largest remainder, breaking ties in placement order.
        const total = BigInt(stake);
        const bets = {};
        const fractions = [];
        for (const [id, amount] of Object.entries(state.bets)) {
            const share = BigInt(amount) * BigInt(state.balance);
            bets[id] = Number(share / total);
            fractions.push({ id, remainder: Number(share % total) });
        }
        fractions.sort((a, b) => b.remainder - a.remainder);
        const extra = state.balance - sumBets(bets);
        for (let i = 0; i < extra; i++) bets[fractions[i].id]++;
        return changeBets(state, bets);
    }

    // Track the full count but bound both stored and rendered faces.
    function chipStack(state, id) {
        const layers = [];
        let amount = state.bets[id] || 0;
        let count = 0;
        for (let i = state.undoStack.length - 1; i >= 0 && amount; i--) {
            const before = state.undoStack[i][id] || 0;
            if (i === state.repeatIndex) break;
            if (before > amount) {
                if (layers.length < VISIBLE_CHIPS) layers.push(amount);
                return { layers, count: count + 1 };
            }
            if (before === amount) continue;
            if (layers.length < VISIBLE_CHIPS) layers.push(amount - before);
            count++;
            amount = before;
        }
        if (amount) {
            const base = state.baseStacks?.[id];
            const saved = state.phase === "spinning" || state.repeatIndex >= 0
                ? { layers: state.lastLayers?.[id], count: state.lastCounts?.[id] }
                : base;
            const faces = saved?.layers || [amount];
            layers.push(...faces.slice(0, VISIBLE_CHIPS - layers.length));
            count += saved?.count || faces.length;
        }
        return { layers, count };
    }

    function stacksFor(state) {
        return Object.fromEntries(Object.keys(state.bets).map(id => [id, chipStack(state, id)]));
    }

    function chipLayers(state, id) {
        return chipStack(state, id).layers;
    }

    function beginSpin(state, cryptoSource = globalThis.crypto) {
        if (!state || state.phase !== "betting" || !totalBet(state) || totalBet(state) > state.balance
            || !Number.isSafeInteger(state.nextSpinId + 1)) return null;
        const stake = totalBet(state);
        const balance = state.balance - stake;
        if (WHEEL_ORDER.some((number) => !isMoney(balance + evaluateBets(state.bets, number).payout))) return null;

        const stacks = stacksFor(state);
        const number = secureRandomInt(37, cryptoSource);
        return {
            ...state,
            balance,
            bets: { ...state.bets },
            lastBets: { ...state.bets },
            lastLayers: Object.fromEntries(Object.entries(stacks).map(([id, stack]) => [id, stack.layers])),
            lastCounts: Object.fromEntries(Object.entries(stacks).map(([id, stack]) => [id, stack.count])),
            baseStacks: {},
            repeatIndex: -1,
            undoStack: [],
            phase: "spinning",
            pending: { id: state.nextSpinId, number, bets: { ...state.bets }, stake },
            nextSpinId: state.nextSpinId + 1,
        };
    }

    function settleSpin(state) {
        if (!state || state.phase !== "spinning" || !state.pending) return null;
        const { id, number, bets, stake } = state.pending;
        const { payout, winningBets } = evaluateBets(bets, number);
        const result = {
            id, number, color: getColor(number), bets: { ...bets }, stake, payout,
            net: payout - stake, balance: state.balance + payout, winningBets,
        };
        return {
            state: {
                ...state, balance: result.balance, bets: {}, pending: null, phase: "betting",
                history: [result, ...state.history].slice(0, HISTORY_LIMIT),
            },
            result,
        };
    }

    function replenishBalance(state) {
        if (!state || state.phase !== "betting" || state.balance >= 1 || totalBet(state)) return null;
        return { ...state, balance: STARTING_BALANCE, repeatIndex: -1, undoStack: [] };
    }

    function serializeState(state) {
        return {
            version: SNAPSHOT_VERSION,
            balance: state.balance,
            bets: { ...state.bets },
            lastBets: { ...state.lastBets },
            lastLayers: Object.fromEntries(Object.entries(state.lastLayers).map(([id, chips]) => [id, [...chips]])),
            lastCounts: { ...state.lastCounts },
            baseStacks: Object.fromEntries(Object.entries(state.baseStacks).map(([id, stack]) => [id, { ...stack, layers: [...stack.layers] }])),
            repeatIndex: state.repeatIndex,
            undoStack: state.undoStack.map((bets) => ({ ...bets })),
            phase: state.phase,
            pending: state.pending ? { ...state.pending, bets: { ...state.pending.bets } } : null,
            history: state.history.map((result) => ({ ...result, bets: { ...result.bets }, winningBets: result.winningBets.map((bet) => ({ ...bet })) })),
            nextSpinId: state.nextSpinId,
        };
    }

    function sameBets(first, second) {
        const keys = Object.keys(first);
        return keys.length === Object.keys(second).length && keys.every((id) => first[id] === second[id]);
    }

    function readResult(value) {
        if (!value || !Number.isSafeInteger(value.id) || value.id < 1 || !validNumber(value.number) || !isMoney(value.balance)) return null;
        const bets = readBets(value.bets);
        if (!bets || !sumBets(bets)) return null;
        const stake = sumBets(bets);
        const { payout, winningBets } = evaluateBets(bets, value.number);
        if (!isMoney(payout) || value.balance < payout || value.stake !== stake || value.payout !== payout || value.net !== payout - stake) return null;
        return { id: value.id, number: value.number, color: getColor(value.number), bets, stake, payout, net: payout - stake, balance: value.balance, winningBets };
    }

    function restoreState(snapshot) {
        if (!snapshot || snapshot.version !== SNAPSHOT_VERSION || !isMoney(snapshot.balance)
            || !["betting", "spinning"].includes(snapshot.phase)
            || !Number.isSafeInteger(snapshot.nextSpinId) || snapshot.nextSpinId < 1
            || !Array.isArray(snapshot.undoStack) || snapshot.undoStack.length > UNDO_LIMIT
            || !Array.isArray(snapshot.history) || snapshot.history.length > HISTORY_LIMIT) return null;
        const bets = readBets(snapshot.bets);
        const lastBets = readBets(snapshot.lastBets);
        const undoStack = Array.from(snapshot.undoStack, readBets);
        const history = Array.from(snapshot.history, readResult);
        if (!bets || !lastBets || undoStack.includes(null) || history.includes(null)) return null;
        let previousId = snapshot.nextSpinId;
        for (const result of history) {
            if (result.id >= previousId) return null;
            previousId = result.id;
        }

        let pending = null;
        if (snapshot.phase === "spinning") {
            const value = snapshot.pending;
            const pendingBets = readBets(value?.bets);
            if (!value || value.id !== snapshot.nextSpinId - 1 || value.id < 1 || !validNumber(value.number)
                || !pendingBets || !sameBets(pendingBets, bets) || !sameBets(pendingBets, lastBets)
                || !value.stake || value.stake !== sumBets(pendingBets) || undoStack.length
                || !isMoney(snapshot.balance + value.stake)
                || (history.length && history[0].id >= value.id)
                || WHEEL_ORDER.some((number) => !isMoney(snapshot.balance + evaluateBets(pendingBets, number).payout))) return null;
            pending = { id: value.id, number: value.number, bets: pendingBets, stake: value.stake };
        } else if (snapshot.pending !== null || sumBets(bets) > snapshot.balance) return null;
        if (undoStack.some((entry) => sumBets(entry) > snapshot.balance)) return null;
        const lastLayers = {}, lastCounts = {}, baseStacks = {};
        function readStack(layers, count, amount) {
            if (!Array.isArray(layers) || !layers.length || layers.length > VISIBLE_CHIPS ||
                !layers.every(value => isMoney(value) && value > 0) || sumBets(layers) > amount) return null;
            return { layers: [...layers], count: isMoney(count) && count >= layers.length && count <= amount ? count : layers.length };
        }
        for (const [id, amount] of Object.entries(lastBets)) {
            const stack = readStack(snapshot.lastLayers?.[id], snapshot.lastCounts?.[id], amount);
            if (stack) {
                lastLayers[id] = stack.layers;
                lastCounts[id] = stack.count;
            }
        }
        for (const [id, amount] of Object.entries(undoStack[0] || bets)) {
            const base = snapshot.baseStacks?.[id];
            const stack = readStack(base?.layers, base?.count, amount);
            if (stack) baseStacks[id] = stack;
        }
        const repeatIndex = Number.isInteger(snapshot.repeatIndex) && snapshot.repeatIndex >= 0 &&
            snapshot.repeatIndex < undoStack.length ? snapshot.repeatIndex : -1;
        return { balance: snapshot.balance, bets, lastBets, lastLayers, lastCounts, baseStacks, repeatIndex, undoStack, phase: snapshot.phase, pending, history, nextSpinId: snapshot.nextSpinId };
    }

    return Object.freeze({
        STARTING_BALANCE, HISTORY_LIMIT, UNDO_LIMIT, WHEEL_ORDER, POCKETS, BET_DEFINITIONS,
        getColor, getBet, calculatePayout, secureRandomInt, createState, totalBet,
        setBet, addBet, undoBet, clearBets, repeatBets, allIn,
        chipStack, chipLayers, beginSpin, settleSpin, replenishBalance, serializeState, restoreState,
    });
});
