<?php

declare(strict_types=1);

namespace Omni\SpotifyStats;

use Closure;
use PDO;
use RuntimeException;

final class ApiError extends RuntimeException
{
    public function __construct(public string $codeName, public int $status, public int $retryAfter = 0)
    {
        parent::__construct($codeName);
    }
}

final class Service
{
    private const MIN_TIME = 1012521600; // 2002-02-01
    private const PAGE_SIZE = 200;
    private const MAX_BODY = 1048576;
    private ?PDO $db = null;
    private Closure $transport;
    private string $key;
    private bool $public;
    private array $users;
    private string $code;

    public function __construct(
        private array $config,
        private string $directory,
        ?Closure $transport = null
    ) {
        $this->key = trim((string) ($config['lastfm_key'] ?? ''));
        $this->code = (string) ($config['access_code'] ?? '');
        $this->public = ($config['public_approved'] ?? false) === true;
        $this->users = array_map('strtolower', array_filter($config['allowed_users'] ?? [], 'is_string'));
        $this->transport = $transport ?? $this->fetchLastFm(...);
    }

    public function handle(array $request): array
    {
        $action = $request['action'] ?? '';
        $ready = preg_match('/^[a-f0-9]{32}$/i', $this->key) === 1
            && ($this->public || (strlen($this->code) >= 20 && $this->users !== []))
            && $this->directory !== '' && is_writable($this->directory)
            && function_exists('curl_init') && in_array('sqlite', PDO::getAvailableDrivers(), true);
        if ($action === 'status') {
            return ['service' => 'omni-spotify-stats', 'version' => 1, 'configured' => $ready, 'private' => !$this->public];
        }
        if (!$ready) {
            throw new ApiError('CONFIG_REQUIRED', 503);
        }
        $provided = $request['accessCode'] ?? '';
        if (!$this->public && (!is_string($provided) || !hash_equals($this->code, $provided))) {
            throw new ApiError('ACCESS_DENIED', 403);
        }
        $username = $request['user'] ?? '';
        if (!is_string($username) || !preg_match('/^[a-z0-9_-]{2,32}$/iD', $username)) {
            throw new ApiError('INVALID_USER', 400);
        }
        $user = strtolower($username);
        if (!$this->public && !in_array($user, $this->users, true)) {
            throw new ApiError('ACCESS_DENIED', 403);
        }
        return match ($action) {
            'profile' => $this->profile($user),
            'recent' => $this->recent($user, $request),
            'durations' => $this->durations($request['tracks'] ?? null),
            default => throw new ApiError('INVALID_INPUT', 400),
        };
    }

    private function profile(string $user): array
    {
        $profile = $this->lookup('user.getInfo', ['user' => $user], 1800);
        $data = $profile['data'];
        if (!is_array($data) || strcasecmp((string) ($data['name'] ?? ''), $user) !== 0) {
            throw new ApiError('UPSTREAM_RESPONSE', 502);
        }
        return $data + ['snapshot' => intdiv(time(), 60) * 60];
    }

    private function recent(string $user, array $request): array
    {
        $from = $request['from'] ?? null;
        $to = $request['to'] ?? null;
        $page = $request['page'] ?? null;
        if (!is_int($from) || !is_int($to) || !is_int($page) || $from < self::MIN_TIME
            || $to > time() + 10 || $from >= $to || $page < 1 || $page > 10000) {
            throw new ApiError('INVALID_RANGE', 400);
        }
        // Last.fm describes strict bounds; trim again because providers can include boundary records.
        $result = $this->lookup('user.getRecentTracks', [
            'user' => $user, 'from' => $from - 1, 'to' => $to,
            'page' => $page, 'limit' => self::PAGE_SIZE, 'extended' => 1,
        ], $to < time() - 86400 ? 21600 : 180);
        return $result['data'] + ['fetchedAt' => $result['at']];
    }

