/**
 * Resolver stub for the backend harness: re-exports the REAL Resolver
 * class as the default export. (Plain node gives `import Resolver from
 * '@forge/resolver'` the whole CJS exports object; the Forge bundler
 * applies __esModule interop and returns `.default`. This stub mirrors
 * the bundler so the harness tests the real class.)
 */
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const real = require('@forge/resolver');

export default real.default;
export const makeResolver = real.makeResolver;
