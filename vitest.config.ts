import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';

// Redirect the XDG config root to a temp dir so tests that write
// automations.yml never touch the real ~/.config/custie. paths.ts reads
// XDG_CONFIG_HOME into a const at import time, so it must be set here (before
// any module loads). Force the default profile so we don't inherit a
// CUSTIE_PROFILE from the surrounding shell. File parallelism is disabled so
// the two suites that share the temp automations.yml can't race.
const TEST_CONFIG_HOME = join(tmpdir(), 'custie-test-config');

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    fileParallelism: false,
    env: {
      XDG_CONFIG_HOME: TEST_CONFIG_HOME,
      CUSTIE_PROFILE: 'default',
    },
  },
});
