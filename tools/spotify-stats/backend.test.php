<?php

declare(strict_types=1);

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}
require __DIR__ . '/backend/service.php';

use Omni\SpotifyStats\ApiError;
use Omni\SpotifyStats\Service;

function check(mixed $actual, mixed $expected, string $message): void
{
    if ($actual !== $expected) {
        throw new RuntimeException($message . ': ' . var_export([$actual, $expected], true));
    }
}

function expectError(callable $request, string $code, int $status): ApiError
{
    try {
        $request();
    } catch (ApiError $error) {
        check([$error->codeName, $error->status], [$code, $status], 'API error');
        return $error;
    }
    throw new RuntimeException('Expected ' . $code);
}

$directory = sys_get_temp_dir() . '/omni-spotify-stats-tests-' . bin2hex(random_bytes(8));
mkdir($directory, 0700);
$now = time();
$account = ['user' => 'QA-listener', 'accessCode' => str_repeat('z', 32)];
$config = ['lastfm_key' => str_repeat('a', 32), 'access_code' => $account['accessCode'], 'allowed_users' => ['qa-listener']];
$history = ['action' => 'recent', 'from' => $now - 600, 'to' => $now - 60, 'page' => 1] + $account;
$calls = [];
$transport = static function (string $method, array $params) use (&$calls, $history, $now): array {
    $calls[] = [$method, $params];
    if ($method === 'user.getInfo') {
        return [200, [], ['user' => ['name' => 'QA-listener', 'realname' => 'not needed', 'registered' => ['unixtime' => $now - 86400]]]];
    }
    if ($method === 'user.getRecentTracks') {
        $track = ['artist' => ['name' => 'Artist'], 'name' => 'Song', 'album' => ['#text' => 'Album'],
            'image' => [['#text' => 'https://lastfm.freetls.fastly.net/i/u/test.png']]];
        return [200, ['cache-control' => 'public, max-age=20'], ['recenttracks' => [
            '@attr' => ['page' => '1', 'totalPages' => '2', 'total' => '201'],
            'track' => [
                $track + ['date' => ['uts' => $history['from']]],
                $track + ['date' => ['uts' => $history['from'] - 1]],
                $track + ['date' => ['uts' => $history['to'] - 1]],
                $track + ['date' => ['uts' => $history['to']]],
                $track + ['date' => ['uts' => $history['from'] + 1], '@attr' => ['nowplaying' => 'true']],
                $track,
            ],
        ]]];
    }
    return match ($params['track']) {
        'Unknown' => [404, [], ['error' => 6]],
        'Unavailable' => [200, [], ['error' => 29]],
        default => [200, ['cache-control' => 'no-store'], ['track' => ['duration' => '185000']]],
    };
};

try {
    $service = new Service($config, $directory, $transport);
    check((new Service([], '', $transport))->handle(['action' => 'status'])['configured'], false, 'Missing configuration');
    check($service->handle(['action' => 'status'])['configured'], true, 'Valid configuration');
    expectError(fn () => $service->handle(['action' => 'profile', 'user' => 'QA-listener']), 'ACCESS_DENIED', 403);
    expectError(fn () => $service->handle(['action' => 'profile', 'user' => 'someone-else'] + $account), 'ACCESS_DENIED', 403);
    expectError(fn () => $service->handle(['action' => 'url'] + $account), 'INVALID_INPUT', 400);
    check(count($calls), 0, 'Invalid requests do not reach Last.fm');
    $profile = $service->handle(['action' => 'profile'] + $account);
    check(array_keys($profile), ['name', 'registered', 'snapshot'], 'Profile fields are minimized');
    check($profile['snapshot'] % 60, 0, 'Clock alignment');

    $page = $service->handle($history);
    check($page['pages'], 2, 'Pagination metadata');
    check(array_column($page['tracks'], 'at'), [$history['from'], $history['to'] - 1], 'Exclusive end, inclusive start and now playing');
    check($calls[1][1]['from'], $history['from'] - 1, 'Provider exclusive start compensation');
    check($calls[1][1]['limit'], 200, 'Official page size');
    check($service->handle($history), $page, 'Cached timestamp and response are reused');
    check(count($calls), 2, 'Cache hit makes no upstream call');
    expectError(fn () => $service->handle(['page' => 0] + $history), 'INVALID_RANGE', 400);

    $duration = static fn (array $titles): array => ['action' => 'durations', 'tracks' => array_map(
        static fn (string $title): array => ['artist' => 'Artist', 'title' => $title], $titles)] + $account;
    check($service->handle($duration(['Song', 'Unknown']))['items'], [185000, null], 'Milliseconds and missing metadata');
    $service->handle($duration(['Song', 'Unknown']));
    check(count($calls), 5, 'No-store is respected and unknown tracks are cached');
    $limited = $service->handle($duration(['Unknown', 'Unavailable', 'Song']));
    check([$limited['items'], $limited['issue']], [[null], 'RATE_LIMIT'], 'Completed metadata is returned before a rate limit');
    check($limited['retryAfter'], 60, 'Last.fm code 29 fallback');
    $laterRequest = new Service($config, $directory, $transport);
    expectError(fn () => $laterRequest->handle($duration(['Song'])), 'RATE_LIMIT', 429);
    check(count($calls), 6, 'Persistent cross-request cooldown prevents another upstream call');
    check($laterRequest->handle($history), $page, 'Cached data remains accessible during rate limit');

    check(Service::cacheTtl(['cache-control' => 'max-age=100, s-maxage=30', 'age' => '5'], 500, $now), 25, 'Shared max age takes precedence');
    check(Service::cacheTtl(['cache-control' => 'private, max-age=300'], 500, $now), 0, 'Private upstream cannot enter shared cache');
    check(Service::cacheTtl(['expires' => gmdate('D, d M Y H:i:s T', $now + 40)], 500, $now), 40, 'Expires is honored');
    echo "Spotify Stats PHP integration tests passed.\n";
} finally {
    unset($service, $laterRequest);
    foreach (glob($directory . '/*') ?: [] as $file) {
        unlink($file);
    }
    rmdir($directory);
}
