import {validate,mergeLatest} from "./snapshot.cjs";

const groups=/^\/(eu|na)-(first-timers|veterans)\.json$/;
const history="https://raw.githubusercontent.com/ardaltunel/omni-tools/rob-run-data/";
const headers={"Content-Type":"application/json","Access-Control-Allow-Origin":"*","Cache-Control":"no-store"};
const json=(body,status=200)=>Response.json(body,{headers,status});

export default {
    async fetch(request,env){
        const path=new URL(request.url).pathname;
        if(request.method!=="GET" || !groups.test(path)) return json({error:"Not found"},404);
        return env.FEED.get(env.FEED.idFromName("rob-run")).fetch("https://feed"+path);
    }
};

// A single coordinator shares upstream requests and rate-limit backoff across all clients.
export class ServerFeed {
    constructor(ctx){
        this.storage=ctx.storage;
        this.pending=new Map();
    }
    async fetch(request){
        const path=new URL(request.url).pathname;
        const [,region,type]=path.match(groups);
        const key=path.slice(1);
        if(!this.pending.has(key)) this.pending.set(key,this.refresh(key,region,type)
            .finally(()=>this.pending.delete(key)));
        const record=await this.pending.get(key);
        if(!record) return json({error:"No snapshot"},503);
        const saved=await this.storage.get(key);
        const response=json(record);
        response.headers.set("X-Last-Check",new Date(saved.checked).toISOString());
        response.headers.set("X-Feed-Status",saved.ok?"verified":"cached");
        response.headers.set("Access-Control-Expose-Headers","X-Last-Check, X-Feed-Status");
        return response;
    }
    async refresh(key,region,type){
        const cache=await this.storage.get([key,"retryAt"]);
        const previous=cache.get(key);
        if(previous?.checked>Date.now()-60000 || cache.get("retryAt")>Date.now()) return previous?.data;
        let data=previous?.data,ok=false;
        try {
            const query=new URLSearchParams({region,type,page:1});
            const res=await fetch("https://metaforge.app/api/rob-run/servers?"+query,{
                headers:{"User-Agent":"OmniTools-ROB-RUN/1.0 (+https://github.com/ardaltunel/omni-tools)",Accept:"application/json"},
                signal:AbortSignal.timeout(7500)
            });
            if(res.status===429){
                const value=res.headers.get("Retry-After");
                await this.storage.put("retryAt",Math.max(Date.now()+60000,Number(value)*1000+Date.now() || Date.parse(value) || 0));
            }
            if(!res.ok) throw Error("HTTP "+res.status);
            const first=validate(await res.json(),region,type,1);
            if(!data || !data.fullAt || previous.archiveCheck<Date.now()-900000){
                const archive=await fetch(history+key+"?v="+Math.floor(Date.now()/900000),{signal:AbortSignal.timeout(4500)})
                    .then(r=>r.ok?r.json():null).catch(()=>null);
                if(archive?.rows?.length && (!data || (archive.fullAt||archive.at)>(data.fullAt||0))){
                    const existing=new Map(archive.rows.map(s=>[s.id+":"+s.startTs,s]));
                    for(const row of data?.rows||[]) if(row.startTs>archive.at) existing.set(row.id+":"+row.startTs,row);
                    data={...archive,fullAt:archive.fullAt||archive.at,rows:[...existing.values()].sort((a,b)=>b.startTs-a.startTs),
                        next:data?.at>archive.at?data.next:archive.next,at:Math.max(archive.at,data?.at||0)};
                }
            }
            const merged=mergeLatest(data||{at:0,fullAt:0,rows:[]},first);
            merged.rows=merged.rows.filter(row=>row.startTs>=merged.at-11*86400000);
            data=merged;
            ok=true;
        } catch(error){console.warn(key,error.message)}
        const archiveCheck=previous?.archiveCheck>Date.now()-900000?previous.archiveCheck:Date.now();
        await this.storage.put(key,{ok,data:data||null,checked:Date.now(),archiveCheck});
        return data;
    }
}
