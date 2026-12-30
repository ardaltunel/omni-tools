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

test("alerts only for newly opened, confirmed servers since opt-in",()=>{
    const {newOpenings}=require("../tools/rob-run/tracker.js");
    const now=Date.UTC(2026,11,29,7,21);
    const prior={at:now-60000,rows:[{id:1,startTs:now-90000}]};
    const opened={id:1,startTs:now-20000};
    const record={at:now,rows:[...prior.rows,opened,
        {id:2,startTs:now-50000},
        {id:3,startTs:now-10000,lastSeen:now},
        {id:4,startTs:now-10000,unconfirmed:true}]};
    assert.deepEqual(newOpenings(prior,record,now-30000,now),[opened]);
    assert.deepEqual(newOpenings(record,record,now-30000,now),[]);
});

test("inactive tracker does not trigger its own class observer",()=>{
    const source=require("node:fs").readFileSync(require.resolve("../tools/rob-run/tracker.js"),"utf8");
    const classes=new Set(["tool-panel"]);
    let observer,writes=0;
    const root={
        classList:{contains:key=>classes.has(key),remove(key){writes++;classes.delete(key)}},
        querySelector:()=>({}),querySelectorAll:()=>[]
    };
    const events={addEventListener(){}};
    require("node:vm").runInNewContext(source,{
        URL,window:events,document:{...events,getElementById:()=>root,currentScript:{src:"https://example.org/tracker.js"}},
        MutationObserver:class {constructor(fn){observer=fn} observe(){}},
        setInterval(){},clearInterval(){}
    });
    observer();
    assert.equal(writes,0);
});

test("archived starts inform the estimate without appearing in the active list",()=>{
    const start=Date.UTC(2026,11,29,8);
    const rows=[{startTs:start}];
    for(const [i,gap] of [1812,2040,2383,2506,3873].entries()){
        const startTs=start-[2,7,6,8,3][i]*24*hour;
        rows.push({startTs},{startTs:startTs+gap*1000});
    }
    const result=timeline(rows,start);
    assert.equal(result.estimate,start+2506000);
    assert.ok(result.live.every(s=>s.startTs>start-168*hour));
    assert.equal(timeline([],start).estimate,null);
});

test("wipe and elapsed labels omit seconds, including the first and last minute",()=>{
    const {duration}=require("../tools/rob-run/tracker.js");
    assert.equal(duration(59999),"1 dk’dan az");
    assert.equal(duration(59000,true),"Az önce");
    assert.equal(duration(60000,true),"1 dk önce");
    assert.equal(duration(25*hour+125000,true),"1 gün 1 sa 2 dk önce");
    assert.equal(duration(81*60000+11000),"1 sa 21 dk");
});

test("EU Veteran on December 29 uses comparable openings instead of repeating a four-hour gap",()=>{
    const startTs=1798539148000;
    const rows=[{startTs},{startTs:startTs-4*hour}];
    for(const [start,gap] of [[1798107813000,10797000],[1798192542000,12253000],
        [1797849847000,10890000],[1798275540000,14400000]]) {
        rows.push({startTs:start},{startTs:start+gap});
    }
    const now=Date.UTC(2026,11,29,12,15,32);
    const result=timeline(rows,now);
    assert.equal(result.estimate,Date.UTC(2026,11,29,13,36,41));
    assert.equal(Math.floor((result.estimate-now)/60000),81);
});

test("a delayed snapshot keeps the opening clock running until its deadline",()=>{
    const source=require("node:fs").readFileSync(require.resolve("../tools/rob-run/tracker.js"),"utf8");
    let now=Date.UTC(2026,11,29,12), tick;
    const start=now-2*hour;
    const record={at:now-20*60000,next:now+13*hour,rows:Array.from({length:5},(_,i)=>({
        id:i+1,name:"Server",startTs:start-i*3*hour,occupancy:1
    }))};
    const elements={};
    const node=()=>({value:"",dataset:{},append(){},replaceChildren(){},setAttribute(){}});
    const root={
        classList:{contains:key=>key==="active"},
        querySelector:key=>elements[key]??=node(),querySelectorAll:()=>[]
    };
    require("node:vm").runInNewContext(source,{
        URL,Date:{now:()=>now},window:{addEventListener(){}},
        document:{addEventListener(){},getElementById:()=>root,createElement:node,
            currentScript:{src:"https://example.org/tracker.js"}},
        localStorage:{getItem:()=>JSON.stringify(record)},fetch:()=>new Promise(()=>{}),
        AbortSignal,MutationObserver:class {observe(){}},
        setInterval(fn,delay){if(delay===1000) tick=fn},clearInterval(){}
    });
    assert.match(elements["#rr-state"].textContent,/Güncelleme bekleniyor/);
    assert.equal(elements["#rr-est"].textContent,"01:00:00");
    assert.equal(elements["#rr-age"].textContent,"2 sa önce");
    assert.doesNotMatch(elements["#rr-wipe"].textContent,/:/);
    now+=1000;tick();
    assert.equal(elements["#rr-est"].textContent,"00:59:59");
    now+=hour;tick();
    assert.equal(elements["#rr-est"].textContent,"Tahmin süresi doldu");
});

