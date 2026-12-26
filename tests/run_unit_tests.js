#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = resolve(fileURLToPath(new URL('.', import.meta.url)));
const projectRoot = resolve(scriptDir, '..');
const distDir = resolve(projectRoot, 'tests/dist');
const unitDistDir = resolve(distDir, 'tests/unit');
const tscBinPath = resolve(projectRoot, 'node_modules/typescript/bin/tsc');

function run(command, args) {
  execFileSync(command, args, {
    cwd: projectRoot,
    stdio: 'inherit',
  });
}

try {
  rmSync(distDir, { recursive: true, force: true });
  run(process.execPath, [tscBinPath, '-p', 'tests/tsconfig.json']);

  if (!existsSync(distDir)) {
    throw new Error('Test compilation did not create tests/dist.');
  }
  writeFileSync(
    resolve(distDir, 'package.json'),
    `${JSON.stringify({ type: 'commonjs' }, null, 2)}\n`,
    'utf8'
  );

  const unitFiles = readdirSync(unitDistDir)
    .filter((file) => file.endsWith('.test.js'))
    .sort()
    .map((file) => resolve(unitDistDir, file));

  if (unitFiles.length === 0) {
    throw new Error('No compiled unit test files found under tests/dist/tests/unit.');
  }

  run(process.execPath, ['--test', ...unitFiles]);
} catch (error) {
  process.exitCode = typeof error?.status === 'number' ? error.status || 1 : 1;
  if (!error?.status) {
    console.error(`Unit test runner failed: ${error?.message || error}`);
  }
}
