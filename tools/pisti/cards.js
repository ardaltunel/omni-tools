(function exposePistiCards(root, factory) {
    "use strict";
    const cards = factory(root);
    if (typeof module === "object" && module.exports) module.exports = cards;
    else root.OmniPistiCards = cards;
})(typeof globalThis === "undefined" ? window : globalThis, function pistiCardsFactory(root) {
    "use strict";

    const RANKS = Object.freeze(["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"]);
    const SUITS = Object.freeze({
        clubs: { name: "Sinek", color: "#101116", path: '<path d="M11 14C5 24-4 11 5 9Q7 8 10 10C1-2 23-2 14 10Q17 8 19 9C28 11 19 24 13 14Q13 20 17 23H7Q11 20 11 14Z"/>' },
        diamonds: { name: "Karo", color: "#ca1026", path: '<path d="m12 1 10 11-10 11L2 12Z"/>' },
        hearts: { name: "Kupa", color: "#ca1026", path: '<path d="M12 22C9 18 1 13 1 7 1 1 9-1 12 5c3-6 11-4 11 2 0 6-8 11-11 15Z"/>' },
        spades: { name: "Maça", color: "#101116", path: '<path d="M12 0C9 6 1 9 1 15C1 21 9 21 11 16Q11 21 7 23H17Q13 21 13 16C15 21 23 21 23 15C23 9 15 6 12 0Z"/>' },
    });
    const RANK_NAMES = { A: "As", J: "Vale", Q: "Kız", K: "Papaz" };
    const PIPS = {
        2: [[90, 75], [90, 177]],
        3: [[90, 68], [90, 126], [90, 184]],
        4: [[59, 76], [121, 76], [59, 176], [121, 176]],
        5: [[59, 76], [121, 76], [90, 126], [59, 176], [121, 176]],
        6: [[59, 67], [121, 67], [59, 126], [121, 126], [59, 185], [121, 185]],
        7: [[59, 67], [121, 67], [90, 96], [59, 126], [121, 126], [59, 185], [121, 185]],
        8: [[59, 67], [121, 67], [90, 96], [59, 126], [121, 126], [90, 156], [59, 185], [121, 185]],
        9: [[59, 61], [121, 61], [59, 104], [121, 104], [90, 126], [59, 148], [121, 148], [59, 191], [121, 191]],
        10: [[59, 61], [121, 61], [90, 82], [59, 104], [121, 104], [59, 148], [121, 148], [90, 170], [59, 191], [121, 191]],
    };
    let sequence = 0;

    function readCard(card) {
        if (!card || !RANKS.includes(card.rank) || !Object.hasOwn(SUITS, card.suit)) throw new TypeError("Geçerli bir Pişti kartı gerekli.");
        return card;
    }

    function label(card) {
        if (!card || card.hidden) return "Kapalı kart";
        readCard(card);
        return `${SUITS[card.suit].name} ${RANK_NAMES[card.rank] || card.rank}`;
    }

    function pip(id, x, y, size, inverted = y > 126) {
        return `<use href="#${id}" x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}" transform="translate(${x} ${y})${inverted ? " rotate(180)" : ""}"/>`;
    }

    function corner(rank, id) {
        return `<g transform="translate(7 8)"><text x="12" y="26" font-family="Georgia,serif" font-size="34" textLength="${rank === "10" ? 29 : 21}" lengthAdjust="spacingAndGlyphs" font-weight="700" text-anchor="middle">${rank}</text><use href="#${id}" x="0" y="30" width="24" height="24"/></g>`;
    }

    function courtHalf(rank, id, color) {
        const blue = "#144887", red = "#ce192a", gold = "#f6ca37", black = "#141722";
        const robe = color === SUITS.hearts.color ? blue : red;
        const sash = robe === blue ? red : blue;
        const headpiece = rank === "J"
            ? `<path d="M25 21Q32-2 63 7L76 19 64 25Z" fill="${red}"/><path d="M43 17Q49 0 75 2Q64 15 43 17Z" fill="${gold}"/><path d="m43 16 24-11" />`
            : `<path d="M28 23 23 4 36 13 38 3 47 12 55 2 61 13 74 5 68 24Z" fill="${gold}"/><path d="m31 13 7 5 5-5 5 5 7-5 5 5 8-5" fill="none" stroke="${red}" stroke-width="2.5"/>`;
        const hair = rank === "Q" ? gold : black;
        const prop = rank === "Q"
            ? `<path d="M14 80V39M14 61Q0 54 4 45Q14 48 14 61Q25 56 25 49Q18 47 14 61" fill="${blue}"/>
               <path d="M14 28C5 20 0 34 7 36C0 45 12 48 14 41C18 49 29 41 21 36C30 30 19 22 14 28Z" fill="${red}"/><circle cx="14" cy="35" r="4" fill="${gold}"/>`
            : `<path d="M11 67 9 28 14 21 19 28 17 67Z" fill="white"/><path d="M14 24V65"/><path d="M4 62H24V67H17V84H11V67H4Z" fill="${gold}"/>`;
        return `<g stroke="${black}" stroke-width="1.2" stroke-linejoin="round" fill="#fffdf5">
            <rect width="96" height="86"/>
            <path d="M28 21Q18 36 26 56L65 68 77 49Q67 39 71 20Z" fill="${hair}"/>
            <path d="M32 22Q33 30 28 35L32 37 33 45Q34 49 43 48L45 57 59 51 59 24Z"/>
            <path d="M34 29Q39 25 44 30M34 32Q38 29 42 32L36 33ZM37 34 35 37 38 37M33 41H40L36 43" fill="none"/>
            <path d="M49 24Q51 31 57 32C45 39 57 47 62 40C65 35 58 33 58 38M65 26Q77 35 65 43T74 53M53 46Q61 52 64 45" fill="none" stroke="${hair === black ? gold : black}" stroke-width="1.6"/>
            ${rank === "K" ? `<path d="M32 39Q44 35 49 41L54 35Q59 51 38 60L32 48 40 44 45 45Z" fill="${black}"/><path d="M37 49Q40 54 50 44M40 54 50 48" fill="none" stroke="${gold}"/>` : ""}
            ${headpiece}
            <path d="M25 18H71V25H25Z" fill="${blue}"/><path d="M28 21.5H70" stroke="${gold}" stroke-width="3" stroke-dasharray="4 3"/>
            <path d="M1 85 30 54 58 52 95 38V86H1Z" fill="${robe}"/>
            <path d="M20 68 36 51 68 85H48Z" fill="${gold}"/>
            <path d="M18 85 82 39 95 54 51 86Z" fill="${sash}"/>
            <path d="M25 84 84 43M46 85 94 51" stroke="white" stroke-width="2"/>
            <path d="M36 84 89 47" stroke="${gold}" stroke-width="6" stroke-dasharray="4 3"/>
            <path d="M62 85 94 63V85Z" fill="${gold}"/><path d="M71 85 94 70 86 85 94 79" fill="${black}"/>
            ${prop}
            <path d="M2 86V73L9 67H20Q24 70 20 72Q24 75 20 77Q23 81 19 82H14L11 86Z"/><path d="M10 72H20M10 77H20"/>
            <g fill="${color}" stroke="none"><use href="#${id}" x="2" y="2" width="19" height="19"/><use href="#${id}" x="73" y="14" width="21" height="21"/></g>
        </g>`;
    }

    function front(card, prefix) {
        const suit = SUITS[card.suit];
        const id = `${prefix}-suit`;
        const corners = corner(card.rank, id);
        let center;
        if (["J", "Q", "K"].includes(card.rank)) {
            const half = courtHalf(card.rank, id, suit.color);
            center = `<g transform="translate(37.2 31.4) scale(1.1)"><rect x="-.8" y="-.8" width="97.6" height="173.6" rx="2" fill="#15161c" stroke="#15161c" stroke-width=".6"/>${half}<g transform="translate(96 172) rotate(180)">${half}</g><path d="M0 86h96" stroke="#15161c" stroke-width="1.4"/></g>`;
        } else if (card.rank === "A") {
            center = card.suit === "spades"
                ? `${pip(id, 90, 126, 109, false)}
                   <g transform="translate(90 133)" fill="none" stroke="#fffdf6">
                       ${Array.from({length: 12}, (_, i) => `<ellipse transform="rotate(${i * 30})" cy="-12" rx="5" ry="15" stroke-width="1.35"/>`).join("")}
                       <circle r="9" fill="#101116"/><path d="M0-7 4 0 0 7-4 0Z" fill="#fffdf6"/>
                   </g>`
                : pip(id, 90, 126, 50, false);
        } else {
            const size = Number(card.rank) >= 9 ? 33 : 37;
            center = PIPS[card.rank].map(([x, y]) => pip(id, 90 + (x - 90) * 1.15, 126 + (y - 126) * 1.28, size)).join("");
        }
        return `<defs><linearGradient id="${prefix}-paper" x2=".8" y2="1"><stop stop-color="#fffefa"/><stop offset=".45" stop-color="#fffef9"/><stop offset="1" stop-color="#f6f5ef"/></linearGradient><pattern id="${prefix}-grain" width="7" height="7" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".32" fill="#8b8061" opacity=".14"/></pattern><symbol id="${id}" viewBox="0 0 24 24">${suit.path}</symbol></defs>
            <rect x=".8" y=".8" width="178.4" height="250.4" rx="11" fill="url(#${prefix}-paper)" stroke="#c1baaa" stroke-width="1.2"/>
            <rect x="5" y="5" width="170" height="242" rx="7" fill="none" stroke="#fff" opacity=".8"/>
            <rect x="2" y="2" width="176" height="248" rx="10" fill="url(#${prefix}-grain)"/>
            <g fill="${suit.color}">${corners}<g transform="translate(180 252) rotate(180)">${corners}</g>${center}</g>`;
    }

    // A two-way print: the same engraved quarter is reflected around both axes.
    function back(prefix) {
        const ink = "#b2142a";
        const paper = "#fffdf5";
        const quarter = prefix + "-scroll";
        const wheel = prefix + "-rose";
        return `<defs>
            <pattern id="${prefix}-lace" width="8" height="8" patternUnits="userSpaceOnUse">
                <path d="M0 4 4 0 8 4 4 8Z" stroke="${paper}" stroke-width=".65" opacity=".58"/>
                <circle cx="4" cy="4" r=".85" fill="${paper}"/>
            </pattern>
            <g id="${wheel}" stroke="${paper}" fill="${ink}">
                <circle r="42" stroke-width="2.4"/><circle r="38.5"/>
                <circle r="35" stroke-width="4" stroke-dasharray="1.3 2.365"/>
                <circle r="31.5" stroke-width="1.5"/>
                ${Array.from({length: 16}, (_, i) => `<path transform="rotate(${i * 22.5})" d="M0-30Q11-22 0-8Q-11-22 0-30ZM0-26V-15" stroke-width="1.2"/>`).join("")}
                <circle r="15" stroke-width="2"/>
                <path d="M0-14 3-5 10-10 5-3 14 0 5 3 10 10 3 5 0 14-3 5-10 10-5 3-14 0-5-3-10-10-3-5Z" fill="${paper}"/>
                <circle r="3.5"/>
            </g>
            <g id="${quarter}" stroke="${paper}" stroke-linecap="round" stroke-linejoin="round" fill="${ink}">
                <path d="M15 15H90V27C64 29 46 43 42 66S49 113 77 126H15Z"/>
                <path d="M18 18H81Q45 25 38 60T68 122H18Z" stroke-width="1.4"/>
                <path d="M23 44C11 17 48 11 44 32C41 45 24 38 29 29Q35 23 38 31M23 48Q37 48 34 60C32 69 19 65 23 57Q26 53 29 57M19 72C26 62 41 72 35 82S18 83 24 77" stroke-width="2"/>
                <path d="M21 23Q19 34 26 37Q21 31 28 22ZM45 21Q53 25 47 32L60 21ZM20 41Q28 50 37 42Q34 56 20 41ZM19 88Q35 91 39 82Q38 95 19 88Z" fill="${paper}"/>
                <path d="M21 118C15 94 43 87 46 105C47 117 28 121 27 109Q28 100 37 105Q41 110 35 110M20 118Q29 115 34 121M45 117Q54 116 50 109" stroke-width="2"/>
                <path d="M90 15 77 23 90 30M90 112 73 122 90 126" fill="${paper}"/>
                <path d="M90 19 85 23 90 26M90 117 82 121 90 123" stroke="none"/>
            </g>
        </defs>
        <rect x=".8" y=".8" width="178.4" height="250.4" rx="11" fill="${paper}" stroke="#c2bbaa"/>
        <rect x="10" y="10" width="160" height="232" rx="3" fill="${ink}"/>
        <rect x="12.5" y="12.5" width="155" height="227" rx="2" stroke="${paper}" stroke-width="1.4" fill="url(#${prefix}-lace)"/>
        <use href="#${quarter}"/><use href="#${quarter}" transform="translate(180 0) scale(-1 1)"/>
        <use href="#${quarter}" transform="translate(0 252) scale(1 -1)"/><use href="#${quarter}" transform="translate(180 252) scale(-1 -1)"/>
        <use href="#${wheel}" transform="translate(90 72)"/><use href="#${wheel}" transform="translate(90 180)"/>`;
    }

    function svg(card, options = {}) {
        const hidden = options.faceDown === true || card?.hidden === true || card === null;
        if (!hidden) readCard(card);
        const prefix = `pisti-card-${++sequence}`;
        return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 252" fill="none" aria-hidden="true" focusable="false">${hidden ? back(prefix) : front(card, prefix)}</svg>`;
    }

    function create(card, options = {}) {
        const element = root.document.createElement("span");
        const hidden = options.faceDown === true || card?.hidden === true || card === null;
        element.className = `pisti-card${hidden ? " is-face-down" : " is-face-up"}${options.small ? " is-small" : ""}`;
        element.setAttribute("role", "img");
        element.setAttribute("aria-label", hidden ? "Kapalı kart" : label(card));
        // Only validated deck constants reach the SVG; card IDs and labels are never interpolated.
        element.innerHTML = svg(card, options);
        return element;
    }

    return Object.freeze({ create, label, svg });
});
