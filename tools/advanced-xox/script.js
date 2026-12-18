"use strict";

const xoxDocument = typeof document === "undefined" ? null : document;
const xoxCells = xoxDocument ? Array.from(xoxDocument.querySelectorAll("[data-xox-cell]")) : [];
const xoxRestart = xoxDocument?.getElementById("xox-restart");
const xoxStatus = xoxDocument?.getElementById("xox-status");
const xoxMoves = xoxDocument?.getElementById("xox-moves");
const xoxPlayerWins = xoxDocument?.getElementById("xox-player-wins");
const xoxBotWins = xoxDocument?.getElementById("xox-bot-wins");
const xoxResult = xoxDocument?.getElementById("xox-result");
const xoxLevelText = xoxDocument?.getElementById("xox-level-text");
const xoxLevelButtons = xoxDocument ? Array.from(xoxDocument.querySelectorAll(".xox-level")) : [];

const XOX_WIN_LINES = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
];
const XOX_WIN_SCORE = 100_000;

const xoxState = {
    board: Array(9).fill(""),
    queues: { X: [], O: [] },
    turn: "X",
    locked: false,
    over: false,
    moves: 0,
    wins: { X: 0, O: 0 },
    level: "normal",
    round: -1,
    gameSeed: 0,
    botTimer: null,
    online: null,
};

function initAdvancedXox() {
    if (!xoxCells.length) {
        return;
    }
    xoxCells.forEach((cell, index) => {
        cell.addEventListener("click", () => handleXoxPlayerMove(index));
    });
    xoxRestart.addEventListener("click", resetAdvancedXox);
    xoxLevelButtons.forEach((button) => {
        button.addEventListener("click", () => setXoxLevel(button.dataset.level || "normal"));
    });
    setXoxLevel(xoxState.level);
    resetAdvancedXox();
}

function setXoxLevel(level) {
    if (xoxState.moves || xoxState.online) return;
    level = ["easy", "normal", "hard"].includes(level) ? level : "normal";
    xoxState.level = level;
    const labels = { easy: "Kolay", normal: "Normal", hard: "Zor" };
    xoxLevelButtons.forEach((button) => {
        button.classList.toggle("active", button.dataset.level === level);
        button.setAttribute("aria-pressed", String(button.dataset.level === level));
    });
    xoxLevelText.textContent = labels[level] || "Normal";
}

function resetAdvancedXox() {
    window.clearTimeout(xoxState.botTimer);
    xoxState.botTimer = null;
    xoxState.board.fill("");
    xoxState.queues = { X: [], O: [] };
    xoxState.turn = "X";
    xoxState.locked = false;
    xoxState.over = false;
    xoxState.moves = 0;
    xoxState.round += 1;
    xoxState.gameSeed = Math.floor(Math.random() * 0x7fffffff);
    renderAdvancedXox();
}

function handleXoxPlayerMove(index) {
    if (xoxState.online) return xoxState.online.play(index);
    if (xoxState.locked || xoxState.over || xoxState.turn !== "X" || !Number.isInteger(index) || index < 0 || index > 8 || xoxState.board[index]) {
        return;
    }
    playXoxMove(index, "X");
    if (!xoxState.over) {
        xoxState.turn = "O";
        xoxState.locked = true;
        renderAdvancedXox("Bot düşünüyor.");
        const round = xoxState.round;
        xoxState.botTimer = window.setTimeout(() => {
            if (round !== xoxState.round) return;
            xoxState.botTimer = null;
            playXoxBotMove();
        }, xoxState.level === "hard" ? 520 : xoxState.level === "easy" ? 300 : 420);
    }
}

function playXoxBotMove() {
    if (xoxState.over || !xoxState.locked || xoxState.turn !== "O") {
        return;
    }
    const move = pickXoxBotMove();
    if (move !== -1) {
        playXoxMove(move, "O");
    }
    if (!xoxState.over) {
        xoxState.turn = "X";
        xoxState.locked = false;
        renderAdvancedXox();
    }
}

