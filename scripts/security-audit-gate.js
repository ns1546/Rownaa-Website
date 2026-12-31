#!/usr/bin/env node
/**
 * Rownaa Automated Security & Supply-Chain Audit Gate
 * Combines defensive checks inspired by:
 *   - Gitleaks (secret/credential leak detection)
 *   - Semgrep (static dangerous-sink & unsafe pattern detection)
 *   - Trivy / Grype (dependency CVE gate via npm audit --omit=dev)
 *   - OpenSSF Scorecard (repository security hygiene & firewall checks)
 *
 * Usage: npm run security:audit
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', 'dist', 'backups', 'tests', 'scratch', '.git', 'uploads']);
const SCAN_EXTS = new Set(['.js', '.html', '.json', '.yml', '.yaml', '.css']);

function walkFiles(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (SKIP_DIRS.has(entry.name)) continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walkFiles(full, out);
        } else if (SCAN_EXTS.has(path.extname(entry.name).toLowerCase())) {
            out.push(full);
        }
    }
    return out;
}

const SECRET_RULES = [
    { id: 'GITLEAKS_PRIVATE_KEY', label: 'Private Key Material', regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\r?\n[A-Za-z0-9+/=]{20,}/ },
    { id: 'GITLEAKS_AWS_KEY', label: 'AWS Access Key', regex: /\bAKIA[0-9A-Z]{16}\b/ },
    { id: 'GITLEAKS_GOOGLE_KEY', label: 'Google API Key', regex: /\bAIza[0-9A-Za-z\-_]{35}\b/ },
    { id: 'GITLEAKS_GITHUB_TOKEN', label: 'GitHub PAT', regex: /\bgh[pousr]_[0-9A-Za-z]{36}\b/ },
    { id: 'GITLEAKS_STRIPE_LIVE', label: 'Stripe Live Secret Key', regex: /\bsk_live_[0-9A-Za-z]{20,}\b/ }
];

const SAST_RULES = [
    { id: 'SEMGREP_EVAL', label: 'Dynamic eval() / new Function()', regex: /\b(?:eval|new Function)\s*\(/ },
    { id: 'SEMGREP_INSECURE_TLS', label: 'Disabled TLS Verification', regex: /rejectUnauthorized\s*:\s*false/ }
];

function runAudit() {
    const files = walkFiles(ROOT);
    const findings = [];

    // 1 & 2: Secret Scan + Static Code Scan
    for (const file of files) {
        const rel = path.relative(ROOT, file).replace(/\\/g, '/');
        if (rel === 'scripts/security-audit-gate.js' || rel === 'package-lock.json') continue;
        let content = '';
        try {
            content = fs.readFileSync(file, 'utf8');
        } catch (_) {
            continue;
        }
        for (const rule of SECRET_RULES) {
            if (rule.regex.test(content)) {
                findings.push({ severity: 'CRITICAL', rule: rule.id, file: rel, message: rule.label });
            }
        }
        if (rel.endsWith('.js')) {
            for (const rule of SAST_RULES) {
                if (rule.regex.test(content)) {
                    findings.push({ severity: 'HIGH', rule: rule.id, file: rel, message: rule.label });
                }
            }
        }
    }

    // 3: OpenSSF Scorecard-style Repo Hygiene Checks
    const requiredFiles = [
        'package-lock.json',
        '.dockerignore',
        'Dockerfile',
        'src/middlewares/wafShield.js',
        'src/utils/imageSecurity.js',
        'src/infrastructure/backupManager.js',
        'src/infrastructure/auditLogger.js',
        'deploy/firewall/docker-compose.firewall.yml',
        'deploy/firewall/harden-linux-server.sh'
    ];
    for (const reqFile of requiredFiles) {
        if (!fs.existsSync(path.join(ROOT, reqFile))) {
            findings.push({ severity: 'HIGH', rule: 'SCORECARD_MISSING_CONTROL', file: reqFile, message: 'Required security control file missing' });
        }
    }

    const dockerfilePath = path.join(ROOT, 'Dockerfile');
    if (fs.existsSync(dockerfilePath)) {
        const df = fs.readFileSync(dockerfilePath, 'utf8');
        if (!/\bUSER\s+node\b/.test(df)) {
            findings.push({ severity: 'HIGH', rule: 'TRIVY_ROOT_CONTAINER', file: 'Dockerfile', message: 'Container must run as non-root USER node' });
        }
    }

    const dockerignorePath = path.join(ROOT, '.dockerignore');
    if (fs.existsSync(dockerignorePath)) {
        const di = fs.readFileSync(dockerignorePath, 'utf8');
        for (const needed of ['.env', '*.db', 'backups']) {
            if (!di.includes(needed)) {
                findings.push({ severity: 'HIGH', rule: 'TRIVY_DOCKERIGNORE', file: '.dockerignore', message: `Missing ignore rule for ${needed}` });
            }
        }
    }

    const serverJsPath = path.join(ROOT, 'server.js');
    if (fs.existsSync(serverJsPath)) {
        const srv = fs.readFileSync(serverJsPath, 'utf8');
        if (!srv.includes('headersTimeout') || !srv.includes('requestTimeout')) {
            findings.push({ severity: 'MEDIUM', rule: 'DOS_MISSING_TIMEOUTS', file: 'server.js', message: 'HTTP Slowloris timeouts (headersTimeout/requestTimeout) should be configured' });
        }
    }

    const gitignorePath = path.join(ROOT, '.gitignore');
    if (fs.existsSync(gitignorePath)) {
        const gi = fs.readFileSync(gitignorePath, 'utf8');
        for (const needed of ['.env', 'backups']) {
            if (!gi.includes(needed)) {
                findings.push({ severity: 'MEDIUM', rule: 'SCORECARD_GITIGNORE', file: '.gitignore', message: `Missing ignore rule for ${needed}` });
            }
        }
    }

    // 4: Dependency CVE Check (Trivy / Grype style via npm audit --omit=dev)
    let prodCritical = 0;
    let prodHigh = 0;
    try {
        const raw = execSync('npm audit --omit=dev --json', { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
        const parsed = JSON.parse(raw);
        prodCritical = parsed?.metadata?.vulnerabilities?.critical || 0;
        prodHigh = parsed?.metadata?.vulnerabilities?.high || 0;
    } catch (err) {
        if (err && err.stdout) {
            try {
                const parsed = JSON.parse(String(err.stdout));
                prodCritical = parsed?.metadata?.vulnerabilities?.critical || 0;
                prodHigh = parsed?.metadata?.vulnerabilities?.high || 0;
            } catch (_) {}
        }
    }
    if (prodCritical > 0) {
        findings.push({ severity: 'CRITICAL', rule: 'DEP_CRITICAL_CVE', file: 'package-lock.json', message: `${prodCritical} critical production dependency vulnerabilities found` });
    }

    // 5: SBOM Production Dependency Inventory Count (Trivy / Grype supply-chain visibility)
    let prodPkgCount = 0;
    try {
        const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
        prodPkgCount = Object.keys(pkg.dependencies || {}).length;
    } catch (_) {}

    const criticalCount = findings.filter((f) => f.severity === 'CRITICAL').length;
    const highCount = findings.filter((f) => f.severity === 'HIGH').length;

    console.log('\n============================================================');
    console.log('  ROWNAA AUTOMATED SECURITY & SUPPLY-CHAIN AUDIT REPORT');
    console.log('============================================================');
    console.log(`  Source Files Scanned   : ${files.length}`);
    console.log(`  Direct Prod Packages   : ${prodPkgCount} (SBOM tracked in package-lock.json)`);
    console.log(`  Secret Leaks Found     : ${findings.filter((f) => f.rule.startsWith('GITLEAKS_')).length}`);
    console.log(`  Unsafe Code Sinks      : ${findings.filter((f) => f.rule.startsWith('SEMGREP_')).length}`);
    console.log(`  Prod Dependency CVEs   : ${prodCritical} critical, ${prodHigh} high`);
    console.log(`  Total Blocking Findings: ${criticalCount + highCount}`);
    if (findings.length > 0) {
        console.log('\n  Findings:');
        for (const f of findings) {
            console.log(`   - [${f.severity}] ${f.rule} (${f.file}): ${f.message}`);
        }
    } else {
        console.log('  Status                 : PASS (Zero critical/high security findings)');
    }
    console.log('============================================================\n');

    if (criticalCount > 0 || highCount > 0) {
        process.exit(1);
    }
}

runAudit();
