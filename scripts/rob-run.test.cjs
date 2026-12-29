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
