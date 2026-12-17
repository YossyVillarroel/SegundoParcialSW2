<?php
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(using: function () { require base_path('routes/api.php'); })
    ->withCommands([App\Console\ConsumeAccess::class, App\Console\InitializeDynamo::class])
    ->withMiddleware(fn (Middleware $middleware) => null)
    ->withExceptions(function (Exceptions $exceptions) {
        $exceptions->render(fn (Throwable $e, Illuminate\Http\Request $r) =>
            response()->json(['error' => 'Servicio temporalmente no disponible'], 503));
        // No registrar excepciones de transporte que puedan incluir credenciales.
        $exceptions->report(fn (Throwable $e) => false);
    })->create();
