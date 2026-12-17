import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import { MemberDisabled, EligibilityUnavailable, AlreadyOpen, NoOpenVisit, StorageUnavailable, UnknownQr } from '../../../domain/visit.js';
import { OperationConflict } from '../../../domain/visit.js';
@Catch()
export class AccessErrorsFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    if (error instanceof HttpException) { response.status(error.getStatus()).json(error.getResponse()); return; }
    let status = 500;
    let message = 'No se pudo completar la operacion.';
    if (error instanceof UnknownQr) { status = 404; message = 'QR no valido o reemplazado.'; }
    if (error instanceof MemberDisabled) { status = 403; message = 'El miembro no esta habilitado para ingresar.'; }
    if (error instanceof EligibilityUnavailable) { status = 503; message = 'No se pudo verificar la habilitacion; no se registro el ingreso.'; }
    if (error instanceof AlreadyOpen) { status = 409; message = 'El miembro ya tiene una visita abierta.'; }
    if (error instanceof NoOpenVisit) { status = 409; message = 'El miembro no tiene una visita abierta.'; }
    if (error instanceof StorageUnavailable) { status = 503; message = 'Persistencia no disponible.'; }
    if (error instanceof OperationConflict) { status = 409; message = 'operationId ya usado con otros datos u operador.'; }
    response.status(status).json({ statusCode: status, message });
  }
}
