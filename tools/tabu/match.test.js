const test = require("node:test");
const assert = require("node:assert/strict");
const create = require("./match.js");
const cards = require("./cards.js");
function setup() {
    let ms = 0;
    const game = create(cards,{id:0,name:"A"},()=>ms);
    const send = (id,type,value,revision=game.view(id).revision)=>game.act(id,{type,value,revision});
    const jump = (n=60000)=>{ms+=n; return game.tick();};
    for (let i=1;i<4;i++) game.join({id:i,name:"P"+i});
    send(0,"settings",{seconds:60,target:5,passes:1});
    return {game,send,jump};
}

test("Only host starts, settings are validated and both teams need guessers",()=>{
    const {game,send}=setup();
    assert(!send(1,"start"));
    assert(!send(1,"settings",{seconds:30,target:10,passes:0}));
    assert(!send(0,"settings",{seconds:0,target:1,passes:99}));
    send(2,"team",1);
    assert(!send(0,"start"));
    send(2,"team",0);
    assert(send(0,"start"));
    assert(!game.join({id:4}));
    assert(!send(1,"begin"));
    assert(send(0,"begin"));
    assert(!send(3,"team",0));
});

test("Roles see different cards, only the assigned judge can penalize, stale actions fail",()=>{
    const {game,send}=setup();
    send(0,"start"); send(0,"begin");
    const view = game.view(0);
    assert.equal(game.view(1).card,view.card);
    assert.equal(game.view(2).card,null);
    assert.equal(game.view(3).card,null);
    assert(!send(3,"taboo"));
    assert(!send(2,"correct"));
    assert(send(1,"taboo"));
    assert(!send(0,"correct",null,view.revision));
    assert(send(0,"pass"));
    assert(!send(0,"pass"));
    assert.deepEqual(game.view(0).scores,[-1,0]);
});

test("Written clues detect forbidden terms and guesses match Turkish case",()=>{
    const {game,send}=setup();
    send(0,"start"); send(0,"begin");
    send(0,"chat","Bu bir "+game.view(0).card.forbidden[0]+"!");
    assert.equal(game.view(0).scores[0],-1);
    assert(!game.view(2).chat.length);
    send(2,"chat",game.view(0).card.word.toLocaleUpperCase("tr"));
    assert.equal(game.view(2).scores[0],0);
    assert(!send(3,"chat","..."));
});

test("Disconnect freezes remaining time, host resumes, turns rotate, both teams get equal rounds",()=>{
    const {game,send,jump}=setup();
    send(0,"start");send(0,"begin");
    jump(15000);game.disconnect(3);
    jump();
    assert.equal(game.view(0).ms,45000);
    assert(!send(0,"resume"));
    game.players[3].online=true;
    assert(send(0,"resume"));
    for(let i=0;i<5;i++) send(0,"correct");
    jump(45000);
    assert.equal(game.view(0).phase,"summary");
    send(0,"next");send(1,"begin");
    for(let i=0;i<5;i++) send(1,"correct");
    jump();send(0,"next");
    assert(game.view(2).tie);
    assert(send(2,"begin"));
    send(2,"correct");
    jump();send(0,"next");send(3,"begin");jump();
    assert.equal(game.view(0).phase,"end");
    assert.deepEqual(game.view(0).scores,[6,5]);
    assert(send(0,"reset"));
    assert.deepEqual(game.view(0).scores,[0,0]);
});

test("Room accepts twelve players and refuses overflow",()=>{
    const {game}=setup();
    for (let id=4;id<12;id++) assert(game.join({id}));
    assert(!game.join({id:12}));
});
