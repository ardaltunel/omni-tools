const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const test = require("node:test");
const { runInNewContext } = require("node:vm");

const source = readFileSync(require.resolve("./script.js"), "utf8");

function setupGame() {
    const element = () => ({
        children: [],
        dataset: {},
        textContent: "",
        appendChild(child) { this.children.push(child); },
        replaceChildren() { this.children.length = 0; },
    });

    const board = element();
    const slotSymbol = { ...element(), textContent: "★" };
    const documentHandlers = new Map();
    const gameHandlers = new Map();
    const timers = [];
    const game = {
        ...element(),
        querySelector: () => null,
        addEventListener: (name, listener) => gameHandlers.set(name, listener),
    };
    const elements = new Map([["grid", board], ["game", game]]);
    for (const id of ["score", "message", "wordle-games", "wordle-wins", "wordle-streak", "wordle-summary", "wordle-hard"]) {
        elements.set(id, element());
    }
    Object.assign(elements.get("wordle-hard"), {
        setAttribute() {},
        addEventListener() {},
    });
    const panel = {
        id: "wordle",
        active: true,
        classList: { contains: (name) => name === "active" && panel.active },
        querySelector: (selector) => ({ ".wordle-board": board, ".wordle-game": game }[selector] ?? elements.get(selector.slice(1))),
    };
    const document = {
        getElementById: (id) => id === "wordle" ? panel : elements.get(id),
        createElement: element,
        // The Slot Game mounts before Wordle and has cells with the same data-row attribute.
        querySelector: (selector) => selector.startsWith("[data-row=") ? { children: [slotSymbol] } : panel,
        addEventListener: (name, listener) => documentHandlers.set(name, listener),
    };

    const context = {
        document, window: {}, Math: Object.create(Math, { random: { value: () => 0 } }),
        setTimeout: (run) => timers.push(run), clearTimeout() {},
    };
    runInNewContext(source, context, { filename: "wordle/script.js" });

    return {
        board, panel, slotSymbol, timers, context,
        press: (key, target) => documentHandlers.get("keydown")({ key, target, preventDefault() {} }),
        click: (key) => gameHandlers.get("click")({ target: { closest: () => ({ dataset: { key } }) } }),
        rowText: (index) => board.children[index].children.map((cell) => cell.textContent).join(""),
    };
}

test("keyboard and on-screen keys edit only Wordle's row when a slot cell shares its row index", () => {
    const game = setupGame();
    game.press("a");
    game.click("ş");
    game.press("İ");
    assert.equal(game.rowText(0), "AŞİ");
    assert.equal(game.slotSymbol.textContent, "★");

    game.press("Backspace");
    game.click("DEL");
    assert.equal(game.rowText(0), "A");
    game.press("b", { tagName: "INPUT" });
    game.panel.active = false;
    game.press("c");
    assert.equal(game.rowText(0), "A");
});

test("finder uses the same repeated-letter counts and Turkish letters as the game", () => {
    const { context } = setupGame();
    const finder = readFileSync(require.resolve("../wordle-finder/script.js"), "utf8");
    runInNewContext(finder, context);
    const letters = [..."araba"];
    const statuses = context.scoreGuess(letters, "kalem");
    assert.deepEqual([...statuses], ["invalid", "wrong", "wrong", "wrong", "wrong"]);
    assert.equal(context.matchesWordleClues("kalem", [{ letters, statuses }]), true);
    assert.equal(context.matchesWordleClues("kanal", [{ letters, statuses }]), false);
    assert.equal(context.matchesWordleClues("sınır", [{ letters: [..."sinir"], statuses:
        ["correct", "wrong", "correct", "wrong", "correct"] }]), true);
});

test("the next row accepts input after a guess is revealed once", async () => {
    const game = setupGame();
    for (const letter of "araba") game.press(letter);
    game.press("Enter");
    game.click("ENTER");
    game.click("DEL");
    assert.equal(game.timers.length, 1);
    assert.equal(game.rowText(0), "ARABA");

    for (let index = 0; index < 5; index++) {
        game.timers.shift()();
        await Promise.resolve();
    }
    game.click("ç");
    assert.equal(game.rowText(1), "Ç");
});
