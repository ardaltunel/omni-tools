const provider = "https://api.listenbrainz.org/1/";
const contact = "OmniTools-SpotifyStats/1.0 ( https://github.com/ardaltunel/omni-tools )";
const minimumTime = 1012521600;
const origins = new Set([
    "https://ardaltunel.github.io",
    "http://127.0.0.1:8765", "http://localhost:8765",
    "http://127.0.0.1:8771", "http://localhost:8771",
]);
const whole = (number, min, max) => Number.isSafeInteger(number) && number >= min && number <= max;
const error = (code, status, retryAfter) => Response.json({ error: code, retryAfter }, {
    status, headers: retryAfter ? { "Retry-After": String(retryAfter) } : {},
});

function requestFor(query, authorization) {
    const { action, user, before, id, from, end } = query;
    const now = Math.floor(Date.now() / 1000) + 1;
    const headers = new Headers({ "User-Agent": contact });
    const options = { headers, redirect: "manual" };
    let path;
    if (action === "lb-profile" || action === "lb-listens") {
        if (typeof user !== "string" || !user.trim() || user === "." || user === ".."
            || user.length > 100 || /[\u0000-\u001f/\\]/.test(user)) return null;
        path = "user/" + encodeURIComponent(user) + "/";
        if (action === "lb-listens") {
            if (!whole(before, minimumTime, now)) return null;
            path += "listens?count=1000&max_ts=" + before;
        } else path += "listen-count";
    } else {
        if (!/^Token [A-Za-z0-9._~-]{12,128}$/.test(authorization || "")) return null;
        headers.set("Authorization", authorization);
        if (action === "lb-token") path = "validate-token";
        else if (action === "lb-exports") path = "export/list";
        else if (action === "lb-export-create") {
            if (!whole(from, minimumTime, now) || !whole(end, from, now)) return null;
            path = "export/";
            options.method = "POST";
            options.body = JSON.stringify({ start_time: from, end_time: end });
            headers.set("Content-Type", "application/json");
        } else if (["lb-export-status", "lb-export-download"].includes(action) && whole(id, 1, Number.MAX_SAFE_INTEGER)) {
            path = "export/" + id + (action === "lb-export-download" ? "/download" : "");
        } else return null;
    }
    return new Request(provider + path, options);
}

function withCors(response, origin) {
    const headers = new Headers(response.headers);
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    headers.set("Access-Control-Expose-Headers", "Retry-After");
    headers.set("Vary", "Origin");
    headers.set("Cache-Control", "no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(response.body, { status: response.status, headers });
}

export default {
    async fetch(request, env, ctx) {
        const origin = request.headers.get("Origin");
        if (!origins.has(origin)) return error("ACCESS_DENIED", 403);
        if (new URL(request.url).pathname !== "/api/listenbrainz") return withCors(error("ENDPOINT_INVALID", 404), origin);
        if (request.method === "OPTIONS") return withCors(new Response(null, { status: 204 }), origin);
        if (request.method !== "POST") return withCors(error("ENDPOINT_INVALID", 405), origin);

        let query;
        try {
            let body = "";
            for await (const chunk of request.body.pipeThrough(new TextDecoderStream())) {
                body += chunk;
                if (body.length > 1024) return withCors(error("UPSTREAM_RESPONSE", 400), origin);
            }
            query = JSON.parse(body);
        } catch {
            return withCors(error("UPSTREAM_RESPONSE", 400), origin);
        }
        const upstream = query && requestFor(query, request.headers.get("Authorization"));
        if (!upstream) return withCors(error("UPSTREAM_RESPONSE", 400), origin);

        const isPublic = !upstream.headers.has("Authorization");
        const cacheKey = new Request(new URL("/cache" + new URL(upstream.url).pathname + new URL(upstream.url).search, request.url));
        const cached = isPublic && await caches.default.match(cacheKey);
        if (cached) return withCors(cached, origin);

        const gate = env.LISTENBRAINZ.get(env.LISTENBRAINZ.idFromName("global"));
        let response;
        try {
            response = await gate.fetch(upstream);
        } catch {
            response = error("UPSTREAM_UNAVAILABLE", 503);
        }
        if (isPublic && response.ok && /\bpublic\b/i.test(response.headers.get("Cache-Control") || "")) {
            ctx.waitUntil(caches.default.put(cacheKey, response.clone()).catch(() => {}));
        }
        return withCors(response, origin);
    },
};

export class ListenBrainzGate {
    constructor(state) {
        this.sql = state.storage.sql;
        this.sql.exec("CREATE TABLE IF NOT EXISTS throttle (id INTEGER PRIMARY KEY, next INTEGER NOT NULL)");
    }

    async fetch(request) {
        const now = Date.now();
        const next = Number(this.sql.exec("SELECT next FROM throttle WHERE id=1").toArray()[0]?.next) || 0;
        if (next > now) return error("BUSY", 429, Math.ceil((next - now) / 1000));
        this.sql.exec("INSERT OR REPLACE INTO throttle (id, next) VALUES (1, ?)", now + 1010);

        const upstream = await fetch(request, { redirect: "manual", signal: AbortSignal.timeout(25000) });
        const remaining = upstream.headers.get("X-RateLimit-Remaining");
        if (upstream.status === 429 || remaining === "0") {
            const wait = Math.max(1, Math.min(86400,
                Number(upstream.headers.get("X-RateLimit-Reset-In")) || Number(upstream.headers.get("Retry-After")) || 10));
            this.sql.exec("UPDATE throttle SET next=MAX(next, ?) WHERE id=1", Date.now() + wait * 1000);
            if (upstream.status === 429) return error("RATE_LIMIT", 429, wait);
        }
        if (!upstream.ok) {
            const token = request.headers.has("Authorization");
            if (upstream.status === 401 || upstream.status === 403) return error(token ? "LB_TOKEN_INVALID" : "UPSTREAM_UNAVAILABLE", upstream.status);
            if (upstream.status === 404) return error(token ? "LB_EXPORT_UNAVAILABLE" : "USER_NOT_FOUND", 404);
            if (upstream.status === 400 && request.method === "POST") return error("LB_EXPORT_PENDING", 409);
            return error("UPSTREAM_UNAVAILABLE", 503);
        }
        const headers = new Headers({ "Content-Type": upstream.headers.get("Content-Type") || "application/json" });
        const cache = upstream.headers.get("Cache-Control") || "";
        const maxAge = Number(cache.match(/\bmax-age=(\d+)/i)?.[1]) - (Number(upstream.headers.get("Age")) || 0);
        if (!request.headers.has("Authorization") && !upstream.headers.has("Set-Cookie") && maxAge > 0
            && !/private|no-store|no-cache/i.test(cache)) {
            headers.set("Cache-Control", "public, max-age=" + Math.min(60, maxAge));
        }
        return new Response(upstream.body, { headers });
    }
}
