# Exposing the settings namespace (desktop)

The Host writes quota data to the `opencode-go-quota` settings namespace, and
the browser client reads it through `ctx.settingsScope`. In a **web / headless**
deployment the namespace is served to the browser as-is. In the **desktop app**
(and in some distributed installs), settings namespaces are exposed through an
explicit allowlist in `@deepseek-ai/dsh-host-apiproxy`, and a namespace absent
from that allowlist answers `settings-not-exposed` even though its owner
registered it.

## What to edit

Locate the built api-proxy in your DSH desktop install, e.g.

```
<DSH Desktop>/resources/app.asar.unpacked/node_modules/@deepseek-ai/dsh-host-apiproxy/lib/index.js
```

Find `WEB_SETTINGS_NAMESPACES` (an array near the top of the file) and add the
plugin namespace to it:

```js
const WEB_SETTINGS_NAMESPACES = [
  "agent-loop",
  "shell",
  "locale",
  "permission",
  "ui-conversation",
  "ui-theme",
  "web-search-deepseek",
  "opencode-go-quota",   // <-- add this
];
```

Then restart DSH Desktop.

> The Desktop update process overwrites `app.asar.unpacked`, so this patch must
> be re-applied after an update. If you control the DSH build, prefer adding
> `opencode-go-quota` to the upstream `WEB_SETTINGS_NAMESPACES` list in
> `packages/host/apiproxy/src/api-proxy.ts` instead.

## Why this matters

`dsh-client-ui-settings-plugins` renders one card per namespace the Host serves
to the browser. Without the allowlist entry the client's `describe()` never
sees `opencode-go-quota`, so the HUD has no data (it renders nothing) and the
settings card does not appear. With the entry, the full Host → namespace →
client → HUD chain works.
