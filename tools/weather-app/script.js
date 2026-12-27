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
    function render(place, data) {
        const { current: c, daily: d } = data;
        if (!Number.isFinite(c?.temperature_2m) || !d?.time?.length || !d.temperature_2m_min || !d.temperature_2m_max) {
            throw new Error('Eksik hava verisi');
        }
        const low = d.temperature_2m_min, high = d.temperature_2m_max;
        const min = Math.min(...low.filter(Number.isFinite)), max = Math.max(...high.filter(Number.isFinite));
        const [icon, label] = condition(c.weather_code, c.is_day === 0);
        const days = [];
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
            row.append(title, details);
            days.push(row);
        }
        el('name').textContent = place.name;
        el('meta').textContent = [date(d.time[0], {day:'numeric',month:'long'}), clock(c.time)].filter(Boolean).join(' · ');
        el('report').querySelector('.wx-hero').dataset.night = String(c.is_day === 0);
        el('now').replaceChildren(node('span', icon, 'wx-icon'), node('strong', number(c.temperature_2m, '°C')), node('span', label));
        el('stats').replaceChildren(stat('Hissedilen', number(c.apparent_temperature)), stat('Nem', percent(c.relative_humidity_2m)),
            stat('Rüzgâr', number(c.wind_speed_10m, ' km/sa')), stat('Bugün min / maks', number(low[0]) + ' / ' + number(high[0])),
            stat('Yağış olasılığı', percent(d.precipitation_probability_max?.[0])));
        el('days').replaceChildren(...days);
        el('report').hidden = false;
        return days.length;
    }

    let generation = 0, request, currentPlace, updated = 0, started = false;
    function status(message, error = false) {
        el('status').textContent = message;
        el('status').dataset.error = String(error);
    }
    function begin(message) {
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
    async function forecast(place) {
        const id = begin('Tahminler alınıyor…');
        const same = place === currentPlace || (place.device && currentPlace?.device &&
            place.latitude === currentPlace.latitude && place.longitude === currentPlace.longitude);
        if (!same) el('report').hidden = true;
        currentPlace = place;
        try {
            const data = await json('https://api.open-meteo.com/v1/forecast', {
                latitude: place.latitude, longitude: place.longitude, timezone:'auto', forecast_days:11,
                current:'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m',
                daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,sunrise,sunset'
            });
            if (id !== generation) return;
            const count = render(place, data);
            updated = Date.now();
            status([place.warning, count < 10 ? 'Tahminler şu an yalnızca ' + count + ' gün için mevcut.' : ''].filter(Boolean).join(' '));
        } catch {
            if (id !== generation) return;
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
    function deviceLabel(data) {
        if (data.countryCode !== 'TR') {
            return placeLabel(data.city || data.locality || data.principalSubdivision, data.countryName);
        }
        const areas = data.localityInfo?.administrative || [];
        const at = level => turkishName(areas.find(area => Number(area.adminLevel) === level)?.name);
        const province = at(4) || turkishName(data.principalSubdivision);
        const district = at(6) || turkishName(data.locality);
        return placeLabel(province, district || turkishName(data.city));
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
            if (response.ok) place.name = deviceLabel(await response.json()) || place.name;
        } catch {
            // Keep the generic device label when the name service is unavailable.
        } finally {
            clearTimeout(timer);
            if (currentPlace === place && !el('report').hidden) el('name').textContent = place.name;
        }
    }
    function locate() {
        const id = begin('Cihaz konumu bekleniyor…');
        if (!navigator.geolocation) return status('Cihaz konumu desteklenmiyor. Şehir veya ilçe ara.', true);
        navigator.geolocation.getCurrentPosition(({coords}) => {
            if (id !== generation) return;
            const radius = Math.round(coords.accuracy);
            const latitude = +coords.latitude.toFixed(4), longitude = +coords.longitude.toFixed(4);
            el('query').value = '';
            const place = { name:'Konumum', device:true, latitude, longitude,
                warning: radius > 1000 ? 'Konum yaklaşık. Hassas konumu açıp yeniden dene veya ilçeni ara.' : '' };
            forecast(place);
            resolveName(place);
        }, err => {
            if (id === generation) status((err.code === 1 ? 'Konum izni verilmedi.' : 'Cihaz konumu alınamadı.') +
                (el('report').hidden ? ' Şehir veya ilçe adıyla arayabilirsin.' : ' Önceki konum gösteriliyor.'), true);
        }, { enableHighAccuracy:true, maximumAge:0, timeout:15000 });
    }
    async function search(event) {
        event.preventDefault();
        const name = el('query').value.trim();
        const id = begin('Yerler aranıyor…');
        if (name.length < 2) return status('En az iki harf yaz.', true);
        try {
            const data = await json('https://geocoding-api.open-meteo.com/v1/search', { name, language:'tr', count:20 });
            if (id !== generation) return;
            const results = (data.results || []).filter(p => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
            results.sort((a,b) => Number(b.country_code === 'TR') - Number(a.country_code === 'TR'));
            if (!results.length) return status('Konum bulunamadı. İlçe veya il adıyla tekrar dene.', true);
            status('Tahminini görmek istediğin yeri seç.');
            for (const p of results) {
                const label = p.country_code === 'TR'
                    ? placeLabel(turkishName(p.admin1), turkishName(p.admin2), turkishName(p.name))
                    : placeLabel(p.name, p.admin1, p.country);
                const button = node('button', label);
                button.onclick = () => {
                    el('query').value = p.name;
                    forecast({ name:label, latitude:p.latitude, longitude:p.longitude });
                };
                el('places').append(button);
            }
        } catch {
            if (id === generation) status('Yer araması yapılamadı. Biraz sonra tekrar dene.', true);
        }
    }
    el('search').addEventListener('submit', search);
    el('query').addEventListener('input', () => begin(''));
    el('location').onclick = locate;
    el('refresh').onclick = () => currentPlace?.device ? locate() : forecast(currentPlace);
    function refreshIfStale() {
        if (currentPlace && Date.now() - updated > 900000 && !el('report').hidden &&
            !el('places').childElementCount && !document.hidden && panel.classList.contains('active') &&
            document.activeElement !== el('query') && !el('status').textContent.endsWith('…')) {
            forecast(currentPlace);
        }
    }
    function activate() {
        if (!started) {
            started = true;
            locate();
        } else refreshIfStale();
    }
    document.addEventListener('visibilitychange', refreshIfStale);
    setInterval(refreshIfStale, 60000);
    document.addEventListener('tool-activated', e => { if (e.detail?.tool === 'weather-app') activate(); });
    if (panel.classList.contains('active')) activate();
})();