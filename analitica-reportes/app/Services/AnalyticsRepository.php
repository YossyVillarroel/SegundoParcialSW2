<?php
namespace App\Services;

class AnalyticsRepository {
    public function __construct(private readonly EventStore $store) {}

    public function saveReport(array $report): void {
        $this->store->db->putItem([
            'TableName' => $this->store->table,
            'Item' => [
                'pk' => ['S' => 'REPORT#' . $report['idReporte']],
                'entityType' => ['S' => 'REPORT'],
                'idReporte' => ['S' => $report['idReporte']],
                'tipoReporte' => ['S' => $report['tipoReporte']],
                'fechaInicio' => ['S' => $report['fechaInicio']],
                'fechaFin' => ['S' => $report['fechaFin']],
                'indicadores' => ['S' => json_encode($report['indicadores'], JSON_THROW_ON_ERROR)],
                'resumenDescriptivo' => ['S' => $report['resumenDescriptivo']],
                'iaUsada' => ['BOOL' => (bool) ($report['iaUsada'] ?? false)],
                'notaIa' => ['S' => (string) ($report['notaIa'] ?? '')],
                'patrones' => ['S' => json_encode($report['patrones'] ?? null, JSON_THROW_ON_ERROR)],
                'fechaGeneracion' => ['S' => $report['fechaGeneracion']],
                'creadoPor' => ['S' => (string) ($report['creadoPor'] ?? 'sistema')],
            ],
        ]);
    }

    public function getReport(string $id): ?array {
        $result = $this->store->db->getItem([
            'TableName' => $this->store->table,
            'Key' => ['pk' => ['S' => 'REPORT#' . $id]],
            'ConsistentRead' => true,
        ]);
        $item = $result['Item'] ?? null;
        return $item ? $this->mapReport($item) : null;
    }

    public function listReports(): array {
        $items = $this->scanByPrefix('REPORT#');
        $reports = array_map(fn (array $item) => $this->mapReport($item), $items);
        usort($reports, fn (array $a, array $b) => strcmp($b['fechaGeneracion'], $a['fechaGeneracion']));
        return $reports;
    }

    public function saveRule(array $rule): void {
        $this->store->db->putItem([
            'TableName' => $this->store->table,
            'Item' => [
                'pk' => ['S' => 'RULE#' . $rule['idRegla']],
                'entityType' => ['S' => 'RULE'],
                'idRegla' => ['S' => $rule['idRegla']],
                'nombre' => ['S' => $rule['nombre']],
                'limiteOcupacion' => ['N' => (string) $rule['limiteOcupacion']],
                'condicion' => ['S' => $rule['condicion']],
                'canalNotificacion' => ['S' => $rule['canalNotificacion']],
                'destinatario' => ['S' => $rule['destinatario']],
                'frecuenciaMinutos' => ['N' => (string) $rule['frecuenciaMinutos']],
                'estado' => ['S' => $rule['estado']],
                'fechaCreacion' => ['S' => $rule['fechaCreacion']],
                'actualizadoEn' => ['S' => $rule['actualizadoEn']],
                'creadoPor' => ['S' => (string) ($rule['creadoPor'] ?? 'sistema')],
            ],
        ]);
    }

    public function getRule(string $id): ?array {
        $result = $this->store->db->getItem([
            'TableName' => $this->store->table,
            'Key' => ['pk' => ['S' => 'RULE#' . $id]],
            'ConsistentRead' => true,
        ]);
        $item = $result['Item'] ?? null;
        return $item ? $this->mapRule($item) : null;
    }

    public function listRules(): array {
        $items = $this->scanByPrefix('RULE#');
        $rules = array_map(fn (array $item) => $this->mapRule($item), $items);
        usort($rules, fn (array $a, array $b) => strcmp($b['fechaCreacion'], $a['fechaCreacion']));
        return $rules;
    }

