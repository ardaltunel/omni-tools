const test = require("node:test");
const assert = require("node:assert/strict");
const core = require("./core.js");
const listenBrainz = require("./listenbrainz.js");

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

test("all-time reports paginate past ten pages with only a username", async () => {
    const scan = listenBrainz.scanFor(core.dateRange("all", { now, snapshot: now.getTime() / 1000 }), true);
    const request = async (action, query) => {
        assert.equal(action, "listens");
        assert.deepEqual(query, { user: "demo", before: scan.before });
        const size = scan.pageCount < 11 ? 1000 : 2;
        return { payload: { listens: Array.from({ length: size }, (_, i) => listen(query.before - i - 1)) } };
    };
    await listenBrainz.readHistory(scan, request, { user: "demo" }, { count: 10991 }, new Map(), undefined, () => {});
    assert.equal(scan.report.count, 10991);
    assert.equal(scan.pageCount, 12);
    assert.equal(scan.report.range.days, 1);
});

test("profile requests send no credentials", async () => {
    const api = listenBrainz.createApi("/test", async (_, options) => {
        assert.deepEqual(JSON.parse(options.body), { action: "lb-profile", user: "demo" });
        assert.equal(options.credentials, "omit");
        assert.equal(options.headers.Authorization, undefined);
        return Response.json({ payload: { count: 5 } });
    }, async () => {});
    assert.equal((await listenBrainz.profile(api, { user: "demo" })).count, 5);
    await assert.rejects(listenBrainz.profile(api, { user: "../" }), { code: "INVALID_USER" });
});
