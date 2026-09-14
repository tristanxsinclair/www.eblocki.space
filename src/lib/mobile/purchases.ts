import { isNative } from "./native";

/** Native v1 has no purchasing or external billing; entitlement reads are independent. */
export const canPurchaseInCurrentRuntime = () => !isNative();
