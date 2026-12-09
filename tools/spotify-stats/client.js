(function (root, factory) {
    "use strict";
    if (typeof module === "object" && module.exports) module.exports = factory(require("./core.js"));
    else root.OmniSpotifyStatsClient = factory(root.OmniSpotifyStats);
})(typeof globalThis === "undefined" ? window : globalThis, function (core) {
    "use strict";

    class ApiError extends Error {
        constructor(code, retryAfter = 0) {
            super(code);
            this.code = code;
            this.retryAfter = Number(retryAfter) || 0;
        }
    }

    function endpointUrl(input) {
        let url;
        try { url = new URL(input); } catch { throw new ApiError("ENDPOINT_INVALID"); }
        const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
        if ((url.protocol !== "https:" && !(local && url.protocol === "http:")) || url.username || url.password
            || url.hash || url.search) throw new ApiError("ENDPOINT_INVALID");
        return url.href;
    }

    function createApi(endpoint, transport = globalThis.fetch) {
        const url = endpointUrl(endpoint);
        return async function request(action, payload = {}, signal) {
            let response;
            const timeout = AbortSignal.timeout(45000);
            try {
                response = await transport(url, {
                    method: "POST", headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ...payload, action }), credentials: "omit", redirect: "error",
                    cache: "no-store", referrerPolicy: "no-referrer",
                    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
                });
            } catch (error) {
                if (signal?.aborted) throw error;
                throw new ApiError(timeout.aborted ? "REQUEST_TIMEOUT" : "CONNECTION");
            }
            let data;
            try { data = await response.json(); }
            catch { throw new ApiError(response.status === 429 ? "RATE_LIMIT" : "ENDPOINT_INVALID"); }
            if (!response.ok || data?.error) throw new ApiError(data?.error || "CONNECTION", data?.retryAfter ?? response.headers.get("Retry-After"));
            if (!data || typeof data !== "object") throw new ApiError("ENDPOINT_INVALID");
            if (action === "status" && (data.service !== "omni-spotify-stats" || data.version !== 1)) {
                throw new ApiError("ENDPOINT_INVALID");
            }
            return data;
        };
    }

    function scanFor(range, now) {
        return {
            report: core.createReport(range), windows: core.historyWindows(range, now),
            windowIndex: 0, page: 1, pageCount: 0, pages: null, total: null,
            fetchedAt: 0, expected: 0, finished: false,
        };
    }

    async function readHistory(scan, request, account, signal, progress = () => {}) {
        while (scan.windowIndex < scan.windows.length) {
            signal?.throwIfAborted();
            const range = scan.windows[scan.windowIndex];
            const result = await request("recent", { ...account, ...range, page: scan.page }, signal);
            signal?.throwIfAborted();
            const { tracks, page, pages, total, fetchedAt } = result;
            if (page !== scan.page || !Number.isSafeInteger(pages) || pages < 0
                || !Number.isSafeInteger(total) || total < 0 || !Array.isArray(tracks)) throw new ApiError("UPSTREAM_RESPONSE");
            if (scan.page === 1) {
                scan.total = total;
                scan.pages = pages;
                if (pages > 10000) throw new ApiError("RANGE_TOO_BIG");
                scan.expected += total;
            } else if (scan.pages !== pages || scan.total !== total) {
                throw new ApiError("HISTORY_CHANGED");
            }
            scan.report.add(tracks);
            scan.pageCount++;
            scan.fetchedAt = Math.max(scan.fetchedAt, Number(fetchedAt) || 0);
            scan.page++;
            if (scan.page > scan.pages) {
                scan.windowIndex++;
                scan.page = 1;
            }
            progress(scan);
        }
        scan.finished = true;
        return scan.report;
    }

    async function enrichDurations(reports, durations, request, account, signal, progress = () => {}) {
        const unique = new Map();
        for (const report of reports) {
            for (const [key, entry] of report.tracks) {
                if (durations.has(key)) continue;
                const track = unique.get(key);
                if (track) track.count += entry.count;
                else unique.set(key, { key, artist: entry.artist, title: entry.title, count: entry.count });
            }
        }
        const queue = [...unique.values()].sort((a, b) => b.count - a.count);
        for (let i = 0; i < queue.length; i += 4) {
            signal?.throwIfAborted();
            const batch = queue.slice(i, i + 4);
            const data = await request("durations", { ...account, tracks: batch.map(({ artist, title }) => ({ artist, title })) }, signal);
            signal?.throwIfAborted();
            if (!Array.isArray(data.items) || data.items.length > batch.length
                || (!data.issue && data.items.length !== batch.length)) throw new ApiError("UPSTREAM_RESPONSE");
            data.items.forEach((duration, index) => {
                durations.set(batch[index].key, Number.isSafeInteger(duration) && duration > 0 && duration <= 86400000 ? duration : null);
            });
            progress(i + data.items.length, queue.length);
            if (data.issue) throw new ApiError(data.issue, data.retryAfter);
        }
    }

    return { ApiError, endpointUrl, createApi, scanFor, readHistory, enrichDurations };
});
