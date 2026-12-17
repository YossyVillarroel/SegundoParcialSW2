<?php
namespace App\Console;
use Illuminate\Console\Command;
use App\Services\EventStore;
class InitializeDynamo extends Command {
    protected $signature = 'analytics:init';
    protected $description = 'Crea la tabla solo si no existe, sin borrar datos';
    public function handle(EventStore $store): int {
        for ($attempt=0; $attempt<30; $attempt++) {
            try { $store->initialize(); $this->info('Tabla DynamoDB disponible; datos conservados.'); return 0; }
            catch (\Throwable) { sleep(2); }
        }
        $this->error('No se pudo inicializar DynamoDB.'); return 1;
    }
}
