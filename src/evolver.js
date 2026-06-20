import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export class EvolverRunner {
  constructor({ cwd, enabled = true, strategy = 'balanced', timeoutMs = 90_000 }) {
    this.cwd = cwd; this.enabled = enabled; this.strategy = strategy; this.timeoutMs = timeoutMs;
  }

  async runCycle() {
    if (!this.enabled) return { skipped: true, reason: 'disabled' };
    const cli = require.resolve('@evomap/evolver');
    const result = await new Promise((resolve) => {
      const child = spawn(process.execPath, [cli, 'run'], {
        cwd: this.cwd,
        env: { ...process.env, EVOLVE_STRATEGY: this.strategy, EVOMAP_PROXY: '0', EVOLVE_ALLOW_SELF_MODIFY: 'false' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let stdout = '', stderr = '';
      child.stdout.on('data', (d) => { stdout += d; }); child.stderr.on('data', (d) => { stderr += d; });
      const timer = setTimeout(() => child.kill('SIGTERM'), this.timeoutMs);
      child.on('close', (code) => { clearTimeout(timer); resolve({ code, stdout, stderr }); });
      child.on('error', (error) => { clearTimeout(timer); resolve({ code: -1, stdout, stderr: error.message }); });
    });
    const advice = extractAdvice(result.stdout);
    if (advice) {
      const target = path.join(this.cwd, 'memory', 'evolver_advice.md');
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, advice, 'utf8');
    }
    return { ...result, advice };
  }

  async readAdvice() {
    try { return (await fs.readFile(path.join(this.cwd, 'memory', 'evolver_advice.md'), 'utf8')).slice(0, 6000); }
    catch { return ''; }
  }
}

export function extractAdvice(output = '') {
  const matches = [...output.matchAll(/sessions_spawn\(([^]*?)\)(?:\s*$|\n)/gm)];
  if (matches.length) return matches.at(-1)[1].trim();
  const marker = output.indexOf('GEP');
  return marker >= 0 ? output.slice(marker, marker + 6000).trim() : '';
}
