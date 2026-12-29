(() => {
    "use strict";
    const el = id => document.getElementById("tn-" + id);
    const panel = document.getElementById("tn");
    const local = document.getElementById("tabu-app");
    const teams = ["Mercan","Turkuaz"];
    let room, view, deadline, lastSecond;
    let invite = OmniRoomCode.invite("tabu");
    const status = message => el("status").textContent = message;
    const codes = OmniRoomCode.mount("tabu", el, connect);

    function mode(online) {
        panel.hidden = !online;
        local.hidden = online;
        el("invite").hidden = !invite;
        el("create").hidden = codes.entry.hidden = !!invite;
        if (online && !room) status(invite ? "Bir Tabu masasına davet edildin." : "");
    }
    el("local").onclick = () => {
        mode(false);
        window.tabuLocal.resume();
    };
    document.getElementById("tabu-online").onclick = () => mode(true);
    el("create").onclick = () => connect(null);
    el("invite").onclick = () => connect(invite);
    el("copy").onclick = async () => {
        try {
            await navigator.clipboard.writeText(el("link").value);
            el("copy").textContent = "Bağlantı kopyalandı";
        } catch { el("link").select(); }
    };
    function stopMic() {
        if (!room) return;
        room.stream?.getTracks().forEach(t=>t.stop());
        room.stream = null;
        for (const call of room.calls.values()) call.close();
        room.calls.clear();
        el("mic").textContent = "Mikrofonu aç";
        el("mic").setAttribute("aria-pressed","false");
    }
    function syncCalls() {
        if (!view || !room) return;
        const others = view.players.filter(p=>p.online && p.id!==view.me);
        for (const [id,call] of room.calls) {
            if (!others.some(p=>p.id===id)) { call.close(); room.calls.delete(id); }
        }
        for (const [call,audio] of room.audio) {
            if (!others.some(p=>p.id===call.peer)) {
                audio.srcObject = null;
                call.close();
                room.audio.delete(call);
            }
        }
        if (!room.stream) return;
        for (const p of others) {
            if (room.calls.has(p.id)) continue;
            const call = room.peer.call(p.id,room.stream);
            if (call) {
                const calls = room.calls;
                calls.set(p.id,call);
                const clear = ()=>{ if (calls.get(p.id)===call) calls.delete(p.id); };
                call.on("close",clear);
                call.on("error",clear);
            }
        }
    }
    el("mic").onclick = async () => {
        const r = room;
        if (!r || !view) return;
        el("audio-note").textContent = "";
        if (r.stream) return stopMic();
        el("mic").disabled = true;
        try {
            const stream = await navigator.mediaDevices.getUserMedia({audio:true});
            if (room !== r || !panel.closest(".active") || document.hidden) {
                stream.getTracks().forEach(t=>t.stop());
                return;
            }
            r.stream = stream;
            el("mic").textContent = "Mikrofonu kapat";
            el("mic").setAttribute("aria-pressed","true");
            syncCalls();
        } catch {
            stopMic();
            el("audio-note").textContent = "Mikrofon açılamadı. İzinleri kontrol et veya yazarak oyna.";
        } finally { el("mic").disabled = false; }
    };
    function receiveCall(r,call) {
        if (room !== r) return call.close();
        if (!view?.players.some(p=>p.id===call.peer && p.online)) {
            if (call.pendingRoster) return call.close();
            call.pendingRoster = true;
            setTimeout(()=>receiveCall(r,call),1200);
            return;
        }
        const audio = document.createElement("audio");
        r.audio.set(call,audio);
        call.on("stream",stream=>{
            if (room !== r || !r.audio.has(call)) return;
            audio.srcObject = stream;
            audio.play().catch(()=>el("audio-note").textContent="Sesi başlatmak için ekrana dokun.");
        });
        call.on("close",()=>{audio.srcObject=null; r.audio.delete(call);});
        call.answer();
    }
    panel.addEventListener("click",()=>room?.audio.forEach(a=>{
        if (a.paused && a.srcObject) a.play().catch(()=>{});
    }));
    document.addEventListener("visibilitychange",()=>{ if (document.hidden) stopMic(); });
    document.addEventListener("tool-activated",e=>{ if (e.detail.tool!=="tabu") stopMic(); });
    window.addEventListener("pagehide",()=>{ if (room) leave(); });

    function leave(message="") {
        if (!room) return;
        const r = room;
        stopMic();
        room = view = null;
        clearTimeout(r.timeout);
        clearInterval(r.timer);
        r.audio.forEach(a=>a.srcObject=null);
        r.peer?.destroy();
        el("entry").hidden = false;
        el("connected").hidden = true;
        el("word").textContent = el("text").value = el("audio-note").textContent = "";
        el("history").replaceChildren();
        el("forbidden").replaceChildren();
        if (invite) history.replaceState(history.state,"",location.pathname+location.search);
        invite = null;
        mode(true);
        status(message);
    }
    el("exit").onclick = () => leave();
    function loadPeer() {
        if (window.Peer) return Promise.resolve();
        return new Promise((resolve,reject)=>{
            const script = document.createElement("script");
            script.src = "https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js";
            script.integrity = "sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu";
            script.crossOrigin = "anonymous";
            script.onload = resolve;
            script.onerror = reject;
            document.head.append(script);
        });
    }
    function publish(r) {
        for (const [id,c] of r.links) c.send({type:"view",data:r.game.view(id)});
        render(r.game.view(r.id));
    }
    function hostConnection(r,c) {
        const id = c.peer;
        c.on("open",()=>{
            if (room!==r || !r.game) return c.close();
            const name = String(c.metadata?.name || "").trim().slice(0,18);
            const key = c.metadata?.key;
            const player = r.game.players.find(p=>p.name.toLocaleLowerCase("tr")===name.toLocaleLowerCase("tr"));
            const returning = player && !player.online && r.keys.get(player.id)===key;
            if (!name || typeof key!=="string" || !/^[a-f0-9]{32}$/.test(key) || r.links.has(id) ||
                (player ? !returning : !r.game.join({id,name}))) {
                c.send({type:"reject",message:player?"Bu ad kullanımda. Başka bir ad seç.":"Oda dolu veya oyun başladı."});
                return setTimeout(()=>c.close(),500);
            }
            if (returning) {
                r.keys.delete(player.id);
                player.id = id;
                player.online = true;
            }
            r.keys.set(id,key);
            r.links.set(id,c);
            publish(r);
        });
        const lost = ()=>{
            if (room!==r || r.links.get(id)!==c) return;
            r.links.delete(id);
            r.game.disconnect(id);
            if (!r.game.players.some(p=>p.id===id)) r.keys.delete(id);
            publish(r);
        };
        c.on("close",lost);
        c.on("error",lost);
        c.on("data",data=>{
            if (room===r && r.links.get(id)===c && r.game.act(id,data)) publish(r);
        });
    }
    async function connect(target) {
        const name = el("name").value.trim();
        if (!name) { status("Önce oyuncu adını yaz."); el("name").focus(); return; }
        if (room) return;
        const r = room = {target,links:new Map(),keys:new Map(),calls:new Map(),audio:new Map()};
        el("entry").hidden = el("match").hidden = el("lobby").hidden = true;
        el("connected").hidden = false;
        el("mic").hidden = true;
        status(target?"Masaya bağlanılıyor…":"Oda kuruluyor…");
        const fail = () => { if (room===r) leave("Bağlantı kurulamadı. Oda kodunu ve internet bağlantını kontrol et."); };
        r.timeout = setTimeout(fail,20000);
        try {
            await loadPeer();
            if (room!==r) return;
            const peer = r.peer = new Peer(target?undefined:OmniRoomCode.create("tabu"),{secure:true});
            peer.on("error",()=>{if (!r.id || !view) fail();});
            peer.on("disconnected",()=>{ if (room===r && !peer.destroyed) peer.reconnect(); });
            peer.on("call",call=>receiveCall(r,call));
            peer.on("connection",c=>target?c.close():hostConnection(r,c));
            peer.on("open",id=>{
                if (room!==r || r.id) return;
                r.id = id;
                if (!target) {
                    const url = new URL("tabu",document.baseURI);
                    url.hash = "oda="+id;
                    el("link").value = url.href;
                    el("link").hidden = false;
                    el("copy").textContent = "Bağlantıyı kopyala";
                    codes.show(id);
                    r.game = createTabuMatch(window.OmniTabuCards,{id,name});
                    publish(r);
                } else {
                    let key = crypto.randomUUID().replaceAll("-","");
                    try {
                        const storage = "tabu-seat-"+target;
                        key = sessionStorage.getItem(storage) || key;
                        sessionStorage.setItem(storage,key);
                    } catch {}
                    const c = r.conn = peer.connect(target,{reliable:true,serialization:"json",metadata:{name,key}});
                    c.on("data",msg=>{
                        if (room!==r) return;
                        if (msg?.type==="reject") return leave(String(msg.message));
                        if (msg?.type==="view") render(msg.data);
                    });
                    c.on("error",fail);
                    c.on("close",()=>{if (room===r) leave("Oda bağlantısı kesildi. Aynı ad ve kodla tekrar katılabilirsin.");});
                }
                r.timer = setInterval(()=>{
                    if (room!==r) return;
                    if (r.game?.tick()) publish(r);
                    updateClock();
                },150);
            });
        } catch { fail(); }
    }

    function send(type,value) {
        if (!room || !view) return;
        const data = {type,value,revision:view.revision};
        if (room.game) {
            if (room.game.act(room.id,data)) publish(room);
        } else room.conn.send(data);
    }
    panel.querySelectorAll("[data-tn]").forEach(button=>button.onclick=()=>{
        const type = button.dataset.tn;
        if (type==="reset" && view.phase!=="end" && !confirm("Maç sonlandırılıp lobiye dönülsün mü?")) return;
        send(type,Number(button.dataset.side));
    });
    el("settings").onchange = ()=>send("settings",{
        seconds:+el("seconds").value,target:+el("target").value,passes:+el("passes").value
    });
    const syncSend = () => el("chat").querySelector("button").disabled = !el("text").value.trim();
    el("text").oninput = syncSend;
    el("chat").onsubmit = event=>{
        event.preventDefault();
        if (!el("text").value.trim()) return;
        send("chat",el("text").value.trim());
        el("text").value = "";
        syncSend();
        el("text").focus({preventScroll:true});
    };
    const action = type => panel.querySelector('[data-tn="'+type+'"]');
    const item = text => {
        const li = document.createElement("li");
        li.textContent = text;
        return li;
    };
    function updateClock() {
        if (view?.phase!=="play") return;
        const seconds = Math.max(0,Math.ceil((deadline-performance.now())/1000));
        el("clock").textContent = seconds+" sn";
        if (panel.closest(".active") && seconds!==lastSecond && seconds<=5 && seconds) window.tabuLocal.playSound("warning");
        lastSecond = seconds;
    }
    let lastMessages;
    function render(v) {
        const r = room;
        clearTimeout(r.timeout);
        const prev = view;
        view = v;
        syncCalls();
        const host = !!r.game;
        const me = v.players.find(p=>p.id===v.me);
        const who = id => v.players.find(p=>p.id===id)?.name;
        const missing = v.players.filter(p=>!p.online);
        const playing = v.phase==="play", lobby = v.phase==="lobby";
        const tells = v.me===v.narrator, judges = v.me===v.judge;
        const active = me.team===v.team;
        el("mic").hidden = false;
        el("lobby").hidden = !lobby;
        el("match").hidden = lobby;
        el("share").hidden = !host;
        status(missing.length ? missing.map(p=>p.name).join(", ")+" için yeniden bağlantı bekleniyor." :
            (host?"Oda sahibi · ":"")+me.name+" · "+teams[me.team]+" takımı");
        if (lobby) {
            el("word").textContent = el("text").value = "";
            el("forbidden").replaceChildren();
            lastMessages = undefined;
            el("history").replaceChildren();
            for (const i of [0,1]) {
                const members = v.players.filter(p=>p.team===i);
                el("list"+i).replaceChildren(...members.map(p=>item(p.name+(p===me?" · Sen":""))));
                const button = panel.querySelector('[data-side="'+i+'"]');
                button.disabled = me.team===i;
                button.textContent = me.team===i?"Takımın":"Katıl";
            }
            for (const key of ["seconds","target","passes"]) {
                el(key).value = v.settings[key];
                el(key).disabled = !host;
            }
            el("start").hidden = !host;
            el("start").disabled = [0,1].some(i=>v.players.filter(p=>p.team===i).length<2);
            el("hint").textContent = v.players.length+"/12 oyuncu · "+(el("start").disabled?
                "Her takıma en az iki oyuncu gerekiyor.":host?"Hazır olduğunuzda maçı başlat.":"Oda sahibinin başlatması bekleniyor.");
            return;
        }
        const paused = v.phase==="pause";
        const match = el("match");
        if (paused && prev?.phase==="play") {
            for (const id of ["face","desk"]) {
                const box = el(id);
                box.style.setProperty("--held-height",box.getBoundingClientRect().height+"px");
            }
        } else if (!paused) {
            for (const id of ["face","desk"]) el(id).style.removeProperty("--held-height");
        }
        match.dataset.phase = v.phase;
        if (prev?.revision!==v.revision && !paused && !(playing && prev?.phase==="pause")) el("text").value="";
        syncSend();
        el("red").textContent = v.scores[0];
        el("blue").textContent = v.scores[1];
        el("round").textContent = (v.tie?"Uzatma":"Tur")+" "+(v.round+1)+" · "+teams[v.team];
        el("speaker").textContent = who(v.narrator);
        el("judge").textContent = who(v.judge);
        el("feedback").textContent = v.feedback;
        if (panel.closest(".active") && prev?.revision!==v.revision && playing && prev?.phase==="play") {
            window.tabuLocal.playSound(v.feedback.includes("−1")?"taboo":v.feedback.endsWith("Pas")?"pass":"correct");
        }
        if (panel.closest(".active") && prev?.phase==="play" && ["summary","end"].includes(v.phase)) window.tabuLocal.playSound("time");
        el("role").textContent = tells?"Anlatıcı sensin":judges?"Hakem sensin":active?"Tahmin sırası sende":"İzleyici";
        el("face").classList.toggle("revealed",!!v.card);
        el("forbidden").replaceChildren(...(v.card?.forbidden || []).map(item));
        let title,guide,clock;
        if (playing) {
            deadline = performance.now()+v.ms;
            title = v.card?.word || (active?"Kelimeyi bul":"Rakip anlatıyor");
            guide = tells?"Yasaklı kelimeleri kullanmadan anlat. Sesli doğru tahmini onayla." :
                judges?"Yasaklı kelime duyarsan Tabu’ya bas." : active?"Sesli tahmin et veya cevabı yaz.":"Bu tur kartı yalnızca anlatıcı ve hakem görür.";
            updateClock();
        } else if (v.phase==="ready") {
            title = tells?"Hazır mısın?":who(v.narrator)+" anlatacak";
            guide = "Doğru +1, Tabu −1. "+v.settings.passes+" pas hakkı. Hedef "+v.settings.target+" puan. Süreyi anlatıcı başlatır.";
            clock = v.settings.seconds+" sn";
        } else if (v.phase==="pause") {
            title = "Oyun duraklatıldı";
            guide = missing.length ? "Oyuncuların yeniden bağlanması bekleniyor." : host ? "Süre kaldığı yerden devam edecek." : "Oda sahibinin oyunu sürdürmesi bekleniyor.";
            clock = Math.ceil(v.ms/1000)+" sn";
        } else {
            title = v.phase==="end" ? teams[Number(v.scores[1]>v.scores[0])]+" kazandı!" : "Tur tamamlandı";
            guide = v.stats.correct+" doğru · "+v.stats.taboo+" tabu · "+v.stats.pass+" pas";
            clock = v.phase==="end"?"Final":"Süre doldu";
        }
        if (clock) el("clock").textContent = clock;
        el("word").textContent = title;
        el("guide").textContent = guide;
        const allowed = {
            begin:v.phase==="ready" && tells, correct:playing && tells, pass:playing && tells,
            taboo:playing && judges, next:v.phase==="summary" && host, pause:playing && host,
            resume:v.phase==="pause" && host, reset:host && !playing
        };
        for (const [type,show] of Object.entries(allowed)) {
            action(type).hidden = !show;
            action(type).disabled = !!missing.length && type!=="reset";
        }
        if (playing) {
            const left = v.settings.passes-v.stats.pass;
            action("pass").textContent = "Pas · "+left;
            action("pass").disabled = left<=0;
        }
        const history = el("history");
        const messages = JSON.stringify(v.chat);
        if (!prev || lastMessages!==messages) {
            lastMessages = messages;
            history.replaceChildren(...v.chat.map(msg=>{
                const row = document.createElement("p");
                const author = document.createElement("b");
                author.textContent = msg.name;
                row.append(author,document.createTextNode(msg.text));
                return row;
            }));
            history.scrollTop = history.scrollHeight;
        }
        el("empty").textContent = paused ? "Mesajlaşma duraklatıldı." :
            !playing ? "Bu turda henüz mesaj yok." :
            tells ? "İlk ipucunu yaz veya mikrofonu açarak anlat." :
            active ? "Anlatıcıyı dinle ve tahminini yaz." : "Takımın yazılı ipuçları ve tahminleri burada görünecek.";
        el("chat").hidden = !playing || !active;
        el("text").placeholder = tells?"İpucu yaz…":"Tahminini yaz…";
        el("text").setAttribute("aria-label",tells?"İpucu yaz":"Tahminini yaz");
    }
    mode(true);
})();
