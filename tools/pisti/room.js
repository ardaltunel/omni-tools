"use strict";

window.OmniPistiRoom = function setupRoom({
    core, panel, get, live, render, prepare, animate, cancelAnimations, showRoundEnd, syncActivity, bot, use,
}) {
    const ui = name => get("room-" + name);
    const dialog = get("room");
    const cards = new Map(core.createDeck().map(card => [card.id, card]));
    const status = message => { ui("status").textContent = message; };
    const invite = /^#oda=(pisti-[a-f0-9]{32})$/.exec(location.hash)?.[1];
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



    // The dealer owns the deck. Send only the guest's filtered view, rotated
    // so the local seat is always at the bottom of the table.
    function guestView(state) {
        const v = core.getPlayerView(state,1);
        const flip = index => index === null ? null : 1-index;
        v.seat = 0;
        for (const key of ["dealer","currentSeat","winner","lastCapturer"]) v[key] = flip(v[key]);
        for (const key of ["scores","handCounts","captures","capturedCounts","pisti"]) v[key].reverse();
        if (v.lastMove) {
            v.lastMove.seat = flip(v.lastMove.seat);
            v.lastMove.leftoversSeat = flip(v.lastMove.leftoversSeat);
        }
        if (v.roundSummary) {
            v.roundSummary.points.reverse();
            v.roundSummary.teams.reverse();
            v.roundSummary.winner = flip(v.roundSummary.winner);
            v.roundSummary.lastCapturer = flip(v.roundSummary.lastCapturer);
        }
        delete v.hands;
        return v;
    }

    // Resolve network card IDs against the local deck before drawing any SVG.
    function readView(v) {
        if (!v || v.mode !== "duel" || !["playing","round-over","match-over"].includes(v.phase)
            || ![0,1,null].includes(v.currentSeat) || ![51,101,151].includes(v.target)
            || !Number.isInteger(v.moveNumber) || v.moveNumber < 0 || v.moveNumber > 48) return null;
        const card = item => {
            const known = cards.get(item?.id);
            if (!known) throw Error("Invalid card");
            return known;
        };
        try {
            for (const key of ["scores","handCounts","captures","capturedCounts","pisti"]) {
                if (!Array.isArray(v[key]) || v[key].length !== 2) return null;
            }
            if (v.hand.length > 4 || v.table.length > 52 || v.hand.length !== v.handCounts[0]
                || !v.handCounts.every(n=>Number.isInteger(n) && n>=0 && n<=4)) return null;
            v.hand = v.hand.map(card);
            v.table = v.table.map(item => item === null ? null : card(item));
            v.captures = v.captures.map(list=>list.map(card));
            if (v.lastMove) v.lastMove.card = card(v.lastMove.card);
            return v;
        } catch { return null; }
    }

    function refresh() {
        if (!room?.game) return;
        const r = room;
        render(r.game,{busy:r.busy,active:r.ready && live() && !r.pending,preferences:bot.getPreferences()});
        const next = get("next-round");
        next.disabled = !r.ready || r.busy || r.accepted;
        if (r.accepted) {
            next.textContent = "Yanıt bekleniyor…";
            get("status").textContent = "Arkadaşının onayı bekleniyor.";
        }
        if (!r.ready) get("status").textContent = "Bağlantı bekleniyor.";
        if (r.ready && !r.busy && live() && r.game.phase !== "playing" && !r.shown) {
            r.shown = true;
            showRoundEnd(r.game);
        }
    }
    function present(game, initial) {
        const r = room;
        const before = r.game;
        const token = ++r.token;
        cancelAnimations();
        const prepared = initial ? null : prepare();
        r.game = game;
        r.pending = r.accepted = r.shown = false;
        r.busy = live();
        refresh();
        if (!r.busy) return;
        const isCurrent = () => room === r && r.token === token && live();
        animate(before,game,{initial,prepared,isCurrent}).catch(()=>{}).finally(()=>{
            if (room !== r || r.token !== token) return;
            r.busy = false;
            refresh();
        });
    }
    function publish(state, initial = false) {
        const r = room;
        r.state = state;
        r.seq++;
        r.conn.send({type:"state",seq:r.seq,game:guestView(state),initial});
        present(core.getPlayerView(state,0),initial);
    }
    function play(cardId) {
        const r = room;
        if (!r?.ready || !live() || r.pending || r.busy || r.game?.currentSeat !== 0 ||
            !r.game.hand.some(card=>card.id === cardId)) return false;
        if (r.id) {
            r.pending = true;
            r.conn.send({type:"play",seq:r.seq,cardId});
            refresh();
        } else {
            const next = core.playCard(r.state,0,cardId);
            if (!next) return false;
            publish(next);
        }
        return true;
    }
    function advance(remote = false) {
        const r = room;
        if (!r?.ready || r.game.phase === "playing") return;
        if (remote) r.offered = true;
        else {
            r.accepted = true;
            if (r.id) r.conn.send({type:"advance",seq:r.seq});
        }
        if (!r.id && r.accepted && r.offered) {
            r.offered = false;
            publish(r.state.phase === "match-over" ? core.createGame({target:r.state.target}) : core.nextRound(r.state),true);
        } else refresh();
    }
    const online = {
        online:true, play, advance,
        getView:()=>room.game || bot.getView(),
        getPreferences:bot.getPreferences, setPreferences:bot.setPreferences,
        setActive(active) {
            if (!active) {
                room.token++;
                room.busy = false;
                cancelAnimations();
            }
            refresh();
        },
    };

    function enter(id) {
        bot.setActive(false);
        room = {id,token:0,seq:0,ready:false,game:null};
        use(online);
        get("configure").hidden = true;
        get("online").textContent = "Odadan ayrıl";
        get("next-round").hidden = true;
        get("human-hand").replaceChildren();
        get("status").textContent = "Oda beklemede.";
    }
    function leave() {
        if (room) {
            dispose(room);
            cancelAnimations();
            room = null;
            use(bot);
        }
        dialog.close();
        get("configure").hidden = false;
        get("online").textContent = "Arkadaşla oyna";
        get("next-round").disabled = false;
        if (location.hash.startsWith("#oda=pisti-")) history.replaceState(history.state,"",location.pathname+location.search);
        syncActivity();
    }
    function lobby(id) {
        ui("settings").hidden = !!id;
        ui("join").hidden = false;
        ui("join").textContent = id ? "Odaya katıl" : "Oda kur";
        ui("exit").textContent = "Vazgeç";
        ui("link").hidden = ui("copy").hidden = true;
        ui("title").textContent = id ? "Pişti daveti" : "Arkadaşla oyna";
        status(id ? "İki kişilik bir masaya davet edildin. Yalnızca güvendiğin kişilerle bağlan." :
            "Bir oda kur ve davet bağlantısını arkadaşına gönder.");
        dialog.showModal();
        syncActivity();
    }
    function waiting() {
        if (get("dialog").open) get("dialog").close();
        if (get("captures-dialog").open) get("captures-dialog").close();
        if (!dialog.open && panel.classList.contains("active")) dialog.showModal();
        syncActivity();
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
        waiting();
        ui("title").textContent = "Bağlanılamadı";
        status(message);
        ui("link").hidden = ui("copy").hidden = true;
        ui("join").hidden = false;
        ui("join").textContent = "Tekrar dene";
    }

    function wire(r,conn) {
        const host = !r.id;
        const peer = r.peer;
        const current = () => r.peer === peer && r.conn === conn;
        const lost = () => {
            if (!current()) return;
            if (!host) return fail(r,"Oda bağlantısı kesildi.");
            r.conn = null;
            r.ready = false;
            waiting();
            ui("link").hidden = ui("copy").hidden = false;
            ui("title").textContent = "Bağlantı kesildi";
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
            ready();
            publish(r.state || core.createGame({target:r.target}),true);
        });
        function ready() {
            clearTimeout(r.timer);
            r.ready = true;
            r.accepted = r.offered = false;
            dialog.close();
        }
        conn.on("data",data => {
            if (!current() || !data) return;
            if (!host) {
                if (!r.ready && data.type === "busy") return fail(r,"Bu oda dolu.");
                if (data.type !== "state" || !Number.isSafeInteger(data.seq) || data.seq <= r.seq) return;
                const game = readView(data.game);
                if (!game) return fail(r,"Masa bilgileri doğrulanamadı.");
                if (!r.ready) ready();
                r.seq = data.seq;
                present(game,!!data.initial);
            } else if (r.ready && data.seq === r.seq) {
                if (data.type === "advance") advance(true);
                if (data.type === "play" && typeof data.cardId === "string") {
                    const next = core.playCard(r.state,1,data.cardId);
                    if (next) publish(next);
                }
            }
        });
    }
    async function connect(r) {
        const host = !r.id;
        ui("join").hidden = true;
        status(host ? "Oda kuruluyor…" : "Odaya bağlanılıyor…");
        const timeout = () => fail(r,"Bağlantı kurulamadı. Ağı ve odanın açık olduğunu kontrol et.");
        r.timer = setTimeout(timeout,20000);
        const timer = r.timer;
        try {
            await loadPeer();
            if (room !== r || r.timer !== timer || !ui("join").hidden) return;
            const peer = r.peer = new Peer(host ? "pisti-"+random() : undefined,{secure:true});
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
                    const url = new URL("pisti",document.baseURI);
                    url.hash = "oda=" + id;
                    ui("link").value = url.href;
                    ui("link").hidden = ui("copy").hidden = false;
                    ui("copy").textContent = "Bağlantıyı kopyala";
                    ui("title").textContent = "Odan hazır";
                    status("Bağlantıyı paylaş ve maç boyunca bu sekmeyi açık tut.");
                } else {
                    const storage = "pisti-" + r.id;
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
    get("online").onclick = () => room ? leave() : lobby(null);
    ui("exit").onclick = leave;
    dialog.oncancel = event => { event.preventDefault(); leave(); };
    ui("join").onclick = () => {
        if (!room) enter(location.hash.startsWith("#oda=pisti-") ? invite : null);
        room.target = Number(ui("settings").querySelector("input:checked").value);
        ui("exit").textContent = "Odadan ayrıl";
        ui("settings").hidden = true;
        connect(room);
    };
    ui("copy").onclick = async () => {
        try {
            await navigator.clipboard.writeText(ui("link").value);
            ui("copy").textContent = "Bağlantı kopyalandı";
        } catch {
            ui("link").select();
            ui("copy").textContent = "Bağlantıyı seçip kopyala";
        }
    };
    dialog.addEventListener("close", () => {
        if (!room && !dialog.open) syncActivity();
    });
    document.addEventListener("tool-activated", event => {
        if (event.detail?.tool === "pisti" && room && !room.ready) waiting();
    });
    if (invite) lobby(invite);
};
