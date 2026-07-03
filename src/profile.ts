/**
 * A Custie profile identifies an independent instance — its own config,
 * database, automations, logs, and system service. The active profile is read
 * from the `CUSTIE_PROFILE` environment variable, which `cli.ts` populates from
 * the `--profile` flag before dispatching any command.
 *
 * The `default` profile keeps the original flat paths (`~/.config/custie/…`)
 * so existing single-instance installs keep working with no migration.
 */

import { AsyncLocalStorage } from 'node:async_hooks';

const PROFILE_PATTERN = /^[a-z0-9][a-z0-9-]*$/;

export const DEFAULT_PROFILE = 'default';

/**
 * Per-request profile override. The dashboard serves multiple profiles from a
 * single process, so it can't rely on the process-wide `CUSTIE_PROFILE`. Each
 * request runs inside `runWithProfile()`, and `getProfile()` prefers the value
 * bound to the current async context. `AsyncLocalStorage` keeps the binding
 * intact across `await` boundaries, so concurrent requests never leak into each
 * other the way mutating `process.env` would.
 */
const profileStore = new AsyncLocalStorage<string>();

/**
 * Run `fn` with `profile` bound as the active profile for the duration of the
 * async call, including anything it `await`s. Everything downstream that calls
 * `getProfile()` (paths, channels, automations, session store) resolves to this
 * profile. Validates the name up front.
 */
export function runWithProfile<T>(profile: string, fn: () => T): T {
  return profileStore.run(validateProfile(profile), fn);
}

function validateProfile(raw: string | undefined): string {
  const name = raw?.trim();
  if (!name || name === DEFAULT_PROFILE) return DEFAULT_PROFILE;
  if (!PROFILE_PATTERN.test(name)) {
    throw new Error(
      `Invalid profile name: "${name}". Use lowercase letters, digits, and hyphens (must start with a letter or digit).`,
    );
  }
  return name;
}

/**
 * Resolve the active profile name. Prefers a per-request binding set via
 * `runWithProfile()`, then `CUSTIE_PROFILE`, then `default`. Throws on a name
 * that isn't filesystem- and service-label-safe.
 */
export function getProfile(): string {
  const bound = profileStore.getStore();
  if (bound) return bound;
  return validateProfile(process.env['CUSTIE_PROFILE']);
}

export function isDefaultProfile(): boolean {
  return getProfile() === DEFAULT_PROFILE;
}
