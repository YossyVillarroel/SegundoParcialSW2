<?php
use App\Http\AdminOrAutomationAccess;
use App\Http\KeycloakAccess;
use App\Services\AnalyticsRepository;
use App\Services\EventStore;
use App\Services\GenerativeReportService;
use App\Services\MonitoringAlertService;
use App\Services\QrSagaAnalyticsService;
use App\Services\ReportExportService;
use App\Services\VisitPatterns;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

// Rutas originales (NO modificadas para preservar compatibilidad total con Fase 0 y 1)
Route::get('/ocupacion', function (EventStore $store) {
    return response()->json(['ocupacion' => $store->occupancy()]);
})->middleware(KeycloakAccess::class);

Route::get('/patrones-visitas', function (EventStore $store, VisitPatterns $patterns) {
    return response()->json($patterns->calculate($store))->header('Cache-Control', 'no-store');
})->middleware(KeycloakAccess::class);

// Fase 2: Reportes Generativos IA + Exportación Excel/CSV + Monitoreo y Alertas
Route::middleware(AdminOrAutomationAccess::class)->group(function () {
    Route::post('/reportes', function (Request $request, GenerativeReportService $service) {
        $actor = (string) $request->attributes->get('actor', 'administrador');
        $report = $service->generate($request->all(), $actor);
        return response()->json($report, 201);
    });

    Route::get('/reportes', function (AnalyticsRepository $repo) {
        $items = $repo->listReports();
        return response()->json([
            'total' => count($items),
            'reportes' => $items,
        ]);
    });

    Route::get('/reportes/{id}', function (string $id, AnalyticsRepository $repo) {
        $report = $repo->getReport($id);
        if (!$report) {
            return response()->json(['error' => 'Reporte no encontrado'], 404);
        }
        return response()->json($report);
    });

    Route::get('/reportes/{id}/exportar', function (
        string $id,
        Request $request,
        AnalyticsRepository $repo,
        ReportExportService $exporter
    ) {
        $report = $repo->getReport($id);
        if (!$report) {
            return response()->json(['error' => 'Reporte no encontrado'], 404);
        }

        $formato = strtolower((string) $request->query('formato', 'xlsx'));
        $safeId = preg_replace('/[^a-zA-Z0-9_-]/', '', $id) ?: 'reporte';

        if ($formato === 'csv') {
            $csv = $exporter->exportCsvString($report);
            return response($csv, 200, [
                'Content-Type' => 'text/csv; charset=UTF-8',
                'Content-Disposition' => 'attachment; filename="reporte-' . $safeId . '.csv"',
                'Cache-Control' => 'no-store',
            ]);
        }

        if ($formato !== 'xlsx') {
            return response()->json(['error' => 'Formato no soportado. Usa xlsx o csv.'], 400);
        }

        $binary = $exporter->exportXlsxBinary($report);
        return response($binary, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => 'attachment; filename="reporte-' . $safeId . '.xlsx"',
            'Content-Length' => (string) strlen($binary),
            'Cache-Control' => 'no-store',
        ]);
    });

    Route::get('/monitoreos', function (MonitoringAlertService $service) {
        $rules = $service->listRules();
        return response()->json([
            'total' => count($rules),
            'monitoreos' => $rules,
        ]);
    });

    Route::post('/monitoreos', function (Request $request, MonitoringAlertService $service) {
        try {
            $actor = (string) $request->attributes->get('actor', 'administrador');
            $rule = $service->createRule($request->all(), $actor);
            return response()->json($rule, 201);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        }
    });

    Route::patch('/monitoreos/{id}', function (string $id, Request $request, MonitoringAlertService $service) {
        try {
            $updated = $service->updateRule($id, $request->all());
            if (!$updated) {
                return response()->json(['error' => 'Regla de monitoreo no encontrada'], 404);
            }
            return response()->json($updated);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        }
    });

    Route::get('/alertas', function (MonitoringAlertService $service) {
        $alerts = $service->listAlerts();
        return response()->json([
            'total' => count($alerts),
            'alertas' => $alerts,
        ]);
    });

    Route::post('/alertas/evaluar', function (MonitoringAlertService $service) {
        return response()->json($service->evaluateRules());
    });

    // Fase 3: Participante T3 de la SAGA transversal de reemplazo de credencial QR
    Route::get('/saga/qr-reemplazo/{sagaId}', function (string $sagaId, QrSagaAnalyticsService $saga) {
        $record = $saga->status($sagaId);
        if (!$record) {
            return response()->json(['error' => 'Registro SAGA no encontrado'], 404);
        }
        return response()->json($record);
    });

    Route::post('/saga/qr-reemplazo', function (Request $request, QrSagaAnalyticsService $saga) {
        try {
            $actor = (string) $request->attributes->get('actor', 'administrador');
            $record = $saga->register(
                (string) $request->input('sagaId', ''),
                (string) $request->input('miembroId', ''),
                $actor
            );
            return response()->json($record, 201);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        } catch (\DomainException $e) {
            return response()->json(['error' => $e->getMessage()], 409);
        }
    });

    Route::post('/saga/qr-reemplazo/{sagaId}/compensar', function (string $sagaId, Request $request, QrSagaAnalyticsService $saga) {
        try {
            $actor = (string) $request->attributes->get('actor', 'administrador');
            $miembroId = $request->input('miembroId');
            $record = $saga->compensate(
                $sagaId,
                $miembroId !== null ? (string) $miembroId : null,
                $actor
            );
            return response()->json($record, 200);
        } catch (\InvalidArgumentException $e) {
            return response()->json(['error' => $e->getMessage()], 422);
        } catch (\DomainException $e) {
            return response()->json(['error' => $e->getMessage()], 409);
        }
    });
});
