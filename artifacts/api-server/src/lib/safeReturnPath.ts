/** A same-site path to come back to after signing in, never another site. */
export function safeReturnPath(value: unknown): string {
  if (typeof value !== "string" || value.length > 512) return "/dashboard";
  if (!value.startsWith("/") || value.startsWith("//") || /[\s\\]/.test(value)) return "/dashboard";
  if (value.startsWith("/api/")) return "/dashboard";
  return value;
}