function playXoxMove(index, mark) {
    xoxState.board[index] = mark;
    xoxState.queues[mark].push(index);
    xoxState.moves += 1;

    const winner = getXoxWinner();
    if (winner) {
        xoxState.over = true;
        xoxState.locked = false;
        xoxState.wins[winner] += 1;
        renderAdvancedXox();
        return;
    }

    if (xoxState.queues[mark].length > 3) {
        const expiredIndex = xoxState.queues[mark].shift();
        xoxState.board[expiredIndex] = "";
    }
}

function pickXoxBotMove() {
    const position = {
        board: [...xoxState.board],
        queues: { X: [...xoxState.queues.X], O: [...xoxState.queues.O] },
    };
    const variation = getXoxPositionVariation(position, xoxState.gameSeed + xoxState.moves);
    return chooseXoxBotMove(position, xoxState.level, variation, Math.random);
}

function chooseXoxBotMove(position, level = "normal", variation = 0, random = Math.random) {
    if (!getXoxEmptyCells(position.board).length) {
        return -1;
    }

    if (level === "easy") {
        return chooseXoxEasyMove(position, variation, random);
    }
    if (level === "hard") {
        return chooseXoxHardMove(position, variation);
    }
    return chooseXoxNormalMove(position, variation, random);
}

function chooseXoxEasyMove(position, variation, random) {
    const winningMoves = findXoxTacticalMoves(position.board, "O");
    if (winningMoves.length && random() < 0.35) {
        return pickXoxMoveCandidate(winningMoves, variation);
    }

    const blockingMoves = findXoxTacticalMoves(position.board, "X");
    if (blockingMoves.length && random() < 0.2) {
        return pickXoxMoveCandidate(blockingMoves, variation);
    }

    return pickXoxRandomMove(getXoxEmptyCells(position.board), random);
}

function chooseXoxNormalMove(position, variation, random) {
    const winningMoves = findXoxTacticalMoves(position.board, "O");
    if (winningMoves.length) {
        return pickXoxMoveCandidate(winningMoves, variation);
    }

    const blockingMoves = findXoxTacticalMoves(position.board, "X");
    if (blockingMoves.length && random() < 0.8) {
        return pickXoxMoveCandidate(blockingMoves, variation);
    }

    const legal = getXoxEmptyCells(position.board);
    if (blockingMoves.length) return pickXoxRandomMove(legal, random);
    return chooseXoxNormalStrategicMove(position, legal, variation);
}

function chooseXoxNormalStrategicMove(position, moves, variation) {
    const scoredMoves = moves.map((index) => {
        const next = simulateXoxMove(position, index, "O");
        let score = evaluateXoxPosition(next);
        score += index === 4 ? 35 : [0, 2, 6, 8].includes(index) ? 18 : 8;
        score += findXoxTacticalMoves(next.board, "O").length * 55;
        score -= findXoxTacticalMoves(next.board, "X").length * 45;
        if (next.winner === "O") {
            score += XOX_WIN_SCORE;
        }
        return { index, score };
    });
    const bestScore = Math.max(...scoredMoves.map(({ score }) => score));
    const nearBestMoves = scoredMoves
        .filter(({ score }) => score >= bestScore - 18)
        .map(({ index }) => index);
    return pickXoxMoveCandidate(nearBestMoves, variation);
}

function pickXoxRandomMove(moves, random) {
    if (!moves.length) {
        return -1;
    }
    return moves[Math.floor(random() * moves.length)];
}

function chooseXoxHardMove(position, variation = 0) {
    const empty = getXoxEmptyCells(position.board);
    const cache = new Map();
    const searchDepth = getXoxHardSearchDepth(position.board);
    const scoredMoves = empty.map((index) => {
        const next = simulateXoxMove(position, index, "O");
        const score = next.winner === "O"
            ? XOX_WIN_SCORE + searchDepth
            : minimaxXox(next, "X", searchDepth - 1, -Infinity, Infinity, cache);
        return { index, score };
    });
    const bestScore = Math.max(...scoredMoves.map(({ score }) => score));
    return pickXoxMoveCandidate(
        scoredMoves.filter(({ score }) => score === bestScore).map(({ index }) => index),
        variation
    );
}

function getXoxHardSearchDepth(board) {
    const occupied = board.filter(Boolean).length;
    if (occupied < 3) return 13;
    if (occupied < 5) return 15;
    return 18;
}

