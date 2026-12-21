import type { OrderStatus } from "../types";

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  CONFIRMED: "POTVRĐENO",
  PREPARING: "U PRIPREMI",
  READY: "SPREMNO",
  PICKED_UP: "PREUZETO",
  CANCELLED: "OTKAZANO",
  NO_SHOW: "NIJE PREUZETO",
};

export function statusLabel(status: OrderStatus): string {
  return ORDER_STATUS_LABELS[status];
}

export function statusBadgeClass(status: OrderStatus): string {
  if (status === "READY" || status === "PICKED_UP") {
    return "order-status order-status--success";
  }

  if (status === "CANCELLED" || status === "NO_SHOW") {
    return "order-status order-status--danger";
  }

  return "order-status";
}

export function notificationBadgeClass(type: string): string {
  const status = type.replace(/^ORDER_/, "");

  return status in ORDER_STATUS_LABELS
    ? statusBadgeClass(status as OrderStatus)
    : "order-status";
}

export function localizeStatusText(text: string): string {
  return text.replace(
    /\b(CONFIRMED|PREPARING|READY|PICKED_UP|CANCELLED|NO_SHOW)\b/g,
    value => statusLabel(value as OrderStatus)
  );
}

export function notificationLabel(type: string): string {
  if (type === "ORDER_CONFIRMATION_EMAIL") {
    return "POTVRDA NARUDŽBE";
  }

  const status = type.replace(/^ORDER_/, "");

  if (status in ORDER_STATUS_LABELS) {
    return statusLabel(status as OrderStatus);
  }

  return localizeStatusText(type.replaceAll("_", " "));
}