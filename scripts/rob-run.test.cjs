const {test} = require("node:test");
const assert = require("node:assert/strict");
const {validate,collect} = require("./rob-run.cjs");

test("rejects outages and malformed payloads before publishing",()=>{
    for (const value of [{},{region:{unavailable:true}},{servers:[]}])
        assert.throws(()=>validate(value,"eu","first-timers",1));
});
test("network error cannot overwrite prior snapshot", async()=>{
    const previous = {rows:[]};
    await assert.rejects(collect("na","veterans",previous,async()=>{throw Error("offline")}));
    assert.deepEqual(previous,{rows:[]});
});

const {timeline}=require("../tools/rob-run/tracker.js");
const hour=3600000;
test("a wipe removes an expired server without fabricating lastSeen",()=>{
    const startTs=Date.UTC(2026,11,22,7,9,2);
    const row={startTs};
    const wipe=startTs+168*hour;
    assert.equal(timeline([row],wipe-1).next,row);
    const result=timeline([row],wipe);
    assert.equal(result.live.length,0);
    assert.deepEqual(result.closed,[{startTs}]);
    assert.equal(result.estimate,null);
});
test("upper estimate uses similar hours across midnight and respects the daily plan",()=>{
    const start=Date.UTC(2026,11,29,0,5);
    const rows=[{startTs:start}];
    for(const [i,gap] of [2,2,2,3,4].entries()){
        const startTs=start-(24*(i+1)+.5)*hour;
        rows.push({startTs},{startTs:startTs+gap*hour});
    }
    assert.equal(timeline(rows,start).estimate,start+3*hour);
    assert.equal(timeline(rows,start,start+hour).estimate,start+hour);
    assert.equal(timeline(rows,start+4*hour).estimate,start+3*hour);
});
