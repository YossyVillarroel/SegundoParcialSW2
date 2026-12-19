<?php
namespace App\Services;

use Aws\Exception\AwsException;
use InvalidArgumentException;

class QrSagaAnalyticsService {
    public function __construct(private readonly EventStore $store) {}

    public function status(string $sagaId): ?array {
        $result = $this->store->db->getItem([
            'TableName' => $this->store->table,
            'Key' => ['pk' => ['S' => 'SAGA#' . $sagaId]],
            'ConsistentRead' => true,
        ]);
        $item = $result['Item'] ?? null;
        return $item ? $this->mapItem($item) : null;
    }

    public function register(string $sagaId, string $miembroId, string $actor): array {
        if (trim($sagaId) === '' || trim($miembroId) === '') {
            throw new InvalidArgumentException('sagaId y miembroId son obligatorios.');
        }

        $existing = $this->status($sagaId);
        if ($existing !== null) {
            if ($existing['miembroId'] !== $miembroId) {
                throw new \DomainException('CONFLICT: sagaId ya está asociado a otro miembro.');
            }
            if ($existing['estado'] === 'COMPENSATED') {
                throw new \DomainException('CONFLICT: la SAGA ya fue compensada previamente.');
            }
            return $existing;
        }

        $now = gmdate('Y-m-d\TH:i:s\Z');
        $item = [
            'pk' => ['S' => 'SAGA#' . $sagaId],
            'entityType' => ['S' => 'QR_SAGA'],
            'sagaId' => ['S' => $sagaId],
            'miembroId' => ['S' => $miembroId],
            'estado' => ['S' => 'RECORDED'],
            'registradoPor' => ['S' => $actor],
            'fechaRegistro' => ['S' => $now],
            'actualizadoEn' => ['S' => $now],
        ];

        try {
            $this->store->db->transactWriteItems([
                'TransactItems' => [
                    [
                        'Put' => [
                            'TableName' => $this->store->table,
                            'Item' => $item,
                            'ConditionExpression' => 'attribute_not_exists(pk)',
                        ],
                    ],
                    [
                        'Update' => [
                            'TableName' => $this->store->table,
                            'Key' => ['pk' => ['S' => 'METRIC#qr_reemplazos']],
                            'UpdateExpression' => 'ADD totalEmitidosReemplazados :one SET actualizadoEn = :now',
                            'ExpressionAttributeValues' => [
                                ':one' => ['N' => '1'],
                                ':now' => ['S' => $now],
                            ],
                        ],
                    ],
                ],
            ]);
        } catch (AwsException $e) {
            if ($e->getAwsErrorCode() !== 'TransactionCanceledException') {
                throw $e;
            }
            $saved = $this->status($sagaId);
            if ($saved && $saved['miembroId'] === $miembroId && $saved['estado'] === 'RECORDED') {
                return $saved;
            }
            throw new \DomainException('CONFLICT: estado inconsistente para la SAGA en MS3.');
        }

        return $this->mapItem($item);
    }

    public function compensate(string $sagaId, ?string $miembroId, string $actor): array {
        if (trim($sagaId) === '') {
            throw new InvalidArgumentException('sagaId es obligatorio.');
        }

        $now = gmdate('Y-m-d\TH:i:s\Z');
        $existing = $this->status($sagaId);

        if ($existing === null) {
            $tombstone = [
                'pk' => ['S' => 'SAGA#' . $sagaId],
                'entityType' => ['S' => 'QR_SAGA'],
                'sagaId' => ['S' => $sagaId],
                'miembroId' => ['S' => (string) ($miembroId ?? '')],
                'estado' => ['S' => 'COMPENSATED'],
                'registradoPor' => ['S' => $actor],
                'fechaRegistro' => ['S' => $now],
                'actualizadoEn' => ['S' => $now],
            ];
            $this->store->db->putItem([
                'TableName' => $this->store->table,
                'Item' => $tombstone,
            ]);
            return $this->mapItem($tombstone);
        }

        if ($miembroId !== null && $miembroId !== '' && $existing['miembroId'] !== '' && $existing['miembroId'] !== $miembroId) {
            throw new \DomainException('CONFLICT: sagaId pertenece a otro miembro.');
        }

        if ($existing['estado'] === 'COMPENSATED') {
            return $existing;
        }

        $this->store->db->transactWriteItems([
            'TransactItems' => [
                [
                    'Update' => [
                        'TableName' => $this->store->table,
                        'Key' => ['pk' => ['S' => 'SAGA#' . $sagaId]],
                        'ConditionExpression' => 'estado = :recorded',
                        'UpdateExpression' => 'SET estado = :comp, actualizadoEn = :now, compensadoPor = :actor',
                        'ExpressionAttributeValues' => [
                            ':recorded' => ['S' => 'RECORDED'],
                            ':comp' => ['S' => 'COMPENSATED'],
                            ':now' => ['S' => $now],
                            ':actor' => ['S' => $actor],
                        ],
                    ],
                ],
                [
                    'Update' => [
                        'TableName' => $this->store->table,
                        'Key' => ['pk' => ['S' => 'METRIC#qr_reemplazos']],
                        'UpdateExpression' => 'ADD totalEmitidosReemplazados :negOne SET actualizadoEn = :now',
                        'ExpressionAttributeValues' => [
                            ':negOne' => ['N' => '-1'],
                            ':now' => ['S' => $now],
                        ],
                    ],
                ],
            ],
        ]);

        return $this->status($sagaId) ?? array_merge($existing, ['estado' => 'COMPENSATED', 'actualizadoEn' => $now]);
    }

    private function mapItem(array $item): array {
        return [
            'sagaId' => $item['sagaId']['S'] ?? '',
            'miembroId' => $item['miembroId']['S'] ?? '',
            'estado' => $item['estado']['S'] ?? 'RECORDED',
            'registradoPor' => $item['registradoPor']['S'] ?? '',
            'fechaRegistro' => $item['fechaRegistro']['S'] ?? '',
            'actualizadoEn' => $item['actualizadoEn']['S'] ?? '',
        ];
    }
}