    private static function normalizeRecent(array $data, array $params): array
    {
        $recent = $data['recenttracks'] ?? null;
        $attributes = $recent['@attr'] ?? null;
        if (!is_array($attributes) || !is_numeric($attributes['totalPages'] ?? null)
            || !is_numeric($attributes['total'] ?? null)) {
            throw new ApiError('UPSTREAM_RESPONSE', 502);
        }
        $raw = $recent['track'] ?? [];
        if (isset($raw['name'])) {
            $raw = [$raw];
        }
        if (!is_array($raw)) {
            throw new ApiError('UPSTREAM_RESPONSE', 502);
        }
        $tracks = [];
        foreach (array_slice($raw, 0, self::PAGE_SIZE + 1) as $item) {
            $at = (int) ($item['date']['uts'] ?? 0);
            $nowPlaying = $item['@attr']['nowplaying'] ?? false;
            if ($at <= $params['from'] || $at >= $params['to'] || $nowPlaying === true || $nowPlaying === 'true') {
                continue;
            }
            $artist = self::label($item['artist'] ?? '');
            $title = self::label($item['name'] ?? '');
            if ($artist !== '' && $title !== '') {
                $tracks[] = [
                    'at' => $at, 'title' => $title, 'artist' => $artist,
                    'album' => self::label($item['album'] ?? ''),
                    'cover' => self::image($item['image'] ?? []),
                    'artistImage' => self::image(is_array($item['artist'] ?? null) ? ($item['artist']['image'] ?? []) : []),
                ];
            }
        }
        return [
            'page' => (int) ($attributes['page'] ?? $params['page']), 'pages' => (int) $attributes['totalPages'],
            'total' => (int) $attributes['total'], 'tracks' => $tracks,
        ];
    }

    private function durations(mixed $tracks): array
    {
        if (!is_array($tracks) || !array_is_list($tracks) || count($tracks) < 1 || count($tracks) > 6) {
            throw new ApiError('INVALID_INPUT', 400);
        }
        foreach ($tracks as $track) {
            if (!is_array($track) || !is_string($track['title'] ?? null) || !is_string($track['artist'] ?? null)
                || self::label($track['title']) === '' || self::label($track['artist']) === ''
                || strlen($track['title']) > 1536 || strlen($track['artist']) > 1536) {
                throw new ApiError('INVALID_INPUT', 400);
            }
        }
        $items = [];
        foreach ($tracks as $track) {
            try {
                $info = $this->lookup('track.getInfo', ['artist' => $track['artist'], 'track' => $track['title'], 'autocorrect' => 0], 604800);
                $milliseconds = $info['data']['duration'];
                $items[] = $milliseconds > 0 && $milliseconds <= 86400000 ? $milliseconds : null;
            } catch (ApiError $error) {
                if ($items === []) {
                    throw $error;
                }
                return ['items' => $items, 'issue' => $error->codeName, 'retryAfter' => $error->retryAfter];
            }
        }
        return ['items' => $items];
    }

    private static function label(mixed $value): string
    {
        if (is_array($value)) {
            $value = $value['name'] ?? $value['#text'] ?? '';
        }
        if (!is_string($value)) {
            return '';
        }
        $value = trim($value);
        return preg_match('/^.{0,384}/us', $value, $matches) ? $matches[0] : '';
    }

    private static function image(mixed $images): string
    {
        if (!is_array($images)) {
            return '';
        }
        foreach (array_reverse($images) as $image) {
            $url = $image['#text'] ?? '';
            if (is_string($url) && preg_match('~^https://(?:lastfm\.freetls\.fastly\.net|(?:[a-z0-9-]+\.)*last\.fm)/[^\s]{1,500}$~iD', $url)
                && !str_contains($url, '2a96cbd8b46e442fc41c2b86b821562f')) {
                return $url;
            }
        }
        return '';
    }

    private static function normalize(string $method, array $params, array $data): array
    {
        if ($method === 'user.getRecentTracks') {
            return self::normalizeRecent($data, $params);
        }
        if ($method === 'user.getInfo') {
            $profile = $data['user'] ?? [];
            return [
                'name' => self::label($profile['name'] ?? ''),
                'registered' => (int) ($profile['registered']['unixtime'] ?? 0) ?: null,
            ];
        }
        if (!is_array($data['track'] ?? null)) {
            throw new ApiError('UPSTREAM_RESPONSE', 502);
        }
        return ['duration' => (int) ($data['track']['duration'] ?? 0)];
    }

