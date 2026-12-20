const root=document.getElementById("tarot");
let app;
function sync(){
    const visible=root.classList.contains("active")&&!document.hidden;
    if(visible&&!app)app=init();
    app?.then(update=>update(root.classList.contains("active")&&!document.hidden));
}
new MutationObserver(sync).observe(root,{attributeFilter:["class"]});
document.addEventListener("visibilitychange",sync);
sync();

async function init(){
    const [{scene},{shuffle},{reading}]=await Promise.all([import("./scene.mjs"),import("./deck.mjs"),import("./reading.mjs")]);
    const icon=d=>'<svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.65"><path d="'+d+'"/></svg>';
    const speaker="M11 4 5 9H2v6h3l6 5Z";
    const topics=["Genel","Aşk","Kariyer"];
    const signs=["M12 1Q13 11 22 12Q13 13 12 23Q11 13 2 12Q11 11 12 1Z","M12 21 3 12C-2 4 8 1 12 7C16 1 26 4 21 12Z","M3 7h18v14H3zM8 7V4h8v3M3 12q9 5 18 0M12 13v3"];
    root.innerHTML=`<div class="ta-room">
        <div class="ta-lights" aria-hidden="true">${Array.from({length:34},(_,i)=>'<i style="left:'+i*37%100+'%;top:'+i*71%100+'%;animation-delay:-'+i*.77+'s"></i>').join("")}</div>
        <div class="ta-utils">
            <div class="ta-sound"><label><input type="range" min="0" max="100" value="50" aria-label="Ses seviyesi"><output>50%</output></label><button type="button" class="ta-mute" aria-label="Müziği aç"></button></div>
            <button type="button" class="ta-full" aria-label="Tam ekran">${icon("M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5")}</button>
        </div>
        <header><div class="ta-moon">✦ ☽ ✦</div><h2>Tarot Falı</h2>
        <div class="ta-topics" role="group" aria-label="Fal konusu">${topics.map((name,i)=>'<button type="button" aria-pressed="'+(i===0)+'">'+icon(signs[i])+name+'</button>').join("")}</div>
        <p class="ta-hint" role="status" hidden></p></header>
        <div class="ta-stage"><canvas aria-hidden="true"></canvas><div class="ta-hits"></div></div>
        <div class="ta-bottom">
            <div class="ta-spreads" role="group" aria-label="Açılım türü">
                <button aria-pressed="false">Tek kart</button>
                <button aria-pressed="true">Geçmiş · Şimdi · Gelecek</button>
            </div>
            <button class="ta-action"></button>
            <small>Eğlence ve kişisel farkındalık içindir.</small>
        </div>
        <div class="ta-result" hidden></div>
    </div>`;
    const $=s=>root.querySelector(".ta-"+s);
    const room=$("room"),hint=$("hint"),action=$("action"),result=$("result");
    let topic=0,total=3,deck,picks=[],phase,volume=.5,audio,gain,interval,step=0,active=true;
    const slider=root.querySelector("input"),mute=$("mute");
    const table=scene($("stage"),select);

    function tone(freq,duration,level,delay=0){
        if(!audio||!volume)return;
        const osc=audio.createOscillator(),env=audio.createGain(),t=audio.currentTime+delay;
        osc.frequency.value=freq;
        env.gain.setValueAtTime(.0001,t);
        env.gain.exponentialRampToValueAtTime(level,t+duration*.16);
        env.gain.exponentialRampToValueAtTime(.0001,t+duration);
        osc.connect(env).connect(gain);osc.start(t);osc.stop(t+duration+.02);
    }
    function chord(){
        const base=[146.83,130.81,110,98][step++%4];
        [1,1.5,2,3].forEach((ratio,i)=>tone(base*ratio,7,.047/(1+i*.5),i*.36));
        tone(base*4,3,.012,1.8);
    }
    function sound(){
        clearInterval(interval);
        if(audio && volume && active){
            gain.gain.setTargetAtTime(volume,audio.currentTime,.04);
            audio.resume();chord();interval=setInterval(chord,4800);
        }else audio?.suspend();
        const on=audio&&volume;
        mute.innerHTML=icon(speaker+(on?"M15 8q4 4 0 8m3-11q7 7 0 14":"M16 10l5 5m0-5-5 5"));
        mute.ariaLabel=on?"Sesi kapat":"Müziği aç";
        slider.value=Math.round(volume*100);root.querySelector("output").textContent=slider.value+"%";
    }
    function unlock(){
        if(!audio&&window.AudioContext){
            audio=new AudioContext();gain=audio.createGain();gain.gain.value=0;gain.connect(audio.destination);sound();
        }
    }
    let previous=.5;
    $("sound").addEventListener("pointerdown",event=>{
        if(event.pointerType==="touch")mute.focus({preventScroll:true});
    });
    mute.onclick=()=>{
        if(audio&&volume){previous=volume;volume=0}else volume=volume||previous;
        if(audio)sound();else unlock();
    };
    slider.oninput=()=>{
        const was=volume;volume=slider.value/100;
        if(!audio)unlock();
        else if(!was||!volume)sound();
        else gain.gain.setTargetAtTime(volume,audio.currentTime,.035);
        root.querySelector("output").textContent=slider.value+"%";
    };
    sound();
    const full=$("full");
    full.onclick=async()=>{
        if(document.fullscreenElement)await document.exitFullscreen();
        else if(room.classList.contains("expanded"))room.classList.remove("expanded");
        else try{await room.requestFullscreen()}catch{room.classList.add("expanded")}
        fullscreen();
    };
    function fullscreen(){
        const big=document.fullscreenElement===room||room.classList.contains("expanded");
        full.ariaLabel=big?"Tam ekrandan çık":"Tam ekran";
        full.innerHTML=icon(big?"M4 9h5V4m6 0v5h5m0 6h-5v5m-6 0v-5H4":"M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5");
    }
    document.addEventListener("fullscreenchange",fullscreen);
    function group(name,set){
        const buttons=Array.from($(name).children);
        buttons.forEach((button,i)=>button.onclick=()=>{
            set(i);buttons.forEach(b=>b.setAttribute("aria-pressed",String(b===button)));
        });
    }
    group("topics",i=>topic=i);
    group("spreads",i=>total=i?3:1);
    function state(value){
        phase=room.dataset.phase=value;
        $("topics").hidden=$("spreads").hidden=value!=="home";
        hint.hidden=value==="home";
        result.hidden=value!=="result";
        $("bottom").hidden=value==="result";
        action.disabled=value==="flip";
        action.textContent=({home:"Kartları karıştır",pick:"Başa dön",flip:"Kartlar açılıyor…",show:"Yorumumu oku"})[value]||"";
        room.scrollTop=0;
    }
    function home(){result.replaceChildren();picks=[];state("home");table.deal("home")}
    function count(){
        hint.textContent=topics[topic]+"  ·  "+(total===1?"Bir kart seç":["Geçmiş","Şimdi","Gelecek"][picks.length]+" için bir kart seç")+"  ("+picks.length+"/"+total+")";
    }
    function select(i){
        if(phase==="home"){start();return}
        if(phase!=="pick")return;
        picks.push(deck[i]);table.select(i);tone(440*1.25**picks.length,.65,.065);
        if(picks.length<total){count();return}
        state("flip");hint.textContent=topics[topic]+" · "+(total===3?"Geçmiş · Şimdi · Gelecek":"Tek kart");
        const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
        setTimeout(()=>{
            table.deal("show",picks);
            picks.forEach((_,j)=>tone(392*1.25**j,1.6,.05,j*.23));
            setTimeout(()=>{state("show");action.focus({preventScroll:true})},reduced?0:850+(total-1)*230);
        },reduced?0:300);
    }
    function start(){
        unlock();deck=shuffle();state("pick");count();table.deal("pick");
        for(let i=0;i<7;i++)tone(190+i*21,.14,.042,i*.065);
    }
    action.onclick=()=>{
        if(phase==="home")start();
        else if(phase==="pick")home();
        else if(phase==="show"){
            const {entries,summary}=reading(picks,topic);
            result.scrollTop=0;
            result.innerHTML=entries.map(({name,position,direction,message})=>
                `<article><small>${position} · ${direction}</small><h3>${name}</h3><p>${message}</p></article>`).join("")+
                `<p class="ta-summary">${summary}</p><button class="ta-action">Yeni açılım</button>`;
            result.querySelector("button").onclick=home;
            state("result");
        }
    };
    home();
    return value=>{
        if(active===value)return;
        active=value;table.active(value);sound();
    };
}
