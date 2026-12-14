/**
 * ESM loader for the backend harness: redirects Forge imports to local
 * stubs so the real resolvers can run in plain node.
 */
export async function resolve(specifier, context, nextResolve) {
  if (specifier === '@forge/api') {
    return { url: new URL('./forge-api-stub.mjs', import.meta.url).href, shortCircuit: true };
  }
  if (specifier === '@forge/kvs') {
    return { url: new URL('./forge-kvs-stub.mjs', import.meta.url).href, shortCircuit: true };
  }
  if (specifier === '@forge/resolver') {
    return { url: new URL('./forge-resolver-stub.mjs', import.meta.url).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
