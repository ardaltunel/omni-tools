import {paint} from "./art.mjs";

// Card coordinates use CSS pixels with z pointing toward the viewer.
function renderer(canvas){
    const gl=canvas.getContext("webgl",{alpha:true,antialias:true});
    if(!gl)return null;
    const program=gl.createProgram();
    function shader(type,source){
        const s=gl.createShader(type);
        gl.shaderSource(s,source);gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
        gl.attachShader(program,s);
    }
    shader(gl.VERTEX_SHADER,`
        attribute vec2 uv;
        uniform vec2 screen, size, center;
        uniform mediump vec4 pose;
        varying vec2 st;
        void main(){
            st=uv;
            vec2 p=(uv-.5)*size;
            float z=pose.z-p.x*sin(pose.y);
            p.x*=cos(pose.y);
            p.y+=z*.12;
            float a=pose.x;
            p=mat2(cos(a),sin(a),-sin(a),cos(a))*p;
            float w=1.-z/max(screen.y,600.)*.56;
            gl_Position=vec4(((center+vec2(max(pose.w,0.),abs(pose.w)))/screen-.5+p/screen/w)*vec2(2.,-2.)*w,0.,w);
        }`);
    shader(gl.FRAGMENT_SHADER,`
        precision mediump float;
        varying vec2 st;
        uniform sampler2D tex;
        uniform mediump vec4 pose;
        uniform vec3 light;
        void main(){
            vec2 uv=st;
            if(cos(pose.y)<0.)uv.x=1.-uv.x;
            if(light.z>0.)uv=1.-uv;
            vec4 color=texture2D(tex,uv);
            if(pose.w<0.){gl_FragColor=vec4(.66,.43,.19,color.a);return;}
            if(pose.w>0.){gl_FragColor=vec4(.012,.005,.022,.39*color.a);return;}
            float spec=pow(max(0.,1.-abs(st.x+st.y*.34-light.x)),6.);
            vec3 shine=vec3(1.,.83,.53)*spec*(.055+.23*abs(sin(pose.y)));
            gl_FragColor=vec4(color.rgb*(light.y-.23*abs(sin(pose.y)))+shine,color.a);
        }`);
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);
    const a=gl.getAttribLocation(program,"uv");
    gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);
    const u=Object.fromEntries(["screen","center","size","light","pose"].map(k=>[k,gl.getUniformLocation(program,k)]));
    const textures=new Map();
    return {
        reset(){
            textures.forEach(t=>gl.deleteTexture(t));textures.clear();
        },
        start(w,h){
            const d=Math.min(devicePixelRatio,2,2100/w);
            if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
                canvas.width=Math.round(w*d);canvas.height=Math.round(h*d);
                gl.viewport(0,0,canvas.width,canvas.height);
            }
            gl.clear(gl.COLOR_BUFFER_BIT);gl.uniform2f(u.screen,w,h);
        },
        draw(img,{x,y,w,angle,flip,z,reverse},time){
            if(!textures.has(img)){
                const t=gl.createTexture();textures.set(img,t);
                gl.bindTexture(gl.TEXTURE_2D,t);
                gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
                for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
                gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
            }
            gl.bindTexture(gl.TEXTURE_2D,textures.get(img));
            gl.uniform2f(u.size,w,w*768/440);
            gl.uniform2f(u.center,x,y);
            gl.uniform3f(u.light,.62+Math.sin(time*.001+x*.002)*.6,1.02+.035*Math.sin(time*.006+x),reverse?1:0);
            for(const shadow of [4+z*.1,-2,0]){
                gl.uniform4f(u.pose,angle,flip,z,shadow);
                gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
            }
        }
    };
}

