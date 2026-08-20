/**
 * dsh-opencode-go-quota — Client (browser) half.
 *
 * Renders an "OpenCode Go Quota" HUD in the conversation composer dock and a
 * card in the plugin-settings section. The Host half owns the
 * `opencode-go-quota` settings namespace: it scrapes the dashboard on an
 * interval and writes `{ snapshot, lastError, configured }` there. This half
 * binds that namespace through `ctx.settingsScope`, reads the resolved value
 * through the `hooks.quota` compartment (bound as `useQuota`), and bumps
 * `refreshTick` on the namespace to ask the Host to scrape again.
 *
 * Bundle purity note: this file is loaded through the DSH client module system
 * (`dsh.client`), so cross-package imports are limited to platform seed words
 * (`react`) plus services injected through `ctx` at apply time.
 */
import { createElement as h, Fragment } from 'react';

export const name = 'dsh-opencode-go-quota';

export const inject = ['slots', 'settingsScope'];

// Namespace must match the Host half.
const NS = 'opencode-go-quota';

/** Window -> human label + short label for the HUD. */
const WINDOWS = [
  { key: 'rolling', label: '5h Rolling', short: '5h', hint: '滚动 5 小时' },
  { key: 'weekly', label: 'Weekly', short: 'Week', hint: '本周' },
  { key: 'monthly', label: 'Monthly', short: 'Month', hint: '本月' },
];

