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
    const [{scene},{shuffle},{reading}]=await Promise.all([import("./scene.mjs?v=2"),import("./deck.mjs"),import("./reading.mjs?v=3")]);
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
        <div class="ta-deck" aria-label="78 kartlık deste" hidden></div>
        <div class="ta-bottom">
            <input class="ta-question" type="text" autocomplete="off" maxlength="180" aria-label="Kartlara sorun (isteğe bağlı)" placeholder="Kartlara ne sormak istersin? (İsteğe bağlı)">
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
    const slider=root.querySelector(".ta-sound input"),mute=$("mute");
    const table=scene($("stage"),start);
    const question=$("question"), spread=$("deck");
    let origins=[];

    function tone(freq,duration,level,delay=0){
        if(!audio||!volume||!active)return;
        const osc=audio.createOscillator(),env=audio.createGain(),t=audio.currentTime+delay;
        osc.frequency.value=freq;
        env.gain.setValueAtTime(.0001,t);
        env.gain.exponentialRampToValueAtTime(level,t+duration*.16);
        env.gain.exponentialRampToValueAtTime(.0001,t+duration);
        osc.connect(env).connect(gain);osc.start(t);osc.stop(t+duration+.02);
    }
    // Long, overlapping soft pads. Keep every note in the same pentatonic scale.
    function chord(){
        const progression=[[130.81,196,293.66],[110,164.81,261.63],[98,146.83,220],[110,196,329.63]];
        const notes=progression[step++%progression.length];
        notes.forEach((freq,i)=>{
            tone(freq,12,.021-i*.004,i*.45);
            tone(freq*1.003,11,.006,i*.45+.4);
        });
    }
    function sound(){
        clearInterval(interval);
        if(audio && volume && active){
            gain.gain.setTargetAtTime(volume*.46,audio.currentTime,.12);
            audio.resume();if(!step)chord();interval=setInterval(chord,6100);
        }else audio?.suspend();
        const on=volume>0;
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
        if(volume){previous=volume;volume=0}else volume=volume||previous;
        if(audio||!volume)sound();else unlock();
    };
    slider.oninput=()=>{
        const was=volume;volume=slider.value/100;
        if(!audio)unlock();
        else if(!was||!volume)sound();
        else gain.gain.setTargetAtTime(volume*.46,audio.currentTime,.09);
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
        question.hidden=value!=="home";
        spread.hidden=!["pick","flip"].includes(value);
        $("stage").hidden=!spread.hidden||value==="result";
        hint.hidden=value==="home";
        result.hidden=value!=="result";
        $("bottom").hidden=value==="result";
        action.disabled=value==="flip";
        action.textContent=({home:"Kartları karıştır",pick:"Başa dön",flip:"Kartlar açılıyor…",show:"Yorumumu oku"})[value]||"";
        room.scrollTop=0;
    }
    function home(){
        if(phase==="result")question.value="";
        result.replaceChildren();spread.replaceChildren();picks=[];origins=[];state("home");table.deal("home")}
    function count(){
        hint.textContent="78 kart  ·  "+(total===1?"Bir kart seç":["Geçmiş","Şimdi","Gelecek"][picks.length]+" için bir kart seç")+"  ("+picks.length+"/"+total+")";
    }
    function select(i){
        if(phase!=="pick"||spread.children[i].disabled)return;
        const button=spread.children[i];
        const box=button.getBoundingClientRect();
        origins.push({left:box.x+box.width/2,top:box.y+box.height/2,w:box.width});
        picks.push(deck[i]);
        button.disabled=true;
        button.textContent=picks.length;
        tone([196,246.94,293.66][picks.length-1],1.25,.025);
        if(picks.length<total){count();return}
        state("flip");hint.textContent=topics[topic]+" · "+(total===3?"Geçmiş · Şimdi · Gelecek":"Tek kart");
        const reduced=matchMedia("(prefers-reduced-motion: reduce)").matches;
        setTimeout(()=>{
            spread.hidden=true;
            $("stage").hidden=false;
            const area=$("stage").getBoundingClientRect();
            table.deal("show",picks,origins.map(o=>({x:o.left-area.x,y:o.top-area.y,w:o.w,angle:0})));
            picks.forEach((_,j)=>tone([130.81,196,261.63][j],2.7,.018,j*.32));
            setTimeout(()=>{state("show");action.focus({preventScroll:true})},reduced?0:850+(total-1)*230);
        },reduced?0:300);
    }
    function start(){
        if(phase!=="home")return;
        if(volume)unlock();
        deck=shuffle();state("pick");count();
        spread.style.setProperty("--back","url("+table.back+")");
        spread.replaceChildren(...deck.map((_,i)=>{
            const btn=document.createElement("button");
            btn.type="button";
            btn.ariaLabel="Kart "+(i+1);
            btn.style.setProperty("--delay",i*5+"ms");
            btn.onclick=()=>select(i);
            return btn;
        }));
        tone(146.83,2,.012);
    }
    question.onkeydown=event=>{
        if(event.key==="Enter"&&!event.isComposing){event.preventDefault();start()}
    };
    action.onclick=()=>{
        if(phase==="home")start();
        else if(phase==="pick")home();
        else if(phase==="show"){
            const query=question.value.trim();
            const {entries,answer,reason,step}=reading(picks,topic,query);
            result.innerHTML=`
                <div class="ta-page">
                    <small>✦ &nbsp; ${topics[topic]} · ${total===1?"Tek kart":"Üç kart"} &nbsp; ✦</small>
                    <h2 tabindex="-1">Kartların mesajı</h2>
                    <blockquote hidden></blockquote>
                    <div class="ta-summary">
                        <h3>${answer}</h3>
                        <p>${reason}</p>
                        <p class="ta-step">${step}</p>
                    </div>
                    <details><summary>Kartların anlamlarını gör</summary>
                    <div class="ta-chapters">${entries.map(({name,position,direction,message})=>
                        `<article><div class="ta-portrait"></div><div><small>${position} · ${direction}</small>
                        <h3>${name}</h3><p>${message}</p></div></article>`).join("")}
                    </div>
                    </details>
                    <button type="button" class="ta-action">Yeni açılım</button>
                </div>`;
            const quote=result.querySelector("blockquote");
            quote.hidden=!query;
            quote.textContent="“"+query+"”";
            result.querySelectorAll(".ta-portrait").forEach((el,i)=>{
                const face=table.face(picks[i].id);
                if(picks[i].reversed)face.style.transform="rotate(180deg)";
                el.append(face);
            });
            result.querySelector("button").onclick=home;
            state("result");
            result.scrollTop=0;
            result.querySelector("h2").focus({preventScroll:true});
        }
    };
    home();
    return value=>{
        if(active===value)return;
        active=value;table.active(value);sound();
    };
}
