/**
 * dsh-model-provider-badge — Host half.
 *
 * A pure-UI enhancement bundle: it shadows the official model-selector seat
 * (`conversation.input.model`) via a lower slot priority, replacing it with a
 * model picker that shows a colored brand badge per provider. The browser half
 * ships via `./client` (prebuilt by `scripts/build-client.mjs`).
 *
 * This host half has no behavior — it exists so the plugin appears in the
 * Loader and can be wired in a profile, matching the official surface-plugin
 * pattern.
 */
export const name = 'dsh-model-provider-badge';

/** @type {import('@deepseek-ai/cordis').Context} */
export function apply() {
  // No host-side behavior required for this UI-only bundle.
}
