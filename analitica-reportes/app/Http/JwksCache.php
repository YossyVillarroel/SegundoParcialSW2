<?php
namespace App\Http;

use Illuminate\Support\Facades\Http;

class JwksCache {
    private const TTL_SECONDS = 600; // 10 minutos

    public static function getKeys(bool $forceRefresh = false): array {
        $jwksUrl = (string) config('analytics.jwks');
        $cacheDir = storage_path('framework/cache/data');
        if (!is_dir($cacheDir)) {
            @mkdir($cacheDir, 0775, true);
        }
        $cacheFile = $cacheDir . '/keycloak_jwks_' . sha1($jwksUrl) . '.json';

        if (!$forceRefresh && is_file($cacheFile)) {
            $age = time() - (int) @filemtime($cacheFile);
            if ($age >= 0 && $age < self::TTL_SECONDS) {
                $cached = json_decode((string) @file_get_contents($cacheFile), true);
                if (is_array($cached) && isset($cached['keys'])) {
                    return $cached;
                }
            }
        }

        $keys = Http::timeout(5)->get($jwksUrl)->throw()->json();
        if (is_array($keys) && isset($keys['keys'])) {
            @file_put_contents($cacheFile, json_encode($keys, JSON_THROW_ON_ERROR), LOCK_EX);
        }
        return $keys;
    }
}
