/**
 * Direct verification of the scraper (no node:test subprocess, sandbox-safe).
 * Run: node verify.js
 */
import assert from 'node:assert/strict';
import {
  parseDashboardHtml,
  parseHumanReadableTime,
  parseDataSlotFormat,
} from './src/host/scraper.js';

let failed = 0;
function check(name, fn) {
  try {
    fn();
    console.log('  [pass] ' + name);
  } catch (e) {
    failed++;
    console.error('  [FAIL] ' + name + '\n         ' + e.message);
  }
}

const SSR_HTML = `
<!doctype html><html><body>
<script>window.$R={};
$R[2]={rollingUsage:$R[3]={usagePercent:41.5,resetInSec:28156},weeklyUsage:$R[4]={usagePercent:0,resetInSec:345600},monthlyUsage:$R[5]={usagePercent:12.3,resetInSec:2095600}};
</script>
</body></html>`;

check('SolidJS SSR: parses all three windows', () => {
  const r = parseDashboardHtml(SSR_HTML);
  assert.ok(r.rolling && r.weekly && r.monthly);
  assert.equal(r.rolling.usagePercent, 41.5);
  assert.equal(r.rolling.percentRemaining, 58.5);
  assert.equal(r.rolling.resetInSec, 28156);
  assert.equal(r.weekly.percentRemaining, 100);
  assert.equal(r.monthly.usagePercent, 12.3);
  const expected = new Date(Date.now() + 28156 * 1000);
  assert.ok(
    Math.abs(new Date(r.rolling.resetTimeIso).getTime() - expected.getTime()) < 2000,
  );
});

const DATASLOT_HTML = `
<div data-slot="usage-item">
  <span data-slot="usage-label">Rolling Usage</span>
  <span data-slot="usage-value">67%</span>
  <span data-slot="reset-time"><!--$-->Resets in 1 hour 56 minutes<!--/$--></span>
</div>
<div data-slot="usage-item">
  <span data-slot="usage-label">Weekly Usage</span>
  <span data-slot="usage-value">83%</span>
  <span data-slot="reset-time"><!--$-->Resets in 6 days 2 hours<!--/$--></span>
</div>
<div data-slot="usage-item">
  <span data-slot="usage-label">Monthly Usage</span>
  <span data-slot="usage-value">9%</span>
  <span data-slot="reset-time"><!--$-->Resets in 26 days 17 hours<!--/$--></span>
</div>`;

check('data-slot HTML: parses all three windows', () => {
  const r = parseDashboardHtml(DATASLOT_HTML);
  assert.ok(r.rolling && r.weekly && r.monthly);
  assert.equal(r.rolling.usagePercent, 67);
  assert.equal(r.weekly.percentRemaining, 17);
  assert.equal(r.monthly.usagePercent, 9);
  assert.ok(r.rolling.resetInSec > 6600 && r.rolling.resetInSec < 7000);
});

check('parseHumanReadableTime: common forms', () => {
  assert.equal(parseHumanReadableTime('1 hour 56 minutes'), 3600 + 56 * 60);
  assert.equal(parseHumanReadableTime('6 days 2 hours'), 6 * 86400 + 2 * 3600);
  assert.equal(parseHumanReadableTime('reset now'), 0);
  assert.equal(parseHumanReadableTime('Resets in 26 days 17 hours'), 26 * 86400 + 17 * 3600);
  assert.equal(parseHumanReadableTime('garbage'), null);
});

check('parseDataSlotFormat raw', () => {
  const r = parseDataSlotFormat(DATASLOT_HTML);
  assert.equal(r.rolling.usagePercent, 67);
  assert.equal(r.weekly.resetInSec, 6 * 86400 + 2 * 3600);
});

check('throws when nothing matches', () => {
  assert.throws(() => parseDashboardHtml('<html><body>no data</body></html>'), /Could not parse/);
});

console.log(failed === 0 ? '\nALL PASSEED ✓' : `\n${failed} FAILED ✗`);
process.exit(failed === 0 ? 0 : 1);
