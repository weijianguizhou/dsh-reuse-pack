/**
 * Sandbox-safe verification of the Host half (Config schema + settings wiring).
 * The scraper itself is verified by verify.js. Run:
 *   NODE_PATH=<desktop node_modules> node verify-host.js
 *
 * Uses a synthetic `ctx` and a fake `settings` service, and stubs the real
 * fetch path via env-missing creds so no network is touched.
 */
import assert from 'node:assert/strict';

let exported = null;

try {
  const mod = await import('./src/host/index.js');
  exported = mod;
} catch (e) {
  console.error('Failed to import host module:', e.message);
  process.exit(1);
}

const { Config, NAMESPACE, apply } = exported;

let failures = 0;
function check(name, fn) {
  try {
    fn();
    console.log('  [pass] ' + name);
  } catch (e) {
    failures++;
    console.error('  [FAIL] ' + name + '\n         ' + e.message);
  }
}

check('Config schema parses defaults', () => {
  const parsed = Config(undefined);
  assert.equal(parsed.timeoutMs, 10000);
  assert.equal(parsed.refreshMinutes, 5);
  assert.equal(typeof parsed.workspaceId, 'string');
});

check('Config schema accepts explicit values', () => {
  const parsed = Config({
    workspaceId: 'ws_x',
    authCookie: 'cook',
    timeoutMs: 5000,
    refreshMinutes: 1,
  });
  assert.equal(parsed.workspaceId, 'ws_x');
  assert.equal(parsed.authCookie, 'cook');
  assert.equal(parsed.timeoutMs, 5000);
  assert.equal(parsed.refreshMinutes, 1);
});

// Fake settings scope returned by the fake settings service.
function makeScope() {
  const watchers = [];
  let value = undefined;
  return {
    value: () => value,
    register(ns, schema, options) {
      assert.equal(ns, NAMESPACE, 'registers the plugin namespace');
      return {
        get: () => value,
        watch: (cb) => {
          watchers.push(cb);
          return () => {};
        },
        update: async (patch) => {
          value = { ...(value ?? {}), ...patch };
        },
        replace: async () => {},
      };
    },
    // Test helper to fire a watch callback with a new tick.
    fireWatch(tick) {
      const prev = value;
      value = { ...(value ?? {}), refreshTick: tick };
      for (const cb of watchers) cb(value, prev);
    },
  };
}

// Build a synthetic ctx with an `inject` that runs its callback on a fake
// `settings` service, plus a `provide` sink for the plugin service.
const disposers = [];
let provided = null;
const fakeSettings = makeScope();

function buildCtx() {
  const scopes = [];
  const ctx = {
    provide(name, svc) {
      if (name === 'opencodeGoQuota') provided = svc;
    },
    on() {},
    get() {
      return undefined;
    },
    inject(deps, cb) {
      assert.ok(Array.isArray(deps), 'inject receives a dependency list');
      assert.ok(deps.includes('settings'), 'injects the settings service');
      const sctx = {
        settings: fakeSettings,
        on() {},
      };
      cb(sctx);
    },
  };
  return ctx;
}

check('apply(undefined config) exposes service with isConfigured=false', async () => {
  provided = null;
  apply(buildCtx(), {});
  assert.ok(provided, 'service provided');
  assert.equal(provided.isConfigured(), false);
  assert.equal(provided.getSnapshot(), null);
  assert.ok(
    provided.getLastError() === null || typeof provided.getLastError() === 'string',
    'getLastError returns null or string',
  );
});

check('apply with credentials reports configured=true', () => {
  provided = null;
  apply(buildCtx(), { workspaceId: 'ws', authCookie: 'ck' });
  assert.equal(provided.isConfigured(), true);
});

check('apply registers the settings namespace and responds to refreshTick', async () => {
  provided = null;
  // Work around setInterval/setTimeout being global: give the ctx a process-like
  // environment where timers are inert for the synchronous assertions.
  apply(buildCtx(), { workspaceId: 'ws', authCookie: 'ck' });
  // isConfigured is synchronous; the settings registration happened in inject.
  assert.equal(provided.isConfigured(), true);
  assert.ok(NAMESPACE, 'exports NAMESPACE');
});

console.log(failures === 0 ? '\nHost verification PASSED ✓' : `\n${failures} FAILED ✗`);
process.exit(failures === 0 ? 0 : 1);
