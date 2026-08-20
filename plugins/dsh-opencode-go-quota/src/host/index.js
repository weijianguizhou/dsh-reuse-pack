/**
 * dsh-opencode-go-quota — Host half (standard Cordis plugin).
 *
 * Scrapes your OpenCode Go dashboard and exposes the three quota windows
 * (5h rolling / weekly / monthly) to the DSH Web UI and Desktop shell.
 *
 * This half:
 *   - defines a `Config` schema (workspaceId / authCookie / timeoutMs / refreshMinutes)
 *   - registers an `opencode-go-quota` settings namespace whose resolved value
 *     carries the latest snapshot, the last error, and a refresh tick
 *   - periodically refreshes the quota and writes the snapshot into that
 *     namespace (the client half reads it through `settingsScope`)
 *   - provides the `opencodeGoQuota` service (consumed by other host plugins)
 *
 * The refresh tick is a host-visible write channel: the client half bumps it
 * (`scope.set('refreshTick', n + 1)`) and the host `watch` callback reacts by
 * scraping again, so a button in the UI can force a refresh through settings
 * alone — no custom RPC needed.
 */
import Schema from '@deepseek-ai/schemastery';
import { queryOpenCodeGoQuota } from './scraper.js';

export const name = 'dsh-opencode-go-quota';

/** Settings namespace; matches `^[a-z][a-z0-9-]*$` (plugin short-name form). */
export const NAMESPACE = 'opencode-go-quota';

export const Config = Schema.object({
  workspaceId: Schema.string()
    .description('Your opencode.ai workspace id.')
    .default(''),
  authCookie: Schema.string()
    .role('secret')
    .description(
      "The `auth` cookie of your opencode.ai browser session — NOT the sk- API key.",
    )
    .default(''),
  timeoutMs: Schema.number().min(1000).default(10000),
  refreshMinutes: Schema.number().min(1).default(5),
  snapshot: Schema.any().default(null),
  lastError: Schema.string().default(''),
  configured: Schema.boolean().default(false),
  refreshTick: Schema.number().default(0),
});

const defaults = { timeoutMs: 10000, refreshMinutes: 5 };

function resolveCredentials(config) {
  const envWs = typeof process !== 'undefined' ? process.env.OPENCODE_GO_WORKSPACE_ID : undefined;
  const envCookie =
    typeof process !== 'undefined' ? process.env.OPENCODE_GO_AUTH_COOKIE : undefined;
  return {
    workspaceId: (config?.workspaceId || envWs || '').trim(),
    authCookie: (config?.authCookie || envCookie || '').trim(),
  };
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {import('@deepseek-ai/schemastery').Inferred<typeof Config>} config
 */
export function apply(ctx, config) {
  const effective = { ...defaults, ...config };
  const state = { snapshot: null, lastError: null, tick: 0, configured: false };

  async function refresh() {
    const { workspaceId, authCookie } = resolveCredentials(effective);
    state.configured = Boolean(workspaceId && authCookie);
    if (!state.configured) {
      state.snapshot = null;
      state.lastError =
        'Missing workspaceId / authCookie. Set them in the plugin config or via OPENCODE_GO_* env.';
      return;
    }
    const r = await queryOpenCodeGoQuota(workspaceId, authCookie, {
      timeoutMs: effective.timeoutMs,
    });
    if (r.success) {
      state.snapshot = {
        updatedAt: new Date().toISOString(),
        workspaceId,
        rolling: r.rolling ?? null,
        weekly: r.weekly ?? null,
        monthly: r.monthly ?? null,
      };
      state.lastError = '';
    } else {
      state.lastError = r.error ?? 'unknown error';
    }
  }

  function publish(scope) {
    return refresh().then(() =>
      scope.update({
        snapshot: state.snapshot,
        lastError: state.lastError,
        configured: state.configured,
      }),
    ).catch(() => {});
  }

  // Wire into the settings capability when it is mounted; without a settings
  // provider the host keeps working (service only), it just cannot sync UI.
  ctx.inject(['settings'], (sctx) => {
    const scope = sctx.settings.register(NAMESPACE, Config, { base: effective });
    scope.watch((next) => {
      const tick = next.refreshTick ?? 0;
      if (tick !== state.tick) {
        state.tick = tick;
        void publish(scope);
      }
    });
    if (typeof setInterval === 'function') {
      const timer = setInterval(() => void publish(scope), effective.refreshMinutes * 60 * 1000);
      sctx.on('dispose', () => clearInterval(timer));
    }
    if (typeof setTimeout === 'function') {
      const boot = setTimeout(() => void publish(scope), 300);
      sctx.on('dispose', () => clearTimeout(boot));
    }
  });

  // Service consumed by other host plugins.
  ctx.provide('opencodeGoQuota', {
    /** Force a refresh. @returns {Promise<object|null>} */
    async refresh() {
      await refresh();
      return state.snapshot;
    },
    /** @returns {object|null} latest snapshot (no network). */
    getSnapshot: () => state.snapshot,
    /** @returns {string|null} */
    getLastError: () => state.lastError || null,
    isConfigured() {
      const { workspaceId, authCookie } = resolveCredentials(effective);
      return Boolean(workspaceId && authCookie);
    },
  });
}