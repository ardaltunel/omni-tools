<?php
// Copy to omni-spotify-stats/config.php OUTSIDE the document root.
return [
    'lastfm_key' => '',
    'access_code' => '', // Generate with: php -r "echo bin2hex(random_bytes(24));"
    'allowed_users' => [], // e.g. ['your-lastfm-name']
    'allowed_origins' => ['https://ardaltunel.github.io'],
    'public_approved' => false, // Enable only after written approval from Last.fm.
    'daily_limit' => 4000,
];
