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

    const codes = OmniRoomCode.mount("omni", ui, id => {
        enter(id);
        connect(room);
    });
    function layout(online) {
        codes.entry.hidden = online;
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
                    img.src = "tools/chess/classic/" + symbol + ".png";
                    cell.append(img);
                }
                cell.setAttribute("aria-label", sq + (piece ? " " + color(piece.color) + " " + names[piece.type] : ""));
            }
            cell.classList.toggle("selected",sq === selected);
            cell.classList.toggle("target",targets.includes(sq));
            cell.classList.toggle("last",last?.from === sq || last?.to === sq);
            cell.classList.toggle("check",check && piece?.type === "k" && piece.color === game.turn());
        }
        if (game.game_over()) {
            ui("note").textContent = "Yeni bir maç için odadan ayrılıp tekrar oda kurabilirsin.";
            const winner = game.in_checkmate() ? (game.turn() === "w" ? "b" : "w") : null;
            const reason = winner ? "Şah mat" : game.in_stalemate() ? "Pat" :
                game.insufficient_material() ? "Yetersiz taş" :
                game.in_threefold_repetition() ? "Üç konum tekrarı" : "50 hamle kuralı";
            showChessResult(winner,side,reason,moves.length,true);
        }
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
            if (game.get(selected).type === "p" && /[18]$/.test(to)) {
                const current = room;
                room.promotion = {from:selected,to};
                chooseChessPromotion(byId("chess"),room.side,promotion => {
                    if (current !== room || !room.promotion) return;
                    const move = room.promotion;
                    room.promotion = null;
                    if (promotion && room.ready) play({...move,promotion},true);
                });
            }
            else return play({from:selected,to},true);
        } else room.selected = null;
        render();
    };

    // Route drops through the same selection and move handlers as clicks.
    const botBoard = byId("chess-board");
    function draggablePiece(cell) {
        if (cell.dataset.square) {
            const sq = cell.dataset.square;
            if (!room?.ready || room.game.turn() !== room.side || room.game.game_over()
                || room.game.get(sq)?.color !== room.side || room.promotion) return;
            return {image:cell.querySelector("img"), selected:room.selected === sq};
        }
        const {game,view} = window.chessTool;
        if (view.locked || room || game.turn !== "WHITE") return;
        const index = Array.prototype.indexOf.call(botBoard.querySelectorAll(".tile"),cell);
        const piece = game.board.tileFind({row:Utils.intToRow(Math.floor(index/8)),col:Utils.intToCol(index%8)});
        if (piece?.data.player !== game.turn) return;
        return {image:view.pieces[piece.data.id].querySelector("img"),selected:game.active === piece};
    }

    function enableDrag(root) {
        let drag, suppressClick = false;
        root.addEventListener("pointerdown", event => {
            if (event.button !== 0 || !event.isPrimary || drag) return;
            suppressClick = false;
            const cell = event.target.closest("button");
            const piece = cell && draggablePiece(cell);
            if (!piece?.image) return;
            drag = {cell, ...piece, id:event.pointerId, x:event.clientX, y:event.clientY};
            cell.setPointerCapture(event.pointerId);
        });
        // Pointer capture can still dispatch a click on the source after a drop.
        root.addEventListener("click", event => {
            if (suppressClick && event.detail) {
                event.stopImmediatePropagation();
                event.preventDefault();
                suppressClick = false;
            }
        }, true);
        function target(event) {
            const cell = document.elementFromPoint(event.clientX,event.clientY)?.closest("button");
            return cell && root.contains(cell) ? cell : null;
        }
        root.addEventListener("pointermove", event => {
            if (event.pointerId !== drag?.id) return;
            const d = drag;
            if (!d.ghost) {
                if (Math.hypot(event.clientX-d.x,event.clientY-d.y) < 5) return;
                if (!d.selected) d.cell.click();
                if (!draggablePiece(d.cell)?.selected) return;
                d.ghost = d.image.cloneNode(false);
                d.ghost.className = "chess-drag";
                d.ghost.style.width = d.cell.getBoundingClientRect().width + "px";
                d.image.style.visibility = "hidden";
                root.classList.add("dragging-piece");
                d.image.closest(".piece")?.classList.add("in-hand");
                byId("chess").append(d.ghost);
            }
            d.ghost.style.transform = `translate3d(${event.clientX}px,${event.clientY}px,0) translate(-50%,-50%)`;
            const next = target(event);
            if (d.hover !== next) {
                d.hover?.classList.remove("drop-square");
                d.hover = next;
                next?.classList.add("drop-square");
            }
        });
        function finish(event) {
            if (!drag || (event.pointerId != null && event.pointerId !== drag.id)) return;
            const d = drag;
            drag = null;
            if (!d.ghost) return;
            suppressClick = true;
            d.hover?.classList.remove("drop-square");
            d.ghost.remove();
            d.image.style.visibility = "";
            const dest = event.type === "pointerup" ? target(event) : null;
            if (draggablePiece(d.cell)?.selected) {
                // Cancel on the source to avoid selecting another friendly piece.
                (dest && !draggablePiece(dest) ? dest : d.cell).click();
            }
            // Commit the new position before restoring bot move transitions.
            void d.image.offsetWidth;
            d.image.closest(".piece")?.classList.remove("in-hand");
            root.classList.remove("dragging-piece");
        }
        for (const name of ["pointerup","pointercancel","lostpointercapture"]) root.addEventListener(name,finish);
        window.addEventListener("blur",finish);
        document.addEventListener("tool-activated",finish);
    }
    enableDrag(board);
    enableDrag(botBoard);

    function enter(id) {
        window.chessTool.stopBot();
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
        ui("note").textContent = id ? "Siyah taşlarla oynayacaksın. Yalnızca güvendiğin kişilerle bağlan." : "Kodu veya bağlantıyı paylaş. Maç boyunca bu sekmeyi açık tut.";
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
            const peer = r.peer = new Peer(host ? OmniRoomCode.create("omni") : undefined,{secure:true});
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
                    codes.show(id);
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
        const invite = OmniRoomCode.invite("omni");
        if (invite && (/\/satranc\/?$/.test(location.pathname) || new URLSearchParams(location.search).get("tool") === "satranc")) enter(invite);
    });
})();
