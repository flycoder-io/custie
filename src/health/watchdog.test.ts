import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { startWatchdog } from './watchdog';

// A minimal stand-in for the Slack SocketModeClient: we only need to register
// listeners and drive 'connected' / 'reconnecting' / 'disconnected' events.
function makeSocket() {
  const ee = new EventEmitter();
  return {
    on: (event: 'connected' | 'disconnected' | 'reconnecting', listener: () => void) =>
      ee.on(event, listener),
    fire: (event: 'connected' | 'disconnected' | 'reconnecting') => ee.emit(event),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  // Safety net: the default onUnhealthy calls process.exit(1). Every test
  // injects its own `exit`, but guard the runner in case one doesn't.
  vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('startWatchdog network recovery', () => {
  it('keeps re-checking DNS while the socket stays unhealthy', async () => {
    const socket = makeSocket();
    const checkDnsBroken = vi.fn(async () => true); // network stays down
    const exit = vi.fn();

    startWatchdog({
      socket,
      unhealthyTimeoutMs: 1000,
      startupTimeoutMs: 1000,
      probeIntervalMs: 0,
      checkDnsBroken,
      exit,
    });

    socket.fire('reconnecting'); // network drops

    // Over five unhealthy windows the watchdog must keep probing, not fall
    // silent after the first check.
    await vi.advanceTimersByTimeAsync(5000);

    expect(checkDnsBroken.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(exit).not.toHaveBeenCalled();
  });

  it('exits so launchd respawns once the network recovers after a DNS outage', async () => {
    const socket = makeSocket();
    let dnsBroken = true;
    const exit = vi.fn();

    startWatchdog({
      socket,
      unhealthyTimeoutMs: 1000,
      startupTimeoutMs: 1000,
      probeIntervalMs: 0,
      checkDnsBroken: async () => dnsBroken,
      exit,
    });

    socket.fire('reconnecting'); // network drops

    await vi.advanceTimersByTimeAsync(3000); // several checks while still down
    expect(exit).not.toHaveBeenCalled();

    dnsBroken = false; // network restored (e.g. laptop back online at 4:50am)

    await vi.advanceTimersByTimeAsync(1000); // next check sees healthy DNS
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('stops the unhealthy timer once the socket reconnects', async () => {
    const socket = makeSocket();
    const checkDnsBroken = vi.fn(async () => false); // DNS is fine
    const exit = vi.fn();

    startWatchdog({
      socket,
      unhealthyTimeoutMs: 1000,
      startupTimeoutMs: 1000,
      probeIntervalMs: 0,
      checkDnsBroken,
      exit,
    });

    socket.fire('reconnecting');
    await vi.advanceTimersByTimeAsync(500); // before the window elapses
    socket.fire('connected'); // recovered on its own

    await vi.advanceTimersByTimeAsync(5000);

    expect(exit).not.toHaveBeenCalled();
  });
});
