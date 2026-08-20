/**
 * LIVE end-to-end check: fetch the real OpenCode Go dashboard with the
 * workspaceId + authCookie from .local.opencode-go.json and parse the quota.
 *
 * Prints the parsed usage percentages only — never the credential.
 *   node scripts/live-verify.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { queryOpenCodeGoQuota } from '../src/host/scraper.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const credPath = path.resolve(scriptDir, '..', '.local.opencode-go.json');

if (!fs.existsSync(credPath)) {
  console.error('No .local.opencode-go.json. Run scripts/save-creds.js or create it manually.');
  process.exit(1);
}
const cred = JSON.parse(fs.readFileSync(credPath, 'utf8'));
const { workspaceId, authCookie } = cred.opencodeGoQuota ?? cred;
if (!workspaceId || !authCookie) {
  console.error('Credentials missing workspaceId/authCookie.');
  process.exit(1);
}

console.log('Fetching', `https://opencode.ai/workspace/${workspaceId}/go`);
console.log('workspaceId:', workspaceId, '| authCookie length:', authCookie.length, '(not printed)');

const result = await queryOpenCodeGoQuota(workspaceId, authCookie, { timeoutMs: 15000 });

if (!result.success) {
  console.error('FAILED:', result.error, result.status ? `(status ${result.status})` : '');
  process.exit(1);
}

console.log('\n===== LIVE PARSE RESULT =====');
for (const key of ['rolling', 'weekly', 'monthly']) {
  const w = result[key];
  if (!w) { console.log(`${key}: <not present>`); continue; }
  console.log(
    `${key}: used=${w.usagePercent.toFixed(2)}%  remaining=${w.percentRemaining.toFixed(2)}%  ` +
    `reset_in=${Math.round(w.resetInSec / 60)}min  reset_at=${w.resetTimeIso}`,
  );
}
console.log('\nLIVE VERIFY OK ✓');