function getXoxPositionVariation(position, variation = 0) {
    const fingerprint = `${position.board.join("-")}|${position.queues.X.join(",")}|${position.queues.O.join(",")}`;
    let hash = 2166136261;
    for (const character of fingerprint) {
        hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
    }
    return (hash >>> 0) + (Number.isFinite(variation) ? Math.abs(Math.trunc(variation)) : 0);
}

function pickXoxMoveCandidate(moves, variation = 0) {
    if (!moves.length) {
        return -1;
    }
    const orderedMoves = [...moves].sort((a, b) => a - b);
    const normalizedVariation = Number.isFinite(variation) ? Math.abs(Math.trunc(variation)) : 0;
    return orderedMoves[normalizedVariation % orderedMoves.length];
}

function minimaxXox(position, mark, depth, alpha, beta, cache) {
    if (depth <= 0) {
        return evaluateXoxPosition(position);
    }

    const originalAlpha = alpha, originalBeta = beta;
    const cacheKey = `${position.board.join("")}|${position.queues.X.join(",")}|${position.queues.O.join(",")}|${mark}|${depth}`;
    const cachedScore = cache.get(cacheKey);
    if (cachedScore !== undefined) {
        return cachedScore;
    }

    // Taking a win dominates every other move. A unique threat forces a block.
    const wins = findXoxTacticalMoves(position.board, mark);
    if (wins.length) return mark === "O" ? XOX_WIN_SCORE + depth : -XOX_WIN_SCORE - depth;
    const threats = findXoxTacticalMoves(position.board, mark === "O" ? "X" : "O");
    const legalMoves = depth > 1 && threats.length ? [threats[0]] : orderXoxMoves(position, mark);
    if (!legalMoves.length) {
        return evaluateXoxPosition(position);
    }

    const isBotTurn = mark === "O";
    let bestScore = isBotTurn ? -Infinity : Infinity;
    let completedSearch = true;

    for (const index of legalMoves) {
        const next = simulateXoxMove(position, index, mark);
        const score = next.winner
            ? (next.winner === "O" ? XOX_WIN_SCORE + depth : -XOX_WIN_SCORE - depth)
            : minimaxXox(next, mark === "O" ? "X" : "O", depth - 1, alpha, beta, cache);

        if (isBotTurn) {
            bestScore = Math.max(bestScore, score);
            alpha = Math.max(alpha, bestScore);
        } else {
            bestScore = Math.min(bestScore, score);
            beta = Math.min(beta, bestScore);
        }

        if (beta <= alpha) {
            completedSearch = false;
            break;
        }
    }

    // A fully visited node may still be a fail-low bound under an inherited window.
    if (completedSearch && bestScore > originalAlpha && bestScore < originalBeta) {
        cache.set(cacheKey, bestScore);
    }
    return bestScore;
}

function orderXoxMoves(position, mark) {
    const opponent = mark === "O" ? "X" : "O";
    return getXoxEmptyCells(position.board)
        .map((index) => {
            const next = simulateXoxMove(position, index, mark);
            let score = index === 4 ? 40 : [0, 2, 6, 8].includes(index) ? 24 : 12;
            if (next.winner === mark) {
                score += 10_000;
            }
            if (findXoxTacticalMoves(position.board, opponent).includes(index)) {
                score += 5_000;
            }
            score += evaluateXoxPosition(next) * (mark === "O" ? 0.02 : -0.02);
            return { index, score };
        })
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .map(({ index }) => index);
}

function simulateXoxMove(position, index, mark) {
    const board = [...position.board];
    const queues = { X: [...position.queues.X], O: [...position.queues.O] };
    board[index] = mark;
    queues[mark].push(index);

    const winner = getXoxWinnerForBoard(board);
    if (winner) {
        return { board, queues, winner };
    }

    if (queues[mark].length > 3) {
        board[queues[mark].shift()] = "";
    }
    return { board, queues, winner: "" };
}

