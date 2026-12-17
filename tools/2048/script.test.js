const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

function engine() {
    const context = {
        document: { getElementById: id => id === "game-2048-board" ? null : {} },
        localStorage: { getItem: () => null },
    };
    vm.runInNewContext(fs.readFileSync(__dirname + "/script.js", "utf8") + "\nthis.state = game2048State;", context);
    return context;
}

for (const direction of ["left", "right", "up", "down"]) {
    test(direction + " preserves points, order and animation destinations", () => {
        const { slideGame2048Grid } = engine();
        const vertical = direction === "up" || direction === "down";
        const reverse = direction === "right" || direction === "down";
        for (let n = 0; n < 256; n++) {
            const line = Array.from({length: 4}, (_, i) => [0, 2, 4, 8][(n >> (2 * i)) & 3]);
            const grid = Array.from({length: 4}, (_, row) => line.map((value, col) => vertical ? line[row] : value));
            const result = slideGame2048Grid(grid, direction);
            const input = line.filter(Boolean);
            if (reverse) input.reverse();
            const expected = [];
            let points = 0;
            while (input.length) {
                const tile = input.shift();
                if (tile === input[0]) {
                    points += tile + input.shift();
                    expected.push(tile * 2);
                } else expected.push(tile);
            }
            while (expected.length < 4) expected.push(0);
            if (reverse) expected.reverse();
            assert.equal(result.scoreGain, points * 4);
            const sources = new Set();
            const totals = Array(16).fill(0);
            for (const { from, to } of result.paths) {
                assert(!sources.has(from));
                sources.add(from);
                totals[to] += grid.flat()[from];
            }
            assert.deepEqual(totals, Array.from(result.grid.flat()));
            for (let i = 0; i < 4; i++) {
                const output = vertical ? result.grid.map(row => row[i]) : result.grid[i];
                assert.deepEqual(Array.from(output), expected);
            }
        }
    });
}

test("2048 allows continued play, a locked grid ends the game", () => {
    const game = engine();
    game.state.grid = game.createGame2048Grid();
    game.state.grid[0][0] = 2048;
    game.evaluateGame2048State();
    assert.equal(game.state.won, true);
    assert.equal(game.state.over, false);
    game.state.grid = [[2,4,2,4],[4,2,4,2],[2,4,2,4],[4,2,4,2]];
    game.evaluateGame2048State();
    assert.equal(game.state.over, true);
});
