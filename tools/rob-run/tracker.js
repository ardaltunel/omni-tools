(() => {
    "use strict";
    const DAY=86400000, HOUR=3600000, span=7*DAY;
    function timeline(rows,now,plan,groupKey) {
        const live=[], closed=[];
        for(const s of rows) {
            if(s.lastSeen || s.startTs+span<=now) closed.push(s);
            else if(!s.unconfirmed && s.startTs<=now) live.push(s);
        }
        live.sort((a,b)=>b.startTs-a.startTs);
        const latest=live[0], next=live.at(-1);
        // Include archived starts so a wipe never changes the forecast for the same opening.
        const starts=[...new Set(rows.filter(s=>!s.unconfirmed && s.startTs<=latest?.startTs &&
            latest.startTs-s.startTs<=10*DAY).map(s=>s.startTs))].sort((a,b)=>b-a);
        const history=[];
        for(let i=1;i<starts.length;i++){
            const age=starts[0]-starts[i];
            const gap=starts[i-1]-starts[i];
            if(gap>4*HOUR+60000) continue; // incomplete history
            const distance=Math.abs((age+DAY/2)%DAY-DAY/2);
            history.push({distance,gap:Math.min(gap,4*HOUR)});
        }
        history.sort((a,b)=>a.distance-b.distance);
        const similar=history.filter(x=>x.distance<=35*60000);
        const gaps=(similar.length>=4?similar:history.slice(0,4)).map(x=>x.gap).sort((a,b)=>a-b);
        let estimate=null;
        if(gaps.length>=4){
            // Allow a longer recovery after two servers open in rapid succession.
            const quantile=starts[0]-starts[1]<10*60000 ? .9 : gaps.length>=20 ? .625 : .6;
            // In the standard window, use the lower percentile on zero-based ranks.
            // Keep the conservative rank for sparse history and rapid openings.
            const rank=quantile===.6 && gaps.length>=10 ? gaps.length-1 : gaps.length;
            estimate=latest.startTs+gaps[Math.floor(quantile*rank)];
            // In sparse EU Normal windows a single rank can jump by tens of minutes.
            // Smooth comparable intervals by circular time-of-day distance.
            if(groupKey==="eu-first-timers" && similar.length>=5 && similar.length<10 && quantile!==.9){
                let total=0, weights=0;
                for(const {distance,gap} of similar){
                    const weight=Math.exp(-distance/(8*60000));
                    total+=gap*weight;
                    weights+=weight;
                }
                estimate=latest.startTs+Math.round(total/weights/1000)*1000;
            }
            if(plan>latest.startTs) estimate=Math.min(estimate,plan);
        }
        return {live,closed,latest,next,estimate,samples:gaps.length,gaps};
    }
    // Bridge one missed four-hour cycle only when both historical windows agree.
    // A projected opening never becomes a server, a notification or a history entry.
    function forecast(rows,now,plan,at,groupKey) {
        const result=timeline(rows,now,plan,groupKey);
        const {latest,estimate}=result;
        // Once the source confirms that the first estimate passed without an opening,
        // condition on longer observed intervals. Never infer a new server from the clock.
        if(estimate && estimate<=now && at>=estimate && now-at<=15*60000 && (!plan || plan>now)){
            const remaining=result.gaps.filter(gap=>latest.startTs+gap>at);
            if(remaining.length>=3){
                // Use the same 60th percentile as the standard opening window.
                const revised=latest.startTs+remaining[Math.floor(remaining.length*.6)];
                if(revised>now && (!plan || revised<=plan))
                    return {...result,estimate:revised,revised:true,samples:remaining.length};
            }
        }
        if(!estimate || estimate>now || !(at<estimate) || now>=estimate+4*HOUR ||
           estimate-latest.startTs!==4*HOUR || (plan && plan<=estimate)) return result;
        const following=timeline([{startTs:estimate},...rows],now,plan,groupKey);
        if(following.estimate!==estimate+4*HOUR) return result;
        return {...result,estimate:following.estimate,projected:true,samples:following.samples};
    }
    function newOpenings(prior,record,since,now){
        if(record.at<=prior.at) return [];
        const ids=new Set(prior.rows.map(identity));
        return record.rows.filter(s=>!s.lastSeen && !s.unconfirmed && s.startTs+span>now &&
            s.startTs<=now && s.startTs>=since && s.startTs>=prior.at-300000 && !ids.has(identity(s)));
    }
    function identity(s){return s.id+":"+s.startTs}
    function duration(ms,elapsed=false) {
        const minutes=Math.floor(Math.max(0,ms)/60000);
        if(!minutes) return elapsed?"Az önce":"1 dk’dan az";
        const days=Math.floor(minutes/1440), hours=Math.floor(minutes/60)%24, mins=minutes%60;
        return [days&&days+" gün",hours&&hours+" sa",mins&&mins+" dk"].filter(Boolean).join(" ")+(elapsed?" önce":"");
    }
    // The shared Worker caches each group for one minute after its check completes.
    function nextCheck(checked,now){
        if(!checked) return now+60000;
        const last=Date.parse(checked);
        if(!Number.isFinite(last) || last>now+5000) return now+60000;
        if(now-last>65000) return now+15000;
        return Math.max(now+1000,Math.min(now+60000,last+60000));
    }
    if(typeof module!=="undefined" && module.exports) {module.exports={timeline,newOpenings,duration,forecast,nextCheck};return}
    let deadline=null, refreshAt=Infinity, openedAt, projected=false;
    const root = document.getElementById("rob-run-server-tracker");
    const $ = id => root.querySelector("#rr-"+id);
    const source = "https://raw.githubusercontent.com/ardaltunel/omni-tools/rob-run-data/";
    const storeKey = "omni.rr.";
    const fmt = new Intl.DateTimeFormat("tr-TR",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",second:"2-digit"});
    const shortDate=new Intl.DateTimeFormat("tr-TR",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});
    const date = t => fmt.format(t);
    let region="eu", type="first-timers", page=0, list=[], clocks=[], data, stale=true;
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
        if(now>=refreshAt) {
            render();
            if(!loading) load();
            return;
        }
        $("age").textContent=openedAt?duration(now-openedAt,true):"—";
        for(const [element,time,expired,kind] of clocks) {
            const value=kind==="age"?duration(now-time,true):!time?"—":time<=now?expired:
                kind==="wipe"?duration(time-now):countdown(time-now);
            if(element.textContent!==value) element.textContent=value;
        }
        const overdue=deadline && now>=deadline && data?.at<deadline;
        const old=projected || overdue || stale || now-data?.at>120000;
        const label=title()+(projected?" · Olası sonraki açılış":old && data?" · Son kayda göre tahmini açılış":" · Tahmini açılış");
        if($("est-label").textContent!==label) $("est-label").textContent=label;
        $("state").dataset.old=old;
        $("state").textContent=data?(old?"Güncelleme bekleniyor · Son kayıt":"Güncel")+" · "+date(data.at):loading?"Kayıtlar alınıyor…":"Veriye ulaşılamadı. Otomatik tekrar denenecek.";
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
        const result=forecast(rows,now,data?.next,data?.at,group());
        const {live,latest,next,estimate,samples}=result;
        projected=!!result.projected;
        const wipe=next?next.startTs+span:null;
        deadline=estimate;
        openedAt=latest?.startTs;
        refreshAt=Math.min(wipe??Infinity,estimate>now?estimate:Infinity,data?.next>now?data.next:Infinity);
        clocks=[[$("next"),data?.next,"Plan bekleniyor"],[$("est"),estimate,"Tahmin süresi doldu"],[$("wipe"),wipe,"Süre doldu","wipe"]];
        $("when").textContent=data?.next?date(data.next):"Plan açıklanmadı";
        $("sample").textContent=!estimate?"Yeterli geçmiş yok":estimate<=now?"Yeni açılış doğrulanmadı":
            date(estimate)+(projected?" · Önceki açılış henüz doğrulanmadı":result.revised?" · Güncellenmiş tahmin":" · "+samples+" aralık");
        $("recent").textContent=latest?latest.name+" · #"+latest.id+" · "+date(openedAt):"—";
        $("first").textContent=next?next.name+" · #"+next.id+" · "+shortDate.format(wipe):"—";
        $("active-count").textContent="Aktif sunucular · "+live.length;
        const q=$("search").value.trim().toLowerCase().replace(/^#/,"");
        const sort={new:(a,b)=>b.startTs-a.startTs,old:(a,b)=>a.startTs-b.startTs,name:(a,b)=>a.name.localeCompare(b.name),busy:(a,b)=>b.occupancy-a.occupancy,soon:(a,b)=>a.startTs-b.startTs};
        list=live.filter(s=>(s.name+" "+s.id).toLowerCase().includes(q)).sort(sort[$("sort").value]);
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
            const level=node("span",(["Düşük","Orta","Yüksek","Dolu"][s.occupancy]??"Seviye "+s.occupancy),"rr-level");
            level.dataset.level=s.occupancy;
            const opened=node("span","","rr-open");
            const ago=node("b","");
            opened.append(ago,node("small",shortDate.format(s.startTs)));
            opened.title=date(s.startTs);
            clocks.push([ago,s.startTs,null,"age"]);
            const end=node("span","—","rr-end");
            clocks.push([end,s.startTs+span,"Süre doldu","wipe"]);end.title=shortDate.format(s.startTs+span);
            row.append(info,level,opened,end);box.append(row);
        }
        if(!list.length) box.append(node("p",data?"Eşleşen sunucu yok.":loading?"Sunucular alınıyor…":"Bu grup için kayıt alınamadı.","rr-empty"));
        $("count").textContent=list.length?(start+1)+"–"+Math.min(start+size,list.length)+" / "+list.length:"0 sonuç";
        $("prev").disabled=!page;$("forward").disabled=start+size>=list.length;
        tick();
    }
    let enabledSince=0, deliveryError=false, watched, subscription=0;
    const watchName=()=>[...$("watch").options].find(o=>o.value===watched)?.textContent;
    function selectWatch(key){
        subscription++;
        watched=key;
        $("watch").value=key;
        enabledSince=Date.now();
        known.clear();
        if(snapshots.has(key)) known.set(key,snapshots.get(key));
        try {localStorage.setItem(storeKey+"watch",key)} catch {}
    }
    const permission=()=>window.isSecureContext && window.Notification?.requestPermission
        ? Notification.permission : "unsupported";
    function updateAlerts(){
        const mode=permission(),full=notifications && mode==="granted" && !deliveryError;
        const bell=$("bell");
        bell.dataset.on=String(notifications);
        bell.querySelector("span").textContent=full?"Bildirimler açık":notifications?"Sayfa uyarıları açık":"Bildirimleri aç";
        bell.title=notifications?watchName()+" · Bildirim ayarları":"Bildirim ayarları";
        $("test").hidden=$("stop").hidden=!notifications;
        $("save").textContent=!notifications?"Bildirimleri aç":mode==="default"?"İzin iste":"Kaydet";
        $("alert-detail").textContent=mode==="denied"?"Yalnızca sayfa içi uyarı alırsın. Sistem bildirimleri için siteye izin ver."
            :mode==="unsupported"?"Bu tarayıcıda yalnızca sayfa içi uyarı alabilirsin."
            :deliveryError?"Sistem bildirimi gönderilemedi. Site izinlerini kontrol et."
            :"Yalnızca seçtiğin grup için uyarı alırsın. Bu sekmeyi açık tut.";
    }
    function closeSettings(focus=true){
        $("alerts").hidden=true;
        $("bell").setAttribute("aria-expanded","false");
        if(focus) $("bell").focus();
    }
    $("bell").onclick=()=>{
        if(!$("alerts").hidden) return closeSettings();
        let saved;
        try {saved=localStorage.getItem(storeKey+"watch")} catch {}
        $("watch").value=watched || ([...$("watch").options].some(o=>o.value===saved)?saved:group());
        updateAlerts();
        $("alerts").hidden=false;
        $("bell").setAttribute("aria-expanded","true");
        $("watch").focus();
    };
    $("close").onclick=()=>closeSettings();
    function dismissOutside(event){
        if(!$("alerts").hidden && !$("alerts").contains(event.target) && !$("bell").contains(event.target)) closeSettings(false);
    }
    document.addEventListener("pointerdown",dismissOutside);
    document.addEventListener("focusin",dismissOutside);
    document.addEventListener("keydown",event=>{
        if(event.key==="Escape" && !$("alerts").hidden){
            event.preventDefault();
            event.stopImmediatePropagation();
            closeSettings();
        }
    },true);
    function enableSound() {
        try {
            audio ||= new AudioContext();
            audio.onstatechange=updateAlerts;
            audio.resume().catch(updateAlerts);
        } catch {updateAlerts()}
    }
    async function chime(token){
        if(!audio) return;
        try {
            if(audio.state!=="running") await audio.resume();
            if(!notifications || token!==subscription) return;
            const osc=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime;
            osc.connect(gain).connect(audio.destination);osc.frequency.value=660;
            osc.frequency.setValueAtTime(880,t+.12);
            gain.gain.setValueAtTime(.06,t);gain.gain.exponentialRampToValueAtTime(.001,t+.55);
            osc.start();osc.stop(t+.55);
        } catch {updateAlerts()}
    }
    const workerURL=new URL("alerts-sw.js",document.currentScript.src);
    async function notify(body,test=false) {
        const token=subscription;
        const heading=(test?"Test":"Rob Run")+" · "+watchName();
        const options={body,tag:"omni-"+watched+(test?"-test":"")};
        toast(heading+" · "+body);
        chime(token);
        if(permission()!=="granted") return;
        try {
            // Mobile browsers require persistent notifications. Keep the scope inside this tool.
            if(!navigator.serviceWorker) throw Error("worker");
            const registration=await navigator.serviceWorker.register(workerURL);
            const worker=registration.installing || registration.waiting;
            if(!registration.active && worker) await new Promise((resolve,reject)=>{
                const timeout=setTimeout(reject,5000);
                worker.onstatechange=()=>{
                    if(worker.state==="activated" || worker.state==="redundant"){
                        clearTimeout(timeout);
                        if(worker.state==="activated") resolve(); else reject();
                    }
                };
            });
            if(!notifications || token!==subscription) return;
            await registration.showNotification(heading,options);
            deliveryError=false;
        } catch {
            if(!notifications || token!==subscription) return;
            try {new Notification(heading,options);deliveryError=false}
            catch {deliveryError=true}
        }
        updateAlerts();
    }
    async function startAlerts(){
        // Ask in the click handler, before awaiting audio or network operations.
        let request;
        try {if(permission()==="default") request=Notification.requestPermission()} catch {}
        if(!notifications || watched!==$("watch").value) selectWatch($("watch").value);
        notifications=true;
        deliveryError=false;
        enableSound();
        closeSettings();
        updateAlerts();
        pollWatch();
        if(request){
            try {await request} catch {}
            updateAlerts();
        }
    }
    $("save").onclick=startAlerts;
    $("stop").onclick=()=>{
        notifications=false;
        subscription++;
        known.clear();
        closeSettings();
        updateAlerts();
    };
    $("test").onclick=()=>{
        closeSettings();
        enableSound();
        notify("Bildirim testi · "+(permission()==="granted"?"Sistem ve ses kontrolü":"Sayfa içi uyarı"),true);
    };
    window.addEventListener("focus",()=>{
        if(notifications) {updateAlerts();if(due(watched)) pollWatch()}
        if(visible() && !loading && due(group())) load()
    });
    const dueAt=new Map();
    const due=key=>Date.now()>=(dueAt.get(key)||0);
    async function json(url,key) {
        const res=await fetch(url,{cache:"no-cache",signal:AbortSignal.timeout(12000)});
        if(!res.ok) throw Error("cache");
        const result=await res.json();
        if(key && result){
            dueAt.set(key,nextCheck(res.headers?.get("X-Last-Check"),Date.now()));
            if(res.headers?.get("X-Feed-Status")==="cached"){
                result.cached=true;
                dueAt.set(key,Math.max(dueAt.get(key),Date.now()+15000));
            }
        }
        return result;
    }
    const liveSource="https://omni-tools-rob-run-live.omni-tools.workers.dev/";
    let revision, revisionAt=0;
    async function readGroup(key) {
        const path=key+".json";
        const latest=await json(liveSource+path,key).catch(()=>{
            dueAt.set(key,Date.now()+15000);
            return null;
        });
        const valid=Number.isSafeInteger(latest?.at) && Array.isArray(latest.rows) && latest.rows.length;
        if(valid && !latest.cached && latest.at>=(snapshots.get(key)?.at||0) && Date.now()-latest.at<120000) return latest;
        let record=await json(source+path+"?v="+Math.floor(Date.now()/60000)).catch(()=>null);
        // Branch URLs can lag by several minutes. Resolve an immutable snapshot only when needed.
        if(!record?.at || Date.now()-record.at>120000){
            try {
                if(Date.now()-revisionAt>90000){
                    revisionAt=Date.now();
                    revision=json("https://api.github.com/repos/ardaltunel/omni-tools/git/ref/heads/rob-run-data?v="+Math.floor(revisionAt/90000))
                        .then(result=>result.object.sha);
                }
                const sha=await revision;
                if(!/^[a-f0-9]{40}$/.test(sha)) throw Error("revision");
                const newer=await json(source.replace("rob-run-data/",sha+"/")+path);
                if(newer.at>(record?.at||0) && Array.isArray(newer.rows)) record=newer;
            } catch { /* Keep the last valid snapshot when GitHub is unavailable. */ }
        }
        return valid && latest.at>(record?.at||0)?latest:record;
    }
    const pending=new Map();
    function fetchGroup(key){
        if(!pending.has(key)) pending.set(key,readGroup(key).finally(()=>pending.delete(key)));
        return pending.get(key);
    }
    async function pollWatch(){
        if(!notifications) return;
        const token=subscription,key=watched;
        try {
            const record=await fetchGroup(key);
            if(!notifications || token!==subscription || !Array.isArray(record?.rows)) return;
            const prior=known.get(key) || {at:enabledSince,rows:[]};
            if(!(record.at>prior.at)) return;
            const fresh=newOpenings(prior,record,enabledSince,Date.now());
            known.set(key,record);
            if(fresh.length) notify(fresh.length===1?fresh[0].name+" · #"+fresh[0].id:fresh.length+" yeni sunucu");
        } catch { /* Retry on the next refresh without resetting the notification baseline. */ }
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
            const record=await fetchGroup(key);
            if(seq!==generation) return;
            if(!Array.isArray(record.rows)||!record.at||record.at<(data?.at||0)) throw Error("cache");
            stale=!!record.cached || Date.now()-record.at>120000;
            data=record;snapshots.set(key,record);
            try {localStorage.setItem(storeKey+key,JSON.stringify(record))} catch {}
        } catch {if(seq===generation) stale=true}
        finally {if(seq===generation){loading=false;if(visible()) render()}}
    }
    for(const kind of ["region","type"]) {
        const buttons=root.querySelectorAll("[data-"+kind+"]");
        for(const button of buttons) button.onclick=()=>{
            if(button.getAttribute("aria-pressed")==="true") return;
            buttons.forEach(b=>b.setAttribute("aria-pressed",b===button));
            page=0;
            if(kind==="region") region=button.dataset.region;else type=button.dataset.type;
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
    let active=false;
    function activate(){
        const next=visible();
        if(active===next) return;
        active=next;
        if(!active) closeSettings(false);
        clearInterval(timer);
        if(active){
            load();
            timer=setInterval(tick,1000);
        }else if(root.classList.contains("rr-expanded")){
            root.classList.remove("rr-expanded");
        }
    }
    new MutationObserver(activate).observe(root,{attributes:true,attributeFilter:["class"]});
    document.addEventListener("visibilitychange",()=>{
        if(!document.hidden && visible() && !loading){
            tick();
            if(!loading && due(group())) load();
        }
    });
    window.addEventListener("online",()=>{load();pollWatch()});
    window.addEventListener("offline",()=>{stale=true;if(visible())tick()});
    setInterval(()=>{
        if(visible() && !document.hidden && !loading && due(group())) load();
        if(notifications && due(watched)) pollWatch();
    },2000);
    activate();
})();
