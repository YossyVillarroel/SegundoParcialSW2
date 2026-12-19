<?php
namespace App\Http;

use Closure;
use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

class AdminOrAutomationAccess {
    public function handle(Request $request, Closure $next) {
        $configuredApiKey = trim((string) config('analytics.n8n_api_key', ''));
        $providedApiKey = trim((string) $request->header('X-N8N-API-KEY', ''));

        if ($configuredApiKey !== '' && $providedApiKey !== '' && hash_equals($configuredApiKey, $providedApiKey)) {
            $request->attributes->set('actor', 'n8n-automation');
            $request->attributes->set('auth_source', 'n8n');
            return $next($request);
        }

        $token = $request->bearerToken();
        if (!$token) {
            return response()->json(['error' => 'Sesión ADMINISTRADOR o X-N8N-API-KEY requerida'], 401);
        }

        try {
            try {
                $keys = JwksCache::getKeys(false);
                $claims = JWT::decode($token, JWK::parseKeySet($keys, 'RS256'));
            } catch (\Throwable) {
                $keys = JwksCache::getKeys(true);
                $claims = JWT::decode($token, JWK::parseKeySet($keys, 'RS256'));
            }
            $audience = (array) ($claims->aud ?? []);
            if (
                ($claims->iss ?? null) !== config('analytics.issuer') ||
                !in_array(config('analytics.audience'), $audience, true) ||
                !isset($claims->exp, $claims->iat) ||
                $claims->exp <= time() ||
                $claims->iat > time() + 30
            ) {
                throw new \RuntimeException('Claims inválidos');
            }
        } catch (\Throwable) {
            return response()->json(['error' => 'Token no válido'], 401);
        }

        $roles = (array) ($claims->realm_access->roles ?? []);
        if (!in_array('ADMINISTRADOR', $roles, true)) {
            return response()->json(['error' => 'Se requiere el rol ADMINISTRADOR'], 403);
        }

        $actor = (string) ($claims->preferred_username ?? $claims->sub ?? 'administrador');
        $request->attributes->set('actor', $actor);
        $request->attributes->set('auth_source', 'keycloak');
        return $next($request);
    }
}