    public function saveAlert(array $alert): void {
        $this->store->db->putItem([
            'TableName' => $this->store->table,
            'Item' => [
                'pk' => ['S' => 'ALERT#' . $alert['idAlerta']],
                'entityType' => ['S' => 'ALERT'],
                'idAlerta' => ['S' => $alert['idAlerta']],
                'idRegla' => ['S' => $alert['idRegla']],
                'nombreRegla' => ['S' => $alert['nombreRegla']],
                'valorDetectado' => ['N' => (string) $alert['valorDetectado']],
                'limiteOcupacion' => ['N' => (string) $alert['limiteOcupacion']],
                'mensaje' => ['S' => $alert['mensaje']],
                'canalNotificacion' => ['S' => (string) ($alert['canalNotificacion'] ?? 'webhook_n8n')],
                'destinatario' => ['S' => (string) ($alert['destinatario'] ?? 'administracion@biblioteca.local')],
                'fechaGeneracion' => ['S' => $alert['fechaGeneracion']],
                'estado' => ['S' => $alert['estado']],
            ],
        ]);
    }

    public function listAlerts(): array {
        $items = $this->scanByPrefix('ALERT#');
        $alerts = array_map(fn (array $item) => $this->mapAlert($item), $items);
        usort($alerts, fn (array $a, array $b) => strcmp($b['fechaGeneracion'], $a['fechaGeneracion']));
        return $alerts;
    }

    private function scanByPrefix(string $prefix): array {
        $results = [];
        $key = null;
        do {
            $args = [
                'TableName' => $this->store->table,
                'ConsistentRead' => true,
                'FilterExpression' => 'begins_with(pk, :prefix)',
                'ExpressionAttributeValues' => [':prefix' => ['S' => $prefix]],
            ];
            if ($key) {
                $args['ExclusiveStartKey'] = $key;
            }
            $page = $this->store->db->scan($args);
            foreach ($page['Items'] ?? [] as $item) {
                $results[] = $item;
            }
            $key = $page['LastEvaluatedKey'] ?? null;
        } while ($key);

        return $results;
    }

    private function mapReport(array $item): array {
        $indicadores = json_decode($item['indicadores']['S'] ?? '{}', true) ?: [];
        $patrones = json_decode($item['patrones']['S'] ?? 'null', true);
        return [
            'idReporte' => $item['idReporte']['S'] ?? '',
            'tipoReporte' => $item['tipoReporte']['S'] ?? 'personalizado',
            'fechaInicio' => $item['fechaInicio']['S'] ?? '',
            'fechaFin' => $item['fechaFin']['S'] ?? '',
            'indicadores' => $indicadores,
            'resumenDescriptivo' => $item['resumenDescriptivo']['S'] ?? '',
            'iaUsada' => (bool) ($item['iaUsada']['BOOL'] ?? false),
            'notaIa' => $item['notaIa']['S'] ?? '',
            'patrones' => $patrones,
            'fechaGeneracion' => $item['fechaGeneracion']['S'] ?? '',
            'creadoPor' => $item['creadoPor']['S'] ?? 'sistema',
        ];
    }

    private function mapRule(array $item): array {
        return [
            'idRegla' => $item['idRegla']['S'] ?? '',
            'nombre' => $item['nombre']['S'] ?? '',
            'limiteOcupacion' => (int) ($item['limiteOcupacion']['N'] ?? 0),
            'condicion' => $item['condicion']['S'] ?? '>=',
            'canalNotificacion' => $item['canalNotificacion']['S'] ?? 'webhook_n8n',
            'destinatario' => $item['destinatario']['S'] ?? '',
            'frecuenciaMinutos' => (int) ($item['frecuenciaMinutos']['N'] ?? 15),
            'estado' => $item['estado']['S'] ?? 'activa',
            'fechaCreacion' => $item['fechaCreacion']['S'] ?? '',
            'actualizadoEn' => $item['actualizadoEn']['S'] ?? '',
            'creadoPor' => $item['creadoPor']['S'] ?? 'sistema',
        ];
    }

    private function mapAlert(array $item): array {
        return [
            'idAlerta' => $item['idAlerta']['S'] ?? '',
            'idRegla' => $item['idRegla']['S'] ?? '',
            'nombreRegla' => $item['nombreRegla']['S'] ?? '',
            'valorDetectado' => (int) ($item['valorDetectado']['N'] ?? 0),
            'limiteOcupacion' => (int) ($item['limiteOcupacion']['N'] ?? 0),
            'mensaje' => $item['mensaje']['S'] ?? '',
            'canalNotificacion' => $item['canalNotificacion']['S'] ?? 'webhook_n8n',
            'destinatario' => $item['destinatario']['S'] ?? '',
            'fechaGeneracion' => $item['fechaGeneracion']['S'] ?? '',
            'estado' => $item['estado']['S'] ?? 'pendiente',
        ];
    }
}
