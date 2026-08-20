/**
 * Minimal HTTPS GET fallback used when no global `fetch` is supplied.
 * Dependency-free; only used outside DSH runtime (e.g. standalone / tests).
 */
import https from "node:https";

/**
 * @param {string} url
 * @param {string} authCookie
 * @param {string} userAgent
 * @param {number} timeoutMs
 * @returns {Promise<{status:number, body:string}>}
 */
export function builtinFetch(url, authCookie, userAgent, timeoutMs) {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        headers: {
          "User-Agent": userAgent,
          Accept: "text/html",
          Cookie: `auth=${authCookie}`,
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }),
        );
        res.on("error", reject);
      },
    );
    req.setTimeout(timeoutMs, () => req.destroy(new Error("request timeout")));
    req.on("error", reject);
  });
}
