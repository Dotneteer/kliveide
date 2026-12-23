/** The names a core exports */
export function exportNamesOf(module: WebAssembly.Module): Set<string> {
  return new Set(WebAssembly.Module.exports(module).map((e) => e.name));
}
