/**
 * dsh-opencode-go-quota — OpenCode Go dashboard scraper.
 *
 * The OpenCode Go quota is not exposed through a documented REST API; it is
 * shown in the web dashboard at
 *
 *     https://opencode.ai/workspace/{workspaceId}/go
 *
 * authenticated with the `auth` browser cookie. This module fetches that page
 * and parses the three usage windows (5h "rolling", weekly, monthly) from two
 * page formats:
 *
 *   1. SolidJS SSR hydration output:
 *        $R[<n>]={...rollingUsage:...usagePercent:41.5...resetInSec:28156...}
 *   2. Newer `data-slot` HTML attributes (fallback).
 *
 * Each window resolves to { usagePercent, resetInSec, percentRemaining,
 * resetTimeIso }.
 *
 * The file is intentionally dependency-free and Node-neutral so it can run
 * both inside a DSH host plugin and as a standalone CLI / test.
 */

/** @const {string} */
export const DASHBOARD_URL_PREFIX = "https://opencode.ai/workspace/";
/** @const {string} */
export const DASHBOARD_URL_SUFFIX = "/go";
/** @const {string} */
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Gecko/20100101 Firefox/148.0";
/** @const {number} */
const DEFAULT_TIMEOUT_MS = 10_000;

const PY = "(-?\\d+(?:\\.\\d+)?)";

// SolidJS SSR regular expressions — field order may differ, try both.
const ROLLING_FIRST_NUMBER =
  /rollingUsage:\$R\[\d+\]=\{[^}]*usagePercent:(-?\d+(?:\.\d+)?)[^}]*resetInSec:(-?\d+(?:\.\d+)?)[^}]*\}/;
const ROLLING_FIRST_RESET =
  /rollingUsage:\$R\[\d+\]=\{[^}]*resetInSec:(-?\d+(?:\.\d+)?)[^}]*usagePercent:(-?\d+(?:\.\d+)?)[^}]*\}/;
const WEEKLY_FIRST_NUMBER =
  /weeklyUsage:\$R\[\d+\]=\{[^}]*usagePercent:(-?\d+(?:\.\d+)?)[^}]*resetInSec:(-?\d+(?:\.\d+)?)[^}]*\}/;
const WEEKLY_FIRST_RESET =
  /weeklyUsage:\$R\[\d+\]=\{[^}]*resetInSec:(-?\d+(?:\.\d+)?)[^}]*usagePercent:(-?\d+(?:\.\d+)?)[^}]*\}/;
const MONTHLY_FIRST_NUMBER =
  /monthlyUsage:\$R\[\d+\]=\{[^}]*usagePercent:(-?\d+(?:\.\d+)?)[^}]*resetInSec:(-?\d+(?:\.\d+)?)[^}]*\}/;
const MONTHLY_FIRST_RESET =
  /monthlyUsage:\$R\[\d+\]=\{[^}]*resetInSec:(-?\d+(?:\.\d+)?)[^}]*usagePercent:(-?\d+(?:\.\d+)?)[^}]*\}/;

/**
 * Match a window in either field order.
 * @param {string} html
 * @param {RegExp} pctFirst
 * @param {RegExp} resetFirst
 * @returns {{usagePercent:number, resetInSec:number} | null}
 */
function parseWindowUsage(html, pctFirst, resetFirst) {
  const m = pctFirst.exec(html);
  if (m) {
    const usagePercent = Number(m[1]);
    const resetInSec = Number(m[2]);
    if (Number.isFinite(usagePercent) && Number.isFinite(resetInSec)) {
      return { usagePercent, resetInSec };
    }
  }
  const m2 = resetFirst.exec(html);
  if (m2) {
    const resetInSec = Number(m2[1]);
    const usagePercent = Number(m2[2]);
    if (Number.isFinite(usagePercent) && Number.isFinite(resetInSec)) {
      return { usagePercent, resetInSec };
    }
  }
  return null;
}

/**
 * Parse human readable reset strings like "1 hour 56 minutes",
 * "6 days 2 hours", "Resets in 26 days 17 hours".
 * @param {string} timeStr
 * @returns {number | null} seconds until reset, or null if unparseable.
 */
export function parseHumanReadableTime(timeStr) {
  const normalized = timeStr.toLowerCase().trim().replace(/\s+/g, " ");
  if (["reset-now", "reset now", "now", "resets now"].includes(normalized)) {
    return 0;
  }
  let totalSeconds = 0;
  const dayMatch = normalized.match(/(\d+(?:\.\d+)?)\s*days?/);
  const hourMatch = normalized.match(/(\d+(?:\.\d+)?)\s*hours?/);
  const minuteMatch = normalized.match(/(\d+(?:\.\d+)?)\s*minutes?/);
  const secondMatch = normalized.match(/(\d+(?:\.\d+)?)\s*seconds?/);
  const hasDuration = Boolean(
    dayMatch || hourMatch || minuteMatch || secondMatch,
  );
  if (dayMatch) totalSeconds += Number(dayMatch[1]) * 86400;
  if (hourMatch) totalSeconds += Number(hourMatch[1]) * 3600;
  if (minuteMatch) totalSeconds += Number(minuteMatch[1]) * 60;
  if (secondMatch) totalSeconds += Number(secondMatch[1]);
  return hasDuration ? totalSeconds : null;
}

