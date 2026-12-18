(function ambientRendererModule(root) {
    "use strict";

    // Balanced limits both pixels and shader work; low uses the CSS atmosphere only.
    // No textures, network requests, frame allocations or work while out of view.
    const profiles = Object.freeze({
        balanced: { pixels: 1200000, width: 2048, density: 1, detail: 0 },
        high: { pixels: 3200000, width: 3200, density: 1.5, detail: 1 },
    });
    const vertexSource = "attribute vec2 position;void main(){gl_Position=vec4(position,0.0,1.0);}";
    const fragmentSource = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 resolution;
uniform float time;
uniform float intensity;
uniform float scene;
uniform float detail;
uniform vec2 pointer;
float hash(vec2 p) {
#ifdef GL_FRAGMENT_PRECISION_HIGH
    p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);
#else
    // Bounded arithmetic retains fractional detail on older mobile GPUs.
    return fract(sin(dot(mod(p,64.0),vec2(2.17,5.83)))*63.37);
#endif
}
float noise(vec2 p) {
    vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.0-15.0)+10.0);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);
}
float flowNoise(vec2 p) { return noise(p)*.5+noise(mat2(1.6,-1.2,1.2,1.6)*p+3.7)*.25; }

// One sample per stellar cell. Keep the sky fixed as the aurora moves.
float stars(vec2 p, float t) {
    vec2 cell=floor(p);
    float seed=hash(cell);
    vec2 d=fract(p)-.15-.7*vec2(hash(cell+7.),hash(cell-11.));
    float point=1.-smoothstep(.0,.045+.07*seed,length(d));
    return point*smoothstep(.82,1.,seed)*(.72+.22*sin(seed*170.+t*.55));
}

float ridge(float x) {
    float h=0.;
    float weight=.52;
    for(int i=0;i<5;i++){
        float k=floor(x);
        h+=weight*mix(hash(vec2(k,3.)),hash(vec2(k+1.,3.)),fract(x));
        x=x*2.24+3.7;
        weight*=.53;
    }
    return h;
}

vec3 lake(vec2 uv, float aspect, float t) {
    float x=(uv.x-.5)*aspect;
    float depth=max(0.,.195-uv.y);
    float y=uv.y+depth*2.;
    float ripple=0.;
    if(depth>0.){
        vec2 water=vec2(x*13.,22.)/(.13+depth);
        ripple=flowNoise(water+vec2(.16,-.85)*t)-.375;
        y+=ripple*(.023+.5*depth);
        x+=ripple*.012;
    }
    vec3 sky=mix(vec3(.12,.39,.49),vec3(.012,.027,.097),smoothstep(.18,.86,y));
    float edge=smoothstep(.0,.65,abs(uv.x-.48));
    sky+=vec3(.3,.12,.21)*exp(-abs(y-.26)*8.);
    sky+=vec3(.68,.86,1.)*stars(vec2(x,y)*54.,t)*smoothstep(.4,.83,y);
    if(detail>.5) sky+=vec3(.38,.45,.6)*stars(vec2(x,y)*110.,t);
    // Folded luminous curtains, with a sharp underside and diffuse upper edge.
    float w=x+.22*sin(3.*x+.18*t)+.06*sin(6.*x-.12*t);
    float base=.68+.14*sin(3.7*w+t*.12)+.06*sin(7.*x-.19*t);
    float h=y-base;
    float strand=noise(vec2(58.*w+4.*y-t*.36,t*.09));
    float veil=exp(-abs(h)*mix(24.,6.,smoothstep(-.03,.04,h)));
    vec3 hue=mix(vec3(.04,.95,.65),vec3(.46,.26,.95),smoothstep(-.3,.6,x+.16*sin(t*.16)));
    sky+=hue*(veil*(.37+strand*.37)+.29*exp(-abs(h)*54.));
    sky+=vec3(.18,.4,.8)*exp(-abs(y-.85+.09*sin(x*5.+t*.11))*12.)*.47;
    if(detail>.5) sky+=hue*veil*.24*noise(vec2(w*124.+y*13.,t*.17));
    // Atmospheric perspective separates the two ridgelines.
    // The ridges never reach the upper sky. Skip ten noise octaves there.
    if(y>.63) return sky;
    float farY=.17+.21*ridge(x*5.+6.)+.17*edge;
    float nearY=.13+.16*ridge(x*6.+23.)+.25*edge;
    if(y<farY){
        float snow=smoothstep(.0,.03,y-farY+.023*noise(vec2(x*95.,y*90.)));
        sky=vec3(.055,.11,.2)+vec3(.26,.34,.39)*(snow+.22*exp(-abs(y-.2)*14.));
    }
    if(y<nearY) sky=vec3(.009,.025,.062)+vec3(.045,.066,.1)*max(0.,.32-y)*4.;
    if(depth>0.) {
        float reflection=exp(-abs(y+depth*1.32-base+ripple*.31)*10.);
        sky=sky*(.72-depth*1.9)+vec3(.018,.045,.084)+ripple*.065;
        sky+=hue*reflection*.32*smoothstep(.02,.16,depth);
    }
    return sky;
}

