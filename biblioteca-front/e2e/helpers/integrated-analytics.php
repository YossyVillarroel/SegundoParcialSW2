<?php
// CLI-only scoped evidence/cleanup for the integrated fixture. Never an HTTP route.
require '/app/vendor/autoload.php';
$app=require '/app/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
function canonical($value) {
    if (!is_array($value)) return $value;
    if (!array_is_list($value)) ksort($value);
    return array_map('canonical',$value);
}
try {
    $input=json_decode(stream_get_contents(STDIN),true,32,JSON_THROW_ON_ERROR);
    $store=$app->make(App\Services\EventStore::class);
    if (($input['action'] ?? '')==='snapshot') {
        $items=[];$key=null;
        do {
            $args=['TableName'=>$store->table,'ConsistentRead'=>true];
            if ($key) $args['ExclusiveStartKey']=$key;
            $page=$store->db->scan($args);
            foreach ($page['Items'] ?? [] as $item) $items[$item['pk']['S']]=canonical($item);
            $key=$page['LastEvaluatedKey'] ?? null;
        } while ($key);
        ksort($items);
        echo json_encode(['items'=>count($items),'digest'=>hash('sha256',json_encode($items,JSON_THROW_ON_ERROR)),'occupancy'=>$store->occupancy()],JSON_THROW_ON_ERROR);
        exit;
    }
    $id=$input['visitId'] ?? '';
    if (!preg_match('/^[0-9a-f]{24}$/',$id)) throw new RuntimeException();
    $events=$store->movementEvents();
    $own=array_values(array_filter($events,fn($e)=>$e['visitaId']===$id));
    if (($input['action'] ?? '')==='source') {
        $process=new Symfony\Component\Process\Process(['/opt/analytics/bin/python','-c',
            'import sys,json;sys.path.insert(0,"/app/clustering");from analyze import closed_visits,analyze;p=json.load(sys.stdin);own=[e for e in p["events"] if e["visitaId"]==p["id"]];print(json.dumps({"target_rows":len(closed_visits(own)[0]),"target_events":len(own),"metrics":analyze(p["events"])}))']);
        $process->setInput(json_encode(['id'=>$id,'events'=>$events],JSON_THROW_ON_ERROR));
        $process->setTimeout(40);$process->mustRun();
        echo $process->getOutput();exit;
    }
    if (($input['action'] ?? '')!=='cleanup') throw new RuntimeException();
    $expected=$input['eventIds'] ?? [];
    $actual=array_column($own,'eventId');sort($expected);sort($actual);
    if (count($actual)!==2 || $actual!==$expected || count(array_unique($expected))!==2) throw new RuntimeException();
    $visit=$store->db->getItem(['TableName'=>$store->table,'Key'=>['pk'=>['S'=>'VISIT#'.$id]],'ConsistentRead'=>true])['Item'] ?? [];
    if (($visit['ingreso']['BOOL'] ?? false)!==true || ($visit['egreso']['BOOL'] ?? false)!==true) throw new RuntimeException();
    $deletes=[];
    foreach ($actual as $eventId) $deletes[]=['Delete'=>['TableName'=>$store->table,'Key'=>['pk'=>['S'=>'EVENT#'.$eventId]],
        'ConditionExpression'=>'visitaId = :id','ExpressionAttributeValues'=>[':id'=>['S'=>$id]]]];
    $deletes[]=['Delete'=>['TableName'=>$store->table,'Key'=>['pk'=>['S'=>'VISIT#'.$id]],
        'ConditionExpression'=>'ingreso = :yes AND egreso = :yes','ExpressionAttributeValues'=>[':yes'=>['BOOL'=>true]]]];
    $store->db->transactWriteItems(['TransactItems'=>$deletes]);
    echo json_encode(['removed_events'=>2,'removed_visits'=>1]);
} catch (Throwable) { fwrite(STDERR,'No se pudo verificar o retirar el fixture analitico de forma segura.');exit(1); }
