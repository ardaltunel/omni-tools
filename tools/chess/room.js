(() => {
    "use strict";
    const byId = id => document.getElementById(id);
    const ui = name => byId("match-" + name);
    const status = text => byId("chess-status").textContent = text;
    const board = ui("board");
    const color = side => side === "w" ? "Beyaz" : "Siyah";
    const names = {p:"piyon",r:"kale",b:"fil",n:"at",q:"vezir",k:"şah"};
    const random = () => crypto.randomUUID().replaceAll("-", "");
    let room;
    function loadPeer() {
        if (window.Peer) return Promise.resolve();
        return new Promise((resolve,reject) => {
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js";
            script.integrity = "sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu";
            script.crossOrigin = "anonymous";
            script.onload = resolve;
            script.onerror = reject;
            document.head.append(script);
        });
    }

    function layout(online) {
        for (const el of [byId("chess-board"), byId("chess-new"), ui("create"), document.querySelector("#chess fieldset")]) el.hidden = online;
        board.hidden = ui("controls").hidden = !online;
        byId("chess-bot-text").previousElementSibling.textContent = online ? "Sen" : "Bot";
    }

    function render() {
        const {game,side,selected,moves,ready} = room;
        const check = game.in_check();
        const targets = selected ? game.moves({square:selected,verbose:true}).map(m=>m.to) : [];
        const last = moves.at(-1);
        byId("chess-turn").textContent = color(game.turn());
        byId("chess-moves").textContent = Math.ceil(moves.length / 2);
        byId("chess-bot-text").textContent = color(side);
        for (const cell of board.children) {
            const sq = cell.dataset.square;
            const piece = game.get(sq);
            const symbol = piece ? piece.color + piece.type.toUpperCase() : "";
            if (cell.dataset.piece !== symbol) {
                cell.dataset.piece = symbol;
                cell.replaceChildren();
                if (piece) {
                    const img = new Image();
                    img.alt = "";
                    img.src = "tools/chess/classic.svg?v=1#" + symbol;
                    cell.append(img);
                }
                cell.setAttribute("aria-label", sq + (piece ? " " + color(piece.color) + " " + names[piece.type] : ""));
            }
            cell.classList.toggle("selected",sq === selected);
            cell.classList.toggle("target",targets.includes(sq));
            cell.classList.toggle("last",last?.from === sq || last?.to === sq);
            cell.classList.toggle("check",check && piece?.type === "k" && piece.color === game.turn());
        }
        ui("promotion").hidden = !room.promotion;
        if (game.game_over()) ui("note").textContent = "Yeni bir maç için odadan ayrılıp tekrar oda kurabilirsin.";
        if (game.in_checkmate()) status(game.turn() === side ? "Şah mat. Kaybettin." : "Şah mat. Kazandın!");
        else if (game.in_draw()) status(game.in_stalemate() ? "Pat. Oyun berabere." : "Oyun berabere.");
        else if (ready) status((check ? "Şah! " : "") + (game.turn() === side ? "Sıra sende." : "Arkadaşının hamlesi bekleniyor."));
    }

    function apply(game, move) {
        if (typeof move?.from !== 'string' || typeof move.to !== 'string' || !/^[a-h][1-8]$/.test(move.from) || !/^[a-h][1-8]$/.test(move.to) || game.game_over()) return null;
        return game.move({from:move.from,to:move.to,promotion:move.promotion});
    }

    function play(move, local) {
        const r = room;
        if (!r.ready || (r.game.turn() === r.side) !== local) return;
        const result = apply(r.game,move);
        if (!result) return;
        r.selected = r.promotion = null;
        r.moves.push(move);
        if (local) r.conn.send({type:"move",ply:r.moves.length,move});
        render();
        window.chessSound.play("chess",!!result.captured);
    }
    board.onclick = event => {
        const to = event.target.closest("button")?.dataset.square;
        if (!to || !room?.ready || room.game.turn() !== room.side || room.game.game_over()) return;
        const {game,selected} = room;
        room.promotion = null;
        if (game.get(to)?.color === room.side) room.selected = selected === to ? null : to;
        else if (selected && game.moves({square:selected,verbose:true}).some(m=>m.to === to)) {
            if (game.get(selected).type === "p" && /[18]$/.test(to)) room.promotion = {from:selected,to};
            else return play({from:selected,to},true);
        } else room.selected = null;
        render();
    };
    ui("promotion").onclick = event => {
        const promotion = event.target.dataset.promote;
        if (promotion && room?.promotion) play({...room.promotion,promotion},true);
    };

    function enter(id) {
        clearTimeout(window.chessTool.botTimer);
        window.chessTool.view.locked = true;
        layout(true);
        room = {id,side:id?"b":"w",game:new Chess(),moves:[],ready:false};
        board.replaceChildren();
        for (let i=0;i<64;i++) {
            const index = id ? 63-i : i;
            const cell = document.createElement("button");
            cell.type = "button";
            cell.dataset.square = "abcdefgh"[index%8] + (8-Math.floor(index/8));
            if ((Math.floor(index/8)+index)%2) cell.className = "dark";
            board.append(cell);
        }
        ui("link").hidden = ui("copy").hidden = true;
        ui("join").hidden = !id;
        ui("join").textContent = "Odaya katıl";
        ui("note").textContent = id ? "Siyah taşlarla oynayacaksın. Yalnızca güvendiğin kişilerle bağlan." : "Arkadaşına bağlantıyı gönder. Maç boyunca bu sekmeyi açık tut.";
        status(id ? "Satranç daveti aldın." : "Oda kuruluyor…");
        render();
    }
    function dispose(r) {
        clearTimeout(r.timer);
        const peer = r.peer;
        r.peer = r.conn = null;
        r.ready = false;
        peer?.destroy();
    }
    function fail(r, message) {
        if (room !== r) return;
        dispose(r);
        status(message);
        ui("link").hidden = ui("copy").hidden = true;
        ui("join").hidden = false;
        ui("join").textContent = "Tekrar dene";
    }

    function wire(r,conn) {
        const host = r.side === "w";
        const peer = r.peer;
        const current = () => r.peer === peer && r.conn === conn;
        const lost = () => {
            if (!current() || r.game.game_over()) return;
            if (!host) return fail(r,"Oda bağlantısı kesildi.");
            r.conn = null;
            r.ready = false;
            status("Arkadaşının yeniden bağlanması bekleniyor.");
        };
        conn.on("error",lost);
        conn.on("close",lost);
        conn.on("open",() => {
            if (peer !== r.peer) return conn.close();
            if (!host) return;
            const key = conn.metadata?.key;
            if (r.conn || typeof key !== 'string' || !/^[a-f0-9]{32}$/.test(key) || (r.key && key !== r.key)) {
                conn.send({type:"busy"});
                setTimeout(()=>conn.close(),500);
                return;
            }
            r.key = key;
            r.conn = conn;
            conn.send({type:"start",moves:r.moves});
            ready();
        });
        function ready() {
            clearTimeout(r.timer);
            r.ready = true;
            ui("link").hidden = ui("copy").hidden = true;
            ui("note").textContent = "Çevrimiçi · " + color(r.side) + " taşlarla oynuyorsun.";
            render();
        }
        conn.on("data",data => {
            if (!current() || !data) return;
            if (!host && !r.ready) {
                if (data.type === "busy") return fail(r,"Bu oda dolu.");
                if (data.type !== "start" || !Array.isArray(data.moves)) return;
                const game = new Chess();
                for (const move of data.moves) if (!apply(game,move)) return fail(r,"Konum doğrulanamadı.");
                r.game = game;
                r.moves = data.moves;
                r.selected = r.promotion = null;
                ready();
            } else if (data.type === "move" && data.ply === r.moves.length+1) {
                play(data.move,false);
            }
        });
    }
    async function connect(r) {
        const host = r.side === "w";
        ui("join").hidden = true;
        status(host ? "Oda kuruluyor…" : "Odaya bağlanılıyor…");
        const timeout = () => fail(r,"Bağlantı kurulamadı. Ağı ve odanın açık olduğunu kontrol et.");
        r.timer = setTimeout(timeout,20000);
        const timer = r.timer;
        try {
            await loadPeer();
            if (room !== r || r.timer !== timer || !ui("join").hidden) return;
            const peer = r.peer = new Peer(host ? "omni-"+random() : undefined,{secure:true});
            peer.on("error",() => {
                if (r.peer === peer && !r.ready) timeout();
            });
            peer.on("disconnected",() => {
                if (r.peer === peer && !peer.destroyed) peer.reconnect();
            });
            peer.on("connection",conn => {
                if (host) wire(r,conn);
                else conn.on("open",()=>conn.close());
            });
            peer.on("open",id => {
                if (r.peer !== peer || r.conn) return;
                if (host) {
                    clearTimeout(r.timer);
                    const url = new URL("satranc",document.baseURI);
                    url.hash = "oda=" + id;
                    ui("link").value = url.href;
                    ui("link").hidden = ui("copy").hidden = false;
                    ui("copy").textContent = "Bağlantıyı kopyala";
                    status("Oda hazır. Arkadaşın bekleniyor.");
                } else {
                    const storage = "chess-" + r.id;
                    r.key ||= random();
                    try {
                        r.key = sessionStorage.getItem(storage) || r.key;
                        sessionStorage.setItem(storage,r.key);
                    } catch {}
                    r.conn = peer.connect(r.id,{reliable:true,serialization:"json",metadata:{key:r.key}});
                    wire(r,r.conn);
                }
            });
        } catch { timeout(); }
    }
    ui("create").onclick = () => { enter(); connect(room); };
    ui("join").onclick = () => connect(room);
    ui("copy").onclick = async () => {
        try {
            await navigator.clipboard.writeText(ui("link").value);
            ui("copy").textContent = "Bağlantı kopyalandı";
        } catch {
            ui("link").select();
            ui("copy").textContent = "Bağlantıyı seçip kopyala";
        }
    };
    ui("exit").onclick = () => {
        dispose(room);
        room = null;
        layout(false);
        board.replaceChildren();
        if (location.hash.startsWith("#oda=")) history.replaceState(history.state,"",location.pathname+location.search);
        window.initChessTool();
    };
    window.addEventListener("DOMContentLoaded",() => {
        const invite = /^#oda=(omni-[a-f0-9]{32})$/.exec(location.hash);
        if (invite && (/\/satranc\/?$/.test(location.pathname) || new URLSearchParams(location.search).get("tool") === "satranc")) enter(invite[1]);
    });
})();
