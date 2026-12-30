"use strict";
const fs = require("node:fs");
const {join} = require("node:path");
const {setTimeout:wait} = require("node:timers/promises");
const interval = 240000;
const {validate,mergeLatest,collect}=require("./snapshot.cjs");
const check=(ok,message)=>{if(!ok) throw Error(message)};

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