test("only the subscribed group fires, even after browsing another list",async()=>{
    const source=require("node:fs").readFileSync(require.resolve("../tools/rob-run/tracker.js"),"utf8");
    const elements={},calls=[],handlers={};
    const node=()=>({value:"",dataset:{},focus(){},contains:()=>false,querySelector:()=>({}),setAttribute(){},append(){},replaceChildren(){}});
    const root={classList:{contains:()=>false},querySelector:key=>elements[key]??=node(),querySelectorAll:()=>[]};
    let poll,now=Date.UTC(2026,11,29,12);
    require("node:vm").runInNewContext(source,{
        URL,AbortSignal,Date:{now:()=>now},window:{addEventListener(){}},
        document:{addEventListener(name,fn){handlers[name]??=fn},getElementById:()=>root,currentScript:{src:"https://example.org/tracker.js"}},
        localStorage:{getItem:()=>"eu-veterans",setItem(){}},MutationObserver:class {observe(){}},
        setTimeout(){},clearTimeout(){},setInterval(fn){poll=fn},
        fetch:async url=>{
            calls.push(new URL(url).hostname+"/"+url.split("?")[0].split("/").at(-1));
            if(calls.length===1) throw Error("unavailable");
            return {ok:true,json:async()=>({at:now,rows:[{name:"Test",id:10,startTs:now-1000}]})};
        }
    });
    const watch=root.querySelector("#rr-watch");
    watch.options=[{value:"eu-veterans",textContent:"Avrupa · Veteran"},{value:"na-veterans",textContent:"Kuzey Amerika · Veteran"}];
    const alerts=root.querySelector("#rr-alerts");
    alerts.hidden=true;
    elements["#rr-bell"].onclick();
    assert.equal(alerts.hidden,false);
    assert.equal(watch.value,"eu-veterans");
    assert.equal(calls.length,0);
    await elements["#rr-save"].onclick();
    assert.equal(alerts.hidden,true);
    elements["#rr-bell"].onclick();
    watch.value="na-veterans";
    handlers.pointerdown({target:{}});
    assert.equal(alerts.hidden,true);
    elements["#rr-bell"].onclick();
    assert.equal(watch.value,"eu-veterans");
    handlers.keydown({key:"Escape",preventDefault(){},stopImmediatePropagation(){}});
    assert.equal(alerts.hidden,true);
    await new Promise(setImmediate);
    now+=90000;
    poll();
    await new Promise(setImmediate);
    assert.deepEqual(calls,["omni-tools-rob-run-live.omni-tools.workers.dev/eu-veterans.json",
        "raw.githubusercontent.com/eu-veterans.json","omni-tools-rob-run-live.omni-tools.workers.dev/eu-veterans.json"]);
    assert.match(elements["#rr-toast"].textContent,/Avrupa · Veteran · Test/);
    elements["#rr-bell"].onclick();
    elements["#rr-stop"].onclick();
    assert.equal(alerts.hidden,true);
    poll();
    assert.equal(calls.length,3);
});

test("NA Veteran bridges one missed four-hour opening without inventing an active server",()=>{
    const {forecast}=require("../tools/rob-run/tracker.js");
    const startTs=Date.UTC(2026,11,29,8,19,58);
    const due=startTs+4*hour, now=due+325000;
    const rows=[{id:2158,startTs}];
    for(let i=1;i<=5;i++){
        const start=startTs-24*i*hour;
        rows.push({startTs:start},{startTs:start+4*hour},{startTs:start+8*hour});
    }
    const at=Date.UTC(2026,11,29,12,11,30);
    const result=forecast(rows,now,null,at);
    assert.equal(result.projected,true);
    assert.equal(result.estimate-now,(3*3600+54*60+35)*1000);
    assert.equal(result.latest.id,2158);
    assert.equal(result.live.length,rows.length);
    assert.equal(forecast(rows,now,null,now).estimate,due);
    assert.equal(forecast(rows,due+4*hour,null,at).estimate,due);
    assert.equal(forecast(rows,now,due+hour,at).estimate,due);
    const confirmed=forecast([{id:2009,startTs:due},...rows],now,null,now);
    assert.equal(confirmed.latest.id,2009);
    assert.equal(confirmed.estimate,result.estimate);
    assert.ok(!confirmed.projected);
});

