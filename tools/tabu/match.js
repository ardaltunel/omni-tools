(function (root) {
    "use strict";
    const normalize = text => text.toLocaleLowerCase("tr").normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    function create(cards, host, now = Date.now) {
        const players = [{...host, team:0, online:true}];
        const settings = {seconds:60, target:20, passes:3};
        let phase = "lobby", round = 0, scores = [0,0], stats, deck = [], card;
        let deadline, remaining, revision = 0, feedback = "", chat = [], tie = false;
        const team = () => round % 2;
        const members = side => players.filter(p => p.team === side);
        const speaker = side => {
            const list = members(side);
            return list[Math.floor(round / 2) % list.length]?.id;
        };
        function join(person) {
            if (phase !== "lobby" || players.length >= 12 || players.some(p=>p.id === person.id)) return false;
            players.push({...person, team:Number(members(0).length > members(1).length), online:true});
            return true;
        }
        function disconnect(id) {
            const p = players.find(p=>p.id === id);
            if (!p || p === players[0]) return;
            if (phase === "lobby") players.splice(players.indexOf(p),1);
            else {
                p.online = false;
                if (phase === "play") pause();
            }
        }
        function draw() {
            if (!deck.length) {
                deck = cards.slice();
                for (let i=deck.length-1;i>0;i--) {
                    const j = Math.floor(Math.random()*(i+1));
                    [deck[i],deck[j]] = [deck[j],deck[i]];
                }
                if (deck.length > 1 && deck.at(-1) === card) deck.unshift(deck.pop());
            }
            card = deck.pop();
            revision++;
        }
        function pause() {
            remaining = Math.max(0,deadline-now());
            phase = "pause";
            revision++;
        }
        function tick() {
            if (phase !== "play" || now() < deadline) return false;
            phase = "summary";
            revision++;
            if (team() === 1 && (tie || Math.max(...scores) >= settings.target)) {
                if (scores[0] === scores[1]) tie = true;
                else phase = "end";
            }
            feedback = phase === "end" ? "Maç tamamlandı" : "Süre doldu";
            return true;
        }
        function score(type) {
            if (type === "pass" && stats.pass >= settings.passes) return false;
            stats[type]++;
            const delta = {correct:1,taboo:-1,pass:0}[type];
            scores[team()] += delta;
            feedback = card.word + " · " + {correct:"Doğru +1",taboo:"Tabu −1",pass:"Pas"}[type];
            draw();
            return true;
        }
        function act(id, data) {
            const p = players.find(p=>p.id === id);
            if (!p?.online || !data || typeof data.type !== "string") return false;
            if (tick()) return true;
            const hostAction = p === players[0], all = players.every(q=>q.online);
            const {type,value} = data;
            if (type === "reset" && hostAction) {
                for (let i=players.length-1;i>0;i--) if (!players[i].online) players.splice(i,1);
                phase = "lobby";
                round = 0; scores = [0,0]; tie = false; chat = []; feedback = "";
                revision++;
                return true;
            }
            if (phase === "lobby") {
                if (type === "team" && [0,1].includes(value)) p.team = value;
                else if (type === "settings" && hostAction && [30,45,60,90].includes(value?.seconds)
                    && [5,10,20,30,50].includes(value.target) && [0,1,2,3,5].includes(value.passes)) {
                    settings.seconds = value.seconds;
                    settings.target = value.target;
                    settings.passes = value.passes;
                } else if (type === "start" && hostAction && [0,1].every(i=>members(i).length>=2)) {
                    phase = "ready";
                    revision++;
                } else return false;
                return true;
            }
            if (!all || data.revision !== revision) return false;
            const tells = id === speaker(team()), judges = id === speaker(1-team());
            if (phase === "summary" && type === "next" && hostAction) {
                round++; phase = "ready"; feedback = ""; chat = []; revision++;
                return true;
            }
            if (phase === "ready" && tells && type === "begin") {
                stats = {correct:0,taboo:0,pass:0};
                phase = "play"; deadline = now()+settings.seconds*1000;
                draw();
                return true;
            }
            if (phase === "pause" && type === "resume" && hostAction) {
                deadline = now()+remaining; phase = "play"; revision++;
                return true;
            }
            if (phase !== "play") return false;
            if (type === "pause" && hostAction) { pause(); return true; }
            if (tells && (type === "correct" || type === "pass") || judges && type === "taboo") return score(type);
            if (type !== "chat" || p.team !== team() || typeof value !== "string") return false;
            const text = value.trim().slice(0,140);
            if (!text) return false;
            const words = normalize(text);
            if (tells && [card.word,...card.forbidden].some(w=>(" "+words+" ").includes(" "+normalize(w)+" "))) {
                return score("taboo");
            }
            chat.push({name:p.name,text});
            chat = chat.slice(-10);
            if (!tells && words === normalize(card.word)) return score("correct");
            return true;
        }
        function view(id) {
            const narrator = speaker(team()), judge = speaker(1-team());
            const reveal = phase === "play" && (id === narrator || id === judge);
            return {phase,round,team:team(),scores:[...scores],settings:{...settings},revision,
                players:players.map(p=>({...p})), narrator,judge,me:id, feedback,chat, tie,
                stats:stats && {...stats},card:reveal ? card : null,
                ms:phase === "play" ? Math.max(0,deadline-now()) : phase === "pause" ? remaining : 0};
        }
        return {players,act,tick,view,join,disconnect};
    }
    if (typeof module === "object") module.exports = create;
    else root.createTabuMatch = create;
})(globalThis);
