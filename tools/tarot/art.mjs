import {deck} from "./deck.mjs";
const gold="#f6d18b";
const tau=Math.PI*2;
export function paint(id,atlas) {
    const canvas=document.createElement("canvas");
    canvas.width=440; canvas.height=768;
    const c=canvas.getContext("2d");
    const rect=(x,y,w,h,r)=>{c.beginPath();c.roundRect(x,y,w,h,r)};
    const circle=(x,y,r)=>{c.beginPath();c.arc(x,y,r,0,tau);c.stroke()};
    const ray=(x,y,a,b)=>{c.beginPath();c.moveTo(x,y);c.lineTo(a,b);c.stroke()};
    function star(x,y,r){
        c.beginPath();
        for(let i=0;i<8;i++){
            const d=i%2?r*.23:r;
            c.lineTo(x+d*Math.cos(i*tau/8),y+d*Math.sin(i*tau/8));
        }
        c.fill();
    }
    const g=c.createRadialGradient(220,350,10,220,350,510);
    g.addColorStop(0,"#49356c");g.addColorStop(.53,"#251941");g.addColorStop(1,"#100c23");
    c.fillStyle=g;rect(0,0,440,768,24);c.fill();c.clip();
    c.strokeStyle=c.fillStyle=gold;c.lineWidth=9;c.stroke();
    for(const n of [14,23,36]){
        c.lineWidth=n===23?4:2;rect(n,n,440-n*2,768-n*2,14);c.stroke();
    }
    c.textAlign="center";c.textBaseline="middle";
    for(let i=1;i<155;i++){
        c.globalAlpha=.25+i%7/10;
        star(45+i*173%351,54+i*i*7%660,2+i%5);
    }
    c.globalAlpha=1;
    if(id===-1){
        for(const x of [56,384])for(const y of [58,710]){
            circle(x,y,23);star(x,y,19);
        }
        for(const sign of [1,-1]){
            c.save();c.translate(220,384);c.scale(1,sign);
            for(let i=-1;i<=1;i++){
                c.save();c.rotate(i*.345);
                c.beginPath();c.ellipse(0,172,54,141,0,0,tau);c.stroke();c.restore();
            }
            ray(0,120,0,319);star(0,317,18);
            for(const x of [-130,130]){star(x,196,18);star(x,240,7)}
            c.restore();
        }
        c.translate(220,384);
        c.fillStyle="#201636";circle(0,0,160);c.fill();c.fillStyle=gold;
        for(let i=0;i<96;i++){
            c.rotate(tau/96);c.lineWidth=i%4===0?3:1.6;
            ray(0,105,0,i%4===0?181:144-i%3*7);
        }
        for(const r of [95,103,153,162])circle(0,0,r);
        c.lineWidth=4;c.beginPath();c.moveTo(-88,0);c.quadraticCurveTo(0,-87,88,0);
        c.quadraticCurveTo(0,87,-88,0);c.stroke();circle(0,0,36);c.fill();
        c.fillStyle="#241636";circle(0,0,23);c.fill();c.fillStyle=gold;star(0,0,17);
        star(0,68,12);star(0,-68,12);
    }else{
        const minor=id>=22, suit=Math.floor((id-22)/14),rank=(id-22)%14;
        if(!minor && atlas.naturalWidth){
            const w=atlas.naturalWidth/6,h=atlas.naturalHeight/4;
            c.drawImage(atlas,(id%6+.06)*w,(Math.floor(id/6)+.06)*h,.88*w,.88*h,37,38,366,602);
        }else{
            c.save();rect(37,38,366,604,4);c.clip();
            if(atlas.naturalWidth && minor){
                const w=atlas.naturalWidth/6,h=atlas.naturalHeight/4;
                const cell=[[1,6,7,8],[23,14,17,6],[22,11,16,18],[19,20,21,10]][suit][rank%4];
                c.globalAlpha=.36;c.drawImage(atlas,(cell%6+.06)*w,(Math.floor(cell/6)+.06)*h,.88*w,.88*h,37,38,366,604);c.globalAlpha=1;
            }
            c.fillStyle=["#a133185c","#16767d66","#4978b858","#206e325c"][suit]||"#49295766";c.fill();
            c.translate(220,342);
            for(let i=0;i<48;i++){c.rotate(tau/48);ray(0,115,0,i%2?144:171)}
            circle(0,0,112);c.fillStyle="#171126df";c.fill();circle(0,0,104);
            c.fillStyle=gold;
            for(let i=0;i<=rank;i++){
                const a=(i-rank/2)*.36;star(147*Math.sin(a),-217*Math.cos(a),11);
            }
            c.lineWidth=7;
            if(suit===0){ray(-35,110,35,-110);for(let i=0;i<5;i++){
                c.beginPath();c.ellipse(22+(i%2?26:-15)-i*8,-86+i*25,10,23,i%2?.8:-.6,0,tau);c.fill();
            }}else if(suit===1){
                c.beginPath();c.arc(0,-50,65,0,Math.PI);c.fill();ray(0,5,0,70);ray(-44,70,44,70);star(0,-77,18);
            }else if(suit===2){c.beginPath();c.moveTo(0,-129);c.lineTo(17,40);c.lineTo(-17,40);c.fill();ray(-56,40,56,40);ray(0,40,0,99);circle(0,102,9)}
            else{circle(0,0,81);c.beginPath();for(let j=0;j<=5;j++)c.lineTo(77*Math.sin(j*tau*.4),-77*Math.cos(j*tau*.4));c.stroke()}
            c.font="bold 38px Georgia";c.fillText(minor?["I","II","III","IV","V","VI","VII","VIII","IX","X","XI","XII","XIII","XIV"][rank]:id,0,235);
            c.restore();
        }
        c.fillStyle="#171127";c.fillRect(37,641,366,89);ray(37,640,403,640);
        c.fillStyle=gold;c.font="bold 35px Georgia";c.fillText(deck[id][0],220,688,341);
    }
    return canvas;
}