(() => {
    "use strict";
    const base = "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/";
    const languages = {
        af:"afr",sq:"sqi",ar:"ara",hy:"hye",eu:"eus",bn:"ben",bg:"bul",ca:"cat",km:"khm",
        "zh-CN":"chi_sim",hr:"hrv",cs:"ces",da:"dan",nl:"nld",en:"eng",et:"est",fi:"fin",
        fr:"fra",ka:"kat",de:"deu",el:"ell",gu:"guj",he:"heb",hi:"hin",hu:"hun",is:"isl",
        id:"ind",ga:"gle",it:"ita",ja:"jpn",jw:"jav",ko:"kor",la:"lat",lv:"lav",lt:"lit",
        mk:"mkd",ms:"msa",ml:"mal",mt:"mlt",mi:"mri",mr:"mar",mn:"mon",ne:"nep",no:"nor",
        fa:"fas",pl:"pol",pt:"por",pa:"pan",ro:"ron",ru:"rus",sr:"srp",sk:"slk",sl:"slv",
        es:"spa",sw:"swa",sv:"swe",ta:"tam",tt:"tat",te:"tel",th:"tha",bo:"bod",tr:"tur",
        uk:"ukr",ur:"urd",uz:"uzb",vi:"vie",cy:"cym"
    };
    let loading, session, idle;
    function library() {
        if (window.Tesseract) return Promise.resolve(window.Tesseract);
        if (!loading) loading = new Promise((resolve, reject) => {
            const tag = document.createElement("script");
            tag.src = base + "tesseract.min.js";
            tag.crossOrigin = "anonymous";
            tag.integrity = "sha384-r1ru3tcf6FhnCFR4B7pIFG+BhFF9LlFtz/P1y4pblWn3AGs9y3lBx5SKLNf4+rED";
            tag.onload = () => resolve(window.Tesseract);
            tag.onerror = () => { loading = null; reject(new Error("OCR yüklenemedi.")); };
            document.head.append(tag);
        });
        return loading;
    }

    function release() {
        clearTimeout(idle);
        session?.worker?.terminate();
        session = null;
    }

    async function recognize(file, source, signal, progress) {
        const lang = source === "auto" ? "tur+eng" : languages[source];
        if (!lang) throw Error("Bu dil için görsel okuma paketi yok. Metni doğrudan yapıştırabilirsin.");
        if (file.size > 16 * 1024 * 1024) throw Error("16 MB veya daha küçük bir görsel seç.");
        const image = await createImageBitmap(file).catch(() => null);
        if (!image) throw Error("Görsel açılamadı. PNG veya JPEG dene.");
        const canvas = document.createElement("canvas");
        try {
            const scale = Math.min(2, 4096 / Math.max(image.width, image.height),
                Math.sqrt(5000000 / (image.width * image.height)));
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            const ctx = canvas.getContext("2d");
            ctx.fillStyle = "white";
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        } finally { image.close(); }
        signal.throwIfAborted();
        clearTimeout(idle);
        if (session?.lang !== lang) release();
        const current = session ||= { lang };
        current.progress = progress;
        const stop = () => { if (session === current) release(); };
        signal.addEventListener("abort", stop, { once:true });
        let timer;
        try {
            const timeout = new Promise((_, reject) => {
                timer = setTimeout(() => reject(Error("OCR zaman aşımı")), 90000);
                signal.addEventListener("abort", () => reject(signal.reason), { once:true });
            });
            const run = async () => {
                if (!current.worker) {
                    const api = await library();
                    signal.throwIfAborted();
                    const worker = await api.createWorker(lang, 1, {
                        workerPath: base + "worker.min.js",
                        corePath: "https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0",
                        logger(event) {
                            if (session === current && event.status === "recognizing text") {
                                current.progress(Math.round(event.progress * 100));
                            }
                        },
                        errorHandler: () => {}
                    });
                    if (session !== current) { worker.terminate(); throw Error("İptal"); }
                    current.worker = worker;
                }
                return current.worker.recognize(canvas, {}, { text:true, blocks:true });
            };
            const result = await Promise.race([run(), timeout]);
            idle = setTimeout(release, 120000);
            return { ...result.data, width:canvas.width, height:canvas.height };
        } catch {
            stop();
            throw Error("Görsel okunamadı. Bağlantıyı ve kaynak dilini kontrol et.");
        } finally {
            clearTimeout(timer);
            signal.removeEventListener("abort", stop);
            canvas.width = canvas.height = 0;
        }
    }
    window.OmniOCR = { recognize, release };
})();
