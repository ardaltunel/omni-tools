"use strict";

// Use the game's scoring function so a second copy of a letter can be grey.
function matchesWordleClues(candidate, clues) {
    return clues.every(({ letters, statuses }) =>
        scoreGuess(letters, candidate).every((mark, i) => mark === statuses[i])
    );
}

(() => {
    const root = document.getElementById("wordle-finder");
    if (!root) return;
    const grid = root.querySelector(".lex-board");
    const hint = root.querySelector("#lex-hint");
    const initialHint = hint.textContent;
    const list = root.querySelector("#wordle-finder-list");
    const count = root.querySelector("#wordle-finder-count");
    const add = root.querySelector("#wordle-finder-add");
    const [prev, next] = root.querySelectorAll(".lex-pages button");
    const pageLabel = root.querySelector(".lex-pages span");
    const states = ["wrong", "invalid", "correct"];
    const names = ["Gri", "Sarı", "Yeşil"];
    const words = [...wordleWordSet].filter(word => word.length === wordLength)
        .sort((a,b) => Number(commonWordleWords.has(b)) - Number(commonWordleWords.has(a)));
    const pageSize = 18;
    let page = 0;
    let results = words;
    let active = 0;
    const rows = [];

    function renderPage() {
        const pages = Math.max(1, Math.ceil(results.length / pageSize));
        count.textContent = `${results.length.toLocaleString("tr-TR")} uygun kelime`;
        list.replaceChildren();
        for (const word of results.slice(page * pageSize, (page + 1) * pageSize)) {
            const item = document.createElement("span");
            item.textContent = displayLetter(word);
            list.append(item);
        }
        if (!results.length) list.textContent = "Eşleşme yok. Harfleri ve renkleri kontrol et.";
        pageLabel.textContent = `${page + 1} / ${pages}`;
        prev.disabled = page === 0;
        next.disabled = page + 1 >= pages;
    }

    function update() {
        const clues = rows.filter(row => row.letters.every(Boolean));
        results = clues.length ? words.filter(word => matchesWordleClues(word, clues)) : words;
        page = 0;
        renderPage();
        add.disabled = active === maxGuesses - 1 || !rows[active].letters.every(Boolean);
        rows.forEach((row, i) => {
            row.el.dataset.active = String(i === active);
            row.inputs.forEach((input, j) => {
                const index = states.indexOf(row.statuses[j]);
                input.className = "element" + (row.letters[j] ? " " + states[index] : "");
                input.setAttribute("aria-label", `${i+1}. deneme, ${j+1}. harf${row.letters[j] ? ", " + names[index] : ""}`);
            });
        });
    }

    function selectRow(i) {
        active = i;
        rows.forEach((row,k) => row.el.dataset.active = String(k === i));
        add.disabled = active === maxGuesses - 1 || !rows[active].letters.every(Boolean);
    }

    function advance() {
        if (add.disabled) return;
        rows[active + 1].inputs[0].focus();
    }

    for (let i = 0; i < maxGuesses; i++) {
        const el = document.createElement("div");
        el.className = "row";
        grid.append(el);
        const row = { el, inputs: [], letters: Array(wordLength).fill(""), statuses: Array(wordLength).fill("wrong") };
        rows.push(row);
        for (let j = 0; j < wordLength; j++) {
            const input = document.createElement("input");
            input.autocomplete = "off";
            input.spellcheck = false;
            row.inputs.push(input);
            el.append(input);
            const cycle = () => {
                if (!row.letters[j]) return;
                row.statuses[j] = states[(states.indexOf(row.statuses[j]) + 1) % states.length];
                update();
            };
            const write = (k, letter) => {
                row.letters[k] = letter;
                row.statuses[k] = "wrong";
                row.inputs[k].value = displayLetter(letter);
            };
            input.addEventListener("focus", () => { selectRow(i); input.select(); });
            input.addEventListener("click", () => { input.select(); cycle(); });
            input.addEventListener("input", event => {
                const value = normalizeWord(event.data ?? input.value).split("").filter(isTurkishLetter);
                if (!value.length) write(j, "");
                value.slice(0, wordLength - j).forEach((letter,k) => write(j+k, letter));
                if (value.length) row.inputs[Math.min(wordLength-1,j+value.length)].focus();
                hint.textContent = initialHint;
                update();
            });
            input.addEventListener("keydown", event => {
                if (event.key === "Enter") advance();
                else if (event.key === " ") cycle();
                else if (event.key === "ArrowLeft") row.inputs[j-1]?.focus();
                else if (event.key === "ArrowRight") row.inputs[j+1]?.focus();
                else if (event.key === "Backspace" || event.key === "Delete") {
                    const k = event.key === "Backspace" && !input.value && j ? j-1 : j;
                    write(k, "");
                    row.inputs[k].focus();
                    update();
                } else return;
                event.preventDefault();
            });
        }
    }

    function load(clues) {
        rows.forEach((row, i) => row.inputs.forEach((input, j) => {
            row.letters[j] = clues[i]?.letters[j] || "";
            row.statuses[j] = clues[i]?.statuses[j] || "wrong";
            input.value = displayLetter(row.letters[j]);
        }));
        active = Math.min(clues.length, maxGuesses-1);
        hint.textContent = initialHint;
        update();
    }

    prev.onclick = () => { page--; renderPage(); };
    next.onclick = () => { page++; renderPage(); };
    add.onclick = advance;
    root.querySelector("#wordle-finder-clear").onclick = () => load([]);
    root.querySelector("#lex-import").onclick = () => {
        if (wordleClues.length) load(wordleClues);
        else hint.textContent = "Önce Wordle’da bir tahmin yap.";
    };
    update();
})();
