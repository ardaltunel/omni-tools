(function (root, factory) {
    "use strict";
    if (typeof module === "object" && module.exports) module.exports = factory(require("./core.js"), require("./client.js"));
    else root.OmniListenBrainz = factory(root.OmniSpotifyStats, root.OmniSpotifyStatsClient);
})(globalThis, function (core, client) {
    "use strict";

    const { ApiError } = client;
    const pageSize = 1000;
    const pageLimit = 10;
    const local = ["127.0.0.1", "localhost"].includes(globalThis.location?.hostname);
    const endpoint = (local ? "http://127.0.0.1:8787" : "https://omni-tools-spotify-stats.omni-tools-username-search-worker.workers.dev")
        + "/api/listenbrainz";
    const mbid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
    const active = (job) => job.status === "waiting" || job.status === "in_progress";

    function delay(milliseconds, signal) {
        signal?.throwIfAborted();
        return new Promise((resolve, reject) => {
            const stop = () => {
                clearTimeout(timer);
                reject(signal.reason);
            };
            const timer = setTimeout(() => {
                signal?.removeEventListener("abort", stop);
                resolve();
            }, milliseconds);
            signal?.addEventListener("abort", stop, { once: true });
        });
    }

    function createApi(url = endpoint, transport = globalThis.fetch, wait = delay) {
        let nextRequest = 0;
        return async function request(action, payload, signal, token = "") {
            for (let attempt = 0; ; attempt++) {
                await wait(Math.max(0, nextRequest - Date.now()), signal);
                signal?.throwIfAborted();
                nextRequest = Date.now() + 1020;
                const headers = { "Content-Type": "application/json" };
                if (token) headers.Authorization = "Token " + token;
                const timeout = AbortSignal.timeout(action === "export-download" ? 180000 : 35000);
                let response;
                try {
                    response = await transport(url, {
                        method: "POST", headers, body: JSON.stringify({ action: "lb-" + action, ...payload }),
                        cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
                        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
                    });
                    if (response.ok && action === "export-download") return response;
                    const data = await response.json();
                    if (response.ok && !data?.error) return data;
                    const retryAfter = data?.retryAfter ?? response.headers.get("Retry-After");
                    if (data?.error === "BUSY" && retryAfter <= 3 && attempt < 4) {
                        nextRequest = Math.max(nextRequest, Date.now() + (retryAfter || 1) * 1000);
                        continue;
                    }
                    throw new ApiError(data?.error || "UPSTREAM_UNAVAILABLE", retryAfter);
                } catch (error) {
                    if (signal?.aborted || error instanceof ApiError) throw error;
                    throw new ApiError(timeout.aborted ? "REQUEST_TIMEOUT" : "CONNECTION");
                }
            }
        };
    }

    async function profile(request, account, signal) {
        const { user } = account;
        if (!user || user === "." || user === ".." || user.length > 100 || /[\u0000-\u001f/\\]/.test(user)) throw new ApiError("INVALID_USER");
        const result = await request("profile", { user }, signal);
        const count = result?.payload?.count;
        if (!Number.isSafeInteger(count) || count < 0) throw new ApiError("UPSTREAM_RESPONSE");
        return { name: user, count, registered: null, snapshot: Math.floor(Date.now() / 1000) + 1 };
    }

    function normalize(listen) {
        const at = listen?.listened_at;
        const metadata = listen?.track_metadata;
        if (!Number.isSafeInteger(at) || typeof metadata?.track_name !== "string"
            || typeof metadata.artist_name !== "string" || !metadata.track_name.trim() || !metadata.artist_name.trim()) return null;
        const info = metadata.additional_info || {};
        const mapping = metadata.mbid_mapping || {};
        const cover = mbid.test(mapping.caa_release_mbid) && /^\d{1,24}$/.test(String(mapping.caa_id || ""))
            ? "https://coverartarchive.org/release/" + mapping.caa_release_mbid + "/" + mapping.caa_id + "-250.jpg" : "";
        const milliseconds = [info.duration_ms, Number(info.duration) * 1000]
            .map(Number).find((candidate) => Number.isFinite(candidate) && candidate >= 1 && candidate <= 86400000);
        return {
            at, title: metadata.track_name, artist: metadata.artist_name,
            album: typeof metadata.release_name === "string" ? metadata.release_name : "", cover,
            milliseconds: milliseconds ? Math.round(milliseconds) : null,
        };
    }

    function add(report, listens, durations) {
        const items = [];
        for (const listen of listens) {
            const item = normalize(listen);
            if (!item || item.at < report.range.from || item.at >= report.range.to) continue;
            const key = core.trackKey(item);
            if (!durations.get(key)) durations.set(key, item.milliseconds);
            items.push(item);
        }
        report.add(items);
    }

    function scanFor(range, archiveOnly = false) {
        return {
            report: core.createReport({ ...range }), allTime: archiveOnly, archiveOnly, before: range.to, pageCount: 0,
            expected: null, fetchedAt: 0, finished: false,
        };
    }

    async function readPages(scan, request, user, from, durations, signal, progress) {
        while (!scan.finished && !scan.archiveOnly && scan.pageCount < pageLimit) {
            const result = await request("listens", { user, before: scan.before }, signal);
            signal?.throwIfAborted();
            const listens = result?.payload?.listens;
            if (!Array.isArray(listens) || listens.length > pageSize || listens.some((listen) =>
                !Number.isSafeInteger(listen?.listened_at) || listen.listened_at >= scan.before)) throw new ApiError("UPSTREAM_RESPONSE");
            const oldest = listens.reduce((time, listen) => Math.min(time, listen.listened_at), scan.before);
            const remaining = listens.length === pageSize && oldest >= from;
            // Re-read the last second on full pages to retain different tracks at the boundary.
            const boundary = oldest + 1;
            add(scan.report, listens.filter((listen) => listen.listened_at >= from && (!remaining || listen.listened_at > oldest)), durations);
            scan.pageCount++;
            scan.fetchedAt = Math.floor(Date.now() / 1000);
            scan.finished = !remaining;
            if (remaining && boundary >= scan.before) scan.archiveOnly = true;
            else scan.before = boundary;
            progress(scan);
        }
    }

    async function readHistory(scan, request, account, userProfile, durations, signal, progress, readArchive) {
        const { range } = scan.report;
        if (userProfile.count === 0 || range.to <= range.from) scan.finished = true;
        await readPages(scan, request, account.user, range.from, durations, signal, progress);
        if (scan.finished) return;
        if (!account.token) throw new ApiError("LB_ARCHIVE_REQUIRED");
        if (account.verifiedToken !== account.token) {
            const data = await request("token", {}, signal, account.token);
            if (data?.valid !== true || typeof data.user_name !== "string"
                || data.user_name.toLowerCase() !== account.user.toLowerCase()) {
                throw new ApiError("LB_TOKEN_INVALID");
            }
            account.verifiedToken = account.token;
        }
        const token = account.token;
        const preciseEnd = range.to - 1;
        const today = new Date();
        const dayStart = Math.floor(new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() / 1000);
        const archiveEnd = dayStart > range.from ? Math.min(preciseEnd, dayStart - 1) : preciseEnd;
        const acceptableEnd = Math.min(archiveEnd, dayStart - 7 * 86400);
        const coverageEnd = (job) => job.end_time ?? Math.floor(Date.parse(job.created) / 1000) - 86400;
        const exports = await request("exports", {}, signal, token);
        if (!Array.isArray(exports)) throw new ApiError("UPSTREAM_RESPONSE");
        const matches = (job) => (job.start_time === null || job.start_time <= range.from)
            && coverageEnd(job) >= Math.max(range.from, acceptableEnd);
        let job = exports.find((item) => item.status === "completed" && matches(item) && Date.parse(item.available_until) > Date.now());
        if (!job) job = exports.find((item) => active(item) && matches(item));
        if (!job) {
            if (exports.some(active)) throw new ApiError("LB_EXPORT_PENDING", 30);
            job = await request("export-create", { from: range.from, end: archiveEnd }, signal, token);
        }
        if (!Number.isSafeInteger(job?.export_id)) throw new ApiError("UPSTREAM_RESPONSE");
        while (active(job)) {
            progress(scan, "ListenBrainz arşivi hazırlıyor. Bu sayfayı kapatıp daha sonra dönebilirsin.");
            await delay(30000, signal);
            job = await request("export-status", { id: job.export_id }, signal, token);
        }
        if (job.status !== "completed") throw new ApiError("LB_EXPORT_UNAVAILABLE");
        const exportedThrough = coverageEnd(job);
        if (!Number.isSafeInteger(exportedThrough) || !matches(job)) throw new ApiError("UPSTREAM_RESPONSE");
        progress(scan, "Arşiv okunuyor…");
        const response = await request("export-download", { id: job.export_id }, signal, token);
        const report = core.createReport({ ...range });
        await readArchive(response, (listens) => add(report, listens, durations), signal);
        if (exportedThrough < preciseEnd) {
            // Include the last archived second and let the report deduplicate the overlap.
            const tail = { ...scanFor(range), report };
            await readPages(tail, request, account.user, exportedThrough, durations, signal, progress);
            if (!tail.finished) throw new ApiError("LB_ARCHIVE_TOO_LARGE");
        }
        if (scan.allTime && report.first) {
            const actual = core.dateRange("all", { registered: report.first, snapshot: range.to });
            report.range.startDay = actual.startDay;
            report.range.days = actual.days;
        }
        scan.report = report;
        scan.fetchedAt = Math.floor(Date.now() / 1000);
        scan.finished = true;
    }

    function catalogLink(item, type) {
        const kind = { tracks: "recording", artists: "artist", albums: "release" }[type];
        const query = new URLSearchParams({ type: kind, query: [item.title, item.artist].filter(Boolean).join(" ") });
        return "https://musicbrainz.org/search?" + query;
    }

    return { createApi, profile, normalize, scanFor, readHistory, catalogLink };
});