test("latest page publishes Lone Loma immediately and preserves the rest of the list",()=>{
    const {mergeLatest}=require("./rob-run.cjs");
    const prior={at:Date.UTC(2026,11,29,12,30,38),rows:[
        {id:3677,startTs:1798545713000,name:"Shadow Falls",occupancy:2},
        {id:1245,startTs:Date.UTC(2026,11,22,12,54),name:"Lone Springs"}
    ]};
    const opened={id:1915,startTs:1798547954000,name:"Lone Loma",occupancy:1,scheduled:false};
    const page={page:1,pageSize:2,total:3,servers:[opened,prior.rows[0]],
        region:{fetchedAt:Date.UTC(2026,11,29,12,40,56),closed:[]}};
    const now=Date.UTC(2026,11,29,12,45,6);
    const data=mergeLatest(prior,page);
    const result=timeline(data.rows,now);
    assert.equal(result.latest.id,1915);
    assert.equal(result.next.id,1245);
    assert.equal(result.live.length,3);
    assert.equal(mergeLatest(data,page).rows.length,3);
    assert.equal(prior.rows.length,2);
    assert.throws(()=>mergeLatest(data,{...page,servers:[opened]}));
    assert.throws(()=>mergeLatest(data,{...page,region:{...page.region,fetchedAt:prior.at}}));
});

test("live feed shares simultaneous lookups and retains the last good response on throttling",async t=>{
    const {ServerFeed,default:worker}=await import("./rob-run-live.mjs");
    const cache=new Map(),feed=new ServerFeed({storage:{get:async key=>Array.isArray(key)?cache:cache.get(key),put:async(k,v)=>cache.set(k,v)}});
    const request=new Request("https://feed/eu-first-timers.json");
    const now=Date.now();
    let calls=0;
    t.mock.method(globalThis,"fetch",async url=>{
        if(url.startsWith("https://raw.githubusercontent.com/")) return Response.json({rows:[]});
        if(++calls>1) return new Response(null,{status:429,headers:{"Retry-After":"120"}});
        return Response.json({page:1,pages:1,pageSize:25,total:1,type:"first-timers",
            region:{id:"eu",unavailable:false,closed:[],fetchedAt:now},
            servers:[{id:1534,name:"Stormy Campos",startTs:now-30000,occupancy:1,scheduled:false}]});
    });
    const responses=await Promise.all([feed.fetch(request),feed.fetch(request)]);
    for(const r of responses) assert.equal((await r.json()).rows[0].id,1534);
    assert.equal(responses[0].headers.get("X-Feed-Status"),"verified");
    assert.equal(calls,1);
    cache.get("eu-first-timers.json").checked-=61000;
    const delayed=await feed.fetch(request);
    assert.equal(delayed.headers.get("X-Feed-Status"),"cached");
    assert.equal((await delayed.json()).at,now);
    assert.equal(calls,2);
    assert.ok(cache.get("retryAt")>=now+120000);
    assert.equal((await worker.fetch(new Request("https://feed/invalid"),{})).status,404);
});

test("EU Normal uses the lower rank for the December 30 Broken Sol window",()=>{
    const rows=[{startTs:1798591127000,id:2727}];
    for(const [startTs,seconds] of [
        [1798590187000,940],
        [1798505244000,5991],
        [1798504120000,1124],
        [1798420165000,3278],
        [1798333231000,4975],
        [1798331788000,1443],
        [1798244511000,4231],
        [1798158015000,4574],
        [1798071584000,6720],
        [1797987354000,7055],
        [1797985000000,2354],
        [1797900887000,5360]
    ]) rows.push({startTs},{startTs:startTs+seconds*1000});
    const now=Date.UTC(2026,11,30,1,0,0);
    const x=timeline(rows,now);
    assert.equal(x.samples,12);
    assert.equal(x.estimate,Date.UTC(2026,11,30,1,55,1));
    assert.equal(timeline(rows,now+60000).estimate,x.estimate);
});

