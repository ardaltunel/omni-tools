"use strict";

window.OmniPistiRoom = function setupRoom({
    core, panel, get, live, render, prepare, animate, cancelAnimations, showRoundEnd, syncActivity, bot, use,
}) {
    const ui = name => get("room-" + name);
    const dialog = get("room");
    const cards = new Map(core.createDeck().map(card => [card.id, card]));
    const status = message => { ui("status").textContent = message; };
    const invite = OmniRoomCode.invite("pisti");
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
    function guestView(state, seat) {
        const v = core.getPlayerView(state, seat);
        const count = v.handCounts.length;
        const rotate = index => index == null ? null : (index - seat + count) % count;
        const team = index => index == null ? null : (index + seat) % 2;
        v.seat = 0;
        for (const key of ["dealer","currentSeat","lastCapturer"]) v[key] = rotate(v[key]);
        for (const key of ["handCounts","captures","capturedCounts"]) {
            v[key] = v[key].slice(seat).concat(v[key].slice(0, seat));
        }
        v.winner = team(v.winner);
        if (seat % 2) {
            v.scores.reverse();
            v.pisti.reverse();
            v.roundSummary?.points.reverse();
            v.roundSummary?.teams.reverse();
        }
        if (v.lastMove) {
            v.lastMove.seat = rotate(v.lastMove.seat);
            v.lastMove.leftoversSeat = rotate(v.lastMove.leftoversSeat);
        }
        if (v.roundSummary) {
            v.roundSummary.winner = team(v.roundSummary.winner);
            v.roundSummary.lastCapturer = rotate(v.roundSummary.lastCapturer);
        }
        delete v.hands;
        return v;
    }

    // Resolve network card IDs against the local deck before drawing any SVG.
    function readView(v) {
        const count = v?.mode === "teams" ? 4 : 2;
        if (!v || !["duel","teams"].includes(v.mode) || !["playing","round-over","match-over"].includes(v.phase)
            || (v.currentSeat !== null && (!Number.isInteger(v.currentSeat) || v.currentSeat < 0 || v.currentSeat >= count)) || ![51,101,151].includes(v.target)
            || !Number.isInteger(v.moveNumber) || v.moveNumber < 0 || v.moveNumber > 48) return null;
        const card = item => {
            const known = cards.get(item?.id);
            if (!known) throw Error("Invalid card");
            return known;
        };
        try {
            for (const key of ["scores","handCounts","captures","capturedCounts","pisti"]) {
                if (!Array.isArray(v[key]) || v[key].length !== (["scores","pisti"].includes(key) ? 2 : count)) return null;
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
            get("status").textContent = "Diğer oyuncuların onayı bekleniyor.";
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
        r.votes.clear();
        for (const [seat, conn] of r.guests) {
            conn.send({type:"state",seq:r.seq,game:guestView(state, seat),initial});
        }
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
    function advance(seat = 0) {
        const r = room;
        if (!r?.ready || r.game.phase === "playing") return;
        if (seat === 0) {
            r.accepted = true;
            if (r.id) r.conn.send({type:"advance",seq:r.seq});
        }
        r.votes.add(seat);
        if (!r.id && r.votes.size === r.size) {
            publish(r.state.phase === "match-over" ? newMatch(r) : core.nextRound(r.state),true);
        } else refresh();
    }
    function newMatch(r) {
        return core.createGame({target:r.target, mode:r.size === 4 ? "teams" : "duel"});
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
        room = {id,guests:new Map(),keys:new Map(),votes:new Set(),token:0,seq:0,ready:false,game:null};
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
        codes.entry.hidden = ui("settings").hidden = !!id;
        ui("join").hidden = false;
        ui("join").textContent = id ? "Odaya katıl" : "Oda kur";
        ui("exit").textContent = "Vazgeç";
        ui("link").hidden = ui("copy").hidden = true;
        ui("title").textContent = id ? "Pişti daveti" : "Arkadaşla oyna";
        status(id ? "Pişti masasına davet edildin. Yalnızca güvendiğin kişilerle bağlan." :
            "Oda kur veya kodla katıl. Eşli oyunda karşılıklı oturanlar takım olur.");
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
        r.guests.clear();
        r.keys.clear();
        r.state = r.game = null;
        r.token++;
        cancelAnimations();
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

    function updateLobby(r) {
        const joined = r.guests.size + 1;
        if (joined === r.size) {
            r.ready = true;
            dialog.close();
            publish(r.state || newMatch(r), true);
            return;
        }
        r.ready = false;
        waiting();
        for (const conn of r.guests.values()) {
            conn.send({type:"waiting", joined, size:r.size, paused:!!r.state});
        }
        ui("title").textContent = `Masa · ${joined}/${r.size}`;
        status(r.state ? "Bağlantısı kesilen oyuncu bekleniyor." :
            "Kodu veya bağlantıyı paylaş. Masa dolunca oyun başlayacak. Bu sekmeyi açık tut.");
    }

    function wire(r,conn) {
        const host = !r.id;
        const peer = r.peer;
        let seat;
        const current = () => r.peer === peer && (host ? r.guests.get(seat) === conn : r.conn === conn);
        const lost = () => {
            if (!current()) return;
            if (!host) return fail(r,"Oda bağlantısı kesildi.");
            r.guests.delete(seat);
            if (!r.state) r.keys.delete(seat);
            updateLobby(r);
        };
        conn.on("error",lost);
        conn.on("close",lost);
        conn.on("open",() => {
            if (peer !== r.peer) return conn.close();
            if (!host) return;
            const key = conn.metadata?.key;
            for (let i = 1; i < r.size; i++) {
                if (r.state ? r.keys.get(i) === key : !r.guests.has(i)) {
                    seat = i;
                    break;
                }
            }
            if (!seat || r.guests.has(seat) || typeof key !== "string" || !/^[a-f0-9]{32}$/.test(key)
                || (!r.state && [...r.keys.values()].includes(key))) {
                conn.send({type:"busy"});
                setTimeout(()=>conn.close(),500);
                return;
            }
            r.keys.set(seat,key);
            r.guests.set(seat,conn);
            updateLobby(r);
        });
        conn.on("data",data => {
            if (!current() || !data) return;
            if (!host) {
                if (!r.ready && data.type === "busy") return fail(r,"Bu oda dolu.");
                if (data.type === "waiting" && [2,4].includes(data.size) &&
                    Number.isInteger(data.joined) && data.joined > 0 && data.joined < data.size) {
                    clearTimeout(r.timer);
                    r.ready = false;
                    waiting();
                    ui("title").textContent = `Masa · ${data.joined}/${data.size}`;
                    status(data.paused ? "Bağlantısı kesilen oyuncu bekleniyor." : "Masa dolunca oyun başlayacak.");
                    return;
                }
                if (data.type !== "state" || !Number.isSafeInteger(data.seq) || data.seq <= r.seq) return;
                const game = readView(data.game);
                if (!game) return fail(r,"Masa bilgileri doğrulanamadı.");
                clearTimeout(r.timer);
                r.ready = true;
                dialog.close();
                r.seq = data.seq;
                present(game,!!data.initial);
            } else if (r.ready && data.seq === r.seq) {
                if (data.type === "advance") advance(seat);
                if (data.type === "play" && typeof data.cardId === "string") {
                    const next = core.playCard(r.state,seat,data.cardId);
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
            const peer = r.peer = new Peer(host ? OmniRoomCode.create("pisti") : undefined,{secure:true});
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
                if (r.peer !== peer || r.conn || r.ready) return;
                if (host) {
                    clearTimeout(r.timer);
                    const url = new URL("pisti",document.baseURI);
                    url.hash = "oda=" + id;
                    codes.show(id);
                    ui("link").value = url.href;
                    ui("link").hidden = ui("copy").hidden = false;
                    ui("copy").textContent = "Bağlantıyı kopyala";
                    updateLobby(r);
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
    const codes = OmniRoomCode.mount("pisti", ui, id => {
        enter(id);
        ui("join").click();
    });
    get("online").onclick = () => room ? leave() : lobby(null);
    ui("exit").onclick = leave;
    dialog.oncancel = event => { event.preventDefault(); leave(); };
    ui("join").onclick = () => {
        if (!room) enter(location.hash.startsWith("#oda=pisti-") ? invite : null);
        room.target = Number(dialog.querySelector('[name="pisti-room-target"]:checked').value);
        room.size = Number(dialog.querySelector('[name="pisti-room-size"]:checked').value);
        codes.entry.hidden = true;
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
