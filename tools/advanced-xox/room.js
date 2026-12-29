(() => {
    "use strict";
    const ui = name => document.getElementById("xox-" + name);
    const panel = document.getElementById("advanced-xox");
    const status = text => { xoxStatus.textContent = text; };
    let botWins;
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


    const codes = OmniRoomCode.mount("xox", ui, id => {
        enter(id);
        connect(room);
    });
    function layout(online) {
        codes.entry.hidden = online;
        for (const el of panel.querySelectorAll(".xox-options,.xox-mode,#xox-restart,#xox-create")) el.hidden = online;
        ui("controls").hidden = !online;
        ui("link").hidden = ui("copy").hidden = ui("again").hidden = true;
        ui("x-label").textContent = room?.side === "O" ? "Rakip" : "Sen";
        ui("o-label").textContent = !online ? "Bot" : room.side === "O" ? "Sen" : "Rakip";
        panel.classList.toggle("playing-o",room?.side === "O");
    }
    function enter(id) {
        botWins = xoxState.wins;
        room = {id,side:id ? "O" : "X",moves:[],round:0,ready:false,play:index=>play(index,true)};
        xoxState.online = room;
        xoxState.wins = {X:0,O:0};
        resetAdvancedXox();
        layout(true);
        ui("join").hidden = !id;
        ui("join").textContent = "Odaya katıl";
        ui("note").textContent = id ? "O ile oynayacaksın. Yalnızca güvendiğin kişilerle bağlan." : "Kodu veya bağlantıyı paylaş ve sekmeyi açık tut.";
        status(id ? "XOX daveti aldın." : "Oda kuruluyor…");
    }
    function refresh() {
        renderAdvancedXox();
        ui("again").hidden = !room.ready || !xoxState.over;
        ui("again").disabled = !!room.requested;
        ui("again").textContent = room.requested ? "Yanıt bekleniyor…" : room.offered ? "Rövanşı kabul et" : "Rövanş iste";
    }
    function play(index,local) {
        if (!room.ready || xoxState.over || (room.side === xoxState.turn) !== local ||
            !Number.isInteger(index) || index < 0 || index > 8 || xoxState.board[index]) return;
        room.moves.push(index);
        playXoxMove(index,xoxState.turn);
        xoxState.turn = xoxState.turn === "X" ? "O" : "X";
        if (local) room.conn.send({type:"move",round:room.round,ply:room.moves.length,index});
        refresh();
    }
    function rematch(local) {
        if (!room?.ready || !xoxState.over) return;
        if (local) {
            room.requested = true;
            room.conn.send({type:"again",round:room.round});
        } else room.offered = true;
        if (room.offered && room.requested) {
            room.moves = [];
            room.round++;
            room.offered = room.requested = false;
            resetAdvancedXox();
        }
        refresh();
    }
    ui("again").onclick = () => rematch(true);

    // Rebuild queues as well as cells. Occupancy alone loses expiry order.
    function restore(data) {
        if (!Array.isArray(data.moves) || !Number.isSafeInteger(data.round) || data.round < 0 ||
            ![data.wins?.X,data.wins?.O].every(n=>Number.isSafeInteger(n) && n >= 0)) return false;
        let position = {board:Array(9).fill(""),queues:{X:[],O:[]}};
        let turn = "X";
        for (const index of data.moves) {
            if (position.winner || !Number.isInteger(index) || index<0 || index>8 || position.board[index]) return false;
            position = simulateXoxMove(position,index,turn);
            turn = turn === "X" ? "O" : "X";
        }
        room.moves = data.moves;
        room.round = data.round;
        Object.assign(xoxState,{board:position.board,queues:position.queues,turn,over:!!position.winner,
            moves:data.moves.length,wins:{X:data.wins.X,O:data.wins.O}});
        return true;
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
        refresh();
        status(message);
        ui("link").hidden = ui("copy").hidden = true;
        ui("join").hidden = false;
        ui("join").textContent = "Tekrar dene";
    }

    function wire(r,conn) {
        const host = r.side === "X";
        const peer = r.peer;
        const current = () => r.peer === peer && r.conn === conn;
        const lost = () => {
            if (!current()) return;
            if (!host) return fail(r,"Oda bağlantısı kesildi.");
            r.conn = null;
            r.ready = false;
            refresh();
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
            conn.send({type:"start",moves:r.moves,round:r.round,wins:xoxState.wins});
            ready();
        });
        function ready() {
            clearTimeout(r.timer);
            r.ready = true;
            ui("link").hidden = ui("copy").hidden = true;
            r.offered = r.requested = false;
            ui("note").textContent = "Çevrimiçi · " + r.side + " ile oynuyorsun.";
            refresh();
        }
        conn.on("data",data => {
            if (!current() || !data) return;
            if (!host && !r.ready) {
                if (data.type === "busy") return fail(r,"Bu oda dolu.");
                if (data.type !== "start" || !Array.isArray(data.moves)) return;
                if (!restore(data)) return fail(r,"Konum doğrulanamadı.");
                ready();
            } else if (data.round === r.round && data.type === "move" && data.ply === r.moves.length+1) {
                play(data.index,false);
            } else if (data.round === r.round && data.type === "again") {
                rematch(false);
            }
        });
    }
    async function connect(r) {
        const host = r.side === "X";
        ui("join").hidden = true;
        status(host ? "Oda kuruluyor…" : "Odaya bağlanılıyor…");
        const timeout = () => fail(r,"Bağlantı kurulamadı. Ağı ve odanın açık olduğunu kontrol et.");
        r.timer = setTimeout(timeout,20000);
        const timer = r.timer;
        try {
            await loadPeer();
            if (room !== r || r.timer !== timer || !ui("join").hidden) return;
            const peer = r.peer = new Peer(host ? OmniRoomCode.create("xox") : undefined,{secure:true});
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
                    const url = new URL("gelismis-xox",document.baseURI);
                    url.hash = "oda=" + id;
                    codes.show(id);
                    ui("link").value = url.href;
                    ui("link").hidden = ui("copy").hidden = false;
                    ui("copy").textContent = "Bağlantıyı kopyala";
                    status("Oda hazır. Arkadaşın bekleniyor.");
                } else {
                    const storage = "xox-" + r.id;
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
        xoxState.online = null;
        xoxState.wins = botWins;
        if (location.hash.startsWith("#oda=")) history.replaceState(history.state,"",location.pathname+location.search);
        resetAdvancedXox();
    };
    window.addEventListener("DOMContentLoaded",() => {
        const invite = OmniRoomCode.invite("xox");
        if (invite && (/\/gelismis-xox\/?$/.test(location.pathname) || new URLSearchParams(location.search).get("tool") === "gelismis-xox")) enter(invite);
    });
})();
