"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const core = require("./core.js");
const client = require("./client.js");
const now = new Date(2026, 7, 2, 12);
const range = core.dateRange("today", { now });
const one = { artist: "A", title: "One", at: range.from + 1 };
const two = { artist: "B", title: "Two", at: range.from + 2 };
const account = { user: "listener", accessCode: "example-only" };

test("only verified API protocol status unblocks use, and URL rejects credentials and HTTP origins", async () => {
    for (const value of ["http://example.com/stats", "https://a:b@example.com/stats", "https://example.com/stats?secret=x", "ftp://localhost/a"]) {
        assert.throws(() => client.endpointUrl(value), { code: "ENDPOINT_INVALID" });
    }
    const api = client.createApi("http://127.0.0.1:8000/stats", async (url, options) => {
        assert.equal(url, "http://127.0.0.1:8000/stats");
        assert.equal(options.credentials, "omit");
        assert.equal(options.redirect, "error");
        assert.deepEqual(JSON.parse(options.body), { action: "status" });
        return Response.json({ configured: true, service: "unrelated" });
    });
    await assert.rejects(api("status"), { code: "ENDPOINT_INVALID" });
});

test("rate limit Retry-After is read from the backend without losing a history page cursor", async () => {
    const scan = client.scanFor(range, now);
    const calls = [];
    let fail = true;
    const api = client.createApi("https://example.com/stats", async (_url, options) => {
        const body = JSON.parse(options.body);
        calls.push(body);
        if (body.page === 2 && fail) return Response.json({ error: "RATE_LIMIT", retryAfter: 73 }, { status: 429 });
        return Response.json({ tracks: body.page === 1 ? [one] : [one, two], page: body.page, pages: 2, total: 3, fetchedAt: range.to });
    });
    await assert.rejects(client.readHistory(scan, api, account), { code: "RATE_LIMIT", retryAfter: 73 });
    assert.equal(scan.report.count, 1);
    assert.equal(scan.page, 2);
    fail = false;
    await client.readHistory(scan, api, account);
    assert.equal(scan.report.count, 2);
    assert.equal(scan.report.duplicates, 1);
    assert.equal(scan.finished, true);
    assert.deepEqual(calls.map((body) => [body.page, body.from, body.to]), [1, 2, 2].map((page) => [page, range.from, range.to]));
});

test("a moving page count is reported as partial and abort blocks stale results", async () => {
    const scan = client.scanFor(range, now);
    const changing = (_action, { page }) => ({ tracks: [one], page, pages: 2, total: page === 1 ? 2 : 3 });
    await assert.rejects(client.readHistory(scan, changing, account), { code: "HISTORY_CHANGED" });
    assert.equal(scan.finished, false);
    assert.equal(scan.report.count, 1);
    const controller = new AbortController();
    const abandoned = client.scanFor(range, now);
    await assert.rejects(client.readHistory(abandoned, () => {
        controller.abort();
        return { tracks: [one], page: 1, pages: 1, total: 1 };
    }, account, controller.signal), { name: "AbortError" });
    assert.equal(abandoned.report.count, 0);
});

test("duration lookups prioritize repeated tracks and resume only unfinished metadata", async () => {
    const reportA = core.createReport(range);
    const reportB = core.createReport(range);
    reportA.add([one, two, { ...two, at: two.at + 10 }]);
    reportB.add([two]);
    const durations = new Map();
    const lookup = (_action, { tracks }) => {
        assert.deepEqual(tracks.map((track) => track.title), ["Two", "One"]);
        return { items: [184000], issue: "RATE_LIMIT", retryAfter: 60 };
    };
    await assert.rejects(client.enrichDurations([reportA, reportB], durations, lookup, account), { code: "RATE_LIMIT" });
    assert.equal(durations.get(core.trackKey(two)), 184000);
    await client.enrichDurations([reportA, reportB], durations, (_action, { tracks }) => {
        assert.deepEqual(tracks.map((track) => track.title), ["One"]);
        return { items: [null] };
    }, account);
    assert.equal(durations.get(core.trackKey(one)), null);
    assert.equal(core.summarize(reportA, durations).pending, 0);
});
