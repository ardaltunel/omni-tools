(() => {
    'use strict';
    const panel = document.getElementById('weather-app');
    if (!panel) return;
    const el = id => document.getElementById('wx-' + id);
    const node = (tag, text, cls) => {
        const n = document.createElement(tag);
        if (text != null) n.textContent = text;
        if (cls) n.className = cls;
        return n;
    };
    const number = (n, unit = '°') => Number.isFinite(n) ? Math.round(n) + unit : '—';
    const percent = n => Number.isFinite(n) ? '%' + Math.round(n) : '—';
    const clock = iso => iso?.slice(11, 16) || '—';
    const date = (day, options) => new Date(day + 'T12:00:00Z').toLocaleDateString('tr-TR', { ...options, timeZone: 'UTC' });
    function condition(code, night = false) {
        if (code === 0) return [night ? '🌙' : '☀️', 'Açık'];
        if (code === 1 || code === 2) return [night ? '☁️' : '⛅', code === 1 ? 'Az bulutlu' : 'Parçalı bulutlu'];
        if (code === 3) return ['☁️', 'Kapalı'];
        if ([45,48].includes(code)) return ['🌫️', 'Sisli'];
        if ([56,57,66,67].includes(code)) return ['🌧️', 'Donan yağış'];
        if ([51,53,55].includes(code)) return ['🌦️', 'Çisenti'];
        if ([61,63,65].includes(code)) return ['🌧️', code === 65 ? 'Kuvvetli yağmur' : 'Yağmurlu'];
        if ([71,73,75,77,85,86].includes(code)) return ['❄️', 'Kar yağışlı'];
        if ([80,81,82].includes(code)) return ['🌦️', 'Sağanak yağış'];
        if ([95,96,99].includes(code)) return ['⛈️', 'Gök gürültülü sağanak'];
        return ['—', 'Durum verisi yok'];
    }
    function stat(label, value) {
        const box = node('div', label, 'wx-stat');
        box.append(node('b', value));
        return box;
    }
    function hourlyStrip(data, day) {
        const section = node('div', null, 'wx-hourly');
        const head = node('div', null, 'wx-hour-head');
        const title = node('h4', day ? 'Saatlik tahmin' : 'Önümüzdeki 24 saat');
        const list = node('div', null, 'wx-hours');
        list.tabIndex = 0;
        list.setAttribute('role', 'group');
        list.setAttribute('aria-label', day ? date(day, { day:'numeric', month:'long' }) + ' saatlik tahmin' : title.textContent);
        head.append(title);
        if (!day || day === data.daily.time[0]) {
            const switcher = node('button', day ? '24 saat' : 'Bugün', 'wx-switch');
            switcher.type = 'button';
            switcher.onclick = () => {
                const mode = day ? '' : data.daily.time[0];
                el('hourly').dataset.day = mode;
                el('hourly').replaceChildren(hourlyStrip(data, mode));
                el('hourly').querySelector('.wx-switch')?.focus({ preventScroll:true });
            };
            head.append(switcher);
            if (day) title.textContent = 'Bugün';
        }
        section.append(head, list);
        const { hourly: h, current: c } = data;
        const now = c.time?.slice(0, 13);
        const times = h?.time || [];
        const first = day ? times.findIndex(t => t.startsWith(day + 'T')) : times.findIndex(t => t.slice(0, 13) >= now);
        if (first < 0) {
            section.replaceChildren(head, node('p', 'Saatlik tahmin şu an mevcut değil.', 'wx-note'));
            return section;
        }
        for (let i = first; i < times.length; i++) {
            const time = times[i];
            if (day ? !time.startsWith(day + 'T') : i >= first + 24) break;
            const live = !day && i === first && time.slice(0, 13) === now;
            const [icon, description] = condition(live ? c.weather_code : h.weather_code?.[i],
                (live ? c.is_day : h.is_day?.[i]) === 0);
            const temperature = number(live ? c.temperature_2m : h.temperature_2m?.[i]);
            const rain = percent(h.precipitation_probability?.[i]);
            const tile = node('div', null, 'wx-hour');
            const label = live ? 'Şimdi' : clock(time);
            const symbol = node('span', icon, 'wx-icon');
            symbol.setAttribute('role', 'img');
            symbol.setAttribute('aria-label', description);
            const chance = node('span', rain, 'wx-rain');
            chance.setAttribute('aria-label', 'Yağış olasılığı ' + rain);
            if (!day && !live && label === '00:00') tile.dataset.midnight = 'true';
            tile.title = description + ' · Yağış olasılığı ' + rain;
            tile.append(node('span', label), symbol, node('b', temperature), chance);
            list.append(tile);
        }
        for (const direction of [-1, 1]) {
            const arrow = node('button', null, 'wx-arrow');
            arrow.dataset.direction = direction < 0 ? 'prev' : 'next';
            arrow.type = 'button';
            arrow.setAttribute('aria-label', direction < 0 ? 'Önceki saatler' : 'Sonraki saatler');
            arrow.onclick = () => list.scrollBy({ left: direction * list.clientWidth * .8, behavior:'smooth' });
            head.append(arrow);
        }
        return section;
    }

    function render(place, data) {
        const { current: c, daily: d } = data;
        if (!Number.isFinite(c?.temperature_2m) || !d?.time?.length || !d.temperature_2m_min || !d.temperature_2m_max) {
            throw new Error('Eksik hava verisi');
        }
        const low = d.temperature_2m_min, high = d.temperature_2m_max;
        const min = Math.min(...low.filter(Number.isFinite)), max = Math.max(...high.filter(Number.isFinite));
        const [icon, label] = condition(c.weather_code, c.is_day === 0);
        const days = [];
        const keep = !el('report').hidden;
        const opened = keep ? [...el('days').children].filter(row => row.open).map(row => row.dataset.day) : [];
        const offset = keep && el('hourly').dataset.date === d.time[0] ? el('hourly').querySelector('.wx-hours')?.scrollLeft : 0;
        el('hourly').dataset.date = d.time[0];
        for (let i = 1; i < Math.min(11, d.time.length); i++) {
            const [symbol, description] = condition(d.weather_code?.[i]);
            const row = node('details'), title = node('summary');
            const dayLabel = i === 1 ? 'Yarın' : date(d.time[i], { weekday: 'long' });
            const name = node('b', dayLabel);
            name.append(node('small', date(d.time[i], { day: 'numeric', month: 'short' })));
            const rain = percent(d.precipitation_probability_max?.[i]);
            const range = node('div', null, 'wx-range');
            range.append(node('span', number(low[i])));
            if (Number.isFinite(low[i]) && Number.isFinite(high[i])) {
                const bar = node('i');
                bar.style.setProperty('--start', (low[i] - min) * 100 / (max - min || 1) + '%');
                bar.style.setProperty('--end', (max - high[i]) * 100 / (max - min || 1) + '%');
                range.append(bar);
            }
            range.append(node('b', number(high[i])));
            title.append(name, node('span', symbol, 'wx-icon'), node('span', description, 'wx-condition'), node('span', rain, 'wx-rain'), range);
            title.setAttribute('aria-label', [dayLabel, date(d.time[i], { day:'numeric', month:'long' }), description, 'Yağış olasılığı ' + rain, 'En düşük ' + number(low[i]), 'En yüksek ' + number(high[i])].join(', '));
            const details = node('div', null, 'wx-detail');
            details.append(stat('Hava', description), stat('Yağış olasılığı', rain), stat('En yüksek rüzgâr', number(d.wind_speed_10m_max?.[i], ' km/sa')),
                stat('Gün doğumu', clock(d.sunrise?.[i])), stat('Gün batımı', clock(d.sunset?.[i])));
            row.dataset.day = d.time[i];
            row.append(title, details);
            const expand = () => {
                if (row.open && !row.querySelector('.wx-hourly')) row.append(hourlyStrip(data, d.time[i]));
            };
            row.addEventListener('toggle', expand);
            if (opened.includes(d.time[i])) {
                row.open = true;
                expand();
            }
            days.push(row);
        }
        el('name').textContent = place.name;
        el('meta').textContent = [date(d.time[0], {day:'numeric',month:'long'}), clock(c.time), place.coarse ? 'Yaklaşık konum' : place.device ? 'Cihaz konumu' : 'Seçilen yer'].filter(Boolean).join(' · ');
        el('report').querySelector('.wx-hero').dataset.night = String(c.is_day === 0);
        el('now').replaceChildren(node('span', icon, 'wx-icon'), node('strong', number(c.temperature_2m, '°C')), node('span', label));
        el('stats').replaceChildren(stat('Hissedilen', number(c.apparent_temperature)), stat('Nem', percent(c.relative_humidity_2m)),
            stat('Rüzgâr', number(c.wind_speed_10m, ' km/sa')), stat('Bugün min / maks', number(low[0]) + ' / ' + number(high[0])),
            stat('Yağış olasılığı', percent(d.precipitation_probability_max?.[0])));
        const selected = keep && el('hourly').dataset.day === d.time[0] ? d.time[0] : '';
        el('hourly').dataset.day = selected;
        el('hourly').replaceChildren(hourlyStrip(data, selected));
        const strip = el('hourly').querySelector('.wx-hours');
        if (strip && offset) strip.scrollLeft = offset;
        el('days').replaceChildren(...days);
        el('report').hidden = false;
        return days.length;
    }

    let generation = 0, request, currentPlace, updated = 0, started = false;
    let stopLocation = null;
    const preferenceKey = 'omni.weather.selectedPlace';
    function preferredPlace() {
        try {
            const saved = JSON.parse(localStorage.getItem(preferenceKey));
            if (saved && typeof saved.name === 'string' && saved.name.trim() &&
                Number.isFinite(saved.latitude) && Math.abs(saved.latitude) <= 90 &&
                Number.isFinite(saved.longitude) && Math.abs(saved.longitude) <= 180) {
                return { name:saved.name, latitude:saved.latitude, longitude:saved.longitude };
            }
        } catch { /* Storage can be disabled in private windows. */ }
        return null;
    }
    function remember(place) {
        try {
            if (place) localStorage.setItem(preferenceKey, JSON.stringify(place));
            else localStorage.removeItem(preferenceKey);
        } catch { /* Weather still works without storage. */ }
    }
    function status(message, error = false) {
        el('status').textContent = message;
        el('status').dataset.error = String(error);
    }
    function begin(message) {
        closeOptions();
        stopLocation?.();
        request?.abort();
        el('places').replaceChildren();
        status(message);
        return ++generation;
    }
    async function json(endpoint, params) {
        const controller = new AbortController();
        request = controller;
        const timer = setTimeout(() => controller.abort(), 15000);
        try {
            const response = await fetch(endpoint + '?' + new URLSearchParams(params), { signal: controller.signal, referrerPolicy: 'no-referrer' });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return await response.json();
        } finally {
            clearTimeout(timer);
        }
    }
    async function forecast(place, locationId) {
        // An initial network fix must not cancel the watch for a more accurate fix.
        const id = locationId ?? begin('Tahminler alınıyor…');
        if (locationId !== undefined) {
            request?.abort();
            status('Tahminler alınıyor…');
        }
        const same = place === currentPlace || (place.device && currentPlace?.device &&
            place.latitude === currentPlace.latitude && place.longitude === currentPlace.longitude);
        if (!same) el('report').hidden = true;
        currentPlace = place;
        try {
            const data = await json('https://api.open-meteo.com/v1/forecast', {
                latitude: place.latitude, longitude: place.longitude, timezone:'auto', forecast_days:11,
                hourly:'temperature_2m,weather_code,precipitation_probability,is_day',
                current:'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m',
                daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset'
            });
            if (id !== generation || currentPlace !== place) return;
            const count = render(place, data);
            updated = Date.now();
            status([place.warning, count < 10 ? 'Tahminler şu an yalnızca ' + count + ' gün için mevcut.' : ''].filter(Boolean).join(' '));
        } catch {
            if (id !== generation || currentPlace !== place) return;
            updated = Date.now();
            status(el('report').hidden ? 'Tahmin alınamadı. Bağlantını kontrol edip tekrar dene.' : 'Yenilenemedi. Önceki tahmin gösteriliyor.', true);
            const retry = node('button','Tekrar dene');
            retry.onclick = () => forecast(place);
            el('places').append(retry);
        }
    }
    function placeLabel(...parts) {
        const unique = new Map();
        for (const part of parts) {
            const name = part?.trim();
            if (!name) continue;
            const key = name.toLocaleLowerCase('tr-TR').replaceAll('ı', 'i');
            if (!unique.has(key)) unique.set(key, name);
        }
        return [...unique.values()].join(' · ');
    }
    function turkishName(value) {
        return value?.replace(/\s+(?:İli|ili|İlçesi|ilçesi|Province|District)$/u, '').trim();
    }
    function deviceLabel(data, coarse) {
        if (data.countryCode !== 'TR') {
            return placeLabel(data.city || (!coarse && data.locality) || data.principalSubdivision, data.countryName);
        }
        const areas = data.localityInfo?.administrative || [];
        const at = level => turkishName(areas.find(area => Number(area.adminLevel) === level)?.name);
        const province = at(4) || turkishName(data.principalSubdivision);
        // A neighbourhood or city centre is not necessarily the district.
        if (coarse) return province;
        return placeLabel(province, at(6)) || turkishName(data.city);
    }
    // Only fresh, permission-granted device fixes are sent for reverse lookup.
    // Forecast requests run independently so slow place resolution never blocks the weather.
    async function resolveName(place) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6500);
        try {
            const params = new URLSearchParams({
                latitude: place.latitude, longitude: place.longitude, localityLanguage: 'tr'
            });
            const response = await fetch('https://api.bigdatacloud.net/data/reverse-geocode-client?' + params,
                { signal: controller.signal, referrerPolicy: 'no-referrer' });
            if (response.ok) place.name = deviceLabel(await response.json(), place.coarse) || place.name;
        } catch {
            // Keep the generic device label when the name service is unavailable.
        } finally {
            clearTimeout(timer);
            if (currentPlace === place && !el('report').hidden) el('name').textContent = place.name;
        }
    }
    function locate() {
        const id = begin('Konum alınıyor…');
        const geo = navigator.geolocation;
        const unavailable = message => {
            if (id !== generation) return;
            status(message + ' İlçeni arayıp seçebilirsin.' +
                (el('report').hidden ? '' : ' Önceki seçimin gösteriliyor.'), true);
        };
        if (!geo) return unavailable('Cihaz konumu desteklenmiyor.');

        // A browser can deliver a network estimate before a precise fix.
        let watchId, timer, deadline, finished = false, best;
        const stop = () => {
            finished = true;
            clearTimeout(timer);
            clearTimeout(deadline);
            if (watchId != null) geo.clearWatch(watchId);
            stopLocation = null;
        };
        stopLocation = stop;
        function finish(error) {
            if (finished || id !== generation) return;
            stop();
            if (error?.code === 1 && !best) return unavailable('Konum izni verilmedi.');
            if (!best) return unavailable('Cihaz konumu alınamadı.');
            if (!shown || best.accuracy <= 100 || best.accuracy < shown.accuracy / 2) showFix(best);
        }
        let shown;
        function showFix(fix) {
            shown = fix;
            const coarse = fix.accuracy > 500;
            const place = {
                name:coarse ? 'Yaklaşık konum' : 'Konumum', device:true, coarse,
                latitude:+fix.latitude.toFixed(4), longitude:+fix.longitude.toFixed(4),
                warning:coarse ? 'Tahmin yaklaşık konumuna ait. İlçene özel tahmin için aramadan ilçeni seç.' :
                    fix.accuracy > 100 ? 'Konum yaklaşık. İlçe yanlışsa aramadan seçebilirsin.' : ''
            };
            el('query').value = '';
            el('clear').hidden = true;
            el('places').replaceChildren();
            if (!coarse) remember(null);
            forecast(place, id);
            resolveName(place);
        }
        function sample({ coords, timestamp }) {
            if (finished || id !== generation || timestamp < Date.now() - 30000) return;
            const { latitude, longitude, accuracy } = coords;
            if (![latitude, longitude, accuracy].every(Number.isFinite) ||
                Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || accuracy < 0) return;
            if (!best || accuracy < best.accuracy) best = { latitude, longitude, accuracy };
            if (best.accuracy <= 100 || !geo.watchPosition) return finish();
            if (!shown || (shown.accuracy > 500 && best.accuracy <= 500)) showFix(best);
            if (!timer) timer = setTimeout(finish, 6500);
        }
        deadline = setTimeout(finish, 16000);
        const options = { enableHighAccuracy:true, maximumAge:0, timeout:15000 };
        try {
            if (geo.watchPosition) {
                watchId = geo.watchPosition(sample, finish, options);
                if (finished && watchId != null) geo.clearWatch(watchId);
            } else {
                geo.getCurrentPosition(sample, finish, options);
            }
        } catch { finish(); }
    }
    const query = el('query'), options = el('options');
    let debounce, active = -1, lookup, revision = 0;
    function closeOptions() {
        clearTimeout(debounce);
        debounce = null;
        lookup?.abort();
        lookup = null;
        revision++;
        active = -1;
        options.hidden = true;
        options.replaceChildren();
        query.setAttribute('aria-expanded', 'false');
        query.removeAttribute('aria-activedescendant');
    }
    function focusOption(index) {
        const items = options.children;
        if (!items.length) return;
        active = (index + items.length) % items.length;
        for (let i = 0; i < items.length; i++) items[i].setAttribute('aria-selected', String(i === active));
        query.setAttribute('aria-activedescendant', items[active].id);
        items[active].scrollIntoView({block:'nearest'});
    }
    const normalize = value => value.toLocaleLowerCase('tr-TR').replaceAll('ı','i').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    // GeoNames can list a district centre as PPL, and a province under its capital.
    const provinceCentres = { kocaeli:'İzmit', sakarya:'Adapazarı', hatay:'Antakya' };
    function rankedPlaces(records, term) {
        const results = [];
        for (const p of records) {
            if (p.country_code !== 'TR' || !p.name || !p.admin1 ||
                !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude)) continue;
            const code = p.feature_code;
            const province = turkishName(p.admin1);
            const district = turkishName(p.admin2);
            const name = turkishName(p.name);
            const key = normalize(name);
            const capital = ['PPLA', 'PPLC'].includes(code);
            const city = capital || code === 'ADM1' || (code === 'PPL' && key === normalize(province));
            const county = ['ADM2', 'PPLA2'].includes(code) ||
                ((code === 'PPL' || capital) && district && key === normalize(district));
            function add(title, parent) {
                const normalized = normalize(title);
                if (!normalized.startsWith(term)) return;
                results.push({ p, title, parent, exact:normalized === term });
            }
            if (city) add(province, '');
            if (county) add(name, province);
        }
        return results.sort((a,b) => Number(b.exact) - Number(a.exact) ||
            Number(Boolean(a.parent)) - Number(Boolean(b.parent)));
    }

    async function search() {
        closeOptions();
        const name = query.value.trim(), token = revision;
        if (name.length < 2) {
            query.focus();
            return status('En az iki harf yaz.');
        }
        const controller = new AbortController();
        lookup = controller;
        const timer = setTimeout(() => controller.abort(), 10000);
        status('Konumlar aranıyor…');
        try {
            const term = normalize(name.split(',')[0].trim());
            const centre = Object.hasOwn(provinceCentres, term) ? provinceCentres[term] : null;
            const params = new URLSearchParams({name:centre || name, language:'tr', countryCode:'TR', count:100});
            const res = await fetch('https://geocoding-api.open-meteo.com/v1/search?' + params,
                {signal:controller.signal, referrerPolicy:'no-referrer'});
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const data = await res.json();
            if (token !== revision) return;
            const seen = new Set();
            for (const { p, title, parent } of rankedPlaces(data.results || [], term)) {
                const label = placeLabel(parent, title);
                const key = normalize(label);
                if (seen.has(key)) continue;
                seen.add(key);
                const item = node('div', null, 'wx-option');
                item.id = 'wx-result-' + seen.size;
                item.setAttribute('role','option');
                item.setAttribute('aria-selected','false');
                item.append(node('b', title));
                if (parent) item.append(node('span', parent));
                item.onmousedown = e => e.preventDefault();
                item.onclick = () => {
                    if (token !== revision) return;
                    query.value = title;
                    query.blur();
                    const place = { name:label, latitude:p.latitude, longitude:p.longitude };
                    remember(place);
                    forecast(place);
                };
                options.append(item);
                if (seen.size === 20) break;
            }
            if (!seen.size) return status('Eşleşen il veya ilçe bulunamadı.');
            options.hidden = false;
            query.setAttribute('aria-expanded','true');
            status('');
        } catch {
            if (token === revision) status('Konumlar alınamadı. Ara ile yeniden dene.', true);
        } finally {
            clearTimeout(timer);
            if (token === revision) lookup = null;
        }
    }
    query.addEventListener('click', () => {
        if (options.hidden && !lookup && !debounce && query.value.trim().length >= 2) edit();
    });
    function edit() {
        begin('');
        el('clear').hidden = !query.value;
        if (query.value.trim().length >= 2) debounce = setTimeout(search, 320);
    }
    el('search').addEventListener('submit', event => {
        event.preventDefault();
        if (active >= 0) options.children[active].click();
        else if (options.childElementCount === 1) options.firstElementChild.click();
        else if (!options.hidden) {
            query.focus();
            focusOption(0);
        } else {
            query.focus();
            search();
        }
    });
    query.addEventListener('input', edit);
    query.addEventListener('keydown', event => {
        if (event.isComposing) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            closeOptions();
            status('');
        } else if (!options.hidden && ['ArrowDown','ArrowUp'].includes(event.key)) {
            event.preventDefault();
            focusOption(event.key === 'ArrowDown' ? active + 1 : active < 0 ? -1 : active - 1);
        }
    });
    el('clear').onclick = () => {
        query.value = '';
        edit();
        query.focus();
    };
    function dismiss(event) {
        if (!el('search').contains(event.target) && (lookup || !options.hidden || debounce)) {
            closeOptions();
            status('');
        }
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    el('location').onclick = locate;
    el('refresh').onclick = () => currentPlace?.device ? locate() : forecast(currentPlace);
    function refreshIfStale() {
        if (currentPlace && Date.now() - updated > 900000 && !el('report').hidden &&
            options.hidden && !lookup && !el('places').childElementCount && !document.hidden && panel.classList.contains('active') &&
            document.activeElement !== el('query') && !el('status').textContent.endsWith('…')) {
            forecast(currentPlace);
        }
    }
    function activate() {
        if (!started) {
            started = true;
            const place = preferredPlace();
            if (place) forecast(place);
            else locate();
        } else if (currentPlace?.device && Date.now() - updated > 900000 && !el('places').childElementCount && !stopLocation) locate();
        else refreshIfStale();
    }
    document.addEventListener('visibilitychange', refreshIfStale);
    setInterval(refreshIfStale, 60000);
    document.addEventListener('tool-activated', e => { if (e.detail?.tool === 'weather-app') activate(); });
    if (panel.classList.contains('active')) activate();
})();