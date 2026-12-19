<?php
namespace App\Services;

use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

class GenerativeReportService {
    public function __construct(
        private readonly EventStore $store,
        private readonly VisitPatterns $patterns,
        private readonly AnalyticsRepository $repository
    ) {}

    public function generate(array $input, string $actor): array {
        $tipoReporte = trim((string) ($input['tipoReporte'] ?? 'diario'));
        if ($tipoReporte === '') {
            $tipoReporte = 'diario';
        }

        $tz = new DateTimeZone('UTC');
        $now = new DateTimeImmutable('now', $tz);
        $defaultStart = match ($tipoReporte) {
            'semanal' => $now->modify('-7 days')->format('Y-m-d'),
            'mensual' => $now->modify('-30 days')->format('Y-m-d'),
            default => $now->format('Y-m-d'),
        };

        $fechaInicio = trim((string) ($input['fechaInicio'] ?? $defaultStart));
        $fechaFin = trim((string) ($input['fechaFin'] ?? $now->format('Y-m-d')));

        $startTs = strtotime($fechaInicio . ' 00:00:00 UTC') ?: $now->modify('-1 day')->getTimestamp();
        $endTs = strtotime($fechaFin . ' 23:59:59 UTC') ?: $now->getTimestamp();

        $events = $this->store->movementEvents();
        $ingresos = 0;
        $egresos = 0;
        $visits = [];

        foreach ($events as $ev) {
            $fecha = $ev['fecha'] ?? null;
            $tipo = $ev['tipo'] ?? null;
            $visitaId = $ev['visitaId'] ?? null;
            if (!is_string($fecha) || !is_string($tipo) || !is_string($visitaId)) {
                continue;
            }
            $ts = strtotime($fecha);
            if ($ts === false || $ts < $startTs || $ts > $endTs) {
                continue;
            }
            if ($tipo === 'IngresoConfirmado') {
                $ingresos++;
                $visits[$visitaId]['in'] = isset($visits[$visitaId]['in'])
                    ? min($visits[$visitaId]['in'], $ts)
                    : $ts;
            } elseif ($tipo === 'EgresoConfirmado') {
                $egresos++;
                $visits[$visitaId]['out'] = isset($visits[$visitaId]['out'])
                    ? max($visits[$visitaId]['out'], $ts)
                    : $ts;
            }
        }

        $durations = [];
        foreach ($visits as $pair) {
            if (isset($pair['in'], $pair['out']) && $pair['out'] >= $pair['in']) {
                $durations[] = ($pair['out'] - $pair['in']) / 60.0;
            }
        }

        $visitasCerradas = count($durations);
        $permanenciaPromedio = $visitasCerradas > 0
            ? round(array_sum($durations) / $visitasCerradas, 2)
            : 0.0;

        $ocupacionActual = $this->store->occupancy();

        try {
            $patrones = $this->patterns->calculate($this->store);
        } catch (\Throwable) {
            $patrones = [
                'estado' => 'no_disponible',
                'visitas_validas' => $visitasCerradas,
                'grupos' => [],
                'motivo' => 'Módulo K-Means no disponible o sin suficientes visitas cerradas.'
            ];
        }

        $indicadores = [
            'ingresos' => $ingresos,
            'egresos' => $egresos,
            'ocupacionActual' => $ocupacionActual,
            'visitasCerradas' => $visitasCerradas,
            'permanenciaPromedioMinutos' => $permanenciaPromedio,
            'patronesEstado' => $patrones['estado'] ?? 'no_disponible',
            'patronesClusters' => isset($patrones['k']) ? (int) $patrones['k'] : 0,
        ];

        [$resumenDescriptivo, $iaUsada, $notaIa] = $this->buildExecutiveSummary(
            $tipoReporte,
            $fechaInicio,
            $fechaFin,
            $indicadores,
            $patrones
        );

        $report = [
            'idReporte' => (string) Str::uuid(),
            'tipoReporte' => $tipoReporte,
            'fechaInicio' => $fechaInicio,
            'fechaFin' => $fechaFin,
            'indicadores' => $indicadores,
            'resumenDescriptivo' => $resumenDescriptivo,
            'iaUsada' => $iaUsada,
            'notaIa' => $notaIa,
            'patrones' => $patrones,
            'fechaGeneracion' => gmdate('Y-m-d\TH:i:s\Z'),
            'creadoPor' => $actor,
        ];

        $this->repository->saveReport($report);
        return $report;
    }

    private function buildExecutiveSummary(
        string $tipoReporte,
        string $fechaInicio,
        string $fechaFin,
        array $indicadores,
        array $patrones
    ): array {
        $apiKey = trim((string) config('analytics.gemini_api_key', ''));
        $model = trim((string) config('analytics.gemini_model', 'gemini-2.5-flash'));

        if ($apiKey !== '' && $apiKey !== 'coloca-aqui-tu-gemini-api-key') {
            try {
                $payload = [
                    'tipoReporte' => $tipoReporte,
                    'periodo' => ['inicio' => $fechaInicio, 'fin' => $fechaFin],
                    'indicadores' => $indicadores,
                    'patronesKMeans' => [
                        'estado' => $patrones['estado'] ?? 'no_disponible',
                        'visitas_validas' => $patrones['visitas_validas'] ?? 0,
                        'k' => $patrones['k'] ?? null,
                        'silhouette' => $patrones['silhouette'] ?? null,
                        'grupos' => $patrones['grupos'] ?? [],
                    ],
                ];

                $prompt = "Eres un analista ejecutivo de una biblioteca universitaria. "
                    . "Redacta un resumen descriptivo y ejecutivo en español (máximo 2 párrafos cortos y 2 recomendaciones concretas) "
                    . "basado EXCLUSIVAMENTE en los siguientes datos reales en JSON. "
                    . "REGLA ESTRICTA: NO inventes ningún número, porcentaje ni patrón que no aparezca en el JSON.\n\n"
                    . json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);

                $url = sprintf(
                    'https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s',
                    rawurlencode($model),
                    rawurlencode($apiKey)
                );

                $response = Http::timeout(20)->post($url, [
                    'contents' => [
                        ['parts' => [['text' => $prompt]]],
                    ],
                    'generationConfig' => [
                        'temperature' => 0.2,
                    ],
                ]);

                if ($response->successful()) {
                    $text = trim((string) data_get($response->json(), 'candidates.0.content.parts.0.text', ''));
                    if ($text !== '') {
                        return [$text, true, 'Generado con Gemini (' . $model . ')'];
                    }
                }
            } catch (\Throwable) {
                // Caer limpiamente al resumen determinista sin romper el reporte.
            }
        }

        $fallback = sprintf(
            'Reporte %s del período %s al %s. Se registraron %d ingresos, %d egresos y %d visitas cerradas '
            . '(permanencia promedio de %.2f minutos). La ocupación actual confirmada en sala es de %d visitas abiertas. '
            . 'Estado del análisis K-Means: %s (clusters detectados: %d).',
            $tipoReporte,
            $fechaInicio,
            $fechaFin,
            $indicadores['ingresos'],
            $indicadores['egresos'],
            $indicadores['visitasCerradas'],
            $indicadores['permanenciaPromedioMinutos'],
            $indicadores['ocupacionActual'],
            $indicadores['patronesEstado'],
            $indicadores['patronesClusters']
        );

        return [$fallback, false, 'Modo respaldo determinista (Gemini API no configurada o no disponible)'];
    }
}
