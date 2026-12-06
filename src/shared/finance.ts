import type { PaymentStatus } from "./types.js";

export function derivePaymentStatus(
  total: number,
  pagado: number,
): PaymentStatus {
  if (total - pagado <= 0.001) return "LIQUIDADA";
  if (pagado > 0.001) return "PARCIALMENTE_PAGADA";
  return "PENDIENTE";
}