function fmtCountdown(sec) {
  if (sec == null) return '—';
  const d = Math.floor(sec / 86400);
  const hh = Math.floor((sec % 86400) / 3600);
  const mm = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}天 ${hh}小时`;
  if (hh > 0) return `${hh}小时 ${mm}分`;
  return `${mm}分`;
}

const BAR_BG = 'rgba(128,128,128,0.18)';
const BAR_FILL = 'var(--dsh-accent,#4a90d9)';
const BAR_FILL_LOW = 'var(--dsh-danger,#d9534f)';

/** One compact HUD blood-bar. */
function HudBar({ window, data }) {
  const pct = data ? data.percentRemaining : null;
  const fill = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  const low = pct != null && pct < 20;
  return h(
    'span',
    {
      title: `${window.label}: ${pct == null ? '—' : `${pct.toFixed(1)}% 剩余`}` +
        (data && data.resetInSec != null ? ` · ${fmtCountdown(data.resetInSec)} 后重置` : ''),
      style: { display: 'inline-flex', alignItems: 'center', gap: '5px', marginRight: '14px' },
    },
    h('span', { style: { fontSize: '11px', color: 'var(--dsh-text-muted,#888)', width: '34px' } }, window.short),
    h('span', {
      style: {
        display: 'inline-block',
        width: '56px',
        height: '8px',
        borderRadius: '4px',
        background: BAR_BG,
        overflow: 'hidden',
        verticalAlign: 'middle',
      },
    }, h('span', {
      style: {
        display: 'block',
        height: '100%',
        width: `${fill}%`,
        borderRadius: '4px',
        background: low ? BAR_FILL_LOW : BAR_FILL,
        transition: 'width .4s ease',
      },
    })),
    h('span', { style: { fontSize: '11px', color: 'var(--dsh-text-muted,#888)', minWidth: '26px' } },
      pct == null ? '—' : `${pct.toFixed(0)}%`),
  );
}

/** HUD strip mounted on the composer dock, next to the conversation. */
function QuotaHud(props) {
  const { useQuota } = props;
  const snapshot = useQuota((s) => s);
  const value = snapshot?.value ?? {};
  const data = value.snapshot ?? null;
  if (!value.configured || !data) return null;
  return h(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        padding: '4px 10px',
        fontSize: '12px',
        lineHeight: '1.4',
      },
    },
    h('span', { style: { marginRight: '12px', fontSize: '11px', color: 'var(--dsh-text-muted,#888)' } }, 'OpenCode Go'),
    ...WINDOWS.map((w) => h(HudBar, { key: w.key, window: w, data: data[w.key] })),
    data.updatedAt
      ? h('span', { style: { marginLeft: 'auto', fontSize: '10px', color: 'var(--dsh-text-muted,#666)' } },
          new Date(data.updatedAt).toLocaleTimeString())
      : null,
  );
}

/** Settings card (full-width progress bars). */
function QuotaCard(props) {
  const { useQuota, refresh } = props;
  const snapshot = useQuota((s) => s);
  const value = snapshot?.value ?? {};
  const data = value.snapshot ?? null;
  const configured = Boolean(value.configured);
  const error = value.lastError || null;

  return h(
    'div',
    null,
    h(
      'div',
      { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' } },
      h('code', null, 'OpenCode Go 剩余额度'),
      h('button', { onClick: () => refresh(), style: { cursor: 'pointer' } }, '刷新'),
    ),
    !configured
      ? h('p', { style: { color: 'var(--dsh-text-muted,#888)', fontSize: '12px' } },
          '尚未配置 workspaceId / authCookie。请在插件配置里填写，或设置 OPENCODE_GO_* 环境变量。')
      : error && !data
        ? h('p', { style: { color: '#d9534f', fontSize: '12px' } }, `加载失败: ${error}`)
        : data
          ? h(Fragment, null,
              h('div', { style: { color: 'var(--dsh-text-muted,#888)', fontSize: '11px', marginBottom: '8px' } },
                `更新于 ${data.updatedAt ? new Date(data.updatedAt).toLocaleString() : '—'}`),
              ...WINDOWS.map((w) =>
                h(QuotaBar, { key: w.key, window: w, data: data[w.key] }),
              ),
            )
          : h('p', null, '加载中…'),
  );
}

function QuotaBar({ window, data }) {
  const pct = data ? data.percentRemaining : null;
  const fill = pct == null ? 0 : pct;
  return h(
    'div',
    { style: { marginBottom: '10px' } },
    h(
      'div',
      { style: { display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '4px' } },
      h('span', null, window.label),
      h('span', null, pct == null ? '—' : `${pct.toFixed(1)}% 剩余`),
    ),
    h('div', {
      style: {
        height: '8px',
        borderRadius: '4px',
        background: 'var(--dsh-border, #ddd)',
        overflow: 'hidden',
      },
    }, h('div', {
      style: {
        width: `${fill}%`,
        height: '100%',
        borderRadius: '4px',
        background: pct != null && pct < 20 ? 'var(--dsh-danger,#d9534f)' : 'var(--dsh-accent,#4a90d9)',
        transition: 'width .4s ease',
      },
    })),
    h(
      'div',
      { style: { fontSize: '11px', color: 'var(--dsh-text-muted,#888)', marginTop: '2px' } },
      data && data.resetInSec != null ? `重置倒计时: ${fmtCountdown(data.resetInSec)}` : '',
    ),
  );
}

/**
 * @param {import('@deepseek-ai/dsh-client-runtime/client').ClientContext} ctx
 */
export function apply(ctx) {
  const scope = ctx.settingsScope.bind({ namespace: NS });
  const injectFace = () => ({
    hooks: { quota: scope },
    refresh: () => {
      const current = scope.getSnapshot().value?.refreshTick ?? 0;
      void scope.set('refreshTick', current + 1);
    },
  });

  // HUD beside the conversation: composer dock, stats-line family.
  ctx.slots.inject('conversation.composer.dock', () =>
    ctx.slots.register(
      { name: 'conversation.composer.dock', id: 'opencode-go-quota', order: 10, inject: injectFace },
      QuotaHud,
    ),
  );

  // Settings card (kept for configuration visibility).
  ctx.slots.inject('settings.plugin.item', () =>
    ctx.slots.register(
      { name: 'settings.plugin.item', id: 'opencode-go-quota', order: 20, inject: injectFace },
      QuotaCard,
    ),
  );
}