// Intersect the camera ray with a sphere and a tilted ring plane.
vec3 orbit(vec2 uv, float aspect, float t) {
    vec2 p=vec2((uv.x-.785)*aspect,uv.y-.776);
    vec3 col=mix(vec3(.43,.17,.45),vec3(.012,.018,.067),smoothstep(.15,.74,uv.y));
    col+=vec3(.04,.29,.54)*exp(-abs(uv.y-.22)*7.)*(1.-uv.x);
    col+=stars(p*48.,t)*vec3(.55,.76,.99);
    float radius=min(.158,aspect*.235);
    vec2 q=p/radius;
    float d=length(q);
    col+=vec3(.29,.15,.54)*exp(-abs(d-1.)*2.9);
    if(d<2.28){
        float z=sqrt(max(0.,1.-dot(q,q)));
        vec3 normal=vec3(q,z);
        vec3 light=normalize(vec3(-.84,.64,-.25));
        float diffuse=max(0.,dot(normal,light));
        float bands=flowNoise(vec2(q.y*22.-q.x*6.+z*2.,t*.04));
        vec3 planet=vec3(.042,.046,.15)+mix(vec3(.22,.31,.76),vec3(.93,.52,.74),bands)*diffuse;
        planet+=vec3(.23,.51,.96)*pow(1.-z,3.)*(.27+diffuse);
        col=mix(col,planet,1.-smoothstep(.993,1.005,d));
        vec2 plane=mat2(.96,-.28,.28,.96)*q;
        float r=length(plane*vec2(1.,5.));
        float rings=smoothstep(1.23,1.34,r)*(1.-smoothstep(2.08,2.27,r));
        rings*=.48+.24*sin(41.*r)+.19*sin(95.*r);
        if(plane.y<0. || d>1.) col+=vec3(.52,.61,1.)*rings;
    }
    if(uv.y>.34) return col;
    // Layered skyline with individually lit windows.
    for(int i=0;i<2;i++){
        float layer=float(i);
        vec2 city=vec2((uv.x-.5)*aspect,uv.y)*(26.-layer*10.);
        float k=floor(city.x);
        float roof=.105-.065*layer+hash(vec2(k,layer+4.))*(.16+.14*abs(uv.x-.5));
        if(uv.y<roof && fract(city.x)<.94){
            col=vec3(.026,.051,.13)*(1.-layer*.62);
            float lit=hash(floor(city*vec2(6.,9.)));
            vec2 pane=fract(city*vec2(6.,9.));
            if(lit>.79 && pane.x<.51 && pane.y<.39) col+=mix(vec3(.16,.65,.95),vec3(.95,.29,.58),uv.x)*lit;
            if(fract(city.x)<.035) col+=vec3(.22,.14,.53);
        }
    }
    return col;
}
void main() {
    vec2 uv=gl_FragCoord.xy/resolution;
    float aspect=resolution.x/resolution.y;
    vec3 color;
    if(scene<.5) color=lake(uv,aspect,time);
    else color=orbit(uv,aspect,time);
    // Keep geometry stable between GPU draws. Only the broad sky light tracks the cursor here.
    vec2 offset=uv-.5-pointer*vec2(.28,-.22);
    color+=vec3(.035,.058,.078)*exp(-dot(offset,offset)*9.);
    float shade=length((uv-.5)*vec2(1.6,2.6));
    color*=mix(.49,1.,smoothstep(.06,.8,shade));
    color*=.20+intensity*1.22;
    color+=(hash(gl_FragCoord.xy)-.5)/255.;
    gl_FragColor=vec4(color,1.);
}`;

    function create(canvas) {
        let gl = null, unavailable = false, resourcesFailed = false;
        let program = null, buffer = null, uniforms = null, shaders = [];
        function releaseResources(canDelete) {
            if (canDelete) {
                if (buffer) gl.deleteBuffer(buffer);
                shaders.forEach(shader => gl.deleteShader(shader));
                if (program) gl.deleteProgram(program);
            }
            program = null;
            buffer = null;
            uniforms = null;
            shaders = [];
        }
        function buildResources() {
            function compile(type, source) {
                const shader = gl.createShader(type);
                if (!shader) throw new Error("Shader unavailable");
                shaders.push(shader);
                gl.shaderSource(shader, source);
                gl.compileShader(shader);
                if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error("Shader unavailable");
                return shader;
            }
            program = gl.createProgram();
            if (!program) throw new Error("Renderer unavailable");
            gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource));
            gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource));
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Renderer unavailable");
            gl.useProgram(program);
            buffer = gl.createBuffer();
            if (!buffer) throw new Error("Buffer unavailable");
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
            const position = gl.getAttribLocation(program, "position");
            gl.enableVertexAttribArray(position);
            gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
            uniforms = Object.fromEntries(["resolution", "time", "intensity", "scene", "pointer", "detail"].map(name => [name, gl.getUniformLocation(program, name)]));
        }
        function ensureResources() {
            if (uniforms) return true;
            if (unavailable || resourcesFailed || destroyed || lost) return false;
            if (!gl) {
                try { gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "low-power" }); } catch { /* CSS remains available. */ }
                if (!gl) { unavailable = true; return false; }
            }
            try { buildResources(); return true; } catch {
                releaseResources(true);
                resourcesFailed = true;
                return false;
            }
        }
        let config = { design: "aurora", animated: false, intensity: .65, active: false, quality: "balanced" };
        let frame = 0, lost = false, destroyed = false, elapsed = 0, lastTime = null;
        let targetX = 0, targetY = 0, pointerX = 0, pointerY = 0;
        let nextDraw = 0;
        let tracking = false;
        function stop() {
            root.cancelAnimationFrame(frame);
            frame = 0;
            lastTime = null;
            nextDraw = 0;
        }
        function resetPointer() { tracking = false; targetX = 0; targetY = 0; pointerX = 0; pointerY = 0; }
        function eligible() { return !destroyed && !lost && config.active && config.quality !== "low" && config.design !== "studio" && !root.document?.hidden; }
        function canPaint() { return eligible() && uniforms; }
        function setPointer(x, y) {
            if (!canPaint() || !config.animated) { resetPointer(); return; }
            targetX = Number.isFinite(x) ? Math.max(-1, Math.min(1, x)) : 0;
            targetY = Number.isFinite(y) ? Math.max(-1, Math.min(1, y)) : 0;
            // Wake the next display frame without creating another render loop.
            if (targetX !== pointerX || targetY !== pointerY) tracking = true;
        }
        function resize() {
            const bounds = canvas.getBoundingClientRect();
            if (!bounds.width || !bounds.height) return;
            const profile = profiles[config.quality];
            const density = Number.isFinite(root.devicePixelRatio) ? Math.max(1, Math.min(profile.density, root.devicePixelRatio)) : 1;
            const scale = Math.min(density, profile.width / bounds.width, Math.sqrt(profile.pixels / (bounds.width * bounds.height)));
            const width = Math.max(1, Math.floor(bounds.width * scale));
            const height = Math.max(1, Math.floor(bounds.height * scale));
            if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
        }
        function paint(now) {
            frame = 0;
            if (!canPaint()) return;
            // Follow display refresh during interaction. For autonomous motion, keep
            // a 30 Hz deadline and carry the fractional remainder across frames.
            if (config.animated && !tracking && now + .5 < nextDraw) {
                frame = root.requestAnimationFrame(paint);
                return;
            }
            const interval = 1000 / 30;
            nextDraw = (tracking || !nextDraw || now - nextDraw >= interval ? now : nextDraw) + interval;
            const delta = lastTime === null ? 0 : Math.max(0, Math.min((now - lastTime) / 1000, .15));
            if (config.animated) {
                elapsed += delta;
                const follow = 1 - Math.exp(-delta / .24);
                pointerX += (targetX - pointerX) * follow;
                pointerY += (targetY - pointerY) * follow;
                if (Math.abs(targetX - pointerX) + Math.abs(targetY - pointerY) < .004) {
                    pointerX = targetX;
                    pointerY = targetY;
                    tracking = false;
                }
            }
            lastTime = now;
            gl.viewport(0, 0, canvas.width, canvas.height);
            gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
            gl.uniform2f(uniforms.pointer, pointerX, pointerY);
            gl.uniform1f(uniforms.time, elapsed);
            gl.uniform1f(uniforms.intensity, config.intensity);
            gl.uniform1f(uniforms.scene, config.design === "cyber" ? 1 : 0);
            gl.uniform1f(uniforms.detail, profiles[config.quality].detail);
            gl.drawArrays(gl.TRIANGLES, 0, 6);
            canvas.classList.add("is-ready");
            if (config.animated) frame = root.requestAnimationFrame(paint);
        }
        function update(next) {
            config = { ...config, ...next };
            if (!Object.hasOwn(profiles, config.quality) && config.quality !== "low") config.quality = "balanced";
            config.intensity = Math.max(0, Math.min(1, Number(config.intensity) || 0));
            if (!config.active || !config.animated || config.design === "studio" || config.quality === "low" || root.document?.hidden) resetPointer();
            stop();
            if (config.quality === "low") {
                releaseResources(!lost);
                resourcesFailed = false;
                canvas.classList.remove("is-ready");
                // Release the large drawing surface as well as its program objects.
                if (canvas.width !== 1 || canvas.height !== 1) { canvas.width = 1; canvas.height = 1; }
                return;
            }
            if (eligible() && ensureResources()) { resize(); frame = root.requestAnimationFrame(paint); }
        }
        const observer = typeof root.ResizeObserver === "function" ? new root.ResizeObserver(() => update(config)) : null;
        observer?.observe(canvas);
        function onResize() { update(config); }
        if (!observer) root.addEventListener("resize", onResize);
        function onContextLost(event) {
            event.preventDefault();
            lost = true;
            stop();
            resetPointer();
            // Context loss invalidates these objects; deleting them would do no work.
            releaseResources(false);
            canvas.classList.remove("is-ready");
        }
        function onContextRestored() {
            if (destroyed) return;
            stop();
            releaseResources(!lost);
            lost = false;
            resourcesFailed = false;
            canvas.classList.remove("is-ready");
            update(config);
        }
        canvas.addEventListener("webglcontextlost", onContextLost);
        canvas.addEventListener("webglcontextrestored", onContextRestored);
        function destroy() {
            if (destroyed) return;
            destroyed = true; stop(); resetPointer(); observer?.disconnect();
            root.removeEventListener("resize", onResize);
            canvas.removeEventListener("webglcontextlost", onContextLost);
            canvas.removeEventListener("webglcontextrestored", onContextRestored);
            releaseResources(!lost);
            canvas.classList.remove("is-ready");
            if (!lost && gl?.getExtension) {
                try { gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* GPU resources have already been released. */ }
            }
        }
        return { update, setPointer, destroy };
    }
    root.AmbientRenderer = Object.freeze({ create });
}(window));
