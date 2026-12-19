import { OrderStatus } from "@prisma/client";
import { AppError } from "../lib/errors.js";

/** Single source of truth for Phase-3 order lifecycle, independent of HTTP/UI. */
const kitchenNext: Partial<Record<OrderStatus, OrderStatus>> = {
  CONFIRMED: OrderStatus.PREPARING,
  PREPARING: OrderStatus.READY,
  READY: OrderStatus.PICKED_UP
};

export function assertKitchenTransition(current: OrderStatus, next: OrderStatus) {
  if (kitchenNext[current] !== next) throw new AppError(409, "INVALID_STATUS_TRANSITION", `Prijelaz ${current} → ${next} nije dopušten.`);
}

export function canCustomerCancel(status: OrderStatus, pickupStart: Date, now = new Date()) {
  return status === OrderStatus.CONFIRMED && now < pickupStart;
}

export function canMarkNoShow(status: OrderStatus) {
  return status === OrderStatus.CONFIRMED || status === OrderStatus.PREPARING || status === OrderStatus.READY;
}
