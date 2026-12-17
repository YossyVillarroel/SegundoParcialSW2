<?php
namespace App\Console;
use App\Services\EventStore;
use Illuminate\Console\Command;
use PhpAmqpLib\Connection\AMQPStreamConnection;
use PhpAmqpLib\Message\AMQPMessage;
use PhpAmqpLib\Exception\AMQPTimeoutException;
class ConsumeAccess extends Command {
    protected $signature = 'analytics:consume';
    protected $description = 'Proyecta eventos de acceso con ACK posterior al commit DynamoDB';
    public function handle(EventStore $store): int {
        $running = true;
        pcntl_async_signals(true);
        pcntl_signal(SIGTERM, function () use (&$running) { $running=false; });
        pcntl_signal(SIGINT, function () use (&$running) { $running=false; });
        while ($running) {
            $connection = null;
            try {
                $connection = new AMQPStreamConnection(config('analytics.rabbit_host'), 5672,
                    config('analytics.rabbit_user'), config('analytics.rabbit_password'), '/',
                    false, 'AMQPLAIN', null, 'en_US', 5, 35, null, false, 10);
                $channel = $connection->channel();
                $channel->queue_declare(config('analytics.queue'), true, true, false, false);
                $channel->basic_qos(null, 1, null);
                $channel->basic_consume(config('analytics.queue'), '', false, false, false, false,
                    function (AMQPMessage $message) use ($store) {
                        try {
                            $event = json_decode($message->getBody(), true, 16, JSON_THROW_ON_ERROR);
                            if (!is_array($event)) throw new \InvalidArgumentException();
                            $store->record($event);
                            $message->ack();
                        } catch (\Throwable) {
                            $this->warn('Evento no confirmado; permanece en cola para reintento.');
                            sleep(1);
                            $message->nack(true);
                        }
                    });
                $this->info('Consumidor conectado; confirmacion manual activa.');
                while ($running && $channel->is_consuming()) {
                    try { $channel->wait(null, false, 1); } catch (AMQPTimeoutException) {}
                }
            } catch (\Throwable) {
                $this->warn('Dependencia no disponible; se reconectara sin descartar mensajes.');
                if ($running) sleep(2);
            } finally { if ($connection) try { $connection->close(); } catch (\Throwable) {} }
        }
        return 0;
    }
}
