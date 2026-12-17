<?php
namespace App\Services;
use Symfony\Component\Process\Process;

class VisitPatterns {
    public function calculate(EventStore $store): array {
        $events=$store->movementEvents();
        $process=new Process(['/opt/analytics/bin/python',base_path('clustering/analyze.py')]);
        $process->setTimeout(40);
        $process->setInput(json_encode($events,JSON_THROW_ON_ERROR));
        $process->mustRun();
        $body=json_decode($process->getOutput(),true,32,JSON_THROW_ON_ERROR);
        if (!in_array($body['estado'] ?? null,['listo','datos_insuficientes'],true)) throw new \RuntimeException();
        return $body;
    }
}
