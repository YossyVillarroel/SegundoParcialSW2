export interface Visit {
  id: string;
  miembroId: string;
  entrada: Date;
  salida: Date | null;
  abierta: boolean;
  operadorIngreso: string;
  operadorEgreso: string | null;
}
export class MemberDisabled extends Error {}
export class EligibilityUnavailable extends Error {}
export class AlreadyOpen extends Error {}
export class NoOpenVisit extends Error {}
export class StorageUnavailable extends Error {}

export class UnknownQr extends Error {}
export class OperationConflict extends Error {}
