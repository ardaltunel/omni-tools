"use strict";

process.env.TZ = "America/New_York";
const assert = require("node:assert/strict");
const { test } = require("node:test");
const core = require("./core.js");

const now = new Date(2026, 11, 9, 16, 45, 40);
const at = (date) => Math.floor(date.getTime() / 1000);

test("current year, all quick filters and inclusive custom end use local calendar boundaries", () => {
    const expected = {
        year: "2026-01-01", today: "2026-12-09", week: "2026-12-03",
        "month-recent": "2026-11-10", month: "2026-12-01",
    };
    for (const [kind, start] of Object.entries(expected)) {
        const range = core.dateRange(kind, { now });
        assert.equal(range.startDay, start);
        assert.equal(range.from, at(core.parseDate(start)));
        assert.equal(range.endDay, "2026-12-09");
        assert.equal(range.to, at(new Date(2026, 11, 9, 16, 45)));
    }
    const spring = core.dateRange("custom", { now, startDate: "2026-03-07", endDate: "2026-03-09" });
    assert.equal(spring.days, 3);
    assert.equal((spring.to - spring.from) / 3600, 71);
    assert.throws(() => core.dateRange("custom", { now, startDate: "2026-02-30", endDate: "2026-04-01" }), RangeError);
    assert.throws(() => core.dateRange("custom", { now, startDate: "2026-12-09", endDate: "2026-12-10" }), RangeError);
    assert.throws(() => core.dateRange("custom", { now, startDate: "2026-12-08", endDate: "2026-12-07" }), RangeError);
});

test("historical calendar years, year-to-date on leap day and stable nonoverlapping history windows", () => {
    const range = core.dateRange("past", { now, year: 2024 });
    assert.equal(range.days, 366);
    assert.equal(range.to, at(new Date(2025, 0, 1)));
    const leap = core.dateRange("year-to-date", { now: new Date(2028, 1, 29, 12), year: 2027 });
    assert.equal(leap.endDay, "2027-02-28");
    assert.equal(leap.to, at(new Date(2027, 1, 28, 12)));
    const windows = core.historyWindows(core.dateRange("year", { now }), now);
    assert.deepEqual(windows[0], { from: at(new Date(2026, 11, 9)), to: at(new Date(2026, 11, 9, 16, 45)) });
    assert.equal(windows.at(-1).from, at(new Date(2026, 0, 1)));
    windows.slice(1).forEach((window, index) => assert.equal(window.to, windows[index].from));
    const after = core.historyWindows(core.dateRange("year", { now: new Date(2026, 11, 9, 20) }), now);
    assert.deepEqual(windows.slice(1), after.slice(1));
});

test("deduplication keeps true repeats, different same-name artists and tracks with unknown timing", () => {
    const range = core.dateRange("week", { now });
    const report = core.createReport(range);
    const track = { title: "Believer", artist: "Björk", album: "An Album", at: range.from + 50 };
    const another = { ...track, title: "Écouter", artist: "Artist 2", at: range.from + 50 };
    report.add([track, { ...track, artist: "  BJÖRK", title: "BELIEVER", album: "" }, another, { ...track, at: track.at + 200 }]);
    report.add([{ ...track, at: range.to }, { ...track, at: range.from - 1 }, track, { ...another, at: another.at + 350, title: "Unknown" }]);
    const durations = new Map([[core.trackKey(track), 180000], [core.trackKey(another), null]]);
    assert.equal(report.count, 4);
    assert.equal(report.duplicates, 2);
    assert.equal(report.artists.size, 2);
    assert.equal(report.albums.size, 2);
    assert.equal(core.ranking(report.tracks)[0].count, 2);
    const stats = core.summarize(report, durations);
    assert.deepEqual(stats, { milliseconds: 360000, known: 2, unknown: 1, pending: 1, unknownTracks: 1, average: 360000 / 7 });
    assert.equal(core.chartSeries(report, durations, "week").reduce((sum, date) => sum + date.count, 0), 4);
    assert.equal(core.chartSeries(report, durations, "month")[0].milliseconds, 360000);
    assert.equal(core.chartSeries(report, durations, "day").length, 7);
    assert.equal(core.peakDay(core.chartSeries(report, durations, "day")).key, range.startDay);
    assert.equal(core.peakDay(core.chartSeries(report, new Map(), "day")).metric, "count");
    assert.equal(report.recent[0].title, "Unknown");
});

test("all-time includes available imports predating the profile registration", () => {
    const range = core.dateRange("all", { now, registered: at(new Date(2025, 0, 1)) });
    const report = core.createReport(range);
    report.add([{ at: at(new Date(2024, 3, 15)), artist: "Other Artist", title: "Older Record" }]);
    assert.equal(report.count, 1);
    assert.equal(range.startDay, "2024-04-15");
});

test("artwork and profile links are restricted to Last.fm and its image service", () => {
    assert.equal(core.safeArtwork("https://lastfm.freetls.fastly.net/i/u/300x300/cover.png"), "https://lastfm.freetls.fastly.net/i/u/300x300/cover.png");
    for (const url of ["javascript:alert(1)", "http://www.last.fm/image", "https://last.fm.evil.test/a", "https://u@www.last.fm/a"]) {
        assert.equal(core.safeArtwork(url), "");
    }
    assert.equal(core.lastFmLink("music", "A/B", "_", "x#?"), "https://www.last.fm/music/A%2FB/_/x%23%3F");
});

test("full distinct counts are retained when rankings are capped at 100 entries", () => {
    const range = core.dateRange("today", { now });
    const report = core.createReport(range);
    report.add(Array.from({ length: 125 }, (_, index) => ({
        at: range.from + index, artist: "Artist " + index, title: "Song " + index, album: "Album " + index,
    })));
    assert.equal(report.count, 125);
    assert.equal(report.tracks.size, 125);
    assert.equal(core.ranking(report.tracks).length, 100);
    assert.equal(core.ranking(report.artists).length, 100);
});