    private function database(): PDO
    {
        if ($this->db === null) {
            $this->db = new PDO('sqlite:' . $this->directory . '/spotify-stats.sqlite');
            $this->db->exec('PRAGMA busy_timeout = 1500');
            $pageSize = (int) $this->db->query('PRAGMA page_size')->fetchColumn();
            $this->db->exec('PRAGMA max_page_count = ' . intdiv(32 * 1024 * 1024, $pageSize));
            $this->db->exec('CREATE TABLE IF NOT EXISTS cache (id TEXT PRIMARY KEY, until INTEGER NOT NULL, saved INTEGER NOT NULL, content TEXT NOT NULL)');
            $this->db->exec('CREATE INDEX IF NOT EXISTS cache_expiry ON cache(until)');
            $this->db->exec('CREATE TABLE IF NOT EXISTS limits (id INTEGER PRIMARY KEY, day INTEGER NOT NULL, calls INTEGER NOT NULL, next REAL NOT NULL, cooldown INTEGER NOT NULL)');
        }
        return $this->db;
    }

    private function lookup(string $method, array $params, int $defaultTtl): array
    {
        $lock = fopen($this->directory . '/spotify-stats.lock', 'c');
        if (!$lock) {
            throw new ApiError('SERVER_ERROR', 500);
        }
        try {
            if (!flock($lock, LOCK_EX | LOCK_NB)) {
                throw new ApiError('BUSY', 429, 2);
            }
            $db = $this->database();
            $now = time();
            $id = hash('sha256', json_encode([$this->key, $method, $params], JSON_THROW_ON_ERROR));
            $query = $db->prepare('SELECT saved, content FROM cache WHERE id = ? AND until > ?');
            $query->execute([$id, $now]);
            $cached = $query->fetch(PDO::FETCH_ASSOC);
            $query->closeCursor();
            if ($cached) {
                return ['at' => (int) $cached['saved'], 'data' => json_decode($cached['content'], true, 32, JSON_THROW_ON_ERROR)];
            }
            $day = intdiv($now, 86400);
            $state = $db->query('SELECT day, calls, next, cooldown FROM limits WHERE id = 1')->fetch(PDO::FETCH_ASSOC);
            $calls = ($state && (int) $state['day'] === $day) ? (int) $state['calls'] : 0;
            $quota = max(1, min(10000, (int) ($this->config['daily_limit'] ?? 4000)));
            if ((int) ($state['cooldown'] ?? 0) > $now) {
                throw new ApiError('RATE_LIMIT', 429, (int) $state['cooldown'] - $now);
            }
            if ($calls >= $quota) {
                throw new ApiError('DAILY_LIMIT', 429, 86400 - $now % 86400);
            }
            $wait = (float) ($state['next'] ?? 0) - microtime(true);
            if ($wait > 0) {
                usleep((int) min(500000, ceil($wait * 1000000)));
            }
            $limit = $db->prepare('REPLACE INTO limits VALUES (1, ?, ?, ?, ?)');
            $limit->execute([$day, $calls + 1, microtime(true) + 0.45, 0]);
            [$status, $headers, $data] = ($this->transport)($method, $params);
            $error = (int) ($data['error'] ?? 0);
            if ($status === 429 || $error === 29) {
                $retry = self::retryAfter($headers['retry-after'] ?? '', time());
                $limit->execute([$day, $calls + 1, microtime(true) + 0.45, time() + $retry]);
                throw new ApiError('RATE_LIMIT', 429, $retry);
            }
            if (in_array($error, [10, 26], true)) {
                throw new ApiError('INVALID_KEY', 503);
            }
            if ($method === 'track.getInfo' && (in_array($error, [6, 7], true) || $status === 404)) {
                $data = ['track' => ['duration' => 0]];
                $status = 200;
                $error = 0;
                $defaultTtl = 21600;
            }
            if ($status === 401 || $status === 403 || in_array($error, [4, 17], true)) {
                throw new ApiError('PROFILE_PRIVATE', 403);
            }
            if (in_array($error, [6, 7], true) || $status === 404) {
                throw new ApiError('USER_NOT_FOUND', 404);
            }
            if ($status !== 200 || $error !== 0 || !is_array($data) || $data === []) {
                throw new ApiError('UPSTREAM_UNAVAILABLE', 502, self::retryAfter($headers['retry-after'] ?? '', time(), 0));
            }
            $data = self::normalize($method, $params, $data);
            $saved = time();
            $ttl = self::cacheTtl($headers, $defaultTtl, $saved);
            if ($ttl > 0) {
                $this->store($db, $id, $saved, $ttl, $data);
            }
            return ['at' => $saved, 'data' => $data];
        } finally {
            fclose($lock);
        }
    }

