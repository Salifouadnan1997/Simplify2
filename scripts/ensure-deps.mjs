import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const rootDir = process.cwd();
const requiredPaths = [
  path.join(rootDir, 'node_modules', '.bin', 'tsx'),
  path.join(rootDir, 'node_modules', 'vite', 'package.json'),
  path.join(rootDir, 'node_modules', 'express', 'package.json'),
];

const missing = requiredPaths.filter((p) => !fs.existsSync(p));

if (missing.length > 0) {
  console.warn(`[ensure-deps] Missing runtime dependencies detected (${missing.length}). Auto-repairing...`);
  try {
    execSync('bun install --no-progress --network-concurrency 12', { stdio: 'inherit', cwd: rootDir });
  } catch {
    execSync('npm install --no-audit --no-fund', { stdio: 'inherit', cwd: rootDir });
  }
}
