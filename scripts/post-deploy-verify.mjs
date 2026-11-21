#!/usr/bin/env node
import { ensureCliEnvLoaded } from './lib-env.mjs';

ensureCliEnvLoaded();

const argv = process.argv.slice(2);
const urlIdx = argv.indexOf('--url');
const baseUrl = (
  (urlIdx !== -1 && argv[urlIdx + 1]) ||
  process.env.VERIFY_BASE_URL ||
  process.env.APP_URL ||
  `http://127.0.0.1:${process.env.PORT || 3000}`
).replace(/\/+$/, '');

async function fetchJson(endpoint) {
  const res = await fetch(`${baseUrl}${endpoint}`);
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, ok: res.ok, json };
}

async function main() {
  const checks = [];

  const health = await fetchJson('/api/health');
  if (!health.ok || !health.json?.dbConnected) {
    throw new Error(
      `Health check failed (${health.status}): ${JSON.stringify(health.json)}`
    );
  }
  checks.push({
    endpoint: '/api/health',
    status: health.status,
    dbEngine: health.json.dbEngine,
    dbPersistent: health.json.dbPersistent,
  });

  const adminStatus = await fetchJson('/api/admin/status');
  if (!adminStatus.ok || typeof adminStatus.json?.needsSetup !== 'boolean') {
    throw new Error(`Admin status check failed (${adminStatus.status}).`);
  }
  checks.push({ endpoint: '/api/admin/status', status: adminStatus.status, needsSetup: adminStatus.json.needsSetup });

  const config = await fetchJson('/api/config');
  if (!config.ok || !config.json?.site?.siteName) {
    throw new Error(`Public config check failed (${config.status}).`);
  }
  checks.push({ endpoint: '/api/config', status: config.status, siteName: config.json.site.siteName });

  const templates = await fetchJson('/api/templates');
  if (!templates.ok || !Array.isArray(templates.json?.templates) || templates.json.templates.length === 0) {
    throw new Error(`Templates check failed (${templates.status}).`);
  }
  checks.push({ endpoint: '/api/templates', status: templates.status, count: templates.json.templates.length });

  const csrf = await fetchJson('/api/auth/csrf');
  if (!csrf.ok || !csrf.json?.csrfToken) {
    throw new Error(`CSRF endpoint check failed (${csrf.status}).`);
  }
  checks.push({ endpoint: '/api/auth/csrf', status: csrf.status });

  console.log(JSON.stringify({ ok: true, baseUrl, checks }, null, 2));
}

main().catch((err) => {
  console.error('Post-deploy verification failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
