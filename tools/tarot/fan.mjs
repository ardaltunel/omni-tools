// One shuffled deck, with responsive windows onto the same card positions.
export function fan(root,back,select){
    const row=root.querySelector(".ta-row");
    const prev=root.querySelector(".ta-prev"),next=root.querySelector(".ta-next");
    const meter=root.querySelector(".ta-meter");
    const tray=root.querySelector(".ta-tray");
    const motion=matchMedia("(prefers-reduced-motion: reduce)");
    let first=0,size=0,chosen=[],length=0,drag=null;
    root.style.setProperty("--back","url("+back+")");

    function render(direction=0){
        row.replaceChildren();
        const count=Math.min(length-first,size);
        for(let slot=0;slot<count;slot++){
            const i=first+slot;
            const el=document.createElement("button");
            el.type="button";
            el.ariaLabel="Kart "+(i+1);
            el.disabled=chosen.includes(i);
            const t=2*slot/(count-1)-1;
            el.style.setProperty("--tilt",t*24+"deg");
            el.style.setProperty("--offset",t*t*13+"%");
            el.style.setProperty("--level",Math.round(20-10*Math.abs(t)));
            el.onclick=event=>{
                if(event.detail && dragged)return;
                if(el.disabled||chosen.length===tray.children.length||drag)return;
                const target=tray.children[chosen.length];
                chosen.push(i);
                el.disabled=true;
                target.classList.add("filled");
                const card=target.firstElementChild;
                if(!motion.matches){
                    const a=el.getBoundingClientRect(),b=card.getBoundingClientRect();
                    card.animate([
                        {transform:"translate("+(a.x+a.width/2-b.x-b.width/2)+"px,"+(a.y+a.height/2-b.y-b.height/2)+"px) rotate("+t*24+"deg) scale("+(el.offsetHeight/card.offsetHeight)+")"},
                        {transform:"none"}
                    ],{duration:360,easing:"cubic-bezier(.22,.66,.25,1)"});
                }
                select(i);
            };
            row.append(el);
        }
        meter.textContent=(first+1)+" – "+(first+count)+" / "+length;
        if(!motion.matches)row.animate([
            {opacity:0,transform:"translateX("+direction*12+"%) scale(.92)"},
            {opacity:1,transform:"none"}
        ],{duration:320,easing:"ease-out"});
    }
    function resize(){
        if(!root.clientWidth||!length)return;
        const n=root.clientWidth<610?6:13;
        if(n===size)return;
        size=n;
        first=Math.floor(first/n)*n;
        render();
    }
    new ResizeObserver(resize).observe(root);
    function turn(dir){
        if(!size||chosen.length===tray.children.length)return;
        first=(first+dir*size+length)%length;
        render(dir);
    }
    prev.onclick=()=>turn(-1);
    next.onclick=()=>turn(1);
    root.onkeydown=e=>{
        if(!["ArrowRight","ArrowLeft"].includes(e.key))return;
        e.preventDefault();
        const focus=row.contains(e.target);
        turn(e.key==="ArrowRight"?1:-1);
        if(focus)(row.querySelector(":enabled")||next).focus({preventScroll:true});
    };
    let dragged=false;
    row.onpointerdown=e=>{
        if(!e.isPrimary||e.button!==0)return;
        dragged=false;
        drag={x:e.clientX,y:e.clientY,id:e.pointerId};
    };
    row.onpointermove=e=>{
        if(drag?.id!==e.pointerId)return;
        const dx=e.clientX-drag.x;
        if(!dragged&&Math.abs(dx)>9&&Math.abs(dx)>Math.abs(e.clientY-drag.y)){
            dragged=true;row.setPointerCapture(e.pointerId);
        }
        if(dragged&&!motion.matches)row.style.transform="translateX("+dx*.32+"px)";
    };
    function finish(e){
        if(drag?.id!==e.pointerId)return;
        const dx=e.clientX-drag.x;
        drag=null;
        row.style.transform="";
        if(e.type==="pointerup"&&dragged&&Math.abs(dx)>32)turn(dx>0?-1:1);
    }
    row.onpointerup=row.onpointercancel=finish;
    row.onlostpointercapture=e=>{if(e.target===row)finish(e)};
    row.onpointerleave=e=>{if(!dragged&&drag?.id===e.pointerId)drag=null};
    return {
        open(n,total){
            length=n;first=0;size=0;chosen=[];drag=null;dragged=false;
            row.style.transform="";
            tray.replaceChildren(...(total===1?["Tek kart"]:["Geçmiş","Şimdi","Gelecek"]).map(label=>{
                const slot=document.createElement("div");
                slot.append(document.createElement("i"),label);
                return slot;
            }));
            resize();
        },
        origins(){
            return Array.from(tray.children,slot=>{
                const b=slot.firstElementChild.getBoundingClientRect();
                return {x:b.left+b.width/2,y:b.top+b.height/2,w:b.width,angle:0};
            });
        }
    };
}
