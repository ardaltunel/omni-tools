import {test} from "node:test";
import assert from "node:assert/strict";
import {deck,shuffle} from "./deck.mjs";
import {reading} from "./reading.mjs";

test("78 distinct cards with separate upright and reversed meanings",()=>{
    assert.equal(deck.length,78);
    assert.equal(new Set(deck.map(row=>row[0])).size,78);
    assert.equal(new Set(deck.flatMap(row=>row.slice(1))).size,156);
    for(const row of deck){
        assert.equal(row.length,3);
        assert.ok(row.every(Boolean));
    }
});
test("a shuffle deals the full deck without replacement",()=>{
    for(let i=0;i<100;i++){
        const cards=shuffle();
        assert.deepEqual(cards.map(c=>c.id).sort((a,b)=>a-b),deck.map((_,i)=>i));
        assert.ok(cards.every(c=>typeof c.reversed==="boolean"));
    }
});
test("all cards, topics, orientations and three time positions",()=>{
    for(const id of deck.keys())for(const reversed of [false,true]){
        const card={id,reversed};
        const summaries=new Set();
        for(const topic of [0,1,2]){
            const single=reading([card],topic);
            summaries.add(single.summary);
            assert.equal(single.entries.length,1);
            assert.ok(single.entries[0].message.toLocaleLowerCase("tr").includes(deck[id][reversed?2:1]));
            const {entries,summary}=reading([card,{id:(id+1)%78,reversed:!reversed},{id:(id+2)%78,reversed}],topic);
            assert.deepEqual(entries.map(e=>e.position),["Geçmiş","Şimdi","Gelecek"]);
            assert.equal(entries[0].direction,reversed?"Ters":"Düz");
            assert.doesNotMatch(JSON.stringify([entries,summary]),/undefined|null/);
        }
        assert.equal(summaries.size,3);
    }
});
