(() => {
    'use strict';
    const panel = document.getElementById('crypto');
    const get = id => document.getElementById('cm-' + id);
    const key = 'omni.crypto.v1';
    let prefs = {};
    try { prefs = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
    const stars = new Set(Array.isArray(prefs.stars) ? prefs.stars : []);
    let currency = prefs.currency === 'TRY' ? 'TRY' : 'USD';
    let lastAttempt = 0;
    let market, focus = 'BTC', filter = 'all', sort = 'rank', order = 1, pending, attempt = 0;
    const cache = {};
    const finite = Number.isFinite;
    const fmt = new Intl.NumberFormat('tr-TR', {maximumFractionDigits:2});
    const compact = new Intl.NumberFormat('tr-TR', {notation:'compact', maximumFractionDigits:2});
    function save() {
        try { localStorage.setItem(key, JSON.stringify({ currency, stars:[...stars] })); } catch {}
    }
    function make(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    function money(n, short = false, unit = currency) {
        if (!finite(n)) return '—';
        const value = short ? compact.format(n) : n < 10 ? n.toLocaleString('tr-TR', {maximumSignificantDigits:5}) : fmt.format(n);
        return (unit === 'TRY' ? '₺' : '$') + value;
    }
    const change = n => make('span', !finite(n) || !n ? '' : n > 0 ? 'cm-up' : 'cm-down',
        finite(n) ? (n > 0 ? '+' : n < 0 ? '−' : '') + '%' + (n && Math.abs(n)<0.005 ? Math.abs(n).toLocaleString('tr-TR',{maximumSignificantDigits:2}) : fmt.format(Math.abs(n))) : '—');
    function logo(c) {
        const box = make('span','cm-logo', c.symbol.slice(0,2));
        if (c.image) {
            const img = make('img');
            img.alt = '';
            img.loading = 'lazy';
            img.onerror = () => img.remove();
            img.src = c.image;
            box.append(img);
        }
        return box;
    }
    function select(c) {
        focus = c.symbol;
        renderDetails();
        for (const row of get('rows').children) row.classList.toggle('cm-active',row.dataset.symbol === focus);
        get('focus').scrollIntoView({block:'nearest'});
    }
    function identity(c) {
        const title = make('div','cm-id');
        const words = make('div');
        words.append(make('strong','',c.name),make('small','',c.symbol));
        title.append(logo(c),words);
        return title;
    }
    function star(c) {
        const b = make('button','cm-star');
        function sync() {
            b.textContent = stars.has(c.symbol) ? '★' : '☆';
            b.setAttribute('aria-pressed',String(stars.has(c.symbol)));
            b.setAttribute('aria-label',c.name + ' favori');
        }
        sync();
        b.onclick = () => {
            if (stars.has(c.symbol)) stars.delete(c.symbol);
            else stars.add(c.symbol);
            save();
            if (filter === 'stars') renderRows();
            else sync();
        };
        return b;
    }
    function graph(c, large) {
        const values = c.history;
        if (values.length < 2) return make('div','cm-missing',large ? 'Bu kaynakta saatlik grafik verisi bulunmuyor.' : '—');
        const box = make('div',large ? 'cm-graph' : 'cm-mini');
        const min = Math.min(...values), max = Math.max(...values);
        const points = values.map((price,i) => [1000*i/(values.length-1),max === min ? 50 : 95-90*(price-min)/(max-min)]);
        const line = 'M' + points.map(([x,y]) => x.toFixed(2)+' '+y.toFixed(2)).join(' L');
        const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
        svg.setAttribute('viewBox','0 0 1000 100');
        svg.setAttribute('preserveAspectRatio','none');
        svg.setAttribute('aria-hidden','true');
        const tone = values.at(-1) >= values[0] ? 'var(--cm-green)' : 'var(--cm-red)';
        svg.style.color = tone;
        if (large) svg.innerHTML = '<defs><linearGradient id="cm-fade" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".27"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs><path fill="url(#cm-fade)" d="'+line+' L1000 100 H0Z"/>';
        const path = document.createElementNS(svg.namespaceURI,'path');
        path.setAttribute('d',line);
        path.setAttribute('vector-effect','non-scaling-stroke');
        path.setAttribute('stroke','currentColor');
        path.setAttribute('fill','none');
        path.setAttribute('stroke-width',large?'2.3':'1.5');
        svg.append(path);
        box.append(svg);
        if (large) {
            const pointer = make('div','cm-pointer'), tip = make('span','cm-tip');
            box.append(pointer,tip);
            let cursor = values.length - 1;
            function inspect(i) {
                cursor = Math.max(0,Math.min(values.length-1,i));
                const pct = points[cursor][0]/10;
                pointer.style.left = pct+'%';
                tip.style.left = 'clamp(64px,'+pct+'%,100% - 64px)';
                tip.textContent = money(values[cursor],false,'USD');
                box.classList.add('cm-inspect');
                box.setAttribute('aria-valuenow',cursor);
                box.setAttribute('aria-valuetext',tip.textContent);
            }
            box.tabIndex = 0;
            box.setAttribute('role','slider');
            box.setAttribute('aria-label','7 günlük USD fiyat geçmişi');
            box.setAttribute('aria-valuemin',0);
            box.setAttribute('aria-valuemax',cursor);
            box.setAttribute('aria-valuenow',cursor);
            box.onpointermove = box.onpointerdown = event => {
                const r = box.getBoundingClientRect();
                inspect(Math.round((event.clientX-r.left)/r.width*(values.length-1)));
            };
            box.onkeydown = event => {
                if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
                event.preventDefault();
                inspect(({ArrowLeft:cursor-1,ArrowRight:cursor+1,Home:0,End:values.length-1})[event.key]);
            };
            box.onpointerleave = box.onblur = () => box.classList.remove('cm-inspect');
        }
        return box;
    }
    function renderDetails() {
        const coins = market.coins;
        const c = coins.find(v=>v.symbol===focus) || coins[0];
        focus = c.symbol;
        const top = make('div','cm-line'), price = make('div','cm-price');
        price.append(make('strong','',money(c.price)),change(c.day),make('small','','24 sa.'));
        top.append(identity(c),price);
        const info = make('div','cm-line cm-label');
        info.append(make('span','','Son 7 gün · USD'),make('span','','Piyasa sırası  #'+c.rank));
        const metrics = make('div','cm-stats');
        for (const [label,value] of [['Piyasa değeri',money(c.cap,true)],['Hacim · 24 sa.',money(c.volume,true)],['En düşük · 24 sa.',money(c.low)],['En yüksek · 24 sa.',money(c.high)],['Dolaşımdaki arz',finite(c.supply)?compact.format(c.supply)+' '+c.symbol:'—'],['Tüm zamanların zirvesi',money(c.ath)]]) {
            const item = make('div');
            item.append(make('small','',label),make('b','',value));
            metrics.append(item);
        }
        const periods = make('div','cm-periods');
        for (const [label,value] of [['1 saat',c.hour],['24 saat',c.day],['7 gün',c.week]]) {
            const item = make('div');
            item.append(make('small','',label),change(value));
            periods.append(item);
        }
        const timeline = make('div','cm-line cm-dates');
        if (c.history.length>1) timeline.append(make('small','','7 gün önce'), make('small','','Son veri'));
        get('focus').replaceChildren(top,info,graph(c,true),timeline,periods,metrics);
    }
    function summary() {
        const coins = market.coins.filter(c=>finite(c.day)).sort((a,b)=>b.day-a.day);
        const up = coins.filter(c=>c.day>0), down = coins.filter(c=>c.day<0);
        const box = get('summary');
        const title = make('div','cm-line');
        title.append(make('h3','','Piyasa özeti'),make('small','','İlk '+market.coins.length+' · 24 sa.'));
        const split = make('div','cm-line cm-split');
        split.append(make('span','cm-up',up.length+' yükselen'),make('span','cm-down',down.length+' düşen'));
        const scale = make('div','cm-scale');
        scale.style.setProperty('--up',100*up.length/market.coins.length+'%');
        scale.style.setProperty('--down',100*down.length/market.coins.length+'%');
        box.replaceChildren(title,split,scale);
        for (const [text,c] of [['En çok yükselen',up[0]],['En çok düşen',down.at(-1)],['En yüksek hacim',market.coins.filter(v=>finite(v.volume)).sort((a,b)=>b.volume-a.volume)[0]]]) {
            const b = make('button','cm-leader');
            b.append(make('small','',text));
            if (c) {
                b.append(logo(c),make('b','',c.symbol),text==='En yüksek hacim'?make('span','',money(c.volume,true)):change(c.day));
                b.onclick = ()=>select(c);
            } else b.disabled = true;
            box.append(b);
        }
    }
    const fields = {rank:'Sıra',name:'Varlık',price:'Fiyat',hour:'1 sa.',day:'24 sa.',week:'7 gün',cap:'Piyasa değeri',volume:'Hacim · 24 sa.'};
    function renderRows() {
        const query = get('search').value.trim().toLowerCase();
        const matches = market.coins.filter(c=> (filter==='all' || (filter==='stars' && stars.has(c.symbol)) ||
            (filter==='up' && c.day>0) || (filter==='down' && c.day<0)) && (c.name+' '+c.symbol).toLowerCase().includes(query));
        matches.sort((a,b)=>{
            const x = a[sort], y = b[sort];
            if (x==null || y==null) return Number(x==null)-Number(y==null);
            return order*(sort==='name'?x.localeCompare(y,'tr'):x-y);
        });
        const header = get('columns');
        header.replaceChildren(make('span'));
        for (const [field,label] of Object.entries(fields)) {
            const b = make('button','cm-'+field,label+(sort===field?(order===1?' ↑':' ↓'):''));
            b.onclick = () => {
                order = sort===field ? -order : ['name','rank'].includes(field)?1:-1;
                sort = field;
                renderRows();
                header.querySelector('.cm-'+field).focus({preventScroll:true});
            };
            header.append(b);
        }
        header.append(make('span','cm-chart','7 gün · USD'));
        const rows = get('rows');
        rows.replaceChildren();
        for (const c of matches) {
            const row = make('div','cm-row'+(c.symbol===focus?' cm-active':''));
            row.dataset.symbol = c.symbol;
            const open = make('button','cm-name');
            open.append(identity(c));
            open.title = c.name+' ayrıntılarını göster';
            row.onclick = e=>{ if(!e.target.closest('.cm-star')) select(c); };
            row.append(star(c),make('span','cm-rank',c.rank),open,make('b','cm-price',money(c.price)));
            for (const f of ['hour','day','week']) {
                const value = change(c[f]);
                value.classList.add('cm-'+f);
                row.append(value);
            }
            const mini = graph(c,false);
            mini.classList.add('cm-chart');
            row.append(make('span','cm-cap',money(c.cap,true)),make('span','cm-volume',money(c.volume,true)),mini);
            rows.append(row);
        }
        if (!matches.length) rows.append(make('p','cm-empty',filter==='stars'&&!stars.size?'Favorilerine eklemek için coin adının yanındaki yıldızı seç.':'Bu filtrede eşleşen varlık bulunamadı.'));
        for (const b of get('filters').children) b.setAttribute('aria-pressed',String(b.dataset.filter===filter));
    }
    function parse(c, unit, backup) {
        const q = backup ? c.quotes?.[unit] : null;
        return {
            name:c.name, symbol:c.symbol.toUpperCase(), rank:backup?c.rank:c.market_cap_rank,
            image:backup ? '' : c.image, price:backup?q?.price:c.current_price,
            cap:backup?q?.market_cap:c.market_cap, volume:backup?q?.volume_24h:c.total_volume,
            hour:backup?q?.percent_change_1h:c.price_change_percentage_1h_in_currency,
            day:backup?q?.percent_change_24h:c.price_change_percentage_24h_in_currency,
            week:backup?q?.percent_change_7d:c.price_change_percentage_7d_in_currency,
            ath:backup?q?.ath_price:c.ath, supply:c.circulating_supply, low:c.low_24h, high:c.high_24h,
            history:(c.sparkline_in_7d?.price || []).filter(finite), time:Date.parse(c.last_updated)
        };
    }
    async function download(unit,backup,signal) {
        const url = backup ? 'https://api.coinpaprika.com/v1/tickers?quotes=USD,TRY' :
            'https://api.coingecko.com/api/v3/coins/markets?vs_currency='+unit.toLowerCase()+'&order=market_cap_desc&per_page=50&page=1&sparkline=true&price_change_percentage=1h,24h,7d';
        const res = await fetch(url,{signal,referrerPolicy:'no-referrer'});
        if (!res.ok) throw Error('HTTP '+res.status);
        const coins = (await res.json()).slice(0,50).map(c=>parse(c,unit,backup)).filter(c=>finite(c.price));
        if (!coins.length) throw Error('No prices');
        return {coins,backup,at:Date.now()};
    }
    function show(data, stale = false) {
        market = data;
        const source = get('source');
        source.href = data.backup?'https://coinpaprika.com/':'https://www.coingecko.com/';
        source.textContent = data.backup?'CoinPaprika':'CoinGecko';
        const last = Math.max(...data.coins.map(c=>c.time).filter(finite));
        const stamp = new Date(finite(last)?last:data.at);
        const old = stale || Date.now()-stamp.getTime()>600000;
        get('time').textContent = (old?'Önceki veriler':data.backup?'Yedek kaynak':'Son güncelleme')+' · '+stamp.toLocaleString('tr-TR',old?{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}:{hour:'2-digit',minute:'2-digit'})+' · '+source.textContent;
        get('body').hidden = false;
        renderDetails();
        summary();
        renderRows();
    }
    async function load(force = false) {
        const unit = currency;
        const cached = cache[unit];
        if (cached) lastAttempt = cached.at;
        const token = ++attempt;
        pending?.abort();
        for (const b of get('unit').children) b.setAttribute('aria-pressed',String(unit===b.dataset.unit));
        if (cached) show(cached);
        else get('body').hidden = true;
        get('refresh').disabled = false;
        if (!force && cached && Date.now()-cached.at<60000) return;
        lastAttempt = Date.now();
        get('refresh').disabled = true;
        get('time').textContent = 'Fiyatlar yenileniyor…';
        for (const backup of [false,true]) {
            const controller = new AbortController();
            pending = controller;
            const timeout = setTimeout(()=>controller.abort(),10000);
            try {
                const data = await download(unit,backup,controller.signal);
                if (token!==attempt) return;
                cache[unit] = data;
                show(data);
                break;
            } catch {
                if (token!==attempt) return;
                if (backup) {
                    if (cached) show(cached,true);
                    else get('time').textContent = 'Fiyatlar alınamadı. Yenile ile tekrar dene.';
                }
            } finally {
                clearTimeout(timeout);
            }
        }
        get('refresh').disabled = false;
    }
    get('refresh').onclick = ()=>load(true);
    for (const b of get('unit').children) b.onclick = ()=>{
        if (currency===b.dataset.unit) return;
        currency = b.dataset.unit;
        save();
        load();
    };
    for (const b of get('filters').children) b.onclick = ()=>{
        filter = b.dataset.filter;
        if (filter==='up' || filter==='down') {sort='day';order=filter==='up'?-1:1;}
        else {sort='rank';order=1;}
        renderRows();
    };
    get('search').oninput = renderRows;
    function update() {
        if (document.hidden || !panel.classList.contains('active') || get('refresh').disabled) return;
        if (Date.now()-lastAttempt>=60000) load(true);
    }
    document.addEventListener('tool-activated',e=>{if(e.detail?.tool==='crypto')update();});
    document.addEventListener('visibilitychange',update);
    setInterval(update,5000);
    update();
})();
