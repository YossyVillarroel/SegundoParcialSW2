<?php
// Diagnóstico CLI para el smoke. No hay ruta HTTP ni se imprimen credenciales.
require __DIR__.'/../vendor/autoload.php';
$app = require __DIR__.'/../bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
try {
    $input=json_decode(stream_get_contents(STDIN),true,16,JSON_THROW_ON_ERROR);
    $store=$app->make(App\Services\EventStore::class);
    $items=[];
    foreach ($input['keys'] ?? [] as $key) {
        $items[$key]=$store->db->getItem(['TableName'=>$store->table,
            'Key'=>['pk'=>['S'=>$key]],'ConsistentRead'=>true])['Item'] ?? null;
    }
    echo json_encode(['items'=>$items,'ocupacion'=>$store->occupancy()],JSON_THROW_ON_ERROR);
} catch (Throwable) { fwrite(STDERR,'No se pudo consultar la proyeccion.'); exit(1); }
