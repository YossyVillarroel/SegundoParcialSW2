import { Module } from '@nestjs/common';
import { MongoClient } from 'mongodb';
import { RegisterEntry, RegisterExit } from './application/access.js';
import { RegisterQrEntry, RegisterQrExit, IssueMemberQr } from './application/qr.js';
import { MongoMemberQrRepository } from './adapters/out/mongo/qr.repository.js';
import { CryptoQrTokens } from './adapters/out/crypto/qr.tokens.js';
import { MongoVisitRepository } from './adapters/out/mongo/visit.repository.js';
import { SpringMemberGateway } from './adapters/out/graphql/member.gateway.js';
import { AccessController, MemberQrController, HealthController } from './adapters/in/rest/access.controller.js';
import { KeycloakOperatorGuard, KeycloakAdministratorGuard } from './adapters/in/rest/keycloak.guard.js';
import { required } from './config.js';
import { RabbitPublisher } from './adapters/out/rabbit.publisher.js';
import { OutboxWorker } from './adapters/out/outbox.worker.js';
import { OutboxRelay } from './application/outbox.js';
import { QrSagaOrchestrator } from './application/qr-saga.js';
import { MongoQrSagaStore } from './adapters/out/mongo/qr-saga.repository.js';
import { SpringQrParticipant } from './adapters/out/graphql/qr-participant.gateway.js';
import { LaravelAnalyticsSagaParticipant } from './adapters/out/http/analytics-saga.gateway.js';
@Module({
  controllers: [AccessController, MemberQrController, HealthController],
  providers: [KeycloakOperatorGuard, KeycloakAdministratorGuard, CryptoQrTokens,
    { provide: MongoQrSagaStore, useFactory: () => new MongoQrSagaStore(
      new MongoClient(required('MONGODB_URI'), { serverSelectionTimeoutMS: 5000 }), required('MONGODB_DATABASE')) },
    { provide: SpringQrParticipant, useFactory: () => new SpringQrParticipant(required('SPRING_QR_SAGA_URL')) },
    { provide: LaravelAnalyticsSagaParticipant, useFactory: () => {
      const url = process.env.MS3_ANALYTICS_URL?.trim();
      return url ? new LaravelAnalyticsSagaParticipant(url) : undefined;
    } },
    { provide: QrSagaOrchestrator, inject: [MongoQrSagaStore, SpringQrParticipant, SpringMemberGateway, LaravelAnalyticsSagaParticipant],
      useFactory: (store: MongoQrSagaStore, participant: SpringQrParticipant, members: SpringMemberGateway, analytics?: LaravelAnalyticsSagaParticipant) =>
        new QrSagaOrchestrator(store, participant, members, required('QR_SAGA_SECRET'), undefined, analytics) },
    { provide: RabbitPublisher, useFactory: () => new RabbitPublisher(required('RABBITMQ_URL')) },
    { provide: OutboxWorker, inject: [MongoVisitRepository, RabbitPublisher],
      useFactory: (store: MongoVisitRepository, publisher: RabbitPublisher) => new OutboxWorker(new OutboxRelay(store, publisher)) },
    { provide: MongoMemberQrRepository, useFactory: () => new MongoMemberQrRepository(
      new MongoClient(required('MONGODB_URI'), { serverSelectionTimeoutMS: 5000 }), required('MONGODB_DATABASE')) },
    { provide: MongoVisitRepository, useFactory: () => new MongoVisitRepository(
      new MongoClient(required('MONGODB_URI'), { serverSelectionTimeoutMS: 5000 }), required('MONGODB_DATABASE')) },
    { provide: SpringMemberGateway, useFactory: () => new SpringMemberGateway(required('SPRING_GRAPHQL_URL')) },
    { provide: RegisterEntry, inject: [MongoVisitRepository, SpringMemberGateway],
      useFactory: (visits: MongoVisitRepository, members: SpringMemberGateway) => new RegisterEntry(visits, members) },
    { provide: RegisterExit, inject: [MongoVisitRepository], useFactory: (visits: MongoVisitRepository) => new RegisterExit(visits) },
    { provide: IssueMemberQr, inject: [MongoMemberQrRepository, CryptoQrTokens, SpringMemberGateway],
      useFactory: (repo: MongoMemberQrRepository, tokens: CryptoQrTokens, members: SpringMemberGateway) => new IssueMemberQr(repo, tokens, members) },
    { provide: RegisterQrEntry, inject: [MongoMemberQrRepository, CryptoQrTokens, RegisterEntry],
      useFactory: (repo: MongoMemberQrRepository, tokens: CryptoQrTokens, entry: RegisterEntry) => new RegisterQrEntry(repo, tokens, entry) },
    { provide: RegisterQrExit, inject: [MongoMemberQrRepository, CryptoQrTokens, RegisterExit],
      useFactory: (repo: MongoMemberQrRepository, tokens: CryptoQrTokens, exit: RegisterExit) => new RegisterQrExit(repo, tokens, exit) }
  ]
})
export class AppModule {}
