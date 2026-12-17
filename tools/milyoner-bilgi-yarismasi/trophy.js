// Turn a radius/height profile on a vertical axis, viewed from slightly above.
(() => {
    const canvas = document.querySelector(".studio-cup");
    const ctx = canvas?.getContext("2d");
    if (!ctx) return;
    const app = canvas.closest(".millionaire-app");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const gold = ["#65340a","#f6bd56","#fff9d5","#c57a1c","#784109","#f7bb4c","#fff5ae","#ffda77","#9b5412","#502408","#ffe09a"];
    const enamel = ["#020618","#395279","#101937","#02061a","#192d5a","#020612"];
    const profile = [
        [94,271],[94,262],[88,257],[85,255],[85,229],[79,222],[63,221],
        [63,214],[54,208],[35,203],[24,193],[17,182],[16,171],[22,168],
        [23,161],[16,157],[21,151],[40,143],[56,131],[69,115],[78,96],
        [84,75],[88,46],[93,42],[94,35],[91,32]
    ];
    const tau = 2 * Math.PI;
    const tilt = .145;
    function ellipse(radius, y, fill) {
        ctx.beginPath();
        ctx.ellipse(0, y, radius, radius * tilt, 0, 0, tau);
        ctx.fillStyle = fill;
        ctx.fill();
    }
    function draw(time) {
        const yaw = .49 * Math.sin(time / 2200);
        ctx.setTransform(1,0,0,1,180,0);
        ctx.clearRect(-180,0,360,300);
        // Project tubular handles before the bowl. The nearer side catches the key light.
        for (const side of [-1,1]) {
            for (let i = 0; i <= 120; i++) {
                const t = i / 120;
                const x = side * (72 - 39*t + 90*Math.sin(t*Math.PI));
                const z = x * Math.sin(yaw);
                const y = 59 + 80*t - 18*Math.sin(t*tau) + z*tilt;
                const radius = 9 + z*.014;
                const px = x * Math.cos(yaw);
                const light = ctx.createRadialGradient(px-3,y-4,0,px,y,radius);
                light.addColorStop(0,"#ffffdc");
                light.addColorStop(.48,"#f4af3f");
                light.addColorStop(.85,"#82410d");
                light.addColorStop(1,"#ffd883");
                ctx.fillStyle = light;
                ctx.beginPath();
                ctx.arc(px,y,radius,0,tau);
                ctx.fill();
            }
        }
        for (let i = 1; i < profile.length; i++) {
            const [r,y] = profile[i-1], [next,top] = profile[i];
            const colors = i === 4 ? enamel : gold;
            const finish = ctx.createLinearGradient(-r,0,r,0);
            colors.forEach((color,k) => {
                const f = k / (colors.length-1);
                finish.addColorStop(f + .17*yaw*Math.sin(f*Math.PI),color);
            });
            ctx.beginPath();
            ctx.ellipse(0,y+.6,r,r*tilt,0,0,Math.PI);
            ctx.ellipse(0,top,next,next*tilt,0,Math.PI,0,true);
            ctx.closePath();
            ctx.fillStyle = finish;
            ctx.fill();
            ctx.fillStyle = next < r ? "#fff4bb44" : "#62240022";
            ctx.fill();
        }
        ellipse(91,32,"#fff1b1");
        const inside = ctx.createLinearGradient(-84,0,84,0);
        inside.addColorStop(0,"#e39a28");
        inside.addColorStop(.5,"#683503");
        inside.addColorStop(1,"#ffdd77");
        ellipse(85,32,inside);
        ctx.save();
        ctx.translate(81*Math.sin(yaw),98);
        ctx.scale(Math.cos(yaw),1);
        ctx.fillStyle = "#754012";
        ctx.font = "bold 48px Georgia,serif";
        ctx.textAlign = "center";
        ctx.shadowColor = "#fff2b1";
        ctx.shadowOffsetY = 2;
        ctx.fillText("M",0,16);
        ctx.restore();
    }
    let frame, visible = false, last = 0;
    function tick(now) {
        if (now-last > 40) {
            draw(now);
            last = now;
        }
        frame = requestAnimationFrame(tick);
    }
    function sync() {
        cancelAnimationFrame(frame);
        if (!visible || document.hidden) return;
        draw(0);
        if (!reduced.matches && !app.classList.contains("millionaire-no-motion")) frame = requestAnimationFrame(tick);
    }
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(canvas);
    new MutationObserver(sync).observe(app,{ attributes:true, attributeFilter:["class"] });
    reduced.addEventListener("change",sync);
    document.addEventListener("visibilitychange",sync);
})();
