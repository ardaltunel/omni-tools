export function fan(root,back,select){
    const row=root.querySelector(".ta-row");
    const tray=root.querySelector(".ta-tray");
    const motion=matchMedia("(prefers-reduced-motion: reduce)");
    let chosen=0;
    root.style.setProperty("--back","url("+back+")");

    function render(count){
        row.replaceChildren();
        for(let i=0;i<count;i++){
            const el=document.createElement("button");
            el.type="button";
            el.ariaLabel="Kart "+(i+1);
            const t=2*i/(count-1)-1;
            el.style.setProperty("--tilt",t*24+"deg");
            el.style.setProperty("--offset",t*t*13+"%");
            el.style.setProperty("--level",Math.round(20-10*Math.abs(t)));
            el.onclick=()=>{
                if(el.disabled||chosen===tray.children.length)return;
                const target=tray.children[chosen++];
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
        if(!motion.matches)row.animate([
            {opacity:0,transform:"translateY(8%) scale(.92)"},
            {opacity:1,transform:"none"}
        ],{duration:320,easing:"ease-out"});
    }
    return {
        open(n,total){
            chosen=0;
            tray.replaceChildren(...(total===1?["Tek kart"]:["Geçmiş","Şimdi","Gelecek"]).map(label=>{
                const slot=document.createElement("div");
                slot.append(document.createElement("i"),label);
                return slot;
            }));
            render(n);
        },
        origins(){
            return Array.from(tray.children,slot=>{
                const b=slot.firstElementChild.getBoundingClientRect();
                return {x:b.left+b.width/2,y:b.top+b.height/2,w:b.width,angle:0};
            });
        }
    };
}
