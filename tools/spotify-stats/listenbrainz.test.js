const test = require("node:test");
const assert = require("node:assert/strict");
const { deflateRawSync } = require("node:zlib");
const core = require("./core.js");
const listenBrainz = require("./listenbrainz.js");
const archive = require("./archive.js");

const now = new Date(2026, 11, 9, 12);
const range = core.dateRange("year", { now });
const listen = (at, track = "Parça", additional_info = {}) => ({
    listened_at: at,
    track_metadata: { track_name: track, artist_name: "Sanatçı", release_name: "Albüm", additional_info },
});

test("ListenBrainz uses song duration metadata without substituting the played portion", () => {
    const item = listenBrainz.normalize(listen(range.from, "Parça", { duration_ms: 200000, duration_played_ms: 70000 }));
    assert.equal(item.milliseconds, 200000);
    assert.equal(listenBrainz.normalize(listen(range.from, "Parça", { duration: 180 })).milliseconds, 180000);
    assert.equal(listenBrainz.normalize(listen(range.from, "Parça", { duration_played_ms: 95000 })).milliseconds, null);
});

test("full pages re-read the boundary second without losing distinct tracks or double-counting overlap", async () => {
    const scan = listenBrainz.scanFor(range);
    const durations = new Map();
    const boundary = range.from + 5000;
    const first = Array.from({ length: 1000 }, (_, index) => listen(boundary + 999 - index, "A"));
    const second = [listen(boundary, "A"), listen(boundary, "B"), listen(boundary, "B"),
        listen(boundary - 1, "A", { duration_ms: 240000 }), listen(range.from - 1)];
    const cursors = [];
    const request = async (action, query) => {
        assert.equal(action, "listens");
        cursors.push(query.before);
        return { payload: { listens: cursors.length === 1 ? first : second } };
    };
    await listenBrainz.readHistory(scan, request, { user: "demo" }, { count: 1002 }, durations, undefined, () => {});
    assert.deepEqual(cursors, [range.to, boundary + 1]);
    assert.equal(scan.report.count, 1002);
    assert.equal(scan.report.duplicates, 1);
    assert.equal(scan.finished, true);
    assert.deepEqual(core.summarize(scan.report, durations), {
        milliseconds: 1001 * 240000, known: 1001, unknown: 1, pending: 0, unknownTracks: 1,
        average: 1001 * 240000 / range.days,
    });
});

test("broad history requires the account holder’s token and reuses a completed export", async () => {
    const scan = listenBrainz.scanFor(range, true);
    const durations = new Map();
    const profile = { count: 1 };
    const account = { user: "test-user" };
    const actions = [];
    const request = async (action, payload, signal, token) => {
        actions.push(action);
        assert.equal(token, "token-from-input");
        if (action === "token") return { valid: true, user_name: account.user };
        if (action === "exports") return [{
            export_id: 11, status: "completed", start_time: range.from, end_time: range.to - 1,
            available_until: new Date(Date.now() + 60000).toISOString(),
        }];
        assert.deepEqual(payload, { id: 11 });
        return new Response(zip("listens/2026/05.jsonl", JSON.stringify(listen(range.from + 3600)) + "\n"), {
            headers: { "Content-Type": "application/zip" },
        });
    };
    const run = () => listenBrainz.readHistory(scan, request, account, profile, durations, undefined, () => {}, archive.read);
    await assert.rejects(run, { code: "LB_ARCHIVE_REQUIRED" });
    assert.deepEqual(actions, []);
    account.token = "token-from-input";
    await run();
    assert.deepEqual(actions, ["token", "exports", "export-download"]);
    assert.equal(scan.finished, true);
    assert.equal(scan.report.count, 1);
    assert.equal(scan.report.range.startDay, core.dateKey(new Date((range.from + 3600) * 1000)));
});

test("invalid archives are rejected instead of producing empty statistics", async () => {
    await assert.rejects(archive.read(new Response("broken", { headers: { "Content-Type": "application/zip" } }),
        () => assert.fail("Invalid archive was accepted")), { code: "LB_ARCHIVE_INVALID" });
});

test("a previously prepared archive is combined with fresh listens and the boundary is counted once", async () => {
    const today = new Date();
    const start = Math.floor(new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() / 1000);
    const snapshot = start + 3600;
    const range = core.dateRange("week", { now: today, snapshot });
    const scan = listenBrainz.scanFor(range, true);
    const earlier = listen(start - 1);
    const latest = listen(start + 1);
    const calls = [];
    const request = async (action) => {
        calls.push(action);
        if (action === "exports") return [{
            export_id: 3, status: "completed", start_time: range.from, end_time: start - 1,
            available_until: new Date(Date.now() + 60000).toISOString(),
        }];
        if (action === "export-download") return new Response(zip("listens/2026/12.jsonl", JSON.stringify(earlier)), {
            headers: { "Content-Type": "application/zip" },
        });
        assert.equal(action, "listens");
        return { payload: { listens: [latest, earlier] } };
    };
    await listenBrainz.readHistory(scan, request, { user: "demo", token: "test-token", verifiedToken: "test-token" },
        { count: 2 }, new Map(), undefined, () => {}, archive.read);
    assert.deepEqual(calls, ["exports", "export-download", "listens"]);
    assert.equal(scan.report.count, 2);
    assert.equal(scan.report.duplicates, 1);
});

test("the browser sends private authorization in the header only and leaves public requests anonymous", async () => {
    const captured = [];
    const api = listenBrainz.createApi("https://test.example.org", async (url, options) => {
        captured.push({ url, ...options });
        return Response.json({ payload: { count: 0 } });
    }, async () => {});
    const profile = await listenBrainz.profile(api, { user: "test-user", token: "test-private-token" });
    await api("exports", {}, undefined, "test-private-token");
    assert.equal(profile.count, 0);
    assert.equal(captured[0].headers.Authorization, undefined);
    assert.equal(captured[1].headers.Authorization, "Token test-private-token");
    assert.equal(captured[1].body, '{"action":"lb-exports"}');
});

function zip(path, text) {
    const name = Buffer.from(path);
    const compressed = deflateRawSync(text);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(Buffer.byteLength(text), 22);
    local.writeUInt16LE(name.length, 26);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50);
    directory.writeUInt16LE(8, 10);
    directory.writeUInt32LE(compressed.length, 20);
    directory.writeUInt32LE(Buffer.byteLength(text), 24);
    directory.writeUInt16LE(name.length, 28);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50);
    end.writeUInt16LE(1, 8);
    end.writeUInt16LE(1, 10);
    end.writeUInt32LE(directory.length + name.length, 12);
    end.writeUInt32LE(local.length + name.length + compressed.length, 16);
    return Buffer.concat([local, name, compressed, directory, name, end]);
}
