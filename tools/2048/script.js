const game2048Board = document.getElementById("game-2048-board");
const game2048Score = document.getElementById("game-2048-score");
const game2048Best = document.getElementById("game-2048-best");
const game2048Moves = document.getElementById("game-2048-moves");
const game2048Status = document.getElementById("game-2048-status");
const game2048Message = document.getElementById("game-2048-message");
const game2048New = document.getElementById("game-2048-new");

const game2048State = {
    size: 4,
    grid: [],
    score: 0,
    best: Number(localStorage.getItem("omni-2048-best") || 0),
    moves: 0,
    won: false,
    over: false,
    pointer: null,
    swipeStartX: 0,
    swipeStartY: 0,
};

function initGame2048() {
    if (!game2048Board) return;
    game2048New.addEventListener("click", startGame2048);
    document.addEventListener("keydown", handleGame2048Keyboard);
    game2048Board.addEventListener("pointerdown", handleGame2048PointerStart);
    game2048Board.addEventListener("pointerup", handleGame2048PointerEnd);
    game2048Board.addEventListener("pointercancel", () => { game2048State.pointer = null; });
    document.querySelectorAll("#game-2048 [data-slide]").forEach(button => {
        button.addEventListener("click", () => moveGame2048(button.dataset.slide));
    });
    startGame2048();
}

function startGame2048() {
    game2048State.pointer = null;
    game2048State.grid = createGame2048Grid();
    game2048State.score = 0;
    game2048State.moves = 0;
    game2048State.won = false;
    game2048State.over = false;
    addGame2048Tile();
    addGame2048Tile();
    updateGame2048Status("Hedef 2048", "Tahtayı kaydır veya ok tuşlarını kullan. Aynı sayılar birleşir.");
    renderGame2048();
    game2048Board.focus({ preventScroll: true });
}

function createGame2048Grid() {
    return Array.from({ length: game2048State.size }, () => Array(game2048State.size).fill(0));
}

function addGame2048Tile() {
    const emptyCells = [];
    game2048State.grid.forEach((row, rowIndex) => {
        row.forEach((value, columnIndex) => {
            if (!value) emptyCells.push({ rowIndex, columnIndex });
        });
    });

    if (!emptyCells.length) return;
    const cell = emptyCells[Math.floor(Math.random() * emptyCells.length)];
    game2048State.grid[cell.rowIndex][cell.columnIndex] = Math.random() < 0.9 ? 2 : 4;
}

function renderGame2048(result) {
    game2048Score.textContent = game2048State.score;
    game2048Best.textContent = game2048State.best;
    game2048Moves.textContent = game2048State.moves;
    const animate = result && game2048Board.animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const arrivals = new Map();
    for (const { from, to } of result?.paths || []) {
        if (!arrivals.has(to)) arrivals.set(to, []);
        arrivals.get(to).push(from);
    }

    // The logical board advances immediately. Old faces only live for the slide.
    const previous = Array.from(game2048Board.children, slot => slot.firstElementChild);
    game2048Board.innerHTML = game2048State.grid.flat().map(value => {
        const tile = value ? `<span class="merge-tile tile-${value}" data-digits="${String(value).length}">${value}</span>` : "";
        return `<div class="merge-slot">${tile}</div>`;
    }).join("");
    if (!animate) return;

    const slots = Array.from(game2048Board.children);
    const positions = slots.map(slot => slot.getBoundingClientRect());
    const duration = 132;
    slots.forEach((slot, to) => {
        const face = slot.firstElementChild;
        if (!face) return;
        const sources = arrivals.get(to) || [];
        if (sources.length === 1 && sources[0] === to) return;
        for (const from of sources) {
            const ghost = previous[from].cloneNode(true);
            ghost.setAttribute("aria-hidden", "true");
            slot.append(ghost);
            const dx = positions[from].left - positions[to].left;
            const dy = positions[from].top - positions[to].top;
            const travel = ghost.animate([
                { transform: `translate3d(${dx}px,${dy}px,0)` },
                { transform: "translate3d(0,0,0)" }
            ], { duration, easing: "cubic-bezier(.28,.58,.32,1)" });
            travel.onfinish = () => ghost.remove();
        }
        if (sources.length === 1) {
            face.animate([{ opacity: 0 }, { opacity: 0 }], duration);
        } else {
            const merged = sources.length === 2;
            face.animate([
                { transform: merged ? "scale(.96)" : "scale(.42)", opacity: merged ? 1 : 0 },
                { transform: "scale(1.07)", opacity: 1, filter: "brightness(1.15)", offset: .43 },
                { transform: "scale(1)", opacity: 1, filter: "brightness(1)" }
            ], { duration: 205, delay: duration, fill: "backwards", easing: "ease-out" });
        }
    });
    if (result.scoreGain) {
        game2048Score.animate([{ transform: "scale(1.17)", color: "#ffdc83" }, { transform: "scale(1)" }],
            { duration: 280, delay: duration, easing: "ease-out" });
    }
}

