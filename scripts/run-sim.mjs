// Runs the simulation service, or its tests, with the project's own Python environment on any OS.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cwd = join(dirname(fileURLToPath(import.meta.url)), '..', 'simulation-service');
const python = ['.venv/Scripts/python.exe', '.venv/bin/python'].map((p) => join(cwd, p)).find(existsSync);
if (!python) {
  console.error('No Python environment yet. In simulation-service run:\n  python -m venv .venv\n  .venv/Scripts/pip install -r requirements-dev.txt   (Linux/macOS: .venv/bin/pip)');
  process.exit(1);
}
if (existsSync(join(cwd, '..', '.env'))) process.loadEnvFile(join(cwd, '..', '.env'));
const args = process.argv[2] === 'test' ? ['-m', 'pytest', '-q', ...process.argv.slice(3)] : ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', process.env.SIM_PORT ?? '8100', '--log-level', 'warning'];
const child = spawn(python, args, { cwd, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill());
child.on('exit', (code) => process.exit(code ?? 1));
