(function (root, factory) {
    "use strict";
    if (typeof module === "object" && module.exports) module.exports = factory();
    else root.OmniSpotifyStats = factory();
})(typeof globalThis === "undefined" ? window : globalThis, function () {
    "use strict";

    const MIN_TIME = 1012521600;
    const DAY = 86400000;
    const tr = new Intl.Collator("tr");
    const canonical = (value) => String(value || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
    const trackKey = ({ artist, title }) => JSON.stringify([canonical(artist), canonical(title)]);
    const seconds = (date) => Math.floor(date.getTime() / 1000);
    const midnight = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
    const dateKey = (date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
        .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0")).join("-");

    function parseDate(input) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(input || "")) return null;
        const [year, month, day] = input.split("-").map(Number);
        const date = new Date(year, month - 1, day);
        return dateKey(date) === input ? date : null;
    }

    function durationDays(first, last) {
        return Math.round((Date.parse(dateKey(last)) - Date.parse(dateKey(first))) / DAY) + 1;
    }

    function dateRange(kind, { now = new Date(), snapshot = Math.floor(now.getTime() / 60000) * 60,
        registered = null, year = now.getFullYear(), startDate, endDate } = {}) {
        const today = midnight(now);
        const currentYear = now.getFullYear();
        const registration = registered ? new Date(registered * 1000) : null;
        let start;
        let end = today;
        let compareCutoff = null;
        if (kind === "today") start = today;
        else if (kind === "week") start = addDays(today, -6);
        else if (kind === "month-recent") start = addDays(today, -29);
        else if (kind === "month") start = new Date(currentYear, now.getMonth(), 1);
        else if (kind === "all") start = midnight(registration || new Date(MIN_TIME * 1000));
        else if (kind === "custom") {
            start = parseDate(startDate);
            end = parseDate(endDate);
        } else {
            const wanted = kind === "year" ? currentYear : Number(year);
            if (!Number.isInteger(wanted) || wanted < 2002 || wanted > currentYear) throw new RangeError("Geçerli bir yıl seç.");
            start = new Date(wanted, 0, 1);
            if (kind === "year-to-date" && wanted < currentYear) {
                const lastDay = new Date(wanted, today.getMonth() + 1, 0).getDate();
                end = new Date(wanted, today.getMonth(), Math.min(today.getDate(), lastDay));
                const captured = new Date(snapshot * 1000);
                compareCutoff = new Date(wanted, end.getMonth(), end.getDate(), captured.getHours(), captured.getMinutes(), captured.getSeconds());
            } else if (wanted < currentYear) {
                end = new Date(wanted, 11, 31);
            }
        }
        if (!start || !end || start > end || end > today || start.getFullYear() < 2002) {
            throw new RangeError("Başlangıç ve bitiş tarihlerini kontrol et. Bitiş tarihi bugünü geçemez.");
        }
        return {
            from: kind === "all" ? MIN_TIME : Math.max(MIN_TIME, seconds(start)),
            to: Math.min(seconds(compareCutoff || addDays(end, 1)), snapshot),
            startDay: dateKey(start), endDay: dateKey(end), days: durationDays(start, end),
        };
    }

    // Stable past windows let refreshes reuse cached pages without moving the current scan's boundary.
    function historyWindows(range, now = new Date()) {
        const windows = [];
        let to = range.to;
        const thisYear = now.getFullYear();
        const today = seconds(midnight(now));
        while (to > range.from) {
            const previous = new Date((to - 1) * 1000);
            let boundary;
            if (to > today) boundary = today;
            else if (previous.getFullYear() === thisYear) boundary = seconds(new Date(thisYear, previous.getMonth(), 1));
            else boundary = seconds(new Date(previous.getFullYear(), 0, 1));
            const from = Math.max(range.from, boundary);
            windows.push({ from, to });
            to = from;
        }
        return windows;
    }

    function safeArtwork(value) {
        if (typeof value !== "string" || value.includes("2a96cbd8b46e442fc41c2b86b821562f")) return "";
        try {
            const url = new URL(value);
            const host = url.hostname;
            if (url.protocol === "https:" && !url.username && !url.password && !url.port
                && (host === "lastfm.freetls.fastly.net" || host === "last.fm" || host.endsWith(".last.fm")
                    || host === "coverartarchive.org")) return url.href;
        } catch { /* Use the artwork fallback. */ }
        return "";
    }

    const lastFmLink = (...segments) => "https://www.last.fm/" + segments.map((segment) => encodeURIComponent(segment)).join("/");

    function createReport(range) {
        const tracks = new Map(), artists = new Map(), albums = new Map(), days = new Map();
        // Duplicate timestamps from overlapping pages are frequent; two different songs at a second remain distinct.
        const seen = new Set();
        const recent = [];
        let count = 0, duplicates = 0, first = null;

        function countEntry(groups, key, fields) {
            const entry = groups.get(key);
            if (entry) {
                entry.count++;
                entry.cover ||= fields.cover;
                if (fields.artistImage) entry.artistImage ||= fields.artistImage;
                return;
            }
            groups.set(key, { ...fields, count: 1 });
        }

        function add(items) {
            for (const item of items) {
                const { at, title, artist, album = "" } = item;
                if (!Number.isSafeInteger(at) || at < range.from || at >= range.to
                    || typeof title !== "string" || typeof artist !== "string" || !title.trim() || !artist.trim()) continue;
                const key = trackKey(item);
                const event = at + ":" + key;
                if (seen.has(event)) { duplicates++; continue; }
                seen.add(event);
                const cover = item.cover || "";
                countEntry(tracks, key, { title, artist, album, cover });
                countEntry(artists, canonical(artist), { title: artist, cover, artistImage: item.artistImage || "" });
                if (album) countEntry(albums, JSON.stringify([canonical(artist), canonical(album)]), { title: album, artist, cover });
                const day = dateKey(new Date(at * 1000));
                if (day < range.startDay) {
                    range.startDay = day;
                    range.days = durationDays(parseDate(day), parseDate(range.endDay));
                }
                if (!days.has(day)) days.set(day, new Map());
                const listens = days.get(day);
                listens.set(key, (listens.get(key) || 0) + 1);
                if (recent.length < 12 || at > recent.at(-1).at) {
                    recent.push({ at, title, artist, album, cover, key });
                    recent.sort((a, b) => b.at - a.at);
                    if (recent.length > 12) recent.pop();
                }
                first = first === null ? at : Math.min(at, first);
                count++;
            }
        }

        return {
            range, tracks, artists, albums, days, recent, add,
            get count() { return count; }, get duplicates() { return duplicates; },
            get first() { return first; },
        };
    }

    function ranking(collection, limit = 100) {
        return [...collection.entries()].sort(([, a], [, b]) => b.count - a.count || tr.compare(a.title, b.title) || tr.compare(a.artist || "", b.artist || ""))
            .slice(0, limit).map(([key, entry]) => ({ key, ...entry }));
    }

    function summarize(report, durations) {
        let milliseconds = 0, known = 0, unknown = 0, pending = 0, unknownTracks = 0;
        for (const [key, track] of report.tracks) {
            if (durations.get(key) > 0) {
                known += track.count;
                milliseconds += durations.get(key) * track.count;
            } else if (durations.has(key)) {
                unknown += track.count;
                unknownTracks++;
            } else pending += track.count;
        }
        return { milliseconds, known, unknown, pending, unknownTracks, average: milliseconds / report.range.days };
    }

    function chartSeries(report, durations, interval) {
        function groupDate(date) {
            if (interval === "week") return addDays(date, -((date.getDay() + 6) % 7));
            if (interval === "month") return new Date(date.getFullYear(), date.getMonth(), 1);
            return date;
        }
        const grouped = new Map();
        const end = parseDate(report.range.endDay);
        for (let day = groupDate(parseDate(report.range.startDay)); day <= end;) {
            const key = dateKey(day);
            grouped.set(key, { key, count: 0, milliseconds: 0, known: 0 });
            day = interval === "month" ? new Date(day.getFullYear(), day.getMonth() + 1, 1)
                : addDays(day, interval === "week" ? 7 : 1);
        }
        for (const [day, plays] of report.days) {
            const bucket = grouped.get(dateKey(groupDate(parseDate(day))));
            if (!bucket) continue;
            for (const [key, count] of plays) {
                bucket.count += count;
                if (durations.get(key) > 0) {
                    bucket.known += count;
                    bucket.milliseconds += durations.get(key) * count;
                }
            }
        }
        return [...grouped.values()];
    }

    function peakDay(days) {
        const hasDuration = days.some((day) => day.known > 0);
        const metric = hasDuration ? "milliseconds" : "count";
        const best = days.reduce((winner, day) => day[metric] > (winner?.[metric] || 0) ? day : winner, null);
        return best && { ...best, metric };
    }

    return { MIN_TIME, dateKey, parseDate, dateRange, historyWindows, trackKey, safeArtwork, lastFmLink, createReport, ranking, summarize, chartSeries, peakDay };
});
