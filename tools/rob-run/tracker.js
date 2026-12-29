(() => {
    "use strict";
    const root = document.getElementById("rob-run-server-tracker");
    const $ = id => root.querySelector("#rr-"+id);
    const source = "https://raw.githubusercontent.com/ardaltunel/omni-tools/rob-run-data/";
    const storeKey = "omni.rr.";
    const fmt = new Intl.DateTimeFormat("tr-TR",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});
    const date = t => fmt.format(t);
    const identity = s => s.id+":"+s.startTs;
    let region="eu", type="first-timers", status="live", page=0, list=[], clocks=[], data, stale=true;
    let timer, audio, notifications=false, toastTimer, loading=false;
    const snapshots=new Map(), known=new Map();
    const group=()=>region+"-"+type;
    const visible=()=>root.classList.contains("active");
    const title=()=> (region==="eu"?"Avrupa":"Kuzey Amerika")+" · "+(type==="veterans"?"Veteran":"Normal");
    function toast(message) {
        $("toast").textContent=message;
        clearTimeout(toastTimer);
        toastTimer=setTimeout(()=>$("toast").textContent="",4800);
    }
    function median(values) {
        if(values.length<5) return null;
        values.sort((a,b)=>a-b);
        const i=Math.floor(values.length/2);
        return (values[i]+values[values.length-1-i])/2;
    }
    function metrics(rows) {
        const sorted=rows.slice().sort((a,b)=>b.startTs-a.startTs);
        const gaps=sorted.slice(1,31).map((s,i)=>sorted[i].startTs-s.startTs).filter(d=>d>0);
        const lifetimes=sorted.filter(s=>s.lastSeen>s.startTs).sort((a,b)=>b.lastSeen-a.lastSeen).slice(0,50).map(s=>s.lastSeen-s.startTs);
        const gap=median(gaps);
        return {estimate:gap?sorted[0].startTs+gap:null,span:median(lifetimes),samples:gaps.length};
    }
    function countdown(ms) {
        if(ms<=0) return "Süre doldu";
        const secs=Math.ceil(ms/1000);
        const days=Math.floor(secs/86400);
        return (days?days+"g ":"")+[Math.floor(secs/3600)%24,Math.floor(secs/60)%60,secs%60].map(x=>String(x).padStart(2,"0")).join(":");
    }
    function tick() {
        const now=Date.now();
        for(const [element,time,expired] of clocks) element.textContent=time?(time<=now?expired:countdown(time-now)):"—";
        const old=stale || now-data?.at>1500000;
        $("state").dataset.old=old;
        $("state").textContent=data?(old?"Son kayıt":"Güncel")+" · "+date(data.at):loading?"Kayıtlar alınıyor…":"Veriye ulaşılamadı. Otomatik tekrar denenecek.";
    }
    function node(tag,text,cls) {
        const el=document.createElement(tag);
        el.textContent=text;
        if(cls) el.className=cls;
        return el;
    }
    function render() {
        const rows=data?.rows || [];
        const live=rows.filter(s=>!s.lastSeen&&!s.unconfirmed);
        const closed=rows.filter(s=>s.lastSeen);
        const {span,estimate,samples}=metrics(rows);
        const next=live.filter(s=>span && s.startTs+span>Date.now()).sort((a,b)=>a.startTs-b.startTs)[0];
        clocks=[[$("next"),data?.next,"Plan bekleniyor"],[$("est"),estimate,"Aralık aşıldı"],[$("wipe"),next?next.startTs+span:null,"Süre doldu"]];
        $("when").textContent=data?.next?date(data.next):"Plan açıklanmadı";
        $("sample").textContent=estimate?date(estimate)+" · "+samples+" aralık":"Yeterli geçmiş yok";
        $("first").textContent=next?next.name+" · #"+next.id:"Yeterli kayıt yok";
        const past=status==="closed";
        $("last").textContent=past?"Son görülme":"Tahmini wipe";
        for(const b of root.querySelectorAll("[data-status]")) b.textContent=b.dataset.status==="closed"?"Kapanmış ("+closed.length+")":"Aktif ("+live.length+")";
        for(const opt of $("sort").options) opt.disabled=past && ["soon","busy"].includes(opt.value);
        if($("sort").selectedOptions[0]?.disabled) $("sort").value="new";
        const q=$("search").value.trim().toLowerCase().replace(/^#/,"");
        const sort={new:(a,b)=>b.startTs-a.startTs,old:(a,b)=>a.startTs-b.startTs,name:(a,b)=>a.name.localeCompare(b.name),busy:(a,b)=>b.occupancy-a.occupancy,soon:(a,b)=>a.startTs-b.startTs};
        list=(past?closed:live).filter(s=>(s.name+" "+s.id).toLowerCase().includes(q)).sort(sort[$("sort").value]);
        const size=12;
        page=Math.max(0,Math.min(page,Math.ceil(list.length/size)-1));
        const start=page*size;
        const box=$("rows");
        box.replaceChildren();
        for(const s of list.slice(start,start+size)) {
            const row=node("div","","rr-row");
            const info=node("div","");
            const id=node("button","#"+s.id,"rr-id");
            id.setAttribute("aria-label","Sunucu ID kopyala "+s.id);
            id.title="ID kopyala";
            id.onclick=async()=>{
                try { await navigator.clipboard.writeText(String(s.id)); toast("ID kopyalandı · "+s.id); }
                catch { const range=document.createRange(); range.selectNodeContents(id); getSelection().removeAllRanges(); getSelection().addRange(range); toast("Kimliği elle kopyala · "+s.id); }
            };
            info.append(node("b",s.name),id);
            const level=node("span",past?"—":(["Düşük","Orta","Yüksek"][s.occupancy]??"Seviye "+s.occupancy),"rr-level");
            if(!past) level.dataset.level=s.occupancy;
            const opened=node("span",date(s.startTs),"rr-open");
            const end=node("span",past?date(s.lastSeen):"—","rr-end");
            if(!past && span) {clocks.push([end,s.startTs+span,"Süre doldu"]);end.title=date(s.startTs+span)}
            row.append(info,level,opened,end);box.append(row);
        }
        if(!list.length) box.append(node("p",data?"Eşleşen sunucu yok.":loading?"Sunucular alınıyor…":"Bu grup için kayıt alınamadı.","rr-empty"));
        $("count").textContent=list.length?(start+1)+"–"+Math.min(start+size,list.length)+" / "+list.length:"0 sonuç";
        $("prev").disabled=!page;$("forward").disabled=start+size>=list.length;
        tick();
    }
    function notify(fresh) {
        const text=fresh.length===1?fresh[0].name+" · #"+fresh[0].id:fresh.length+" yeni sunucu";
        toast(title()+" · "+text);
        if(audio) {
            const osc=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime;
            osc.connect(gain).connect(audio.destination);osc.frequency.value=660;
            osc.frequency.setValueAtTime(880,t+.12);
            gain.gain.setValueAtTime(.06,t);gain.gain.exponentialRampToValueAtTime(.001,t+.55);
            osc.start();osc.stop(t+.55);
        }
        try { if(window.Notification?.permission==="granted") new Notification("ROB RUN · "+title(),{body:text,tag:"omni-"+group()}); } catch {}
    }
    $("bell").onclick=async()=>{
        if(!notifications) {
            try {audio ||= new AudioContext();await audio.resume()} catch {}
            try {if(window.Notification?.permission==="default") await Notification.requestPermission()} catch {}
            toast(window.Notification?.permission==="granted"?"Seçili sunucular için bildirimler açık.":"Tarayıcı izni yok. Sayfa içi uyarılar açık.");
            known.delete(group());
        }
        notifications=!notifications;
        $("bell").setAttribute("aria-pressed",notifications);
        $("bell").querySelector("span").textContent=notifications?"Bildirimler açık":"Bildirimleri aç";
        if(notifications) load();
    };
    async function json(path) {
        const res=await fetch(source+path+".json",{cache:"no-cache",signal:AbortSignal.timeout(15000)});
        if(!res.ok) throw Error("cache");
        return res.json();
    }
    let generation=0;
    async function load(){
        if(!visible() && !notifications) return;
        const key=group(),seq=++generation;
        const old=snapshots.get(key);
        loading=true;
        if(!old) {
            try {
                const saved=JSON.parse(localStorage.getItem(storeKey+key));
                if(Array.isArray(saved?.rows)&&saved.at) snapshots.set(key,saved);
            } catch {}
        }
        data=snapshots.get(key);if(!old) stale=true;
        if(visible() && !old) render();
        try {
            const [state,record]=await Promise.all([json("state"),json(key)]);
            if(seq!==generation) return;
            if(!Array.isArray(record.rows)||!record.at||record.at<(data?.at||0)) throw Error("cache");
            const info=state.groups[key];
            stale=!info?.ok || info.at!==record.at || Date.now()-record.at>1500000;
            data=record;snapshots.set(key,record);
            try {localStorage.setItem(storeKey+key,JSON.stringify(record))} catch {}
            if(notifications && !stale) {
                const prior=known.get(key);
                const fresh=record.rows.filter(s=>prior && !s.lastSeen&&!s.unconfirmed&&!prior.ids.has(identity(s))&&s.startTs>=prior.at-120000);
                known.set(key,{at:record.at,ids:new Set(record.rows.map(identity))});
                if(fresh.length) notify(fresh);
            }
        } catch {if(seq===generation) stale=true}
        finally {if(seq===generation){loading=false;if(visible()) render()}}
    }
    for(const kind of ["region","type","status"]) {
        const buttons=root.querySelectorAll("[data-"+kind+"]");
        for(const button of buttons) button.onclick=()=>{
            if(button.getAttribute("aria-pressed")==="true") return;
            buttons.forEach(b=>b.setAttribute("aria-pressed",b===button));
            page=0;
            if(kind==="status"){status=button.dataset.status;render();return}
            if(kind==="region") region=button.dataset.region;else type=button.dataset.type;
            known.delete(group());
            data=snapshots.get(group());stale=true;loading=true;render();load();
        };
    }
    $("search").oninput=$("sort").onchange=()=>{page=0;render()};
    $("prev").onclick=()=>{page--;render()};
    $("forward").onclick=()=>{page++;render()};
    $("zone").textContent=fmt.resolvedOptions().timeZone;
    function fullscreen(){
        const full=document.fullscreenElement===root || root.classList.contains("rr-expanded");
        $("full").title=full?"Tam ekrandan çık":"Tam ekran";
        $("full").setAttribute("aria-label",$("full").title);
    }
    $("full").onclick=async()=>{
        if(document.fullscreenElement===root) await document.exitFullscreen();
        else if(root.classList.contains("rr-expanded")) root.classList.remove("rr-expanded");
        else try {await root.requestFullscreen()} catch {root.classList.add("rr-expanded")}
        fullscreen();
    };
    document.addEventListener("fullscreenchange",fullscreen);
    document.addEventListener("keydown",e=>{if(e.key==="Escape"){root.classList.remove("rr-expanded");fullscreen()}});
    function activate(){
        clearInterval(timer);
        if(visible()){
            load();timer=setInterval(tick,1000);
        }else root.classList.remove("rr-expanded");
    }
    new MutationObserver(activate).observe(root,{attributes:true,attributeFilter:["class"]});
    window.addEventListener("online",load);
    window.addEventListener("offline",()=>{stale=true;if(visible())tick()});
    setInterval(()=>{if(visible() || notifications) load()},90000);
    activate();
})();
