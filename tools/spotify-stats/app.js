(() => {
    "use strict";

    const root = document.querySelector("[data-ss-root]");
    const core = window.OmniSpotifyStats;
    const client = window.OmniSpotifyStatsClient;
    const listenBrainz = window.OmniListenBrainz;
    const archive = window.OmniListenArchive;
    if (!root || !core || !client || !listenBrainz || !archive) return;

    const $ = (name) => root.querySelector("#ss-" + name);
    const fmt = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
    const date = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium" });
    const dateTime = new Intl.DateTimeFormat("tr-TR", { dateStyle: "short", timeStyle: "short" });
    const shortDay = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" });
    const shortMonth = new Intl.DateTimeFormat("tr-TR", { month: "short" });
    const stateKey = "omni-spotify-stats";
    const number = (value) => fmt.format(value);
    const dayLabel = (key) => date.format(core.parseDate(key));
    const minutes = (milliseconds) => number(milliseconds / 60000) + " dk";
    const stamp = (at) => dateTime.format(new Date(at * 1000));

    let api, endpoint, probe, session, run, retry, archiveRetry, cooldownTimer;
    let scan, compared, chartPage = 0, listLimit = 12, storyIndex = 0;
    const reportCache = new Map();
    const durations = new Map();
    const preferences = loadPreferences();
    const publicApi = listenBrainz.createApi();
    const isListenBrainz = () => $("provider").value === "listenbrainz";
    const musicServices = "https://listenbrainz.org/settings/music-services/details/";

    function loadPreferences() {
        try { return JSON.parse(localStorage.getItem(stateKey)) || {}; }
        catch { return {}; }
    }

    function savePreferences() {
        try { localStorage.setItem(stateKey, JSON.stringify(preferences)); }
        catch { /* Storage is optional. */ }
    }

    function make(tag, className, value) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (value !== undefined) node.textContent = value;
        return node;
    }

    function link(url, title) {
        const element = make("a", "", title);
        element.href = url;
        element.target = "_blank";
        element.rel = "noopener noreferrer";
        return element;
    }

    const messages = {
        CONFIG_REQUIRED: "Sunucu hazır değil. PHP ayarlarında Last.fm API anahtarını, erişim bilgilerini ve yazma izinlerini kontrol et.",
        ENDPOINT_INVALID: "Geçerli bir Spotify Stats PHP adresi gir. Canlı sunucuda HTTPS kullan.",
        CONNECTION: "Sunucuya ulaşılamadı. API adresini, bağlantını ve sunucudaki izin verilen site adreslerini kontrol et.",
        ACCESS_DENIED: "Erişim kodu veya Last.fm kullanıcı adı bu kurulum için yetkili değil.",
        INVALID_USER: "Last.fm kullanıcı adını kontrol et.",
        USER_NOT_FOUND: "Bu kullanıcı adıyla bir Last.fm profili bulunamadı.",
        PROFILE_PRIVATE: "Last.fm bu profile veya dinleme geçmişine erişim vermedi. Profil ayarlarını Last.fm’de kontrol et.",
        INVALID_KEY: "Last.fm bu sunucunun API anahtarını kabul etmedi. Anahtarı hosting ayarlarından kontrol et.",
        RATE_LIMIT: "Veri kaynağının istek sınırına ulaşıldı. Bekleme süresi bitince devam edebilirsin.",
        DAILY_LIMIT: "Bu kurulumun günlük istek sınırına ulaşıldı. Kalan veriler sıra yeniden açıldığında alınabilir.",
        BUSY: "Sunucu başka bir Last.fm isteğini tamamlıyor. Biraz sonra devam edebilirsin.",
        HISTORY_CHANGED: "Last.fm kayıtları sayfalama sırasında değişti. Aralığı yeniden yükle.",
        RANGE_TOO_BIG: "Bu aralık Last.fm’de çok fazla sayfa içeriyor. Daha kısa bir tarih aralığı seç.",
        UPSTREAM_RESPONSE: "Last.fm’den beklenen veri alınamadı. Biraz sonra tekrar dene.",
        UPSTREAM_UNAVAILABLE: "Last.fm geçici olarak yanıt veremiyor. Biraz sonra tekrar dene.",
        REQUEST_TIMEOUT: "Sunucu zamanında yanıt vermedi. Yeniden deneyebilirsin.",
        SERVER_ERROR: "Sunucu isteği tamamlayamadı. Hosting ayarlarını kontrol et veya tekrar dene.",
        LB_ARCHIVE_REQUIRED: "Bu dönem için ListenBrainz arşivi gerekiyor. Aşağıdaki alana ListenBrainz kullanıcı belirtecini gir veya daha kısa bir dönem seç.",
        LB_TOKEN_INVALID: "Belirteç geçersiz veya başka bir ListenBrainz hesabına ait. Aynı hesabın belirtecini yeniden gir.",
        LB_EXPORT_PENDING: "ListenBrainz bu hesap için başka bir arşiv hazırlıyor. Hazır olunca tekrar dene.",
        LB_EXPORT_UNAVAILABLE: "ListenBrainz arşivi şu anda kullanılamıyor. Biraz sonra tekrar dene.",
        LB_ARCHIVE_INVALID: "ListenBrainz arşivi okunamadı. Daha kısa bir dönem seç veya tekrar dene.",
        LB_ARCHIVE_TOO_LARGE: "Bu arşiv tarayıcıda işlemek için fazla büyük. Daha kısa bir tarih aralığı seç.",
    };
    const listenBrainzMessages = {
        CONNECTION: "ListenBrainz bağlantısına ulaşılamadı. Biraz sonra tekrar dene.",
        INVALID_USER: "MusicBrainz kullanıcı adını kontrol et.",
        USER_NOT_FOUND: "Bu kullanıcı adıyla bir ListenBrainz profili bulunamadı. ListenBrainz’e en az bir kez giriş yaptığından emin ol.",
        UPSTREAM_RESPONSE: "ListenBrainz’den beklenen veri alınamadı. Biraz sonra tekrar dene.",
        UPSTREAM_UNAVAILABLE: "ListenBrainz geçici olarak yanıt veremiyor. Biraz sonra tekrar dene.",
        BUSY: "ListenBrainz’e yapılan başka bir istek tamamlanıyor. Biraz sonra devam edebilirsin.",
    };
    const messageFor = (error) => (isListenBrainz() && listenBrainzMessages[error.code]) || messages[error.code]
        || (error instanceof RangeError ? error.message : "İstek tamamlanamadı. Tekrar dene.");

    function setProgress(message, skeleton = false) {
        $("progress").hidden = !message;
        $("progress").textContent = message;
        $("skeleton").hidden = !skeleton;
    }

    function clearError() {
        clearTimeout(cooldownTimer);
        retry = archiveRetry = null;
        $("error").hidden = true;
        $("retry").disabled = false;
        $("archive").hidden = true;
        $("token").value = "";
    }

    function fail(error, again, prefix = "") {
        clearError();
        retry = again;
        $("error-text").textContent = prefix + messageFor(error);
        $("error").hidden = false;
        if (session && ["LB_ARCHIVE_REQUIRED", "LB_TOKEN_INVALID"].includes(error.code)) {
            archiveRetry = again;
            if (error.code === "LB_TOKEN_INVALID") {
                delete session.account.token;
                delete session.account.verifiedToken;
            }
            $("archive").hidden = false;
            $("retry").hidden = true;
            return;
        }
        $("retry").hidden = !again;
        $("retry").textContent = "Yeniden dene";
        if (again && error.retryAfter > 0) {
            const until = Date.now() + Math.min(86400000, error.retryAfter * 1000);
            $("retry").disabled = true;
            $("retry").textContent = dateTime.format(until) + " sonrası tekrar dene";
            cooldownTimer = setTimeout(() => {
                $("retry").disabled = false;
                $("retry").textContent = "Yeniden dene";
            }, until - Date.now());
        }
    }

    function disconnect() {
        run?.abort();
        run = null;
        session = scan = compared = null;
        $("entry").hidden = $("intro").hidden = false;
        $("account").hidden = true;
        $("compare").open = false;
        $("compare").hidden = true;
        $("account-name").removeAttribute("href");
        $("account-name").textContent = "";
        reportCache.clear();
        durations.clear();
        for (const name of ["report-context", "metrics", "coverage", "chart", "chart-table", "ranking-list", "recent", "comparison", "story-content"]) {
            $(name).replaceChildren();
        }
        $("code").value = "";
        $("apply").disabled = false;
        $("filters").hidden = $("dashboard").hidden = true;
        if ($("story").open) $("story").close();
        setProgress("");
        clearError();
    }

    async function configure(value, save = false) {
        probe?.abort();
        const attempt = new AbortController();
        probe = attempt;
        api = null;
        $("load").disabled = true;
        $("code-field").hidden = true;
        $("code").required = false;
        if (save) disconnect();
        if (!value) {
            $("settings").open = true;
            $("setup").textContent = "Sunucu kurulumu gerekiyor. Hostingine Spotify Stats API’yi kurup adresini bu alana gir.";
            return;
        }
        $("setup").textContent = "Sunucu bağlantısı sınanıyor…";
        try {
            const candidate = client.createApi(value);
            const status = await candidate("status", {}, attempt.signal);
            if (attempt.signal.aborted) return;
            if (!status.configured) throw new client.ApiError("CONFIG_REQUIRED");
            endpoint = client.endpointUrl(value);
            api = candidate;
            if (save) {
                preferences.endpoint = endpoint;
                savePreferences();
            }
            $("endpoint").value = endpoint;
            $("code-field").hidden = !status.private;
            $("code").required = Boolean(status.private);
            $("load").disabled = false;
            $("settings").open = false;
            $("setup").textContent = "Bağlı sunucu · " + new URL(endpoint).host;
        } catch (error) {
            if (attempt.signal.aborted) return;
            $("settings").open = true;
            $("setup").textContent = messageFor(error);
        }
    }

    function selectProvider() {
        probe?.abort();
        disconnect();
        const free = isListenBrainz();
        $("settings").hidden = $("setup").hidden = $("lastfm-guide").hidden = free;
        $("listenbrainz-guide").hidden = !free;
        $("user-label").textContent = free ? "ListenBrainz kullanıcı adı" : "Last.fm kullanıcı adı";
        $("user").placeholder = free ? "MusicBrainz kullanıcı adın" : "Last.fm kullanıcı adın";
        $("user").maxLength = free ? 100 : 32;
        $("source-note").textContent = free ? "MusicBrainz’deki kullanıcı adını gir. Rapor, ListenBrainz’e bağlı kaynaklardaki kayıtları içerir."
            : "Rapor, Last.fm’e bağlı kaynaklardaki kayıtları içerir.";
        $("attribution").href = free ? "https://listenbrainz.org/" : "https://www.last.fm/";
        $("attribution").textContent = free ? "ListenBrainz · MetaBrainz" : "Powered by AudioScrobbler · Last.fm";
        $("terms").href = free ? "https://listenbrainz.readthedocs.io/en/latest/users/api/" : "https://www.last.fm/tr/api/tos";
        $("terms").textContent = free ? "API belgeleri" : "API koşulları";
        if (free) {
            $("code-field").hidden = true;
            $("code").required = false;
            $("load").disabled = false;
            api = publicApi;
        } else {
            const value = preferences.endpoint || root.dataset.endpoint;
            $("endpoint").value = value || "";
            configure(value);
        }
    }

    function readProfile(account, signal) {
        return isListenBrainz() ? listenBrainz.profile(api, account, signal) : api("profile", account, signal);
    }

    function years(profile) {
        const current = new Date().getFullYear();
        const first = profile.registered ? Math.max(2002, Math.min(current, new Date(profile.registered * 1000).getFullYear())) : 2002;
        function fill(name, latest, earliest, selected) {
            const options = [];
            for (let year = latest; year >= earliest; year--) {
                const option = make("option", "", year);
                option.value = String(year);
                options.push(option);
            }
            $(name).replaceChildren(...options);
            if (options.length) $(name).value = String(selected);
        }
        fill("year", current - 1, first, current - 1);
        fill("year-a", current, first, current);
        fill("year-b", current, first, Math.max(first, current - 1));
        $("compare-submit").disabled = current === first;
        $("comparison").textContent = current === first ? "Bu hesapta henüz karşılaştırılabilecek ikinci bir yıl yok." : "";
        $("period").querySelector('[value="past"]').disabled = current === first;
        const today = core.dateKey(new Date());
        $("from").value = current + "-01-01";
        $("to").value = today;
        $("from").max = $("to").max = today;
    }

    function updateFilters() {
        const period = $("period").value;
        $("year-field").hidden = period !== "past";
        $("from-field").hidden = $("to-field").hidden = period !== "custom";
        $("from").required = $("to").required = period === "custom";
    }

    function begin() {
        run?.abort();
        run = new AbortController();
        clearError();
        return run;
    }

    async function connect(account) {
        if (!api) return;
        disconnect();
        const job = begin();
        $("load").disabled = true;
        setProgress(isListenBrainz() ? "ListenBrainz profili okunuyor…" : "Last.fm profili okunuyor…", true);
        try {
            const profile = await readProfile(account, job.signal);
            if (job.signal.aborted) return;
            if (!Number.isSafeInteger(profile.snapshot) || typeof profile.name !== "string") throw new client.ApiError("UPSTREAM_RESPONSE");
            session = { account, profile };
            const free = isListenBrainz();
            $("account-mark").textContent = Array.from(profile.name)[0] || "";
            $("account-name").textContent = "@" + profile.name;
            $("account-name").href = free ? "https://listenbrainz.org/user/" + encodeURIComponent(profile.name) + "/"
                : core.lastFmLink("user", profile.name);
            $("account-source").textContent = free ? "ListenBrainz" : "Last.fm";
            $("account").hidden = false;
            $("code").value = "";
            $("period").value = "year";
            years(profile);
            updateFilters();
            $("filters").hidden = false;
            $("entry").hidden = $("intro").hidden = true;
            $("load").disabled = false;
            await loadReport(false);
        } catch (error) {
            if (!job.signal.aborted) {
                setProgress("");
                fail(error, () => connect(account));
            }
        } finally {
            if (!job.signal.aborted || session?.account === account) $("load").disabled = !api;
        }
    }

    function rangeOptions() {
        return {
            registered: session.profile.registered,
            snapshot: session.profile.snapshot,
            year: $("year").value,
            startDate: $("from").value,
            endDate: $("to").value,
        };
    }

    function getScan(range, all = false) {
        const key = [range.from, range.to, range.startDay, range.endDay, all].join(":");
        const saved = reportCache.get(key);
        if (saved) reportCache.delete(key);
        const result = saved || (isListenBrainz() ? listenBrainz.scanFor(range, all) : client.scanFor(range));
        reportCache.set(key, result);
        if (reportCache.size > 4) reportCache.delete(reportCache.keys().next().value);
        return result;
    }

    function dropScan(target) {
        for (const [key, value] of reportCache) if (value === target) reportCache.delete(key);
    }

    async function history(target, job, label = "Dinleme geçmişi") {
        if (target.finished) return;
        const progress = (current, note) => {
            setProgress(note || label + " alınıyor · " + number(current.report.count) + " kayıt, " +
                number(current.pageCount) + " sayfa", label === "Dinleme geçmişi");
        };
        if (isListenBrainz()) {
            const { account, profile } = session;
            await listenBrainz.readHistory(target, api, account, profile, durations, job.signal, progress, archive.read);
        } else await client.readHistory(target, api, session.account, job.signal, progress);
    }

    function firstChart(range) {
        $("chart-period").value = range.days <= 42 ? "day" : range.days <= 110 ? "week" : "month";
        chartPage = 0;
    }

    async function loadReport(refresh = true, previous = null) {
        if (!session) return;
        const job = begin();
        let target = previous;
        $("apply").disabled = true;
        $("compare-submit").disabled = true;
        setProgress("Dönem hazırlanıyor…");
        try {
            if (refresh) {
                const profile = await readProfile(session.account, job.signal);
                job.signal.throwIfAborted();
                if (isListenBrainz() && profile.count !== session.profile.count) reportCache.clear();
                session.profile = profile;
            }
            job.signal.throwIfAborted();
            const period = $("period").value;
            const range = target?.report.range || core.dateRange(period, rangeOptions());
            target ||= getScan(range, isListenBrainz() && period === "all");
            scan = target;
            listLimit = 12;
            firstChart(range);
            if (!target.finished) {
                $("dashboard").hidden = true;
                setProgress("Dinleme geçmişi alınıyor…", true);
                await history(target, job);
            }
            job.signal.throwIfAborted();
            if (isListenBrainz() && target.allTime) firstChart(target.report.range);
            showReport(true);
            setProgress("");
            $("apply").disabled = false;
            $("compare-submit").disabled = $("year-a").options.length < 2;
            await metadata([target.report, ...(compared?.ready ? compared.scans.map((item) => item.report) : [])], job);
        } catch (error) {
            if (job.signal.aborted) return;
            setProgress("");
            if (target?.report.count) showReport(true);
            if (error.code === "HISTORY_CHANGED") dropScan(target);
            fail(error, error instanceof RangeError ? null : () => loadReport(error.code === "HISTORY_CHANGED",
                error.code === "HISTORY_CHANGED" ? null : target),
            target && !target.finished && target.report.count ? "Rapor şu anda kısmi. " : "");
        } finally {
            if (run === job) {
                $("apply").disabled = false;
                $("compare-submit").disabled = $("year-a").options.length < 2;
            }
        }
    }

    async function metadata(reports, job) {
        if (isListenBrainz()) return;
        const pending = reports.some((report) => core.summarize(report, durations).pending > 0);
        if (!pending) return;
        setProgress("Şarkı süreleri kontrol ediliyor…");
        let lastRender = 0;
        try {
            await client.enrichDurations(reports, durations, api, session.account, job.signal, (loaded, total) => {
                setProgress("Şarkı süreleri kontrol ediliyor · " + number(loaded) + " / " + number(total));
                if (performance.now() - lastRender > 1300) {
                    lastRender = performance.now();
                    refreshDurations();
                }
            });
        } finally {
            if (!job.signal.aborted) {
                setProgress("");
                refreshDurations();
            }
        }
    }

    function metric(label, value, note) {
        const card = make("article", "ss-metric");
        card.append(make("span", "", label), make("strong", "", value));
        if (note) card.append(make("small", "", note));
        return card;
    }

    function refreshDurations(first = false) {
        if (scan?.report.count) {
            const report = scan.report;
            const totals = core.summarize(report, durations);
            const peak = core.peakDay(core.chartSeries(report, durations, "day"));
            const shares = number(totals.known * 100 / report.count);
            $("metrics").replaceChildren(
                metric("Tahmini dinleme süresi", totals.known ? minutes(totals.milliseconds) : "—",
                    totals.known ? number(totals.milliseconds / 3600000) + " saat" : "Süre bilgisi bekleniyor veya bulunamadı"),
                metric("Dinleme kayıtları", number(report.count), number(report.days.size) + (report.days.size === 1 ? " günde" : " farklı günde")),
                metric("Farklı şarkı", number(report.tracks.size)),
                metric("Farklı sanatçı", number(report.artists.size)),
                metric("Farklı albüm", number(report.albums.size), "Albüm bilgisi olan kayıtlar"),
                metric("Günlük tahmini ortalama", totals.known ? minutes(totals.average) : "—",
                    number(report.range.days) + " takvim günü üzerinden"),
                metric("En yoğun gün", peak ? dayLabel(peak.key) : "—", peak ?
                    (peak.metric === "count" ? number(peak.count) + " kayıt" : minutes(peak.milliseconds) + " · tahmini") : ""),
                metric("Süre kapsamı", "%" + shares, number(totals.known) + " kaydın süresi biliniyor"),
            );
            $("coverage").replaceChildren(make("strong", "", "Süre nasıl hesaplanır? "));
            $("coverage").append(document.createTextNode(
                "Tahmin, kaydedilen parçaların bilinen tam sürelerinin toplamıdır. " +
                (totals.unknown ? number(totals.unknownTracks) + " şarkıya ait " + number(totals.unknown) + " kaydın süresi bulunamadı. " : "") +
                (totals.pending ? number(totals.pending) + " kayıt için süre kontrolü bekleniyor. " : "") +
                "Bu dönemdeki ilk kayıt " + stamp(report.first) + "."
            ));
            if (first || $("chart-metric").value === "milliseconds") renderChart();
        }
        if (compared?.ready) renderComparison();
    }

    function showReport(first) {
        const { report } = scan;
        const hasRecords = report.count > 0;
        const emptyProfile = isListenBrainz() && session.profile.count === 0 && !hasRecords;
        $("dashboard").hidden = false;
        $("report-content").hidden = $("report-header").hidden = !hasRecords;
        $("empty").hidden = hasRecords;
        $("compare").hidden = emptyProfile;
        $("report-title").textContent = scan.finished ? "Dinleme özeti" : "Dinleme özeti · kısmi";
        const dateRange = dayLabel(report.range.startDay) + " – " + dayLabel(report.range.endDay);
        const checkedAt = scan.fetchedAt || (emptyProfile ? session.profile.snapshot - 1 : 0);
        $("report-context").replaceChildren(make("span", "", dateRange));
        if (checkedAt) $("report-context").append(make("small", "", "Son kontrol " + stamp(checkedAt)));
        const notes = [];
        if (report.duplicates) notes.push(number(report.duplicates) + " tekrar sayılmadı");
        if (scan.finished && scan.expected !== null && scan.expected !== report.count + report.duplicates) notes.push("Servisin toplamı ile alınan kayıtlar farklı");
        $("report-quality").textContent = notes.join(" · ");
        $("report-quality").hidden = notes.length === 0;
        if (!hasRecords) {
            $("empty-title").textContent = emptyProfile ? "ListenBrainz’de henüz kayıt yok" : "Bu dönemde dinleme kaydı yok";
            $("empty-text").textContent = emptyProfile
                ? "Spotify’daki dinlemelerin ListenBrainz’e yansıması birkaç dakika sürebilir. İlk kayıt profiline geldiğinde Güncelle’ye bas."
                : "Dinlemelerini görmek için başka bir tarih aralığı seç.";
            $("empty-actions").replaceChildren();
            if (emptyProfile) $("empty-actions").append(
                link(musicServices, "Spotify bağlantısını kontrol et"),
                link("https://listenbrainz.org/settings/import/", "Eski dinlemeleri içe aktar")
            );
            $("empty-actions").hidden = !emptyProfile;
        }
        if (first && hasRecords) {
            renderRanking();
            $("recent").replaceChildren(...report.recent.map((item) => row(item, "tracks", null, true)));
        }
        refreshDurations(first);
    }

    function artwork(item, artist = false) {
        const src = core.safeArtwork(artist ? item.artistImage || item.cover : item.cover);
        const art = make("span", "ss-art" + (artist ? " ss-artist-art" : ""), item.title.trim().slice(0, 1).toLocaleUpperCase("tr") || "♪");
        art.setAttribute("aria-hidden", "true");
        if (src) {
            const image = make("img");
            image.alt = "";
            image.loading = "lazy";
            image.referrerPolicy = "no-referrer";
            image.addEventListener("error", () => image.remove(), { once: true });
            image.src = src;
            if (artist && !item.artistImage) art.title = "İlgili albüm kapağı";
            art.append(image);
        }
        return art;
    }

    function catalogLink(item, type) {
        if (isListenBrainz()) return listenBrainz.catalogLink(item, type);
        if (type === "artists") return core.lastFmLink("music", item.title);
        if (type === "albums") return core.lastFmLink("music", item.artist, item.title);
        return core.lastFmLink("music", item.artist, "_", item.title);
    }

    function row(item, type, position, recent = false) {
        const li = make("li", "ss-row");
        if (position !== null) li.append(make("small", "", number(position)));
        li.append(artwork(item, type === "artists"));
        const copy = make("span", "ss-row-copy");
        copy.append(link(catalogLink(item, type), item.title));
        if (item.artist) copy.append(make("small", "", item.artist));
        li.append(copy, recent ? make("small", "", stamp(item.at)) : make("strong", "", number(item.count) + "×"));
        return li;
    }

    function renderRanking() {
        if (!scan) return;
        const type = $("ranking").value;
        const ordered = core.ranking(scan.report[type]);
        $("ranking-list").replaceChildren(...ordered.slice(0, listLimit).map((item, index) => row(item, type, index + 1)));
        if (!ordered.length) $("ranking-list").append(make("li", "ss-muted ss-small", "Bu aralıkta albüm bilgisi bulunamadı."));
        $("more").hidden = listLimit >= ordered.length;
    }

    function renderChart() {
        if (!scan?.report.count) return;
        const interval = $("chart-period").value;
        const key = $("chart-metric").value;
        const all = core.chartSeries(scan.report, durations, interval);
        const size = interval === "month" ? 12 : 21;
        const end = Math.max(1, all.length - size * chartPage);
        const start = Math.max(0, end - size);
        const values = all.slice(start, end);
        const max = Math.max(1, ...values.map((value) => value[key]));
        $("chart-dates").textContent = dayLabel(values[0].key) + " – " + dayLabel(values.at(-1).key) +
            (key === "milliseconds" ? " · Süresi bilinen kayıtlar" : "");
        $("chart-prev").disabled = start === 0;
        $("chart-next").disabled = chartPage === 0;
        const headers = make("tr");
        for (const title of ["Dönem başlangıcı", "Kayıt", "Tahmini dakika"]) {
            const th = make("th", "", title);
            th.scope = "col";
            headers.append(th);
        }
        const body = make("tbody");
        const chart = values.map((value) => {
            const day = core.parseDate(value.key);
            const cell = make("div", "ss-chart-bar" + (value[key] ? "" : " is-empty"));
            const measure = key === "count" ? number(value.count) + " kayıt"
                : value.count && !value.known ? "Süre bilgisi yok" : minutes(value.milliseconds);
            cell.title = dayLabel(value.key) + " · " + measure;
            cell.setAttribute("aria-hidden", "true");
            const bar = make("i");
            bar.style.setProperty("--ss-value", value[key] / max);
            cell.append(bar, make("span", "", interval === "month" ? shortMonth.format(day) : shortDay.format(day)));
            const tr = make("tr");
            tr.append(make("td", "", dayLabel(value.key)), make("td", "", number(value.count)),
                make("td", "", value.known || !value.count ? number(value.milliseconds / 60000) : "—"));
            body.append(tr);
            return cell;
        });
        $("chart").replaceChildren(...chart);
        const table = make("table");
        const head = make("thead");
        head.append(headers);
        table.append(head, body);
        $("chart-table").replaceChildren(table);
    }

    function renderComparison() {
        const [a, b] = compared.scans.map((item) => item.report);
        const grid = make("div", "ss-comparison-grid");
        [a, b].forEach((report, index) => {
            const stats = core.summarize(report, durations);
            grid.append(metric(String(compared.years[index]), number(report.count) + " kayıt",
                (stats.known ? minutes(stats.milliseconds) + " tahmini · " + number(stats.known) + "/" + number(report.count) + " süreli kayıt" : "Tahmini süre yok") +
                " · " + dayLabel(report.range.startDay) + " – " + dayLabel(report.range.endDay)));
        });
        const change = b.count - a.count;
        const qualifier = compared.scans.some((item) => item.expected !== null && item.expected !== item.report.count + item.report.duplicates)
            ? " Last.fm’in bildirdiği toplamla alınan kayıt sayısı farklı." : "";
        const label = change === 0 ? "İki dönemde de aynı sayıda kayıt var." :
            compared.years[1] + " döneminde " + number(Math.abs(change)) + (change > 0 ? " daha fazla" : " daha az") + " kayıt var.";
        $("comparison").replaceChildren(grid, make("p", "ss-muted ss-small", label + qualifier));
    }

    async function compare(previous = null) {
        if (!session) return;
        const yearsSelected = previous?.years || [Number($("year-a").value), Number($("year-b").value)];
        if (yearsSelected[0] === yearsSelected[1]) {
            $("comparison").textContent = "Karşılaştırmak için iki farklı yıl seç.";
            return;
        }
        const job = begin();
        try {
            const current = new Date().getFullYear();
            const kind = yearsSelected.includes(current) ? "year-to-date" : "past";
            const pair = previous || {
                years: yearsSelected,
                scans: yearsSelected.map((year) => getScan(core.dateRange(kind, { ...rangeOptions(), year }))),
                ready: false,
            };
            compared = pair;
            $("compare-submit").disabled = true;
            $("comparison").textContent = "İki dönem hazırlanıyor…";
            for (const target of pair.scans) await history(target, job, "Karşılaştırma");
            job.signal.throwIfAborted();
            pair.ready = true;
            renderComparison();
            setProgress("");
            await metadata([...pair.scans.map((item) => item.report), ...(scan ? [scan.report] : [])], job);
        } catch (error) {
            if (job.signal.aborted) return;
            setProgress("");
            if (error.code === "HISTORY_CHANGED") compared?.scans.forEach(dropScan);
            if (!compared?.ready) $("comparison").textContent = "Karşılaştırma tamamlanamadı.";
            fail(error, () => compare(error.code === "HISTORY_CHANGED" ? null : compared));
        } finally {
            if (run === job) $("compare-submit").disabled = false;
        }
    }

    function showStory() {
        const report = scan?.report;
        if (!report?.count) return;
        const [song] = core.ranking(report.tracks, 1);
        const [artist] = core.ranking(report.artists, 1);
        const stats = core.summarize(report, durations);
        const slides = [
            { heading: "Dinleme günlüğün", value: number(report.count) + " kayıt", copy: number(report.days.size) + " günde " + number(report.artists.size) + " farklı sanatçı." },
            { heading: "Tahmini dinleme süresi", value: stats.known ? minutes(stats.milliseconds) : "Süre bulunamadı",
                copy: "Süresi bilinen " + number(stats.known) + " / " + number(report.count) + " kayda göre." },
            { heading: "En çok dinlediğin şarkı", value: song.title, copy: song.artist + " · " + number(song.count) + " kayıt", image: song, type: "tracks" },
            { heading: "En çok dinlediğin sanatçı", value: artist.title, copy: number(artist.count) + " kayıt", image: artist, type: "artists" },
        ];
        const slide = slides[storyIndex];
        const content = make("div", "ss-story-content");
        content.id = "ss-story-content";
        const heading = make("h3", "", slide.heading);
        heading.id = "ss-story-heading";
        content.append(make("small", "", dayLabel(report.range.startDay) + " – " + dayLabel(report.range.endDay) + (scan.finished ? "" : " · Kısmi veri")), heading);
        if (slide.image) content.append(artwork(slide.image, slide.type === "artists"));
        content.append(make("strong", "", slide.value), make("p", "", slide.copy));
        if (slide.image) content.append(link(catalogLink(slide.image, slide.type), isListenBrainz() ? "MusicBrainz’de aç ↗" : "Last.fm’de aç ↗"));
        $("story-content").replaceWith(content);
        $("story-back").disabled = storyIndex === 0;
        $("story-next").textContent = storyIndex === slides.length - 1 ? "Bitir" : "İleri ›";
        $("story-count").textContent = (storyIndex + 1) + " / " + slides.length;
    }

    function advanceStory(direction) {
        const next = storyIndex + direction;
        if (next >= 4) $("story").close();
        else if (next >= 0) {
            storyIndex = next;
            showStory();
        }
    }

    $("connect").addEventListener("submit", (event) => {
        event.preventDefault();
        if (event.submitter !== $("load") || !api) return;
        connect({ user: $("user").value.trim(), accessCode: $("code").value });
    });
    $("save-endpoint").addEventListener("click", () => {
        if (!isListenBrainz()) configure($("endpoint").value.trim(), true);
    });
    $("provider").addEventListener("change", () => {
        preferences.provider = $("provider").value;
        savePreferences();
        selectProvider();
    });
    $("archive").addEventListener("submit", (event) => {
        event.preventDefault();
        if (!session || !archiveRetry) return;
        session.account.token = $("token").value.trim();
        archiveRetry();
    });
    $("period").addEventListener("change", updateFilters);
    $("filters").addEventListener("submit", (event) => { event.preventDefault(); loadReport(); });
    $("compare-form").addEventListener("submit", (event) => { event.preventDefault(); compare(); });
    $("disconnect").addEventListener("click", () => { disconnect(); $("user").focus(); });
    $("retry").addEventListener("click", () => retry?.());
    $("chart-period").addEventListener("change", () => { chartPage = 0; renderChart(); });
    $("chart-metric").addEventListener("change", renderChart);
    $("chart-prev").addEventListener("click", () => { chartPage++; renderChart(); });
    $("chart-next").addEventListener("click", () => { if (chartPage > 0) chartPage--; renderChart(); });
    $("ranking").addEventListener("change", () => { listLimit = 12; renderRanking(); });
    $("more").addEventListener("click", () => { listLimit += 20; renderRanking(); });
    $("story-open").addEventListener("click", () => { storyIndex = 0; showStory(); $("story").showModal(); });
    $("story-close").addEventListener("click", () => $("story").close());
    $("story-back").addEventListener("click", () => advanceStory(-1));
    $("story-next").addEventListener("click", () => advanceStory(1));
    $("story").addEventListener("keydown", (event) => {
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
            event.preventDefault();
            advanceStory(event.key === "ArrowRight" ? 1 : -1);
        }
    });
    document.addEventListener("tool-activated", (event) => {
        if (event.detail.tool === "spotify-stats") activate();
        else if ($("story").open) $("story").close();
    });
    window.addEventListener("pagehide", () => { run?.abort(); probe?.abort(); });

    let activated = false;
    function activate() {
        if (activated) return;
        activated = true;
        $("provider").value = preferences.provider === "lastfm" ? "lastfm" : "listenbrainz";
        selectProvider();
    }

    if (root.closest(".tool-panel").classList.contains("active")) activate();
})();
