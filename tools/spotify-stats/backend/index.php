<?php

declare(strict_types=1);

require __DIR__ . '/service.php';

use Omni\SpotifyStats\ApiError;
use Omni\SpotifyStats\Service;

ini_set('display_errors', '0');
umask(0077);

$root = realpath($_SERVER['DOCUMENT_ROOT'] ?? '');
$defaultConfig = $root ? dirname($root) . '/omni-spotify-stats/config.php' : '';
$configPath = realpath(getenv('OMNI_SPOTIFY_STATS_CONFIG') ?: $defaultConfig);
$config = [];
if ($root && $configPath && is_file($configPath)) {
    $rootPrefix = rtrim(str_replace('\\', '/', strtolower($root)), '/') . '/';
    $normalized = str_replace('\\', '/', strtolower($configPath));
    if (!str_starts_with($normalized, $rootPrefix)) {
        try {
            $loaded = require $configPath;
            $config = is_array($loaded) ? $loaded : [];
        } catch (Throwable $e) {
            error_log('Spotify Stats: configuration could not be read');
        }
    }
}

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Vary: Origin');

try {
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '') {
        $defaultOrigins = ['https://ardaltunel.github.io'];
        if (!in_array($origin, $config['allowed_origins'] ?? $defaultOrigins, true)) {
            throw new ApiError('ORIGIN_DENIED', 403);
        }
        header('Access-Control-Allow-Origin: ' . $origin);
    }
    if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        header('Access-Control-Allow-Methods: POST, OPTIONS');
        header('Access-Control-Allow-Headers: Content-Type');
        header('Access-Control-Max-Age: 600');
        http_response_code(204);
        exit;
    }
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        header('Allow: POST, OPTIONS');
        throw new ApiError('METHOD', 405);
    }
    if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') {
        throw new ApiError('INVALID_INPUT', 415);
    }
    $body = file_get_contents('php://input', false, null, 0, 16385);
    if ($body === false || strlen($body) > 16384) {
        throw new ApiError('INVALID_INPUT', 413);
    }
    $request = json_decode($body, true, 12);
    if (!is_array($request)) {
        throw new ApiError('INVALID_INPUT', 400);
    }
    $service = new Service($config, $configPath ? dirname($configPath) : '');
    echo json_encode($service->handle($request), JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE | JSON_UNESCAPED_UNICODE);
} catch (ApiError $error) {
    http_response_code($error->status);
    if ($error->retryAfter > 0) {
        header('Retry-After: ' . $error->retryAfter);
    }
    echo json_encode(['error' => $error->codeName, 'retryAfter' => $error->retryAfter]);
} catch (Throwable $error) {
    http_response_code(500);
    error_log('Spotify Stats: request failed (' . get_class($error) . ')');
    echo json_encode(['error' => 'SERVER_ERROR']);
}
