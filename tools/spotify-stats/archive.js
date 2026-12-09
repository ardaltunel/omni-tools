(function (root, factory) {
    "use strict";
    if (typeof module === "object" && module.exports) module.exports = factory(require("./client.js"));
    else root.OmniListenArchive = factory(root.OmniSpotifyStatsClient);
})(globalThis, function (client) {
    "use strict";

    const { ApiError } = client;
    const MiB = 1024 * 1024;
    const archiveLimit = 64 * MiB;
    const expandedLimit = 256 * MiB;
    const invalid = () => new ApiError("LB_ARCHIVE_INVALID");
    const view = async (blob, start, length) => new DataView(await blob.slice(start, start + length).arrayBuffer());

    async function entries(blob) {
        const tail = await view(blob, Math.max(0, blob.size - 65557), 65557);
        let end = tail.byteLength - 22;
        while (end >= 0 && (tail.getUint32(end, true) !== 0x06054b50
            || end + 22 + tail.getUint16(end + 20, true) !== tail.byteLength)) end--;
        if (end < 0 || tail.getUint32(end + 4, true)) throw invalid();
        const count = tail.getUint16(end + 10, true);
        const size = tail.getUint32(end + 12, true);
        const offset = tail.getUint32(end + 16, true);
        if (count !== tail.getUint16(end + 8, true) || size > 4 * MiB
            || offset + size !== blob.size - tail.byteLength + end) throw invalid();
        const directory = await view(blob, offset, size);
        const result = [];
        const decoder = new TextDecoder();
        let position = 0;
        for (let i = 0; i < count; i++) {
            if (position + 46 > size || directory.getUint32(position, true) !== 0x02014b50) throw invalid();
            const nameSize = directory.getUint16(position + 28, true);
            const next = position + 46 + nameSize + directory.getUint16(position + 30, true)
                + directory.getUint16(position + 32, true);
            if (next > size) throw invalid();
            const name = decoder.decode(new Uint8Array(directory.buffer, position + 46, nameSize));
            if (/^listens\/\d{4}\/\d{1,2}\.jsonl$/.test(name)) {
                result.push({
                    method: directory.getUint16(position + 10, true), flags: directory.getUint16(position + 8, true),
                    compressed: directory.getUint32(position + 20, true), expanded: directory.getUint32(position + 24, true),
                    start: directory.getUint32(position + 42, true),
                });
            }
            position = next;
        }
        return { result, offset };
    }

    async function read(response, add, signal) {
        let size = 0;
        const chunks = [];
        if (!response.body || !/application\/(?:zip|octet-stream)/i.test(response.headers.get("Content-Type") || "")) throw invalid();
        for await (const chunk of response.body) {
            signal?.throwIfAborted();
            size += chunk.byteLength;
            if (size > archiveLimit) throw new ApiError("LB_ARCHIVE_TOO_LARGE");
            chunks.push(chunk);
        }
        const blob = new Blob(chunks);
        chunks.length = 0;
        const { result, offset } = await entries(blob);
        let expanded = 0;
        for (const entry of result) {
            signal?.throwIfAborted();
            if (entry.start + 30 > offset || entry.flags & 1 || ![0, 8].includes(entry.method)) throw invalid();
            const header = await view(blob, entry.start, 30);
            if (header.getUint32(0, true) !== 0x04034b50) throw invalid();
            const start = entry.start + 30 + header.getUint16(26, true) + header.getUint16(28, true);
            if (start + entry.compressed > offset) throw invalid();
            expanded += entry.expanded;
            if (expanded > expandedLimit) throw new ApiError("LB_ARCHIVE_TOO_LARGE");
            let stream = blob.slice(start, start + entry.compressed).stream();
            if (entry.method === 8) stream = stream.pipeThrough(new DecompressionStream("deflate-raw"));
            let readBytes = 0;
            let pending = "";
            let batch = [];
            const decoder = new TextDecoder();
            function line(text) {
                if (text.trim()) batch.push(JSON.parse(text));
                if (batch.length >= 512) {
                    add(batch);
                    batch = [];
                }
            }
            for await (const chunk of stream) {
                signal?.throwIfAborted();
                readBytes += chunk.byteLength;
                if (readBytes > entry.expanded) throw invalid();
                const lines = (pending + decoder.decode(chunk, { stream: true })).split("\n");
                pending = lines.pop();
                if (pending.length > MiB) throw invalid();
                lines.forEach(line);
            }
            if (readBytes !== entry.expanded) throw invalid();
            line(pending + decoder.decode());
            add(batch);
        }
    }

    return {
        async read(response, add, signal) {
            try { await read(response, add, signal); }
            catch (error) {
                if (signal?.aborted || error instanceof ApiError) throw error;
                throw invalid();
            }
        },
    };
});
