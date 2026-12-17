<?php
use Illuminate\Support\Facades\Route;
Route::get('/ocupacion', function (App\Services\EventStore $store) {
    return response()->json(['ocupacion'=>$store->occupancy()]);
})->middleware(App\Http\KeycloakAccess::class);
Route::get('/patrones-visitas', function (App\Services\EventStore $store, App\Services\VisitPatterns $patterns) {
    return response()->json($patterns->calculate($store))->header('Cache-Control','no-store');
})->middleware(App\Http\KeycloakAccess::class);