test("Stormy Cerro uses comparable EU Normal hours and keeps the scheduled cap",()=>{
    const rows=[{id:4265,startTs:1798596500000}];
    for(const [startTs,seconds] of [
        [1798511235000,7285],
        [1798423443000,5055],
        [1798338206000,6411],
        [1798166073000,10916],
        [1798162589000,3484],
        [1798078304000,3961],
        [1797906247000,7373],
        [1797818277000,7171]
    ]) rows.push({startTs},{startTs:startTs+seconds*1000});
    const now=Date.UTC(2026,11,30,3,35,54);
    const {forecast}=require("../tools/rob-run/tracker.js");
    const eu=forecast(rows,now,null,now,"eu-first-timers");
    assert.equal(eu.samples,8);
    const later=Date.UTC(2026,11,30,3,42,35);
    const plan=Date.UTC(2026,11,30,17);
    const updated=forecast(rows,later,plan,Date.UTC(2026,11,30,3,40,58),"eu-first-timers");
    assert.equal(updated.revised,true);
    assert.equal(updated.samples,5);
    assert.equal(updated.latest.id,4265);
    assert.equal(updated.estimate,rows[0].startTs+7373000);
    assert.equal(updated.estimate-later,1718000);
    const before=rows[0].startTs+6400000;
    assert.equal(forecast(rows,before+30000,plan,before,"eu-first-timers").estimate,updated.estimate);
    assert.equal(forecast(rows,later,later+60000,later,"eu-first-timers").estimate,eu.estimate);
    assert.equal(forecast(rows,later,plan,now,"eu-first-timers").estimate,eu.estimate);
    assert.ok(Math.abs(eu.estimate-now-204000)<5000);
    assert.equal(forecast(rows,now,now+60000,now,"eu-first-timers").estimate,now+60000);
    for(const key of ["na-first-timers","eu-veterans","na-veterans"])
        assert.equal(forecast(rows,now,null,now,key).estimate,timeline(rows,now).estimate);
});

test("poll follows the Worker check instead of waiting another full minute",()=>{
    const {nextCheck}=require("../tools/rob-run/tracker.js");
    const now=Date.UTC(2026,11,30,3,42,35);
    const checked=age=>new Date(now-age).toISOString();
    assert.equal(nextCheck(checked(59000),now),now+1000);
    assert.equal(nextCheck(checked(30000),now),now+30000);
    assert.equal(nextCheck(checked(0),now),now+60000);
    assert.equal(nextCheck(null,now),now+60000);
    assert.equal(nextCheck(checked(-90000),now),now+60000);
});

test("refreshes when the shared cache expires and checks fallback on a failed source check",async()=>{
    const source=require("node:fs").readFileSync(require.resolve("../tools/rob-run/tracker.js"),"utf8");
    const elements={},calls=[];
    const node=()=>({value:"",dataset:{},append(){},replaceChildren(){},setAttribute(){}});
    const root={classList:{contains:k=>k==="active"},querySelector:k=>elements[k]??=node(),querySelectorAll:()=>[]};
    let now=Date.UTC(2026,11,30,3,42,35),poll;
    const checked=now-59000;
    require("node:vm").runInNewContext(source,{
        URL,AbortSignal,Date:class extends Date {static now(){return now}},
        window:{addEventListener(){}},document:{addEventListener(){},getElementById:()=>root,createElement:node,currentScript:{src:"https://example.org/tracker.js"}},
        localStorage:{getItem:()=>null,setItem(){}},MutationObserver:class {observe(){}},
        clearInterval(){},setInterval(fn,delay){if(delay===2000) poll=fn},
        fetch:async url=>{
            calls.push(url);
            const backup=url.includes("raw.githubusercontent.com");
            return {ok:true,headers:{get:k=>k==="X-Last-Check"?new Date(checked).toISOString():
                calls.length===1?"verified":"cached"},
                json:async()=>({at:backup?now:checked,rows:[{id:1,name:backup?"New":"Old",startTs:checked-1000,occupancy:1}]})};
        }
    });
    await new Promise(setImmediate);
    poll();
    assert.equal(calls.length,1);
    now+=2000;
    poll();
    await new Promise(setImmediate);
    assert.equal(calls.length,3);
    assert.match(elements["#rr-recent"].textContent,/New/);
});
