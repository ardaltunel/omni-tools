(() => {
    "use strict";
    const DAY=86400000, HOUR=3600000, span=7*DAY;
    function timeline(rows,now,plan) {
        const live=[], closed=[];
        for(const s of rows) {
            if(s.lastSeen || s.startTs+span<=now) closed.push(s);
            else if(!s.unconfirmed && s.startTs<=now) live.push(s);
        }
        live.sort((a,b)=>b.startTs-a.startTs);
        const latest=live[0], next=live.at(-1);
        const similar=[], recent=[];
        for(let i=1;i<live.length;i++) {
            const age=latest.startTs-live[i].startTs;
            const gap=live[i-1].startTs-live[i].startTs;
            if(gap<=0) continue;
            if(i<=30) recent.push(gap);
            // Compare opening times across midnight, independent of the viewer's time zone.
            if(age<6*DAY && Math.abs((age+DAY/2)%DAY-DAY/2)<=HOUR) similar.push(gap);
        }
        const gaps=similar.length>=5?similar:recent;
        let estimate=null;
        if(gaps.length>=5) {
            gaps.sort((a,b)=>a-b);
            // Ignore a single unusually long gap. Never slide an expired prediction forward.
            const bound=gaps===similar?gaps.at(-2):gaps[Math.floor(.9*(gaps.length-1))];
            estimate=latest.startTs+Math.min(bound,4*HOUR);
            if(plan>latest.startTs) estimate=Math.min(estimate,plan);
        }
        return {live,closed,latest,next,estimate,samples:gaps.length};
    }
    if(typeof module!=="undefined" && module.exports) {module.exports={timeline};return}
    let refreshAt=Infinity, openedAt;
    const root = document.getElementById("rob-run-server-tracker");
    const $ = id => root.querySelector("#rr-"+id);
    const source = "https://raw.githubusercontent.com/ardaltunel/omni-tools/rob-run-data/";
    const storeKey = "omni.rr.";
    const fmt = new Intl.DateTimeFormat("tr-TR",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit"});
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
    function countdown(ms) {
        if(ms<=0) return "00:00:00";
        const secs=Math.ceil(ms/1000);
        const days=Math.floor(secs/86400);
        return (days?days+"g ":"")+[Math.floor(secs/3600)%24,Math.floor(secs/60)%60,secs%60].map(x=>String(x).padStart(2,"0")).join(":");
    }
    function tick() {
        const now=Date.now();
        if(now>=refreshAt) {render();return}
        $("age").textContent=openedAt?countdown(Math.floor((now-openedAt)/1000)*1000):"—";
        for(const [element,time,expired] of clocks) element.textContent=time?(time<=now?expired:countdown(time-now)):"—";
        const old=stale || now-data?.at>900000;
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
        const now=Date.now();
        const {live,closed,latest,next,estimate,samples}=timeline(rows,now,data?.next);
        const wipe=next?next.startTs+span:null;
        openedAt=latest?.startTs;
        refreshAt=wipe??Infinity;
        clocks=[[$("next"),data?.next,"Plan bekleniyor"],[$("est"),estimate,"Açılış bekleniyor"],[$("wipe"),wipe,"Süre doldu"]];
        $("when").textContent=data?.next?date(data.next):"Plan açıklanmadı";
        $("sample").textContent=estimate?date(estimate)+" · "+samples+" aralık":"Yeterli geçmiş yok";
        $("recent").textContent=latest?latest.name+" · #"+latest.id+" · "+date(openedAt):"—";
        $("first").textContent=next?next.name+" · #"+next.id+" · "+date(wipe):"—";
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
            const end=node("span",past?(s.lastSeen?date(s.lastSeen):"Kapanış doğrulanıyor"):"—","rr-end");
            if(!past) {clocks.push([end,s.startTs+span,"Süre doldu"]);end.title=date(s.startTs+span)}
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
            stale=!info?.ok || info.at!==record.at || Date.now()-record.at>900000;
            data=record;snapshots.set(key,record);
            try {localStorage.setItem(storeKey+key,JSON.stringify(record))} catch {}
            if(notifications && !stale) {
                const prior=known.get(key);
                const fresh=record.rows.filter(s=>prior && s.startTs+span>Date.now() && !s.lastSeen&&!s.unconfirmed&&!prior.ids.has(identity(s))&&s.startTs>=prior.at-120000);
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
