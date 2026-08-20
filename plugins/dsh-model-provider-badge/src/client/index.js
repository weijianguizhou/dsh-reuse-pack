/**
 * dsh-model-provider-badge — Client (browser) half.
 *
 * Replaces the official model selector (`conversation.input.model` seat) with
 * one that shows a colored brand badge per provider, so same-named models on
 * different providers (e.g. DeepSeek-official vs OpenCode Go) are never
 * confused.
 *
 * Strategy: the seat is a `single` slot. We register it with a NEGATIVE
 * priority, which shadows the official entry (lowest priority renders). We
 * therefore never touch the official plugin's code — this bundle is a clean,
 * replaceable layer.
 *
 * The model directory is fetched through the same wire the official plugin
 * uses: `connection.api.sessions.models({sessionId})` for the catalog and
 * `connection.api.sessions.selectModel({...})` for selection.
 */
import React from 'react';
import { badgeFor } from './badges.js';
import { CSS } from './styles.js';

export const name = 'dsh-model-provider-badge';

/** Inject the slots registry + locale to place the seat via the standard slot API. */
export const inject = ['slots','locale'];

const NS = 'modelBadge';

const zh = {
  fallback: '选择模型',
  model: '模型',
  statusLoading: '正在刷新模型列表…',
  empty: '没有可用的模型。',
  selectAria: '选择模型，当前 {model}',
  selectGroupAria: '{name}，{count} 个模型',
  provider: '提供商：{name}',
};
const en = {
  fallback: 'Select model',
  model: 'Model',
  statusLoading: 'Refreshing model list…',
  empty: 'No models available.',
  selectAria: 'Select model, current {model}',
  selectGroupAria: '{name}, {count} models',
  provider: 'Provider: {name}',
};
const LOCALES = { zh, en };

