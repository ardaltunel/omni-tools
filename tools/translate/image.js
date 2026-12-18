(() => {
    "use strict";
    const get = id => document.getElementById("tr-" + id);
    const canvas = get("picture"), viewport = get("viewport");
    const ctx = canvas.getContext("2d");
    const original = document.createElement("canvas");
    const pixels = original.getContext("2d", {willReadFrequently:true});
    let file, regions = [], translated = null, zoom = 1;
    const limit = (x, lo, hi) => Math.max(lo, Math.min(hi,x));

    function mode(image) {
        get("mode-text").setAttribute("aria-pressed",String(!image));
        get("mode-image").setAttribute("aria-pressed",String(image));
        get("images").hidden = !image;
        document.querySelector("#translate .tr-columns").hidden = image;
        get("drop").hidden = !!file;
        get("viewer").hidden = !file;
        if (image && file) resize();
    }
    function resize() {
        if (!viewport.clientWidth) return;
        const fit = Math.min((viewport.clientWidth-24)/canvas.width,(viewport.clientHeight-24)/canvas.height,1);
        canvas.style.width = Math.round(canvas.width * fit * zoom) + "px";
        get("fit").textContent = "%" + Math.round(fit * zoom * 100);
        get("minus").disabled = zoom <= .5;
        get("plus").disabled = zoom >= 8;
    }
    new ResizeObserver(resize).observe(viewport);
    get("fit").onclick = () => { zoom = 1; resize(); };
    get("plus").onclick = () => { zoom = Math.min(8,zoom*1.25); resize(); };
    get("minus").onclick = () => { zoom = Math.max(.5,zoom/1.25); resize(); };
    get("mode-image").onclick = () => mode(true);
    get("mode-text").onclick = get("as-text").onclick = () => mode(false);
    get("drop").onclick = get("new").onclick = () => get("file").click();

    async function open(blob, signal) {
        if (blob.size > 16*1024*1024) throw Error("En fazla 16 MB boyutunda görsel seç.");
        const bitmap = await createImageBitmap(blob).catch(() => null);
        if (!bitmap) throw Error("Görsel açılamadı. PNG veya JPG dene.");
        try {
            signal.throwIfAborted();
            const scale = Math.min(1, 6000 / Math.max(bitmap.width,bitmap.height),
                Math.sqrt(12000000 / (bitmap.width*bitmap.height)));
            canvas.width = original.width = Math.max(1,Math.round(bitmap.width*scale));
            canvas.height = original.height = Math.max(1,Math.round(bitmap.height*scale));
            pixels.drawImage(bitmap,0,0,canvas.width,canvas.height);
        } finally { bitmap.close(); }
        file = blob;
        regions = [];
        zoom = 1;
        mode(true);
        reset();
    }

    // Rejoin wrapped lines, but don't combine separate list items or columns.
    function locate(data) {
        const sx = canvas.width/data.width, sy = canvas.height/data.height;
        const boxes = [];
        for (const block of data.blocks || []) for (const paragraph of block.paragraphs || []) {
            let prev;
            for (const line of paragraph.lines || []) {
                const text = line.text.trim();
                if (!text || !line.bbox) continue;
                const {x0,y0,x1,y1} = line.bbox;
                const x = Math.floor(x0*sx), y = Math.floor(y0*sy);
                const right = Math.ceil(x1*sx), bottom = Math.ceil(y1*sy);
                const lineH = bottom-y;
                if (right<=x || lineH<=0) continue;
                if (prev && y>=prev.bottom-2 && y-prev.bottom<lineH &&
                    Math.abs(prev.x-x)<lineH && Math.abs(lineH-prev.lineH)<lineH*.45 &&
                    !/^(?:[-•·]|\d+[.)])\s/.test(text) && !/[.!?:]$/.test(prev.text)) {
                    prev.right = Math.max(right,prev.right);
                    prev.x = Math.min(x,prev.x);
                    prev.bottom = bottom;
                    prev.text = window.OmniTranslate.cleanOCR(prev.text+"\n"+text);
                    prev.lines.push({x,y,right,bottom});
                } else {
                    prev = {text,x,y,right,bottom,lineH,lines:[{x,y,right,bottom}]};
                    boxes.push(prev);
                }
            }
        }
        regions = boxes;
        get("as-text").disabled = false;
        return boxes.map(box => box.text);
    }

    // Sample the border, not the letters. Median channels reject stray ink.
    function colors(box) {
        const {x,y,right,bottom} = box;
        const a = Math.max(0,x-2), b = Math.max(0,y-2);
        const w = Math.min(original.width,right+2)-a, h = Math.min(original.height,bottom+2)-b;
        const data = pixels.getImageData(a,b,w,h).data;
        const channels = [[],[],[]];
        for (let col=0;col<w;col+=Math.max(1,Math.ceil(w/64))) {
            for (const row of [0,h-1]) for (let k=0;k<3;k++) {
                const index = 4*(row*w+col);
                channels[k].push(data[index+3]<128 ? 255 : data[index+k]);
            }
        }
        const rgb = channels.map(arr=>arr.sort((a,b)=>a-b)[arr.length>>1]);
        const light = rgb[0]*.299+rgb[1]*.587+rgb[2]*.114;
        return ["rgb("+rgb.join(",")+")", light>145 ? "#12151a" : "#f8fafc"];
    }

    function paint(box, text) {
        if (!text || text === box.text) return;
        const {x,y,right,bottom,lineH} = box;
        const w = right-x, h = bottom-y;
        const [bg,fg] = colors(box.lines[0]);
        ctx.save();
        ctx.fillStyle = bg;
        for (const row of box.lines) {
            ctx.fillStyle = row===box.lines[0] ? bg : colors(row)[0];
            ctx.fillRect(row.x-1,row.y-1,row.right-row.x+2,row.bottom-row.y+2);
        }
        const words = text.trim().split(/\s+/u);
        let lines, size = Math.max(1,Math.round(lineH*1.14));
        for (;size>0;size--) {
            ctx.font = "500 "+size+"px Arial, sans-serif";
            lines = [words[0]];
            for (const word of words.slice(1)) {
                const last = lines.length-1, candidate = lines[last]+" "+word;
                if (ctx.measureText(candidate).width <= w) lines[last] = candidate;
                else lines.push(word);
            }
            if (lines.length*size <= h*1.16 && lines.every(line=>ctx.measureText(line).width <= w*1.12)) break;
            if (size <= Math.max(2,lineH*.56)) {
                if (lines.length*size>h*1.16) lines = [text];
                break;
            }
        }
        ctx.fillStyle = fg;
        ctx.textBaseline = "middle";
        const rtl = /^[\s\d\W]*?[\u0590-\u08ff]/u.test(text);
        ctx.direction = rtl ? "rtl" : "ltr";
        ctx.textAlign = rtl ? "right" : "left";
        for (let i=0;i<lines.length;i++) {
            ctx.fillText(lines[i],rtl ? right : x,y+(i+.5)*h/lines.length,w);
        }
        ctx.restore();
    }

    function draw(show) {
        if (!file) return;
        ctx.clearRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(original,0,0);
        if (show && translated) regions.forEach((box,i)=>paint(box,translated[i]));
        get("original").setAttribute("aria-pressed",String(!show));
        get("translated").setAttribute("aria-pressed",String(show));
        canvas.setAttribute("aria-label",show ? "Çevrilmiş görsel" : "Orijinal görsel");
    }
    function reset() {
        translated = null;
        get("translated").disabled = get("download").disabled = true;
        get("as-text").disabled = !regions.length;
        draw(false);
    }
    function complete(lines) {
        if (!file || !regions.length || lines.length!==regions.length) return;
        translated = lines;
        get("translated").disabled = get("download").disabled = false;
        draw(true);
    }
    get("original").onclick = () => draw(false);
    get("translated").onclick = () => draw(true);
    get("download").onclick = () => {
        const restore = get("original").getAttribute("aria-pressed")==="true";
        if (restore) draw(true);
        canvas.toBlob(blob => {
            if (!blob) return;
            const link = document.createElement("a");
            link.href = URL.createObjectURL(blob);
            link.download = "ceviri.png";
            link.click();
            setTimeout(()=>URL.revokeObjectURL(link.href),30000);
        });
        if (restore) draw(false);
    };
    function close() {
        file = translated = null;
        regions = [];
        canvas.width = original.width = canvas.height = original.height = 1;
        mode(true);
    }
    window.OmniImage = {open,locate,reset,complete,close,mode,
        get active() { return !get("images").hidden; },
        get file() { return file; },
        get texts() { return regions.map(r=>r.text); }
    };
})();