    private function store(PDO $db, string $id, int $saved, int $ttl, array $data): void
    {
        $db->prepare('DELETE FROM cache WHERE until <= ?')->execute([$saved]);
        $encoded = json_encode($data, JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE | JSON_UNESCAPED_UNICODE);
        if (strlen($encoded) > self::MAX_BODY) {
            return;
        }
        $write = $db->prepare('REPLACE INTO cache VALUES (?, ?, ?, ?)');
        $values = [$id, $saved + $ttl, $saved, $encoded];
        try {
            $write->execute($values);
        } catch (\PDOException $error) {
            if ((int) ($error->errorInfo[1] ?? 0) !== 13) {
                throw $error;
            }
            $db->exec('DELETE FROM cache WHERE id IN (SELECT id FROM cache ORDER BY until LIMIT 256)');
            $write->execute($values);
        }
    }

    public static function cacheTtl(array $headers, int $default, int $now): int
    {
        $control = strtolower($headers['cache-control'] ?? '');
        if (preg_match('/(?:^|[,\s])(?:no-store|no-cache|private)(?:$|[,\s=])/', $control)) {
            return 0;
        }
        $age = max(0, (int) ($headers['age'] ?? 0));
        if (preg_match('/(?:^|[,\s])s-maxage\s*=\s*"?(\d+)/', $control, $match)
            || preg_match('/(?:^|[,\s])max-age\s*=\s*"?(\d+)/', $control, $match)) {
            return max(0, min($default, (int) $match[1] - $age));
        }
        if (isset($headers['expires']) && ($expires = strtotime($headers['expires'])) !== false) {
            return max(0, min($default, $expires - $now));
        }
        return $default;
    }

    private static function retryAfter(string $value, int $now, int $fallback = 60): int
    {
        if (ctype_digit($value)) {
            return max(1, (int) $value);
        }
        $parsed = $value === '' ? false : strtotime($value);
        return $parsed === false ? $fallback : max(1, $parsed - $now);
    }

    private function fetchLastFm(string $method, array $params): array
    {
        $query = http_build_query($params + ['method' => $method, 'api_key' => $this->key, 'format' => 'json'], '', '&', PHP_QUERY_RFC3986);
        $curl = curl_init('https://ws.audioscrobbler.com/2.0/?' . $query);
        $body = '';
        $headers = [];
        curl_setopt_array($curl, [
            CURLOPT_CONNECTTIMEOUT => 3,
            CURLOPT_TIMEOUT => 6,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_ENCODING => '',
            CURLOPT_USERAGENT => 'OmniTools-SpotifyStats/1.0 (+https://github.com/ardaltunel/omni-tools)',
            CURLOPT_HTTPHEADER => ['Accept: application/json'],
            CURLOPT_HEADERFUNCTION => static function ($curl, string $line) use (&$headers): int {
                $pair = explode(':', $line, 2);
                if (count($pair) === 2) {
                    $key = strtolower(trim($pair[0]));
                    $value = trim($pair[1]);
                    $headers[$key] = isset($headers[$key]) ? $headers[$key] . ', ' . $value : $value;
                }
                return strlen($line);
            },
            CURLOPT_WRITEFUNCTION => static function ($curl, string $chunk) use (&$body): int {
                if (strlen($body) + strlen($chunk) > self::MAX_BODY) {
                    return 0;
                }
                $body .= $chunk;
                return strlen($chunk);
            },
        ]);
        $ok = curl_exec($curl);
        $status = (int) curl_getinfo($curl, CURLINFO_RESPONSE_CODE);
        curl_close($curl);
        return [$status, $headers, $ok === false ? null : json_decode($body, true, 32)];
    }
}