export function scene(stage,choose){
    const canvas=stage.querySelector("canvas");
    const atlas=new Image();
    atlas.src=new URL("art.webp",import.meta.url);
    let gpu;
    try{gpu=renderer(canvas)}catch(error){console.warn(error)}
    const reduced=matchMedia("(prefers-reduced-motion: reduce)");
    const back=paint(-1,atlas);
    let items=[],frame=0,mode="home",hover=-1,active=true;
    const buttons=stage.querySelector(".ta-hits");
    function render(time){
        frame=0;
        if(!active)return;
        const w=stage.clientWidth,h=stage.clientHeight;
        if(!w||!h)return;
        gpu?.start(w,h);
        let moving=false;
        const poses=items.map((item,i)=>{
            const {el}=item;
            const end=mode==="show";
            const t=(i-(items.length-1)/2)/Math.max(1,(items.length-1)/2);
            const targetWidth=end?Math.min(w/(items.length===1?1.8:3.52),h*.53):Math.min(w*.193,h*.422);
            const p=reduced.matches?1:Math.min(1,Math.max(0,(time-item.start)/item.duration));
            if(p<1)moving=true;
            const f=p*p*(3-2*p),air=Math.sin(Math.PI*p);
            const lift=hover===i||item.chosen?1:0;
            item.lift=reduced.matches?lift:item.lift+(lift-item.lift)*.24;
            if(Math.abs(item.lift-lift)>.01)moving=true;
            const from=item.origin;
            const width=from?from.w+(targetWidth-from.w)*f:targetWidth;
            const gap=Math.min(w*.318,width*2.44);
            const x=(from?from.x-w/2:0)*(1-f)+w/2+(end?t*width*1.105:t*gap)*f+air*(i%2?1:-1)*width*.54;
            const y=(from?from.y-h/2:0)*(1-f)+h*.5+(end?0:width*(.32*t*t-.11-.23*item.lift)*f)-air*width*.18;
            const angle=(from?from.angle:0)*(1-f)+(end?0:t*.55*f)+air*(i%2?-.18:.18);
            item.last={x,y,w:width,angle};
            const flip=end?Math.PI*f:air*.45;
            const z=air*width*.55+item.lift*12;
            const reverse=flip>Math.PI/2&&item.card.reversed;
            const img=flip>Math.PI/2?item.face:back;
            const transform="translate(-50%,-50%) translate("+x+"px,"+y+"px) rotate("+angle+"rad)";
            if(moving||item.transform!==transform||item.w!==width){
                el.style.width=width+"px";el.style.transform=transform;item.transform=transform;item.w=width;
            }
            if(!gpu){
                if(el.firstChild!==img && item.current!==img){el.replaceChildren(img.cloneNode());el.firstChild.getContext("2d").drawImage(img,0,0);item.current=img}
                el.firstChild.style.transform="perspective(850px) rotateY("+Math.min(flip,Math.PI-flip)+"rad) rotate("+(reverse?180:0)+"deg)";
            }
            return {x,y,w:width,angle,flip,z,reverse,img,order:hover===i?200:item.chosen?100+item.chosen:i};
        });
        if(gpu)for(const pose of poses.sort((a,b)=>a.order-b.order))gpu.draw(pose.img,pose,time);

        if(moving)wake();
    }
    function wake(){if(active&&!frame)frame=requestAnimationFrame(render)}
    const resize=new ResizeObserver(wake);resize.observe(stage);
    canvas.addEventListener("webglcontextlost",event=>{event.preventDefault();gpu=null;wake()});
    function deal(next,cards=[]){
        mode=next;hover=-1;buttons.replaceChildren();gpu?.reset();
        const show=mode==="show";
        const origins=items.filter(it=>it.chosen).sort((a,b)=>a.chosen-b.chosen).map(it=>it.last);
        items=Array.from({length:show?cards.length:11},(_,i)=>{
            const el=document.createElement(show?"div":"button");
            buttons.append(el);
            if(!show){
                el.type="button";el.ariaLabel="Kart "+(i+1);
                el.onpointerenter=el.onfocus=()=>{if(!el.disabled)hover=i;wake()};
                el.onpointerleave=el.onblur=()=>{hover=-1;wake()};
                el.onclick=()=>choose(i);
                el.onpointerdown=event=>{if(event.pointerType==="touch")el.setPointerCapture(event.pointerId)};
            }
            return {el,origin:show?origins[i]:null,card:cards[i],face:show?paint(cards[i].id,atlas):null,lift:0,start:performance.now()+i*(show?230:32),duration:show?800:650};
        });
        wake();
    }
    atlas.onload=()=>{
        if(mode==="show"){gpu?.reset();items.forEach(item=>item.face=paint(item.card.id,atlas));wake()}
    };
    return {deal,select(i){
        items[i].chosen=1+items.filter(it=>it.chosen).length;items[i].el.disabled=true;items[i].el.style.pointerEvents="none";items[i].el.style.zIndex=100+i;wake();
    },active(value){active=value;wake()}};
}
