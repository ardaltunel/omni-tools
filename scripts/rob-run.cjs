"use strict";
const fs = require("node:fs");
const {join} = require("node:path");
const {setTimeout:wait} = require("node:timers/promises");
const interval = 240000;
const key = row => row.id + ":" + row.startTs;
const timestamp = n => Number.isSafeInteger(n) && n > 1e12 && n < 1e13;
function check(ok, reason) { if (!ok) throw Error(reason); }

function validate(page, region, type, number) {
    const area = page.region;
    check(area?.id === region && page.type === type && area.unavailable === false &&
        !page.maintenance?.active && timestamp(area.fetchedAt), "Region unavailable");
    check(page.page === number && Number.isInteger(page.total) && page.total > 0 &&
        Number.isInteger(page.pageSize) && page.pageSize > 0 &&
        page.pages === Math.ceil(page.total/page.pageSize) && page.pages <= 100 &&
        Array.isArray(page.servers) && page.servers.length > 0, "Incomplete page");
    check(Array.isArray(area.closed) && (area.nextScheduledTs == null || timestamp(area.nextScheduledTs)), "Region schema");
    for (const row of [...page.servers, ...area.closed]) {
        check(Number.isSafeInteger(row.id) && typeof row.name === "string" &&
            row.name.trim() && timestamp(row.startTs), "Invalid server");
    }
    for (const row of page.servers) {
        check(Number.isInteger(row.occupancy) && typeof row.scheduled === "boolean", "Invalid population");
    }
    for (const row of area.closed) check(timestamp(row.lastSeen) && row.lastSeen >= row.startTs, "Invalid closing");
    return page;
}

async function collect(region,type,previous,get) {
    const first = await get(1);
    const {fetchedAt,closed,nextScheduledTs} = first.region;
    check(fetchedAt >= (previous?.at || 0), "Source time regressed");
    const active = first.servers.slice();
    for (let i=2; i<=first.pages; i++) {
        const page = await get(i);
        check(page.total === first.total && Math.abs(page.region.fetchedAt-fetchedAt)<=120000, "Snapshot changed during pagination");
        check(active.at(-1).startTs >= page.servers[0].startTs, "Pages out of order");
        active.push(...page.servers);
    }
    check(active.length === first.total && new Set(active.map(key)).size === first.total, "Partial snapshot");
    const history = new Map((previous?.rows || []).map(r=>[key(r),r]));
    // A missing row alone does not establish a closure.
    for (const row of history.values()) if (!row.lastSeen) row.unconfirmed = true;
    for (const {id,name,startTs,lastSeen} of closed) {
        const k = key({id,startTs});
        history.set(k,{id,name,startTs,lastSeen,scheduled:history.get(k)?.scheduled});
    }
    for (const {id,name,startTs,occupancy,scheduled} of active)
        history.set(key({id,startTs}),{id,name,startTs,occupancy,scheduled});
    return {at:fetchedAt,next:nextScheduledTs ?? null,rows:[...history.values()].sort((a,b)=>b.startTs-a.startTs)};
}

// The first page is newest-first. Preserve older rows until the next full reconciliation.
function mergeLatest(previous,first) {
    const {fetchedAt,closed,nextScheduledTs}=first.region;
    check(previous?.rows && fetchedAt>=previous.at,"Missing or newer snapshot");
    check(first.page===1 && first.servers.length===Math.min(first.pageSize,first.total),"Partial first page");
    const history=new Map(previous.rows.map(row=>[key(row),row]));
    for(const {id,name,startTs,lastSeen} of closed){
        const k=key({id,startTs});
        history.set(k,{id,name,startTs,lastSeen,scheduled:history.get(k)?.scheduled});
    }
    for(const {id,name,startTs,occupancy,scheduled} of first.servers)
        history.set(key({id,startTs}),{id,name,startTs,occupancy,scheduled});
    const rows=[...history.values()].sort((a,b)=>b.startTs-a.startTs);
    return {at:fetchedAt,next:nextScheduledTs??null,rows,fullAt:previous.fullAt??previous.at};
}

async function main(dir,quick=false) {
    const read = (name,fallback) => fs.existsSync(join(dir,name)) ? JSON.parse(fs.readFileSync(join(dir,name),"utf8")) : fallback;
    const write = (name,data) => fs.writeFileSync(join(dir,name), JSON.stringify(data)+"\n");
    const state = read("state.json",{groups:{}});
    if (state.retryAt > Date.now()) return;
    let throttle = state.nextRequest || 0, failed = false;
    for (const type of ["first-timers","veterans"]) for (const region of ["eu","na"]) {
        const group = region+"-"+type, file = group+".json";
        const prior = read(file,null);
        const started = Date.now();
        if (state.retryAt > started) break;
        if(quick && (!prior || started < (state.groups[group]?.checked || 0)+interval)) continue;
        if(!quick && prior?.fullAt && started-prior.fullAt<1800000) continue;
        if(!quick && prior?.at && started-prior.at>3600000)
            console.warn(group,"Provider snapshot is over an hour old");
        try {
            const get=async page=>{
                await wait(Math.max(0,throttle-Date.now()));
                throttle = Date.now()+3500;
                const url = new URL("https://metaforge.app/api/rob-run/servers");
                url.search = new URLSearchParams({region,type,page});
                const response = await fetch(url,{headers:{"User-Agent":"OmniTools-ROB-RUN/1.0 (+https://github.com/ardaltunel/omni-tools)",Accept:"application/json"},signal:AbortSignal.timeout(18000)});
                if (response.status===429) {
                    const value = response.headers.get("Retry-After");
                    state.retryAt = Math.max(Date.now()+600000,Number(value)*1000+Date.now() || Date.parse(value) || 0);
                }
                check(response.ok,"MetaForge HTTP "+response.status);
                return validate(await response.json(),region,type,page);
            };
            const snapshot=quick?mergeLatest(prior,await get(1)):await collect(region,type,prior,get);
            if(!quick) snapshot.fullAt=snapshot.at;
            write(file,snapshot);
            state.groups[group]={checked:started,at:snapshot.at,ok:true};
            console.log(group,snapshot.rows.length,"records",new Date(snapshot.at).toISOString());
        } catch(error) {
            failed = true;
            state.groups[group]={checked:started,at:prior?.at||null,ok:false};
            console.warn(group,error.message);
        }
    }
    state.nextRequest=throttle;
    write("state.json",state);
    if (failed) console.log("::warning::Some groups are stale. Retained prior snapshots.");
}
module.exports = {collect,validate,mergeLatest};
if (require.main===module) main(process.argv[2],process.argv[3]==="--latest").catch(e=>{console.error(e);process.exitCode=1});
