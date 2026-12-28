(function (root, factory) {
    "use strict";
    if (typeof module === "object" && module.exports) module.exports = factory(require("./core.js"));
    else root.OmniListenBrainz = factory(root.OmniSpotifyStats);
})(globalThis, function (core) {
    "use strict";

    class ApiError extends Error {
        constructor(code, retryAfter = 0) {
            super(code);
            this.code = code;
            this.retryAfter = Number(retryAfter) || 0;
        }
    }
    const pageSize = 1000;
    const local = ["127.0.0.1", "localhost"].includes(globalThis.location?.hostname);
    const endpoint = (local ? "http://127.0.0.1:8787" : "https://omni-tools-spotify-stats.omni-tools-username-search-worker.workers.dev")
        + "/api/listenbrainz";
    const mbid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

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
        return async function request(action, payload, signal) {
            for (let attempt = 0; ; attempt++) {
                await wait(Math.max(0, nextRequest - Date.now()), signal);
                signal?.throwIfAborted();
                nextRequest = Date.now() + 1020;
                const headers = { "Content-Type": "application/json" };
                const timeout = AbortSignal.timeout(35000);
                let response;
                try {
                    response = await transport(url, {
                        method: "POST", headers, body: JSON.stringify({ action: "lb-" + action, ...payload }),
                        cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
                        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
                    });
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

    function scanFor(range, allTime = false) {
        return {
            report: core.createReport({ ...range }), allTime, before: range.to, pageCount: 0,
            fetchedAt: 0, finished: false,
        };
    }

    async function readPages(scan, request, user, from, durations, signal, progress) {
        while (!scan.finished) {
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
            if (remaining && boundary >= scan.before) throw new ApiError("UPSTREAM_RESPONSE");
            scan.before = boundary;
            progress(scan);
        }
    }

    async function readHistory(scan, request, account, userProfile, durations, signal, progress) {
        const { range } = scan.report;
        if (userProfile.count === 0 || range.to <= range.from) scan.finished = true;
        await readPages(scan, request, account.user, range.from, durations, signal, progress);
        const report = scan.report;
        if (scan.allTime && report.first) {
            const actual = core.dateRange("all", { now: new Date((range.to - 1) * 1000), registered: report.first, snapshot: range.to });
            report.range.startDay = actual.startDay;
            report.range.days = actual.days;
        }
        scan.fetchedAt = Math.floor(Date.now() / 1000);
        scan.finished = true;
    }

    function catalogLink(item, type) {
        const kind = { tracks: "recording", artists: "artist", albums: "release" }[type];
        const query = new URLSearchParams({ type: kind, query: [item.title, item.artist].filter(Boolean).join(" ") });
        return "https://musicbrainz.org/search?" + query;
    }

    return { ApiError, createApi, profile, normalize, scanFor, readHistory, catalogLink };
});
