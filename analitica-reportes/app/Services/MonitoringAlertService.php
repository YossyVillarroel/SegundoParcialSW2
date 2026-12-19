<?php
namespace App\Services;

use Illuminate\Support\Str;
use InvalidArgumentException;

class MonitoringAlertService {
    public function __construct(
        private readonly EventStore $store,
        private readonly AnalyticsRepository $repository
    ) {}

    public function listRules(): array {
        return $this->repository->listRules();
    }

    public function createRule(array $input, string $actor): array {
        $limite = isset($input['limiteOcupacion']) ? (int) $input['limiteOcupacion'] : -1;
        if ($limite < 0) {
            throw new InvalidArgumentException('limiteOcupacion debe ser un entero mayor o igual a 0.');
        }

        $condicion = (string) ($input['condicion'] ?? '>=');
        if (!in_array($condicion, ['>=', '>', '<=', '<'], true)) {
            throw new InvalidArgumentException('condicion debe ser una de: >=, >, <=, <.');
        }

        $canal = (string) ($input['canalNotificacion'] ?? 'webhook_n8n');
        if (!in_array($canal, ['email', 'whatsapp', 'webhook_n8n', 'slack'], true)) {
            $canal = 'webhook_n8n';
        }

        $frecuencia = max(1, (int) ($input['frecuenciaMinutos'] ?? 15));
        $nombre = trim((string) ($input['nombre'] ?? ''));
        if ($nombre === '') {
            $nombre = sprintf('Alerta ocupación %s %d', $condicion, $limite);
        }

        $estado = (string) ($input['estado'] ?? 'activa');
        if (!in_array($estado, ['activa', 'inactiva'], true)) {
            $estado = 'activa';
        }

        $now = gmdate('Y-m-d\TH:i:s\Z');
        $rule = [
            'idRegla' => (string) Str::uuid(),
            'nombre' => $nombre,
            'limiteOcupacion' => $limite,
            'condicion' => $condicion,
            'canalNotificacion' => $canal,
            'destinatario' => trim((string) ($input['destinatario'] ?? 'administracion@biblioteca.local')),
            'frecuenciaMinutos' => $frecuencia,
            'estado' => $estado,
            'fechaCreacion' => $now,
            'actualizadoEn' => $now,
            'creadoPor' => $actor,
        ];

        $this->repository->saveRule($rule);
        return $rule;
    }

    public function updateRule(string $id, array $input): ?array {
        $existing = $this->repository->getRule($id);
        if (!$existing) {
            return null;
        }

        if (array_key_exists('nombre', $input) && trim((string) $input['nombre']) !== '') {
            $existing['nombre'] = trim((string) $input['nombre']);
        }
        if (array_key_exists('limiteOcupacion', $input)) {
            $limite = (int) $input['limiteOcupacion'];
            if ($limite < 0) {
                throw new InvalidArgumentException('limiteOcupacion debe ser >= 0.');
            }
            $existing['limiteOcupacion'] = $limite;
        }
        if (array_key_exists('condicion', $input)) {
            $cond = (string) $input['condicion'];
            if (!in_array($cond, ['>=', '>', '<=', '<'], true)) {
                throw new InvalidArgumentException('condicion inválida.');
            }
            $existing['condicion'] = $cond;
        }
        if (array_key_exists('canalNotificacion', $input)) {
            $existing['canalNotificacion'] = (string) $input['canalNotificacion'];
        }
        if (array_key_exists('destinatario', $input)) {
            $existing['destinatario'] = trim((string) $input['destinatario']);
        }
        if (array_key_exists('frecuenciaMinutos', $input)) {
            $existing['frecuenciaMinutos'] = max(1, (int) $input['frecuenciaMinutos']);
        }
        if (array_key_exists('estado', $input)) {
            $estado = (string) $input['estado'];
            if (!in_array($estado, ['activa', 'inactiva'], true)) {
                throw new InvalidArgumentException('estado debe ser activa o inactiva.');
            }
            $existing['estado'] = $estado;
        }

        $existing['actualizadoEn'] = gmdate('Y-m-d\TH:i:s\Z');
        $this->repository->saveRule($existing);
        return $existing;
    }

    public function listAlerts(): array {
        return $this->repository->listAlerts();
    }

    public function evaluateRules(): array {
        $ocupacionActual = $this->store->occupancy();
        $rules = $this->repository->listRules();
        $activeRules = array_values(array_filter($rules, fn (array $r) => ($r['estado'] ?? '') === 'activa'));
        $triggered = [];

        foreach ($activeRules as $rule) {
            $limit = (int) $rule['limiteOcupacion'];
            $cond = (string) ($rule['condicion'] ?? '>=');
            $matched = match ($cond) {
                '>' => $ocupacionActual > $limit,
                '<=' => $ocupacionActual <= $limit,
                '<' => $ocupacionActual < $limit,
                default => $ocupacionActual >= $limit,
            };

            if (!$matched) {
                continue;
            }

            $alert = [
                'idAlerta' => (string) Str::uuid(),
                'idRegla' => $rule['idRegla'],
                'nombreRegla' => $rule['nombre'],
                'valorDetectado' => $ocupacionActual,
                'limiteOcupacion' => $limit,
                'mensaje' => sprintf(
                    'Regla "%s" disparada: ocupación actual (%d) cumple condición %s %d.',
                    $rule['nombre'],
                    $ocupacionActual,
                    $cond,
                    $limit
                ),
                'canalNotificacion' => $rule['canalNotificacion'],
                'destinatario' => $rule['destinatario'],
                'fechaGeneracion' => gmdate('Y-m-d\TH:i:s\Z'),
                'estado' => 'pendiente',
            ];

            $this->repository->saveAlert($alert);
            $triggered[] = $alert;
        }

        return [
            'ocupacionActual' => $ocupacionActual,
            'reglasActivasEvaluadas' => count($activeRules),
            'alertasDisparadasCount' => count($triggered),
            'hayAlertas' => count($triggered) > 0,
            'alertasDisparadas' => $triggered,
            'evaluadoEn' => gmdate('Y-m-d\TH:i:s\Z'),
        ];
    }
}
