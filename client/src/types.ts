export type Role="CUSTOMER"|"KITCHEN"|"MANAGER"; export type User={id:string;name:string;email:string;role:Role;createdAt?:string};
export type RefItem={id:string;name:string}; export type Meal={id:string;name:string;description:string;menuDate:string;availablePortions:number;active:boolean;ingredients?:RefItem[];allergens?:RefItem[];createdAt:string;updatedAt:string}; export type MenuResponse={date:string;items:Meal[]};
export type PickupSlot={id:string;startAt:string;endAt:string;capacity:number;reservedOrders:number;maxOrderSize:number;open:boolean};