function handleGame2048Keyboard(event) {
    const activePanel = document.querySelector(".tool-panel.active");
    if (activePanel?.id !== "game-2048") return;

    const directions = {
        ArrowUp: "up",
        ArrowRight: "right",
        ArrowDown: "down",
        ArrowLeft: "left",
    };

    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    moveGame2048(direction);
}

function handleGame2048PointerStart(event) {
    if (!event.isPrimary || event.button !== 0) return;
    game2048State.pointer = event.pointerId;
    game2048Board.setPointerCapture(event.pointerId);
    game2048State.swipeStartX = event.clientX;
    game2048State.swipeStartY = event.clientY;
}

function handleGame2048PointerEnd(event) {
    if (game2048State.pointer !== event.pointerId) return;
    game2048State.pointer = null;
    const deltaX = event.clientX - game2048State.swipeStartX;
    const deltaY = event.clientY - game2048State.swipeStartY;
    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);

    if (Math.max(absX, absY) < 28) return;
    moveGame2048(absX > absY ? (deltaX > 0 ? "right" : "left") : (deltaY > 0 ? "down" : "up"));
}

function moveGame2048(direction) {
    if (game2048State.over) return;

    const before = serializeGame2048Grid(game2048State.grid);
    const result = slideGame2048Grid(game2048State.grid, direction);
    if (serializeGame2048Grid(result.grid) === before) return;

    game2048State.grid = result.grid;
    game2048State.score += result.scoreGain;
    game2048State.moves += 1;
    game2048State.best = Math.max(game2048State.best, game2048State.score);
    localStorage.setItem("omni-2048-best", String(game2048State.best));
    addGame2048Tile();
    evaluateGame2048State();
    renderGame2048(result);
}

function slideGame2048Grid(grid, direction) {
    const nextGrid = createGame2048Grid();
    const paths = [];
    let scoreGain = 0;
    const size = game2048State.size;
    const vertical = direction === "up" || direction === "down";
    const reverse = direction === "right" || direction === "down";
    for (let line = 0; line < size; line++) {
        const cells = [];
        for (let offset = 0; offset < size; offset++) {
            const pos = reverse ? size - offset - 1 : offset;
            cells.push(vertical ? pos * size + line : line * size + pos);
        }
        const valueAt = index => grid[Math.floor(index / size)][index % size];
        const filled = cells.filter(valueAt);
        let destination = 0;
        for (let i = 0; i < filled.length; i++) {
            const from = filled[i];
            const to = cells[destination++];
            let value = valueAt(from);
            paths.push({ from, to });
            if (i + 1 < filled.length && value === valueAt(filled[i + 1])) {
                paths.push({ from: filled[++i], to });
                value *= 2;
                scoreGain += value;
            }
            nextGrid[Math.floor(to / size)][to % size] = value;
        }
    }
    return { grid: nextGrid, scoreGain, paths };
}

function evaluateGame2048State() {
    const has2048 = game2048State.grid.some((row) => row.includes(2048));
    const canMove = canMoveGame2048();
    if (has2048 && !game2048State.won && canMove) {
        game2048State.won = true;
        updateGame2048Status("Kazandın", "2048 taşına ulaştın. İstersen daha yüksek skor için devam edebilirsin.");
        return;
    }

    if (!canMove) {
        game2048State.over = true;
        updateGame2048Status("Oyun Bitti", "Hamle kalmadı. Yeni bir tur başlatabilirsin.");
        return;
    }


}

function canMoveGame2048() {
    for (let row = 0; row < game2048State.size; row += 1) {
        for (let column = 0; column < game2048State.size; column += 1) {
            const value = game2048State.grid[row][column];
            if (!value) return true;
            if (game2048State.grid[row][column + 1] === value) return true;
            if (game2048State.grid[row + 1]?.[column] === value) return true;
        }
    }
    return false;
}

function serializeGame2048Grid(grid) {
    return grid.map((row) => row.join(",")).join("|");
}

function updateGame2048Status(status, message) {
    game2048Status.textContent = status;
    game2048Message.textContent = message;
}

initGame2048();