function evaluateXoxPosition(position) {
    let score = 0;

    for (const line of XOX_WIN_LINES) {
        const values = line.map((index) => position.board[index]);
        const botMarks = values.filter((value) => value === "O").length;
        const playerMarks = values.filter((value) => value === "X").length;

        if (!playerMarks) {
            score += [0, 12, 150, XOX_WIN_SCORE][botMarks];
        }
        if (!botMarks) {
            score -= [0, 14, 180, XOX_WIN_SCORE][playerMarks];
        }
    }

    if (position.board[4] === "O") score += 9;
    if (position.board[4] === "X") score -= 10;
    for (const corner of [0, 2, 6, 8]) {
        if (position.board[corner] === "O") score += 3;
        if (position.board[corner] === "X") score -= 3;
    }
    return score;
}

function findXoxTacticalMoves(board, mark) {
    return XOX_WIN_LINES.flatMap((line) => {
        const marks = line.filter((index) => board[index] === mark).length;
        const blanks = line.filter((index) => board[index] === "");
        return marks === 2 && blanks.length === 1 ? blanks : [];
    });
}

function getXoxEmptyCells(board = xoxState.board) {
    return board
        .map((value, index) => (value === "" ? index : -1))
        .filter((index) => index !== -1);
}

function getXoxWinner() {
    return getXoxWinnerForBoard(xoxState.board);
}

function getXoxWinnerForBoard(board) {
    return XOX_WIN_LINES.find((line) => {
        const [a, b, c] = line;
        return board[a] && board[a] === board[b] && board[a] === board[c];
    })?.map((index) => board[index])[0] || "";
}

function renderAdvancedXox(statusOverride) {
    const online = xoxState.online;
    const side = online?.side || "X";
    for (const button of xoxLevelButtons) {
        button.disabled = Boolean(xoxState.moves || online);
        button.title = button.disabled ? "Zorluğu değiştirmek için yeniden başlat." : "";
    }
    const winner = xoxState.over ? getXoxWinner() : "";
    const winningCells = new Set(winner ? XOX_WIN_LINES
        .filter(line => line.every(i => xoxState.board[i] === winner)).flat() : []);
    const nextExpired = new Set(
        Object.values(xoxState.queues)
            .filter((queue) => queue.length === 3)
            .map((queue) => queue[0])
    );
    xoxCells.forEach((cell, index) => {
        const value = xoxState.board[index];
        if (cell.textContent !== value) {
            cell.replaceChildren();
            if (value) {
                const piece = xoxDocument.createElement("span");
                piece.textContent = value;
                cell.append(piece);
            }
        }
        cell.classList.toggle("mark-x", value === "X");
        cell.classList.toggle("mark-o", value === "O");
        cell.classList.toggle("is-winner", winningCells.has(index));
        cell.classList.toggle("is-expiring", !winner && nextExpired.has(index));
        cell.setAttribute("aria-label", `${index + 1}. kare: ${value || "boş"}${!xoxState.over && nextExpired.has(index) ? ", sonraki hamlede silinecek taş" : ""}`);
        cell.disabled = (online && !online.ready) || xoxState.locked || xoxState.over || xoxState.turn !== side || Boolean(value);
    });

    xoxMoves.textContent = xoxState.moves.toString();
    xoxPlayerWins.textContent = xoxState.wins.X.toString();
    xoxBotWins.textContent = xoxState.wins.O.toString();

    if (xoxState.over) {
        xoxStatus.textContent = winner === side ? "Kazandın!" : online ? "Arkadaşın kazandı." : "Bot kazandı.";
        xoxResult.textContent = "Yeni bir tur başlattığında skor korunur.";
    } else {
        xoxResult.textContent = nextExpired.size
            ? "İşaretli taş, sahibi yeni bir taş koyduğunda kalkar."
            : "Üç taşını sırala. Dördüncü hamlende en eski taşın kalkar.";
        xoxStatus.textContent = statusOverride || (xoxState.turn === side ? "Sıra sende." : online ? "Arkadaşının sırası." : "Bot düşünüyor.");
    }
}

if (typeof module !== "undefined" && module.exports) {
    module.exports = {
        chooseXoxHardMove,
        chooseXoxBotMove,
        getXoxPositionVariation,
        pickXoxMoveCandidate,
        simulateXoxMove,
    };
}

if (typeof window !== "undefined") {
    window.addEventListener("DOMContentLoaded", initAdvancedXox);
}