/**
 * Parse the newer data-slot HTML format.
 * @param {string} html
 * @returns {Record<string, {usagePercent:number, resetInSec:number}>}
 */
export function parseDataSlotFormat(html) {
  const result = {};
  const items = html.split(/data-slot="usage-item"/);
  for (let i = 1; i < items.length; i++) {
    const content = items[i];
    const labelMatch = content.match(/data-slot="usage-label">([^<]+)</);
    if (!labelMatch) continue;
    const label = labelMatch[1].trim().toLowerCase();
    const usageMatch = content.match(
      /data-slot="usage-value">[^0-9]*(\d+(?:\.\d+)?)/,
    );
    if (!usageMatch) continue;
    const usagePercent = Number(usageMatch[1]);
    const resetMatch = content.match(
      /data-slot="(reset-time|reset-now)">([\s\S]*?)<\/span>/,
    );
    if (!resetMatch) continue;
    const resetContent = resetMatch[2]
      .replace(/<!--\$-->/g, "")
      .replace(/<!--\/-->/g, "")
      .replace(/Resets?\s*in\s*/i, "")
      .trim();
    const resetInSec =
      resetMatch[1] === "reset-now" ? 0 : parseHumanReadableTime(resetContent);
    if (!Number.isFinite(usagePercent) || resetInSec === null) continue;
    let windowKey = null;
    if (label.includes("rolling")) windowKey = "rolling";
    else if (label.includes("weekly")) windowKey = "weekly";
    else if (label.includes("monthly")) windowKey = "monthly";
    if (windowKey) {
      result[windowKey] = { usagePercent, resetInSec };
    }
  }
  return result;
}

/**
 * Normalize a raw window result into the public shape.
 * @param {{usagePercent:number, resetInSec:number}} window
 * @param {number} now epoch ms
 */
function normalizeWindowUsage(window, now) {
  const usagePercent = Math.max(0, window.usagePercent);
  const resetInSec = Math.max(0, window.resetInSec);
  return {
    usagePercent,
    resetInSec,
    percentRemaining: 100 - usagePercent,
    resetTimeIso: new Date(now + resetInSec * 1000).toISOString(),
  };
}

/**
 * Low-level handler used by both fetchUser and peers. Parses dashboard HTML.
 * @param {string} html
 */
export function parseDashboardHtml(html) {
  let rolling = parseWindowUsage(html, ROLLING_FIRST_NUMBER, ROLLING_FIRST_RESET);
  let weekly = parseWindowUsage(html, WEEKLY_FIRST_NUMBER, WEEKLY_FIRST_RESET);
  let monthly = parseWindowUsage(html, MONTHLY_FIRST_NUMBER, MONTHLY_FIRST_RESET);
  if (!rolling && !weekly && !monthly) {
    const dataSlot = parseDataSlotFormat(html);
    rolling = dataSlot.rolling ?? null;
    weekly = dataSlot.weekly ?? null;
    monthly = dataSlot.monthly ?? null;
  }
  if (!rolling && !weekly && !monthly) {
    throw new Error(
      "Could not parse any OpenCode Go usage window (rollingUsage / weeklyUsage / monthlyUsage)",
    );
  }
  const now = Date.now();
  return {
    rolling: rolling ? normalizeWindowUsage(rolling, now) : undefined,
    weekly: weekly ? normalizeWindowUsage(weekly, now) : undefined,
    monthly: monthly ? normalizeWindowUsage(monthly, now) : undefined,
  };
}

/**
 * Fetch OpenCode Go quota for a workspace using the browser `auth` cookie.
 *
 * Prefer passing your own `fetch` (Node >=18 native or fetch-h2) so it works
 * inside any host; falls back to a built-in https GET.
 *
 * @param {string} workspaceId
 * @param {string} authCookie
 * @param {{ timeoutMs?: number, fetch?: any }} [options]
 * @returns {Promise<{
 *   success: boolean,
 *   rolling?: any, weekly?: any, monthly?: any,
 *   error?: string, status?: number
 * }>}
 */
export async function queryOpenCodeGoQuota(
  workspaceId,
  authCookie,
  options = {},
) {
  const url =
    DASHBOARD_URL_PREFIX +
    encodeURIComponent(workspaceId) +
    DASHBOARD_URL_SUFFIX;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  try {
    let text;
    let status;
    if (options.fetch) {
      const resp = await Promise.race([
        options.fetch(url, {
          method: "GET",
          headers: {
            "User-Agent": USER_AGENT,
            Accept: "text/html",
            Cookie: `auth=${authCookie}`,
          },
        }),
        new Promise((_, rej) =>
          setTimeout(() => rej(new Error("request timeout")), timeoutMs),
        ),
      ]);
      status = resp.status;
      text = await resp.text();
    } else {
      const { builtinFetch } = await import("./builtin-fetch.js");
      const out = await builtinFetch(url, authCookie, USER_AGENT, timeoutMs);
      status = out.status;
      text = out.body;
    }

    if (status !== 200) {
      return {
        success: false,
        status,
        error: `OpenCode Go dashboard responded ${status}`,
      };
    }
    const parsed = parseDashboardHtml(text);
    return { success: true, ...parsed, status };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
