"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { EventEmitter } = require("node:events");
const core = require("./core.js");

async function host(size) {
    let peer, controller;
    class Peer extends EventEmitter {
        constructor() { super(); peer = this; }
    }
    const room = {};
    const sandbox = {
        window: { Peer }, Peer,
        document: { baseURI: "https://example.org/", addEventListener() {} },
        OmniRoomCode: { invite: () => null, mount: () => ({entry:{},show(){}}), create: () => "pisti-ABCDEFGH" },
        location: { hash: "" }, URL, setTimeout, clearTimeout
    };
    vm.runInNewContext(fs.readFileSync(__dirname + "/room.js","utf8"),sandbox);
    const get = id => room[id] ||= {
        dataset:{},setAttribute(){},prepend(){},addEventListener(){}, replaceChildren(){}, close(){}, showModal(){},
        querySelector: selector => ({value:selector.includes("target") ? 51 : size})
    };
    sandbox.window.OmniPistiRoom({
        core, get, panel:{classList:{contains:()=>true}}, live:()=>true,
        render(){}, prepare(){}, animate:async()=>{}, cancelAnimations(){}, showRoundEnd(){}, syncActivity(){},
        bot:{setActive(){},getPreferences:()=>({})}, use:c=>{controller=c;}
    });
    get("online").onclick();
    get("room-join").onclick();
    await Promise.resolve();
    peer.emit("open","pisti-ABCDEFGH");
    function join(id) {
        const conn = new EventEmitter();
        conn.metadata = {key:String(id).padStart(32,"0")};
        conn.send = data => { conn.last = data; };
        conn.close = () => conn.emit("close");
        peer.emit("connection",conn);
        conn.emit("open");
        return conn;
    }
    return {join,controller,get};
}

for (const size of [2,4]) test(`Pişti online: ${size} seats, privacy, turn order and unanimous replay`, async () => {
    const {join,controller,get} = await host(size);
    const guests = [];
    for (let i=1; i<size; i++) {
        guests.push(join(i));
        if (i<size-1) assert.equal(guests[0].last.type,"seating");
    }
    assert.equal(join(9).last.type,"busy");
    if (size === 4) {
        get("room-start").onclick();
        assert.equal(guests[0].last.type,"seating");
        guests.forEach((c,i)=>c.emit("data",{type:"sit",index:i+1}));
        get("room-start").onclick();
    }
    const views = () => [controller.getView(), ...guests.map(c=>c.last.game)];
    const hands = views().flatMap(v=>v.hand.map(c=>c.id));
    assert.equal(new Set(hands).size,size*4);
    assert(guests.every(c=>!("hands" in c.last.game)));
    const original = guests[0].last.game.hand;
    guests[0].close();
    assert.equal(join(9).last.type,"busy");
    guests[0] = join(1);
    assert.deepEqual(guests[0].last.game.hand,original);
    for (let step=0; step<48; step++) {
        await new Promise(resolve=>setImmediate(resolve));
        const players = views();
        const turn = players[0].currentSeat;
        for (const [seat,v] of players.entries()) {
            assert.equal(v.moveNumber,step);
            assert.equal(v.currentSeat,(turn-seat+size)%size);
            assert.equal(v.hand.length,v.handCounts[0]);
            if (seat && seat !== turn && v.hand.length) {
                guests[seat-1].emit("data",{type:"play",seq:guests[seat-1].last.seq,cardId:v.hand[0].id});
                assert.equal(controller.getView().moveNumber,step);
            }
        }
        const cardId = players[turn].hand[0].id;
        if (!turn) assert(controller.play(cardId));
        else {
            const conn = guests[turn-1];
            conn.emit("data",{type:"play",seq:conn.last.seq,cardId});
        }
    }
    const final = views();
    for (const [seat,v] of final.entries()) {
        assert.equal(v.scores[0],final[0].scores[seat%2]);
        assert.equal(v.roundSummary.points[0],final[0].roundSummary.points[seat%2]);
    }
    controller.advance();
    for (const conn of guests) {
        assert.equal(controller.getView().moveNumber,48);
        conn.emit("data",{type:"advance",seq:conn.last.seq});
    }
    assert.equal(controller.getView().moveNumber,0);
    assert.equal(controller.getView().handCounts.length,size);
});

test("Four players choose empty chairs, stand up, shuffle and swap before dealing", async () => {
    const {join,controller,get} = await host(4);
    const a = join(1), b = join(2), c = join(3);
    const sit = (conn,index) => conn.emit("data",{type:"sit",index});
    const chairs = () => Array.from(a.last.chairs);
    sit(a,2);
    sit(b,2);
    sit(b,4);
    assert.deepEqual(chairs(),[0,null,1,null]);
    sit(a,-1);
    assert.deepEqual(chairs(),[0,null,null,null]);
    b.close();
    get("room-shuffle").onclick();
    assert.deepEqual(chairs(),[0,null,null,null]);
    const replacement = join(4);
    get("room-shuffle").onclick();
    assert.deepEqual(chairs().sort(),[0,1,2,3]);
    const before = chairs();
    get("room-chair-0").onclick();
    get("room-chair-1").onclick();
    assert.deepEqual(chairs(),[before[1],before[0],before[2],before[3]]);
    const seats = chairs();
    const partner = seats[(seats.indexOf(0)+2)%4];
    get("room-start").onclick();
    const view = controller.getView();
    assert.equal(view.playerNames[2],"Oyuncu " + (partner+1));
    const player = [null,a,replacement,c][partner];
    assert.equal(player.last.game.playerNames[2],"Oyuncu 1");
    sit(player,-1);
    assert.equal(player.last.type,"state");
    player.close();
    assert.equal(join(5).last.type,"busy");
    const back = join(partner === 2 ? 4 : partner);
    assert.equal(back.last.game.playerNames[2],"Oyuncu 1");
    assert.deepEqual(back.last.game.hand,player.last.game.hand);
});
