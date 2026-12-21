// Postojeći F1/manager tipovi ostaju kompatibilni s javnim jelovnikom i manager UI-jem.
export type Role = "CUSTOMER" | "KITCHEN" | "MANAGER";

export type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  createdAt?: string;
};

export type RefItem = { id: string; name: string };

export type Meal = {
  id: string;
  name: string;
  description: string;
  menuDate: string;
  availablePortions: number;
  active: boolean;
  ingredients?: RefItem[];
  allergens?: RefItem[];
  createdAt: string;
  updatedAt: string;
  hasActiveOrders?: boolean;
  archivedAt?: string | null;
  imageUrl?: string | null;
};

export type PaginationMeta = {
  page: number;
  limit: number;
  total: number;
  pages: number;
};

export type PaginatedResponse<T> = {
  items: T[];
  meta: PaginationMeta;
};

export type MenuResponse = PaginatedResponse<Meal> & {
  date: string;
};

export type PickupSlot = {
  id: string;
  startAt: string;
  endAt: string;
  capacity: number;
  reservedOrders: number;
  maxOrderSize: number;
  open: boolean;
  hasActiveOrders?: boolean;
  archivedAt?: string | null;
};

export type OrderStatus = "CONFIRMED" | "PREPARING" | "READY" | "PICKED_UP" | "CANCELLED" | "NO_SHOW";

export type OrderItem = {
  id: string;
  mealId: string;
  quantity: number;
  mealNameSnapshot: string;
};

export type Order = {
  id: string;
  displayCode: string;
  status: OrderStatus;
  totalQuantity: number;
  createdAt: string;
  pickupSlot: PickupSlot;
  items: OrderItem[];
};

export type Notification = { id: string; userId: string; type: string; message: string; channel: "IN_APP" | "SIMULATED_EMAIL"; readAt: string | null; eventKey: string; createdAt: string };