// ---- tiny subscription store shared by the trigger and the popup -------------
function createStore() {
  const listeners = new Set();
  let value = { current: null, groups: [], status: 'idle', error: null };
  const store = {
    get() { return value; },
    set(next) {
      value = next;
      for (const fn of [...listeners]) fn();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  return store;
}

function ProviderBadge({ id, label, size = 16 }) {
  const badge = badgeFor(id);
  const svg = {
    __html:
      `<svg viewBox="0 0 24 24" width="${size}" height="${size}" preserveAspectRatio="xMidYMid meet" ` +
      `aria-label="${(label || badge.label || '').replace(/"/g, '')}" role="img">` +
      `<g fill="${badge.color}">` +
      badge.path +
      `</g>` +
      `</svg>`,
  };
  return React.createElement('span', {
    className: 'mpb-badge',
    title: label || badge.label,
    dangerouslySetInnerHTML: svg,
  });
}

function ModelRow({ group, model, selected, onClick, t }) {
  return React.createElement(
    'button',
    {
      type: 'button',
      className: 'mpb-option' + (selected ? ' mpb-selected' : ''),
      role: 'menuitemradio',
      'aria-checked': selected,
      onClick,
      title: model.description ? `${model.name}` : model.name,
    },
    React.createElement(ProviderBadge, { id: group.id, label: group.name }),
    React.createElement('span', { className: 'mpb-optionLabel' },
      React.createElement('span', { className: 'mpb-modelName' }, model.name),
      model.description
        ? React.createElement('span', { className: 'mpb-desc' }, model.description)
        : null,
    ),
    React.createElement(
      'span', { className: 'mpb-check' },
      selected ? React.createElement('span', { className: 'mpb-checkDot' }) : null,
    ),
  );
}

function GroupSection({ group, current, onChoose, t }) {
  const children = [React.createElement(
    'div', { className: 'mpb-groupTitle' },
    React.createElement(ProviderBadge, { id: group.id, label: group.name, size: 14 }),
    React.createElement('span', null, group.name),
    React.createElement('span', { className: 'mpb-groupCount' }, `(${group.models.length})`),
  )];
  for (const model of group.models) {
    const selected = current?.provider === group.id && current?.model === model.id;
    children.push(React.createElement(ModelRow, {
      key: model.id,
      group,
      model,
      selected,
      t,
      onClick: () => onChoose(group, model),
    }));
  }
  return React.createElement('section', { className: 'mpb-group' }, children);
}

/**
 * The model selector component (shadow entry for `conversation.input.model`).
 * Receives the shared store + load/select verbs through the slot inject face.
 */
function ModelSelect({ store, load, select, available, t }) {
  const state = React.useSyncExternalStore(store.subscribe, store.get);
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef(null);
  const triggerRef = React.useRef(null);

  const currentModel = state.current
    ? (state.groups.flatMap((g) => g.models).find((m) => state.current.provider === state.current.provider && m.id === state.current.model) ?? null)
    : null;
  const currentGroup = state.current
    ? state.groups.find((g) => g.id === state.current.provider) ?? null
    : null;
  const label = currentModel?.name ?? t('fallback');

  React.useEffect(() => {
    if (available) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [available]);

  React.useEffect(() => {
    if (!open) return;
    const closeOutside = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [open]);

  if (!available) return null;

  const choose = (g, m) => select({ provider: g.id, model: m.id });

  return React.createElement(
    'div', { className: 'mpb-root', ref: rootRef },
    React.createElement(
      'button',
      {
        type: 'button',
        className: 'mpb-trigger',
        'aria-label': currentModel ? t('selectAria', { model: label }) : t('fallback'),
        'aria-haspopup': 'menu',
        'aria-expanded': open,
        title: label,
        ref: triggerRef,
        onClick: () => { if (open) setOpen(false); else { setOpen(true); load(); } },
      },
      currentGroup
        ? React.createElement(ProviderBadge, { id: currentGroup.id, label: currentGroup.name, size: 14 })
        : null,
      React.createElement('span', { className: 'mpb-triggerLabel' }, label),
      React.createElement('span', { className: 'mpb-chevron', style: open ? { transform: 'rotate(180deg)' } : undefined }, '▾'),
    ),
    open
      ? React.createElement(
          'div', { className: 'mpb-menu', role: 'menu' },
          state.status === 'loading'
            ? React.createElement('div', { className: 'mpb-status' }, t('statusLoading'))
            : state.error
              ? React.createElement('div', { className: 'mpb-error' }, String(state.error))
              : state.groups.length === 0
                ? React.createElement('div', { className: 'mpb-status' }, t('empty'))
                : React.createElement(
                    'div', { className: 'mpb-groups' },
                    state.groups.map((g) => React.createElement(GroupSection, {
                      key: g.id, group: g, current: state.current, onChoose: choose, t,
                    })),
                  ),
        )
      : null,
  );
}

/** @param {import('@deepseek-ai/dsh-client-runtime/client').ClientContext} ctx */
export const apply = (ctx) => {
  // Insert the component stylesheet as a plugin-owned <style> tag; the module
  // loader's claimStyles bookkeeping claims it for this bundle's lifetime.
  ctx.effect(() => {
    const el = document.createElement('style');
    el.dataset.plugin = 'dsh-model-provider-badge';
    el.dataset.pluginCss = 'dsh-model-provider-badge/badges';
    el.textContent = CSS;
    document.head.appendChild(el);
    return () => el.remove();
  }, 'mpb: styles');

  ctx.effect(() => ctx.locale.register(NS, LOCALES), 'mpb: dictionary');
  const t = ctx.locale.bind(NS);

  const connection = ctx.get('connection');
  if (connection === void 0) {
    // No wire → nothing to render; leave the official seat alone.
    return;
  }
  const sessions = connection.api?.sessions;

  const stores = new Map();
  function storeFor(sessionId) {
    let s = stores.get(sessionId);
    if (!s) { s = createStore(); stores.set(sessionId, s); }
    return s;
  }

  const slots = ctx.get('slots');
  ctx.effect(() =>
    slots.inject('conversation.input.model', () =>
      slots.register({
        name: 'conversation.input.model',
        // Negative priority shadows the official single-seat entry.
        priority: -10,
        locale: NS,
        inject: (sessionId) => {
          const store = storeFor(sessionId);
          const available = () => true;
          return {
            available: true,
            store,
            load: () => {
              sessions
                .models({ sessionId })
                .then((r) => {
                  if (r.result.ok) {
                    store.set({ ...r.result.value, status: 'ready', error: null });
                  } else {
                    store.set({ current: null, groups: [], status: 'error', error: `${r.result.error.code}: ${r.result.error.message}` });
                  }
                })
                .catch((e) => store.set({ current: null, groups: [], status: 'error', error: String(e) }));
            },
            select: (selection) =>
              sessions
                .selectModel({
                  sessionId,
                  provider: selection.provider,
                  model: selection.model,
                  ...(selection.reasoningEffort === void 0 ? {} : { reasoningEffort: selection.reasoningEffort }),
                })
                .then((r) => {
                  if (r.result.ok) {
                    const st = store.get();
                    store.set({ ...st, current: r.result.value?.selected ?? { provider: selection.provider, model: selection.model }, status: 'ready', error: null });
                    return true;
                  }
                  return false;
                })
                .catch(() => false),
          };
        },
      }, ModelSelect,),
    ),
    'mpb: shadow model seat',
  );
};
