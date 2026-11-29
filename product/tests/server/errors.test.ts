import { describe, expect, it } from 'vitest';
import { authErrorResponse } from '../../src/server/auth';
import { AuthError } from '../../src/server/auth-store';
import { isNamedError } from '../../src/server/errors';

/**
 * In the production build each route has its own copy of a server module, so an error can come from a different copy
 * of its class than the one a route imports (found 2026-11-30: a wrong password answered 422 instead of 401).
 * This stands in for that second copy.
 */
class AuthErrorFromAnotherCopy extends Error {
  constructor(readonly status: number, message: string, readonly reason?: string, readonly retryAfterSeconds?: number) {
    super(message);
    this.name = 'AuthError';
  }
}

describe('errors from another copy of a module (production build)', () => {
  it('matches by name, not by class identity', () => {
    const foreign = new AuthErrorFromAnotherCopy(401, 'Wrong username or password.');
    expect(foreign instanceof AuthError).toBe(false); // what broke in production
    expect(isNamedError(foreign, 'AuthError')).toBe(true);
    expect(isNamedError(new Error('x'), 'AuthError')).toBe(false);
    expect(isNamedError({ name: 'AuthError' }, 'AuthError')).toBe(false); // not an Error at all
  });

  it('keeps the status, reason and Retry-After of an auth error from another copy', async () => {
    const wrong = authErrorResponse(new AuthErrorFromAnotherCopy(401, 'Wrong username or password.'));
    expect(wrong.status).toBe(401);
    const locked = authErrorResponse(new AuthErrorFromAnotherCopy(429, 'Too many attempts.', 'locked', 900));
    expect(locked.status).toBe(429);
    expect(locked.headers.get('Retry-After')).toBe('900');
    expect(await locked.json()).toMatchObject({ reason: 'locked', retryAfterSeconds: 900 });
  });
});
