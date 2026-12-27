(function exposeRouletteWheel(root, factory) {
    "use strict";
    const core = typeof module === "object" && module.exports ? require("./core.js") : root.OmniRouletteCore;
    const api = factory(core);
    if (typeof module === "object" && module.exports) module.exports = api;
    else root.OmniRouletteWheel = api;
})(typeof globalThis === "undefined" ? window : globalThis, function rouletteWheelFactory(core) {
    "use strict";

    const TAU = Math.PI * 2;
    const TOP = -Math.PI / 2;
    const STEP = TAU / 37;
    const TILT = 0.79;
    const CAPTURE_AT = 0.82;
    const DROP_AT = 0.59;
    const DEFAULT_DURATION = 6800;
    const MAX_MANUAL_SPEED = 9;
    const INERTIA_DECAY = 3.2;
    const STOP_SPEED = 0.02;
    const order = core.WHEEL_ORDER;
    const normalize = (angle) => ((angle % TAU) + TAU) % TAU;
    const easeOut = (value) => 1 - (1 - value) ** 3;
    const smooth = (value) => value * value * (3 - 2 * value);
    const clamp01 = (value) => Math.max(0, Math.min(1, value));

    function createSpinTimeline(number, options = {}) {
        const index = order.indexOf(number);
        if (index < 0) throw new RangeError("Rulet sayısı 0 ile 36 arasında olmalı.");
        const durationMs = options.durationMs ?? DEFAULT_DURATION;
        if (!Number.isFinite(durationMs) || durationMs <= 0) throw new RangeError("Geçerli bir dönüş süresi gerekli.");
        const direction = options.direction ?? 1;
        if (direction !== 1 && direction !== -1) throw new RangeError("Dönüş yönü 1 veya -1 olmalı.");
        const wheelStart = normalize(Number.isFinite(options.wheelAngle) ? options.wheelAngle : 0);
        const ballStart = normalize(Number.isFinite(options.ballAngle) ? options.ballAngle : TOP);
        const wheelEnd = wheelStart + direction * (3 * TAU + normalize(direction * (-index * STEP - wheelStart)));
        const wheelCapture = wheelStart + (wheelEnd - wheelStart) * easeOut(CAPTURE_AT);
        const captureTarget = TOP + wheelCapture + index * STEP;
        const ballCapture = ballStart - direction * (7 * TAU + normalize(direction * (ballStart - captureTarget)));
        return Object.freeze({
            number, index, direction, durationMs, wheelStart, wheelEnd, wheelCapture, ballStart, ballCapture,
            ballEnd: ballCapture + wheelEnd - wheelCapture,
            ballStartRadius: options.ballRadius ?? 0.885,
        });
    }

    function sampleSpin(timeline, elapsedMs) {
        const progress = clamp01(elapsedMs / timeline.durationMs);
        const wheelAngle = timeline.wheelStart + (timeline.wheelEnd - timeline.wheelStart) * easeOut(progress);
        const drop = clamp01((progress - DROP_AT) / (CAPTURE_AT - DROP_AT));
        const captured = clamp01((progress - CAPTURE_AT) / (1 - CAPTURE_AT));
        // Rolling friction bleeds speed gradually. The ball is still moving
        // across the dividers when it comes off the track.
        const travel = clamp01(progress / CAPTURE_AT);
        const freeBall = timeline.ballStart + (timeline.ballCapture - timeline.ballStart) * travel * (2 - travel);
        const impact = 1 - Math.abs(2 * ((drop * 4) % 1) - 1);
        const hop = impact * (2 - impact) * (1 - drop);
        const settledBall = timeline.ballCapture + wheelAngle - timeline.wheelCapture;
        const pocketBounce = Math.sin(captured * Math.PI * 6) * (1 - captured) ** 3;
        const radius = 0.885 + (0.615 - 0.885) * smooth(drop);
        const launch = smooth(clamp01(progress / 0.08));
        return {
            number: timeline.number,
            index: timeline.index,
            progress,
            wheelAngle,
            ballAngle: progress === 1 ? timeline.ballEnd : progress < CAPTURE_AT ? freeBall : settledBall + pocketBounce * 0.035,
            ballRadius: progress === 1 ? 0.615 : timeline.ballStartRadius + (radius - timeline.ballStartRadius) * launch + pocketBounce * 0.008,
            ballHeight: hop * .046 + Math.abs(pocketBounce) * .018,
            phase: progress === 1 ? "settled" : progress >= CAPTURE_AT ? "pocket" : progress >= DROP_AT ? "dropping" : "orbiting",
        };
    }

    function ring(context, outer, inner, fill) {
        context.beginPath();
        context.arc(0, 0, outer, 0, TAU);
        context.arc(0, 0, inner, 0, TAU, true);
        context.fillStyle = fill;
        context.fill();
    }

    function radial(context, radius, stops, x = -0.18, y = -0.3) {
        const gradient = context.createRadialGradient(radius * x, radius * y, 0, 0, 0, radius);
        stops.forEach(([offset, color]) => gradient.addColorStop(offset, color));
        return gradient;
    }

    function circle(context, radius, fill, stroke, lineWidth = 1) {
        context.beginPath();
        context.arc(0, 0, radius, 0, TAU);
        context.fillStyle = fill;
        context.fill();
        if (stroke) {
            context.strokeStyle = stroke;
            context.lineWidth = lineWidth;
            context.stroke();
        }
    }

    function sector(context, from, to, inner, outer, fill) {
        context.beginPath();
        context.arc(0, 0, outer, from, to);
        context.arc(0, 0, inner, to, from, true);
        context.closePath();
        context.fillStyle = fill;
        context.fill();
    }

    // Simulate reflections of overhead strips on polished metal.
    function metal(ctx, x, y, dx, dy) {
        const gradient = ctx.createLinearGradient(x - dx, y - dy, x + dx, y + dy);
        ["#331805", "#ad6826", "#ffdc87", "#fffce3", "#da9840", "#6b330d", "#371902", "#b47b37", "#fff1ac", "#a66823", "#422007"]
            .forEach((color, i) => gradient.addColorStop(i / 10, color));
        return gradient;
    }

    function lacquer(ctx) {
        // Light stays fixed in the room while the wood turns underneath.
        const light = ctx.createConicGradient?.(-0.6, 0, 0);
        if (!light) return "#ffffff08";
        ["#12040055","#ffc37a28","#fff8c95a","#fdf4cf14","#19060070","#16040018","#ffbc5926","#14040066","#09020066","#ffc88926","#fffde970","#ffecaa22","#260b0044","#12040055"]
            .forEach((color, i) => light.addColorStop(i / 13, color));
        return light;
    }

    // Seeded once into the static bowl and rotor textures; never affects the game RNG.
    function veneer(ctx, radius, inner, outer, count) {
        let seed = 31;
        const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296);
        for (let i = 0; i < count; i++) {
            const r = radius * (inner + (outer - inner) * random());
            const a = random() * TAU;
            ctx.beginPath();
            ctx.ellipse(0, 0, r, r * (.988 + .012 * random()), a, 0, .12 + random() * 1.8);
            ctx.lineWidth = radius * (.0009 + random() * .003);
            ctx.strokeStyle = i % 3 ? "#1a030025" : "#ffaf5e27";
            ctx.stroke();
        }
    }

    function createRotorTexture(document) {
        const texture = document.createElement("canvas");
        texture.width = 1200;
        texture.height = 1200;
        const context = texture.getContext("2d");
        const radius = 600;
        context.translate(radius, radius);

        circle(context, radius * 0.818, "#b89a53");
        order.forEach((number, index) => {
            const angle = TOP + index * STEP;
            const start = angle - STEP / 2;
            const end = angle + STEP / 2;
            const color = core.getColor(number);
            const pocket = color === "red" ? "#981421" : color === "green" ? "#00693c" : "#101010";
            const label = color === "red" ? "#cc1222" : color === "green" ? "#07804b" : "#111113";
            sector(context, start + 0.004, end - 0.004, radius * 0.681, radius * 0.807, label);
            sector(context, start + 0.002, end - 0.002, radius * 0.551, radius * 0.673, pocket);
            context.beginPath();
            context.moveTo(Math.cos(start) * radius * 0.548, Math.sin(start) * radius * 0.548);
            context.lineTo(Math.cos(start) * radius * 0.675, Math.sin(start) * radius * 0.675);
            context.strokeStyle = "#ebd495";
            context.lineWidth = 5;
            context.stroke();
            context.beginPath();
            context.moveTo(Math.cos(start + 0.007) * radius * 0.552, Math.sin(start + 0.007) * radius * 0.552);
            context.lineTo(Math.cos(start + 0.007) * radius * 0.67, Math.sin(start + 0.007) * radius * 0.67);
            context.strokeStyle = "#00000066";
            context.lineWidth = 3.5;
            context.stroke();
            context.save();
            context.translate(Math.cos(angle) * radius * 0.748, Math.sin(angle) * radius * 0.748);
            context.rotate(angle + Math.PI / 2);
            context.fillStyle = "#fff4dd";
            context.font = `bold ${radius * 0.077}px Arial, sans-serif`;
            context.textAlign = "center";
            context.textBaseline = "middle";
            context.fillText(String(number), 0, 0);
            context.restore();
        });
        ring(context, radius * 0.684, radius * 0.672, "#dfc680");
        ring(context, radius * 0.552, radius * 0.54, "#ab8d4a");
        circle(context, radius * .541, radial(context, radius * .541, [
            [0,"#180804"],[.42,"#3a0e05"],[.56,"#972616"],[.66,"#752412"],
            [.7,"#ad331c"],[.91,"#d34a23"],[.97,"#441303"],[1,"#1a0601"]
        ],0,0));
        veneer(context, radius, .27, .54, 1450);
        for (let i = 0; i < 10; i++) {
            sector(context, i*TAU/10, i*TAU/10 + .009, .22*radius, .504*radius, "#e69e5f88");
        }
        return texture;
    }

    function drawBackdrop(context, width, height, radius, centerX, centerY) {
        context.clearRect(0, 0, width, height);
        context.save();
        context.translate(centerX, centerY);
        context.scale(1, TILT);
        const r = radius;
        const brass = metal(context, 0, 0, r * .84, r * .56);
        context.save();
        context.translate(0, r * .095);
        context.shadowColor = "#000e";
        context.shadowBlur = r * .09;
        context.shadowOffsetY = r * .035;
        circle(context, r * .988, "#180703");
        context.restore();
        // Project the front skirt of the bowl below its playing surface.
        context.save();
        for (let layer = 12; layer > 0; layer--) {
            context.save();
            context.translate(0, layer * r * .008);
            circle(context, r * (1 - .0008 * layer), layer === 9 ? brass : layer > 9 ? "#170702" : "#481608");
            context.restore();
        }
        context.restore();
        circle(context, r, radial(context, r, [
            [.81,"#100403"],[.85,"#341609"],[.884,"#7c3111"],[.90,"#291006"],
            [.92,"#110603"],[.935,"#6c280d"],[.964,"#af531e"],[.978,"#692207"],[.99,"#3b0f03"],[1,"#170601"]
        ], 0, 0));
        veneer(context, r, .835, .997, 740);
        ring(context, r, r * .818, lacquer(context));
        for (const [a,b] of [[.995,.988],[.946,.941],[.927,.913],[.859,.854],[.831,.821]]) {
            ring(context, r*a, r*b, brass);
        }
        ring(context, r*.911, r*.89, "#1a07039c");
        // Alternating diamond deflectors on the fixed track.
        for (let i=0; i<8; i++) {
            context.save();
            context.rotate((i+.5) * TAU / 8);
            context.translate(0, -r * .845);
            context.rotate(i%2 ? Math.PI/2 : 0);
            context.beginPath();
            context.moveTo(-r*.031,0);
            context.lineTo(0,-r*.009);
            context.lineTo(r*.031,0);
            context.lineTo(0,r*.009);
            context.closePath();
            context.fillStyle = metal(context,0,0,0,r*.01);
            context.fill();
            context.restore();
        }
        context.restore();
    }

    function drawSpindle(ctx, r, angle) {
        const brass = metal(ctx, 0, 0, r*.45, -r*.26);
        ring(ctx, r*.817, r*.805, brass);
        ring(ctx, r*.805, r*.68, "#00000010");
        ring(ctx, r*.674, r*.548, radial(ctx,r*.674,[[.80,"#000c"],[.87,"#0002"],[.94,"#0000"],[1,"#0009"]],0,0));
        ring(ctx, r*.548, r*.313, lacquer(ctx));
        for (const scale of [.54,.505,.321]) ring(ctx,r*scale,r*(scale-.009),brass);

        // The turret stands above the rotor. Project each shaft end separately
        // so the nearer pair occludes the column as the cross turns.
        ctx.save();
        ctx.translate(r*.05,r*.04);
        circle(ctx,r*.31,radial(ctx,r*.31,[[0,"#100400fa"],[.65,"#160700bb"],[1,"#19040000"]],0,0));
        ctx.restore();
        function tier(y, size, depth) {
            ctx.save();
            ctx.translate(0,-r*y);
            const w = r*size;
            ctx.save();
            ctx.translate(0,depth*r);
            circle(ctx,w,metal(ctx,0,0,w,0));
            ctx.restore();
            circle(ctx,w,radial(ctx,w,[[0,"#fff9cf"],[.23,"#f5bb64"],[.48,"#915020"],[.72,"#4d2309"],[.9,"#ffce73"],[1,"#512401"]],-.08,-.13),metal(ctx,0,0,w,w*.1),r*.006);
            ctx.restore();
        }
        tier(.024,.185,.028);
        tier(.052,.169,.02);
        tier(.085,.158,.032);
        tier(.165,.091,.085);
        const arms = [];
        for (let i=0; i<4; i++) {
            const a = angle + Math.PI * (.25 + i*.5);
            arms.push({ x: Math.cos(a)*r*.252, y: Math.sin(a)*r*.252, z: Math.sin(a) });
        }
        ctx.save();
        ctx.translate(0,-r*.184);
        arms.sort((a, b) => a.z - b.z);
        for (const arm of arms) {
            if (arm === arms[2]) tier(0,.078,.025);
            const size = r * (.032 + .003 * arm.z);
            ctx.beginPath();
            ctx.moveTo(0,0);
            ctx.lineTo(arm.x,arm.y);
            ctx.lineWidth = size*1.12;
            ctx.strokeStyle = metal(ctx,0,0,-arm.y*.077,arm.x*.077);
            ctx.stroke();
            ctx.save();
            ctx.translate(arm.x,arm.y);
            ctx.scale(1,1/TILT);
            circle(ctx,size,radial(ctx,size,[[0,"#fff"],[.26,"#ffe2a0"],[.52,"#a26620"],[.68,"#411902"],[.88,"#eeba68"],[1,"#57300f"]],-.35,-.44));
            ctx.restore();
        }
        tier(.025,.073,.025);
        tier(.061,.042,.036);
        ctx.translate(0,-r*.092);
        ctx.scale(1,1/TILT);
        circle(ctx,r*.052,radial(ctx,r*.052,[[0,"#fff"],[.18,"#fff4ce"],[.45,"#d29444"],[.64,"#432001"],[.85,"#f5c16b"],[1,"#67320c"]],-.33,-.39));
        ctx.restore();
    }

    function create(canvas, options = {}) {
        if (!canvas || typeof canvas.getContext !== "function") throw new TypeError("Çark için canvas gerekli.");
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Çark çizimi başlatılamadı.");
        const view = canvas.ownerDocument.defaultView;
        const document = canvas.ownerDocument;
        const motion = view.matchMedia?.("(prefers-reduced-motion: reduce)");
        const rotor = createRotorTexture(document);
        const backdrop = document.createElement("canvas");
        let width = 0;
        let height = 0;
        let ratio = 1;
        let radius = 1;
        let centerX = 0;
        let centerY = 0;
        let animation = null;
        let frame = 0;
        let disposed = false;
        let interactive = true;
        let interaction = "idle";
        let drag = null;
        let coast = null;
        let manualFrame = 0;
        let lastDirection = 1;
        let current = { wheelAngle: 0, ballAngle: TOP, ballRadius: 0.885, ballHeight: 0, phase: "idle", number: null };
        const now = () => view.performance?.now() ?? Date.now();
        const reducedMotion = () => options.reducedMotion === true || motion?.matches === true;
        const canInteract = () => interactive && !animation && !disposed && !document.hidden;

        function updateInteraction(next = interaction) {
            interaction = next;
            canvas.dataset.interaction = interaction;
            canvas.dataset.interactive = String(canInteract());
        }

        function cancelManual() {
            if (manualFrame) view.cancelAnimationFrame(manualFrame);
            manualFrame = 0;
            coast = null;
            const active = drag;
            drag = null;
            if (active && canvas.hasPointerCapture?.(active.id)) canvas.releasePointerCapture(active.id);
            updateInteraction("idle");
        }

        function rotateManually(delta) {
            if (Math.abs(delta) > 1e-8) lastDirection = Math.sign(delta);
            current = {
                ...current,
                wheelAngle: normalize(current.wheelAngle + delta),
                // A settled ball belongs to its pocket even while the rotor is handled manually.
                ballAngle: current.phase === "settled" ? normalize(current.ballAngle + delta) : current.ballAngle,
            };
            draw();
        }

        function pointerPosition(event) {
            const bounds = canvas.getBoundingClientRect();
            if (!bounds.width || !bounds.height || !Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return null;
            const x = event.clientX - bounds.left - bounds.width / 2;
            const y = (event.clientY - bounds.top - bounds.height * 0.46) / TILT;
            const wheelRadius = Math.min(bounds.width * 0.475, bounds.height * 0.54);
            const distance = Math.hypot(x, y) / wheelRadius;
            return { angle: Math.atan2(y, x), distance, radius: wheelRadius };
        }

        function startCoast(velocity) {
            if (!canInteract() || reducedMotion() || Math.abs(velocity) < STOP_SPEED) return;
            const active = { velocity: Math.max(-MAX_MANUAL_SPEED, Math.min(MAX_MANUAL_SPEED, velocity)), start: now(), travel: 0 };
            coast = active;
            updateInteraction("coasting");
            function advance(timestamp) {
                if (coast !== active) return;
                if (!canInteract() || reducedMotion()) { cancelManual(); return; }
                manualFrame = 0;
                const elapsed = Math.max(0, timestamp - active.start) / 1000;
                const decay = Math.exp(-INERTIA_DECAY * elapsed);
                // Integrating the exponential makes the travel independent of the display refresh rate.
                const travel = active.velocity / INERTIA_DECAY * (1 - decay);
                rotateManually(travel - active.travel);
                active.travel = travel;
                if (Math.abs(active.velocity * decay) < STOP_SPEED) cancelManual();
                else manualFrame = view.requestAnimationFrame(advance);
            }
            manualFrame = view.requestAnimationFrame(advance);
        }

        function pointerDown(event) {
            // Native pointer focus must not display the keyboard-only focus indicator.
            canvas.dataset.pointerFocus = "true";
            if (!canInteract() || drag || event.isPrimary === false || event.button !== 0) return;
            const point = pointerPosition(event);
            if (!point || point.distance > 1) return;
            cancelManual();
            drag = {
                id: event.pointerId, angle: point.angle, time: now(), velocity: 0,
                mode: point.distance < 0.14 ? "linear" : "polar", axis: null, position: 0, radius: point.radius,
                startX: event.clientX, startY: event.clientY, distance: 0,
                rotation: 0, angularTravel: 0, maxRotation: 0,
            };
            try { canvas.setPointerCapture(event.pointerId); }
            catch { cancelManual(); return; }
            event.preventDefault();
            canvas.focus?.({ preventScroll: true });
            updateInteraction("dragging");
        }

        function pointerMove(event) {
            if (event.pointerId !== drag?.id) return;
            if (!canInteract()) { cancelManual(); return; }
            event.preventDefault();
            const point = pointerPosition(event);
            const time = now();
            if (point) drag.distance = Math.max(drag.distance, Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY));
            let delta;
            if (drag.mode === "linear") {
                if (!point) { drag.velocity = 0; drag.time = time; return; }
                const dx = event.clientX - drag.startX;
                const dy = event.clientY - drag.startY;
                if (!drag.axis) {
                    if (Math.hypot(dx, dy) < 6) return;
                    drag.axis = Math.abs(dx) >= Math.abs(dy) ? "x" : "y";
                }
                const position = (drag.axis === "x" ? dx : -dy) / drag.radius;
                delta = position - drag.position;
                drag.position = position;
            } else {
                const angle = point && point.distance >= 0.14 ? point.angle : null;
                if (angle === null || drag.angle === null) {
                    drag.angle = angle;
                    drag.time = time;
                    drag.velocity = 0;
                    return;
                }
                delta = Math.atan2(Math.sin(angle - drag.angle), Math.cos(angle - drag.angle));
                drag.angle = angle;
            }
            const elapsed = Math.max(1, time - drag.time);
            const measured = Math.max(-MAX_MANUAL_SPEED, Math.min(MAX_MANUAL_SPEED, delta * 1000 / elapsed));
            drag.velocity += (measured - drag.velocity) * (1 - Math.exp(-elapsed / 45));
            drag.rotation += delta;
            drag.angularTravel += Math.abs(delta);
            drag.maxRotation = Math.max(drag.maxRotation, Math.abs(drag.rotation));
            drag.time = time;
            rotateManually(delta);
        }

        function pointerUp(event) {
            if (event.pointerId !== drag?.id) return;
            if (!canInteract()) { cancelManual(); return; }
            const point = pointerPosition(event);
            const previousTime = drag.time;
            const previousRotation = drag.rotation;
            if (point) pointerMove(event);
            if (!drag) return;
            const recent = now() - previousTime <= 120 || drag.rotation !== previousRotation;
            const velocity = point && recent ? drag.velocity : 0;
            const deliberate = point && (drag.distance >= 6 || drag.maxRotation >= 0.06);
            const release = {
                direction: lastDirection, velocity,
                rotation: drag.rotation, angularTravel: drag.angularTravel, distance: drag.distance,
            };
            cancelManual();
            if (deliberate && canInteract() && typeof options.onRelease === "function") {
                try {
                    // The app may synchronously save a wagered round, disable input and start spin().
                    if (options.onRelease(release) === true) return;
                } catch { /* A rejected round can still leave the wheel free to turn. */ }
            }
            startCoast(velocity);
        }

        function pointerCancel(event) {
            if (event.pointerId === drag?.id) cancelManual();
        }

        function clearPointerFocus() {
            delete canvas.dataset.pointerFocus;
        }

        function keyDown(event) {
            clearPointerFocus();
            if (!canInteract() || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
            event.preventDefault();
            cancelManual();
            const direction = event.key === "ArrowRight" ? 1 : -1;
            rotateManually(direction * STEP);
            startCoast(direction * 0.9);
        }

        function visibilityChange() {
            if (document.hidden) cancelManual();
            updateInteraction();
        }

        function motionChange() {
            if (!reducedMotion()) return;
            cancelManual();
            if (animation) completeSpin(animation);
        }

        function draw() {
            if (!width || !height || disposed) return;
            context.setTransform(1, 0, 0, 1, 0, 0);
            context.clearRect(0, 0, canvas.width, canvas.height);
            context.drawImage(backdrop, 0, 0);
            context.setTransform(ratio, 0, 0, ratio, 0, 0);
            context.save();
            context.translate(centerX, centerY);
            context.scale(1, TILT);
            context.save();
            context.rotate(current.wheelAngle);
            context.drawImage(rotor, -radius, -radius, radius * 2, radius * 2);
            context.restore();
            drawSpindle(context, radius, current.wheelAngle);
            context.restore();

            if (current.phase === "settled") {
                context.save();
                context.translate(centerX, centerY);
                context.scale(1, TILT);
                context.shadowColor = "#ffcb56";
                context.shadowBlur = radius*.048;
                sector(context, current.ballAngle - STEP/2, current.ballAngle + STEP/2, radius*.802, radius*.824, "#ffedac");
                context.restore();
            }
            if (current.number !== null) {
                const x = centerX + Math.cos(current.ballAngle) * radius * current.ballRadius;
                const groundY = centerY + Math.sin(current.ballAngle) * radius * current.ballRadius * TILT;
                const y = groundY - current.ballHeight * radius;
                const ballSize = Math.max(3, radius * 0.031);
                context.save();
                context.shadowColor = "#000000b3";
                context.shadowBlur = ballSize * (0.48 + current.ballHeight * 10);
                context.fillStyle = "#00000070";
                context.beginPath();
                context.ellipse(x + ballSize * 0.4, groundY + ballSize * 0.72, ballSize * 0.9, ballSize * 0.5, 0, 0, TAU);
                context.fill();
                context.restore();
                const ivory = context.createRadialGradient(x - ballSize * 0.35, y - ballSize * 0.45, ballSize * 0.05, x, y, ballSize);
                ivory.addColorStop(0, "#ffffff");
                ivory.addColorStop(.22, "#fffef5");
                ivory.addColorStop(.67, "#edddbe");
                ivory.addColorStop(1, "#858070");
                context.beginPath();
                context.arc(x, y, ballSize, 0, TAU);
                context.fillStyle = ivory;
                context.fill();
            }
        }

        function resize() {
            if (disposed) return;
            const bounds = canvas.getBoundingClientRect();
            if (!bounds.width || !bounds.height) return;
            if (drag && (bounds.width !== width || bounds.height !== height)) cancelManual();
            ratio = Math.min(view.devicePixelRatio || 1, 2.5);
            width = canvas.clientWidth || bounds.width;
            height = canvas.clientHeight || bounds.height;
            canvas.width = Math.round(width * ratio);
            canvas.height = Math.round(height * ratio);
            backdrop.width = canvas.width;
            backdrop.height = canvas.height;
            centerX = width / 2;
            centerY = height * 0.46;
            radius = Math.min(width * 0.475, height * 0.54);
            const background = backdrop.getContext("2d");
            background.setTransform(ratio, 0, 0, ratio, 0, 0);
            drawBackdrop(background, width, height, radius, centerX, centerY);
            draw();
        }

        function result() {
            return { number: current.number, index: order.indexOf(current.number), wheelAngle: current.wheelAngle, ballAngle: current.ballAngle, phase: current.phase };
        }

        function cancel() {
            cancelManual();
            view.cancelAnimationFrame(frame);
            frame = 0;
            if (animation) {
                const resolve = animation.resolve;
                animation = null;
                resolve({ ...result(), cancelled: true });
            }
            updateInteraction();
            return result();
        }

        function completeSpin(active) {
            if (animation !== active) return;
            view.cancelAnimationFrame(frame);
            current = sampleSpin(active.timeline, active.timeline.durationMs);
            animation = null;
            frame = 0;
            canvas.setAttribute("aria-label", `Rulet çarkı, sonuç ${current.number}`);
            updateInteraction();
            draw();
            active.resolve(result());
        }

        function showResult(number) {
            cancel();
            const timeline = createSpinTimeline(number);
            current = sampleSpin(timeline, timeline.durationMs);
            canvas.setAttribute("aria-label", `Rulet çarkı, sonuç ${number}`);
            resize();
            return result();
        }

        function spin(number, spinOptions = {}) {
            if (disposed) return Promise.reject(new Error("Çark kapatıldı."));
            cancel();
            const timeline = createSpinTimeline(number, { ...current, direction: lastDirection });
            if (spinOptions.reducedMotion || reducedMotion()) return Promise.resolve(showResult(number));
            resize();
            canvas.setAttribute("aria-label", "Rulet çarkı dönüyor");
            return new Promise((resolve) => {
                animation = { resolve, timeline, start: null, lastPocket: -1, lastTick: -Infinity };
                updateInteraction();
                function advance(timestamp) {
                    const active = animation;
                    if (!active || active.timeline !== timeline) return;
                    if (active.start === null) active.start = timestamp;
                    current = sampleSpin(timeline, timestamp - active.start);
                    const pocket = Math.round(normalize(current.ballAngle - current.wheelAngle - TOP) / STEP) % order.length;
                    if (pocket !== active.lastPocket && timestamp - active.lastTick > 45) {
                        active.lastPocket = pocket;
                        active.lastTick = timestamp;
                        if (typeof spinOptions.onTick === "function") {
                            try { spinOptions.onTick({ number: order[pocket], index: pocket, phase: current.phase }); } catch { /* Sound does not interrupt the wheel. */ }
                        }
                    }
                    draw();
                    if (current.progress === 1) {
                        completeSpin(active);
                    } else frame = view.requestAnimationFrame(advance);
                }
                frame = view.requestAnimationFrame(advance);
            });
        }

        const observer = typeof view.ResizeObserver === "function" ? new view.ResizeObserver(resize) : null;
        observer?.observe(canvas);
        view.addEventListener("resize", resize);
        view.addEventListener("blur", cancelManual);
        document.addEventListener("visibilitychange", visibilityChange);
        const pointerListeners = { pointerdown: pointerDown, pointermove: pointerMove, pointerup: pointerUp,
            pointercancel: pointerCancel, lostpointercapture: pointerCancel, keydown: keyDown, blur: clearPointerFocus };
        Object.entries(pointerListeners).forEach(([name, listener]) => canvas.addEventListener(name, listener));
        motion?.addEventListener?.("change", motionChange);
        updateInteraction();
        resize();
        return Object.freeze({
            spin, showResult, cancel,
            getState: result,
            setInteractive(enabled) {
                interactive = !disposed && Boolean(enabled);
                if (!interactive) cancelManual();
                updateInteraction();
            },
            destroy() {
                cancel();
                disposed = true;
                clearPointerFocus();
                updateInteraction();
                observer?.disconnect();
                view.removeEventListener("resize", resize);
                view.removeEventListener("blur", cancelManual);
                document.removeEventListener("visibilitychange", visibilityChange);
                Object.entries(pointerListeners).forEach(([name, listener]) => canvas.removeEventListener(name, listener));
                motion?.removeEventListener?.("change", motionChange);
            },
        });
    }

    return Object.freeze({ create, createSpinTimeline, sampleSpin, normalize, STEP, TOP, DEFAULT_DURATION });
});
