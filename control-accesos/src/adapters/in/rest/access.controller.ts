import { Body, Controller, Get, Header, HttpCode, Param, Post, Req, UseGuards, ServiceUnavailableException } from '@nestjs/common';
import { IsString, Matches, IsOptional, IsUUID, IsIn } from 'class-validator';
import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { randomUUID } from 'node:crypto';
import { ConflictException, ServiceUnavailableException as SagaUnavailable } from '@nestjs/common';
import { QrSagaOrchestrator, SagaConflict, SagaCancelled } from '../../../application/qr-saga.js';
import { MongoQrSagaStore } from '../../out/mongo/qr-saga.repository.js';
import { RegisterQrEntry, RegisterQrExit } from '../../../application/qr.js';
import { MongoVisitRepository } from '../../out/mongo/visit.repository.js';
import { KeycloakOperatorGuard, KeycloakAdministratorGuard, type OperatorRequest } from './keycloak.guard.js';
export class QrIssueBody {
  @IsOptional()
  @IsUUID('4')
  sagaId?: string;
  @IsOptional()
  @IsIn(['T2', 'T3'])
  simulateFailureStep?: 'T2' | 'T3';
}
export class QrBody {
  @IsOptional()
  @IsUUID('4')
  operationId?: string;
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  qrCode!: string;
}
export class MemberIdParam {
  @IsString()
  @Matches(/^[1-9][0-9]{0,18}$/)
  miembroId!: string;
}
export class QrSagaParams extends MemberIdParam {
  @IsUUID('4')
  sagaId!: string;
}
@Controller('accesos')
@UseGuards(KeycloakOperatorGuard)
export class AccessController {
  constructor(private readonly entry: RegisterQrEntry, private readonly exit: RegisterQrExit,
    private readonly visits: MongoVisitRepository) {}
  private execute(body: QrBody, request: OperatorRequest, type: 'ingreso' | 'egreso') {
    const task = () => type === 'ingreso' ? this.entry.execute(body.qrCode, request.operator) : this.exit.execute(body.qrCode, request.operator);
    if (!body.operationId) return task(); // Compatibilidad con clientes anteriores.
    if (request.operator.reference.startsWith('sesion:')) throw new BadRequestException('Se necesita una sesion con identificador estable de cuenta.');
    const fingerprint = createHash('sha256').update(JSON.stringify([type, body.qrCode, request.operator.reference])).digest('hex');
    return this.visits.operation(body.operationId, fingerprint, task);
  }
  @Post('ingreso')
  ingreso(@Body() body: QrBody, @Req() request: OperatorRequest) {
    return this.execute(body, request, 'ingreso');
  }
  @Post('egreso')
  @HttpCode(200)
  egreso(@Body() body: QrBody, @Req() request: OperatorRequest) {
    return this.execute(body, request, 'egreso');
  }
}
@Controller('miembros')
@UseGuards(KeycloakAdministratorGuard)
export class MemberQrController {
  constructor(private readonly issue: QrSagaOrchestrator, private readonly sagas: MongoQrSagaStore) {}
  @Post(':miembroId/qr')
  @Header('Cache-Control', 'no-store')
  async issueQr(@Param() params: MemberIdParam, @Body() body: QrIssueBody, @Req() request: OperatorRequest) {
    const sagaId = body?.sagaId ?? randomUUID();
    try {
      return await this.issue.execute(sagaId, params.miembroId, request.operator, {
        simulateFailureStep: body?.simulateFailureStep
      });
    }
    catch (error) {
      const saved = await this.sagas.get(sagaId);
      const response = { sagaId, estado: saved?.state ?? 'PENDING', steps: saved?.steps ?? [], message:
        error instanceof SagaCancelled ? 'Reemplazo cancelado y compensado. El QR anterior sigue vigente.' :
        error instanceof SagaConflict ? 'Conflicto de SAGA o reemplazo pendiente. No se entrega ningun QR.' :
        'Reemplazo sin confirmar. Reintenta con el mismo sagaId.' };
      if (error instanceof SagaConflict || error instanceof SagaCancelled) throw new ConflictException(response);
      throw new SagaUnavailable(response);
    }
  }
  @Get(':miembroId/qr/sagas/:sagaId')
  @Header('Cache-Control', 'no-store')
  async status(@Param() params: QrSagaParams) {
    const saved = await this.sagas.get(params.sagaId);
    if (!saved || saved.miembroId !== params.miembroId) throw new ConflictException('SAGA no disponible para este miembro.');
    return { sagaId: saved._id, miembroId: saved.miembroId, estado: saved.state, steps: saved.steps ?? [] };
  }
}
@Controller('health')
export class HealthController {
  constructor(private readonly visits: MongoVisitRepository) {}
  @Get()
  async health() {
    try { await this.visits.ping(); return { status: 'ok' }; }
    catch { throw new ServiceUnavailableException('Persistencia no disponible.'); }
  }
}
