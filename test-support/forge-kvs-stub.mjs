/**
 * In-memory KVS stub for the backend harness.
 */
const store = new Map();

export const kvs = {
  get: async (key) => (store.has(key) ? store.get(key) : null),
  set: async (key, value) => {
    store.set(key, value);
  },
  delete: async (key) => {
    store.delete(key);
  },
  _store: store,
};
