/**
 * Save your OpenCode Go credentials to the gitignored local config.
 *
 *   node scripts/save-creds.js
 *
 * Prompts for workspaceId and authCookie and writes .local.opencode-go.json.
 * Values are marked secret and the file is excluded from git (.gitignore).
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const credPath = path.resolve(scriptDir, '..', '.local.opencode-go.json');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

process.stdout.write(
  'Paste your OpenCode Go auth cookie below.\n' +
    'If you just want to update the cookie, press Enter to keep the existing workspaceId.\n\n',
);
try {
  const workspaceId = (await rl.question('workspaceId (Enter to keep): ')).trim();
  const authCookie = (await rl.question('authCookie (paste the auth= value): ')).trim();

  let prev = {};
  if (fs.existsSync(credPath)) {
    try { prev = JSON.parse(fs.readFileSync(credPath, 'utf8')); } catch {}
  }
  const out = {
    ...prev,
    opencodeGoQuota: {
      workspaceId: workspaceId || prev.opencodeGoQuota?.workspaceId || '',
      authCookie: authCookie || prev.opencodeGoQuota?.authCookie || '',
    },
  };
  if (!out.opencodeGoQuota.workspaceId || !out.opencodeGoQuota.authCookie) {
    console.error('\nMissing value. Not writing.');
    process.exit(1);
  }
  fs.writeFileSync(credPath, JSON.stringify(out, null, 2) + '\n');
  console.log('\nSaved to', credPath, '(gitignored). Cookie length:', out.opencodeGoQuota.authCookie.length);
  console.log('\nNext: node scripts/live-verify.js');
} finally {
  rl.close();
}
