<?php
namespace App\Services;
use Aws\DynamoDb\DynamoDbClient;
use Aws\Exception\AwsException;
use InvalidArgumentException;

class EventStore {
    public readonly DynamoDbClient $db;
    public readonly string $table;
    public function __construct() {
        $this->table = config('analytics.table');
        $this->db = new DynamoDbClient(['version'=>'latest', 'region'=>config('analytics.region'),
            'endpoint'=>config('analytics.endpoint'), 'credentials'=>[
                'key'=>config('analytics.key'), 'secret'=>config('analytics.secret')],
            'http'=>['connect_timeout'=>3, 'timeout'=>10], 'retries'=>2]);
    }
    public function initialize(): void {
        try { $this->db->describeTable(['TableName'=>$this->table]); }
        catch (AwsException $e) {
            if ($e->getAwsErrorCode() !== 'ResourceNotFoundException') throw $e;
            $this->db->createTable(['TableName'=>$this->table, 'BillingMode'=>'PAY_PER_REQUEST',
                'KeySchema'=>[['AttributeName'=>'pk','KeyType'=>'HASH']],
                'AttributeDefinitions'=>[['AttributeName'=>'pk','AttributeType'=>'S']]]);
        }
        $this->db->waitUntil('TableExists', ['TableName'=>$this->table]);
    }
    public function record(array $event): void {
        $keys = array_keys($event); sort($keys);
        if ($keys !== ['eventId','fecha','tipo','visitaId'] ||
            !is_string($event['eventId']) || !preg_match('/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i', $event['eventId']) ||
            !is_string($event['visitaId']) || !preg_match('/^[0-9a-f]{24}$/i', $event['visitaId']) ||
            !in_array($event['tipo'], ['IngresoConfirmado','EgresoConfirmado'], true) ||
            !is_string($event['fecha']) || !preg_match('/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/', $event['fecha'])) {
            throw new InvalidArgumentException('Evento no valido');
        }
        $item = ['pk'=>['S'=>'EVENT#'.$event['eventId']]];
        foreach ($event as $key=>$value) $item[$key]=['S'=>$value];
        $flag = $event['tipo'] === 'IngresoConfirmado' ? 'ingreso' : 'egreso';
        try {
            $this->db->transactWriteItems(['TransactItems'=>[
                ['Put'=>['TableName'=>$this->table, 'Item'=>$item, 'ConditionExpression'=>'attribute_not_exists(pk)']],
                ['Update'=>['TableName'=>$this->table, 'Key'=>['pk'=>['S'=>'VISIT#'.$event['visitaId']]],
                    'UpdateExpression'=>'SET #flag = :yes', 'ExpressionAttributeNames'=>['#flag'=>$flag],
                    'ExpressionAttributeValues'=>[':yes'=>['BOOL'=>true]]]]
            ]]);
        } catch (AwsException $e) {
            if ($e->getAwsErrorCode() !== 'TransactionCanceledException') throw $e;
            $saved = $this->db->getItem(['TableName'=>$this->table, 'Key'=>['pk'=>$item['pk']], 'ConsistentRead'=>true])['Item'] ?? null;
            if ($saved !== $item) {
                // AWS puede devolver los atributos en distinto orden.
                if ($saved === null || $saved != $item) throw $e;
            }
        }
    }
    public function movementEvents(): array {
        $events=[]; $key=null;
        do {
            $args=['TableName'=>$this->table,'ConsistentRead'=>true,
                'FilterExpression'=>'begins_with(pk, :prefix)',
                'ExpressionAttributeValues'=>[':prefix'=>['S'=>'EVENT#']],
                'ProjectionExpression'=>'eventId, visitaId, tipo, fecha'];
            if ($key) $args['ExclusiveStartKey']=$key;
            $page=$this->db->scan($args);
            foreach ($page['Items'] ?? [] as $item) {
                $event=[];
                foreach (['eventId','visitaId','tipo','fecha'] as $field) $event[$field]=$item[$field]['S'] ?? null;
                $events[]=$event;
                if (count($events)>50000) throw new \RuntimeException('Limite de eventos para analisis local');
            }
            $key=$page['LastEvaluatedKey'] ?? null;
        } while ($key);
        return $events;
    }
    public function occupancy(): int {
        $count = 0; $key = null;
        do {
            $args = ['TableName'=>$this->table, 'ConsistentRead'=>true, 'Select'=>'COUNT',
                'FilterExpression'=>'begins_with(pk, :prefix) AND ingreso = :yes AND (attribute_not_exists(egreso) OR egreso = :no)',
                'ExpressionAttributeValues'=>[':prefix'=>['S'=>'VISIT#'], ':yes'=>['BOOL'=>true], ':no'=>['BOOL'=>false]]];
            if ($key) $args['ExclusiveStartKey']=$key;
            $page = $this->db->scan($args);
            $count += $page['Count']; $key = $page['LastEvaluatedKey'] ?? null;
        } while ($key);
        return $count;
    }
}
