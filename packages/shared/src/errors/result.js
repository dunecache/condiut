export function ok(value) {
  return { ok: true, value };
}
export function err(error) {
  return { ok: false, error: error.toJSON() };
}
export function isOk(result) {
  return result.ok;
}
//# sourceMappingURL=result.js.map
