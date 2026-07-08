import { spawn } from 'node:child_process';

export interface RunScriptAutomationOpts {
  name: string;
  script: string;
  cwd: string;
  timeoutMs?: number;
}

// Scripts are quick deterministic checks (e.g. "is X still connected?"), not
// open-ended agent work — 2 minutes is generous headroom before we assume
// something hung.
const DEFAULT_TIMEOUT_MS = 120_000;
const KILL_GRACE_MS = 5_000;

/**
 * Runs a plain shell script directly — no Claude subprocess involved. Used for
 * scheduled automations that are deterministic checks where spawning an agent
 * would be unnecessary cost/latency. The script is responsible for its own
 * conditional Slack posting (e.g. via `custie slack post`); this runner only
 * executes it and logs the outcome.
 */
export function runScriptAutomation(opts: RunScriptAutomationOpts): Promise<void> {
  const { name, script, cwd, timeoutMs = DEFAULT_TIMEOUT_MS } = opts;

  return new Promise((resolve, reject) => {
    const child = spawn('/bin/bash', [script], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      console.warn(`[automation] ${name}: script exceeded ${timeoutMs / 1000}s — killing`);
      child.kill('SIGTERM');
      setTimeout(() => {
        if (!child.killed) child.kill('SIGKILL');
      }, KILL_GRACE_MS).unref();
    }, timeoutMs);
    timeoutHandle.unref();

    child.stdout.on('data', (data: Buffer) => {
      stdout += data.toString();
    });
    child.stderr.on('data', (data: Buffer) => {
      stderr += data.toString();
    });

    child.on('error', (err) => {
      clearTimeout(timeoutHandle);
      reject(new Error(`failed to spawn script "${script}": ${err.message}`));
    });

    child.on('close', (code) => {
      clearTimeout(timeoutHandle);
      if (stdout.trim()) console.log(`[automation] ${name} stdout: ${stdout.trim()}`);
      if (stderr.trim()) console.warn(`[automation] ${name} stderr: ${stderr.trim()}`);

      if (timedOut) {
        reject(new Error(`script timed out after ${timeoutMs / 1000}s`));
      } else if (code !== 0) {
        reject(new Error(`script exited with code ${code}: ${stderr.trim()}`));
      } else {
        resolve();
      }
    });
  });
}
