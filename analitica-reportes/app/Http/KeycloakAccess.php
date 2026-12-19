<?php
namespace App\Http;

use Closure;
use Firebase\JWT\JWK;
use Firebase\JWT\JWT;
use Illuminate\Http\Request;

class KeycloakAccess {
    public function handle(Request $request, Closure $next) {
        $token = $request->bearerToken();
        if (!$token) {
            return response()->json(['error' => 'Sesion requerida'], 401);
        }
        try {
            $claims = $this->decodeWithCachedJwks($token);
            $audience = (array) ($claims->aud ?? []);
            if (
                ($claims->iss ?? null) !== config('analytics.issuer') ||
                !in_array(config('analytics.audience'), $audience, true) ||
                !isset($claims->exp, $claims->iat) ||
                $claims->exp <= time() ||
                $claims->iat > time() + 30
            ) {
                throw new \RuntimeException();
            }
        } catch (\Throwable) {
            return response()->json(['error' => 'Token no valido'], 401);
        }
        $roles = (array) ($claims->realm_access->roles ?? []);
        if (!array_intersect(['ADMINISTRADOR', 'OPERADOR'], $roles)) {
            return response()->json(['error' => 'Rol insuficiente'], 403);
        }
        return $next($request);
    }

    private function decodeWithCachedJwks(string $token): object {
        try {
            $keys = JwksCache::getKeys(false);
            return JWT::decode($token, JWK::parseKeySet($keys, 'RS256'));
        } catch (\Throwable) {
            // Si Keycloak rotó claves, refrescar caché JWKS una vez antes de rechazar.
            $keys = JwksCache::getKeys(true);
            return JWT::decode($token, JWK::parseKeySet($keys, 'RS256'));
        }
    }
}
