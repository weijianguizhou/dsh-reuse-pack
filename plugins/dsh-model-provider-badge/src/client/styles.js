/**
 * dsh-model-provider-badge — component stylesheet (plain CSS).
 *
 * OpenCode-flavored model selector that adapts to the active DSH skin: all
 * surface/text colors come from the theme variables (`--dsw-*`), while the
 * opencode identity lives in the structure — monospace type, the "> MODELS"
 * panel header, ">" check marks and real brand badges. `mpb-*` classes are
 * prefixed to avoid colliding with other plugins.
 */
export const CSS = `
.mpb-root{position:relative;min-width:0;color:var(--dsw-alias-label-primary,inherit);font-family:ui-monospace,SFMono-Regular,"JetBrains Mono","Cascadia Mono",Menlo,Consolas,monospace}
.mpb-trigger{display:flex;align-items:center;gap:7px;max-width:260px;height:26px;padding:0 8px 0 6px;background:transparent;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.12));border-radius:6px;cursor:pointer;color:var(--dsw-alias-label-secondary,inherit);font-family:inherit;font-size:12px;font-weight:500;line-height:20px;letter-spacing:-.01em;white-space:nowrap}
.mpb-trigger:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06))}
.mpb-trigger:focus-visible{outline:1px solid var(--dsw-alias-label-secondary,rgba(0,0,0,.6));outline-offset:2px}
.mpb-triggerLabel{min-width:0;overflow:hidden;text-overflow:ellipsis}
.mpb-chevron{flex:none;color:var(--dsw-alias-label-caption,rgba(0,0,0,.4));font-size:9px;transition:transform .12s}
.mpb-badge{display:inline-flex;flex:none;line-height:0}
.mpb-badge svg{display:block;border-radius:4px;padding:1px;background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.05));box-shadow:0 0 0 1px var(--dsw-alias-border-l3,rgba(0,0,0,.08))}
.mpb-menu{position:absolute;bottom:calc(100% + 8px);right:0;z-index:20;width:min(320px,calc(100vw - 32px));max-height:min(480px,calc(100vh - 96px));display:flex;flex-direction:column;background:var(--dsw-specific-menu,#fff);border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.1));border-radius:8px;box-shadow:var(--dsw-shadow-lv3,0 12px 32px rgba(0,0,0,.14));color:var(--dsw-alias-label-primary,inherit);font-family:inherit;padding:4px;overflow:hidden}
.mpb-menu::before{content:"> models";flex:none;display:block;padding:7px 10px;font-size:10px;font-weight:600;color:var(--dsw-alias-label-caption,rgba(0,0,0,.45));letter-spacing:.14em;text-transform:uppercase;border-bottom:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.1));margin-bottom:4px}
.mpb-groups{overflow:auto;padding:2px;scrollbar-width:thin;scrollbar-color:var(--dsw-alias-border-l3,rgba(0,0,0,.2)) transparent}
.mpb-groups::-webkit-scrollbar{width:8px}
.mpb-groups::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l3,rgba(0,0,0,.2));border-radius:4px}
.mpb-group{margin-bottom:2px}
.mpb-groupTitle{display:flex;align-items:center;gap:6px;padding:6px 8px 3px;font-size:10px;font-weight:600;color:var(--dsw-alias-label-tertiary,rgba(0,0,0,.5));letter-spacing:.1em;text-transform:uppercase}
.mpb-groupCount{color:var(--dsw-alias-label-caption,rgba(0,0,0,.4));font-weight:400;opacity:.8}
.mpb-option{display:flex;align-items:center;gap:9px;width:100%;padding:5px 8px;border:none;background:transparent;border-radius:6px;cursor:pointer;text-align:left;color:var(--dsw-alias-label-secondary,inherit);font-family:inherit;font-size:12px;line-height:16px}
.mpb-option:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,inherit)}
.mpb-option.mpb-selected{background:var(--dsw-alias-interactive-bg-active,rgba(0,0,0,.08));color:var(--dsw-alias-label-primary,inherit)}
.mpb-optionLabel{display:flex;flex-direction:column;min-width:0;margin-right:auto}
.mpb-modelName{font-size:12px;font-weight:500;line-height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mpb-desc{font-size:10px;color:var(--dsw-alias-label-caption,rgba(0,0,0,.5));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mpb-check{flex:none;width:12px;text-align:center}
.mpb-checkDot{display:block}
.mpb-checkDot::after{content:">";font-size:12px;font-weight:700;color:var(--dsw-alias-label-secondary,rgba(0,0,0,.6))}
.mpb-status{color:var(--dsw-alias-label-tertiary,rgba(0,0,0,.5));padding:10px;font-size:12px;line-height:18px}
.mpb-error{color:var(--dsw-alias-state-error-primary,#d9534f);padding:8px;font-size:12px}
`;