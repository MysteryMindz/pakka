// Error matching that works in the production build.
//
// Next.js compiles each route with its own copy of a server module, while the services are shared on globalThis (one
// database connection per process). An error thrown by a service created in one route's copy is therefore not an
// `instanceof` the same class as imported by another route: the check fails, and a 401 became a 422 in production
// (found 2026-11-30). Every error class sets `this.name` to a fixed string, so match on that.

/** True when `error` is the named error class, whichever copy of its module created it. */
export function isNamedError<T extends Error = Error>(error: unknown, name: string): error is T {
  return error instanceof Error && error.name === name;
}
