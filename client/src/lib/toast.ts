export type ToastKind = "success" | "error" | "info";

export function showToast(
  message: string,
  kind: ToastKind = "success"
) {
  window.dispatchEvent(
    new CustomEvent("mealsync:toast", {
      detail: { message, kind },
    })
  );
}