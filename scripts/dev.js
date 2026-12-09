const net = require('node:net');
const { spawn, execFile } = require('node:child_process');
const path = require('node:path');

const rootDir = path.resolve(__dirname, '..');
const children = [];
let shuttingDown = false;

function canConnect(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port: Number(port) });
    const done = (result) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(350);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function isPortInUse(port) {
  const [v4, v6] = await Promise.all([canConnect('127.0.0.1', port), canConnect('::1', port)]);
  return v4 || v6;
}

function killTree(child) {
  if (!child || !child.pid || child.killed) return;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {});
  } else {
    try {
      child.kill('SIGTERM');
    } catch {
      // Ignore already exited
    }
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    killTree(child);
  }
  setTimeout(() => process.exit(exitCode), 250);
}

function startProcess(label, command, args, envOverrides = {}) {
  const child = spawn(command, args, {
    cwd: rootDir,
    stdio: 'inherit',
    shell: false,
    env: { ...process.env, ...envOverrides },
  });

  children.push(child);

  child.on('exit', (code) => {
    if (!shuttingDown) {
      console.log(`[${label}] exited with code ${code ?? 0}`);
      shutdown(code ?? 0);
    }
  });

  child.on('error', (err) => {
    console.error(`[${label}] failed to start:`, err.message);
    if (!shuttingDown) {
      shutdown(1);
    }
  });

  return child;
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

async function main() {
  const serverPort = process.env.SERVER_PORT || '5000';
  const clientPort = process.env.PORT || '3000';

  const [serverBusy, clientBusy] = await Promise.all([
    isPortInUse(serverPort),
    isPortInUse(clientPort),
  ]);

  if (serverBusy && clientBusy) {
    console.log(
      `Both Razorpay Backend (http://localhost:${serverPort}) and React Frontend (http://localhost:${clientPort}) are already running.`
    );
    return;
  }

  if (serverBusy) {
    console.log(`[server] Razorpay Backend already running on http://localhost:${serverPort} — skipping duplicate start.`);
  } else {
    console.log(`[server] Starting Razorpay Backend on http://localhost:${serverPort}...`);
    startProcess('server', process.execPath, [path.join(rootDir, 'server', 'index.js')], {
      PORT: serverPort,
    });
  }

  if (clientBusy) {
    console.log(`[client] React Frontend already running on http://localhost:${clientPort} — keeping existing frontend active.`);
  } else {
    console.log(`[client] Starting React Frontend on http://localhost:${clientPort}...`);
    if (process.platform === 'win32') {
      startProcess('client', 'cmd.exe', ['/d', '/s', '/c', 'npm.cmd start'], {
        PORT: clientPort,
      });
    } else {
      startProcess('client', 'npm', ['start'], {
        PORT: clientPort,
      });
    }
  }
}

main().catch((err) => {
  console.error('Failed to launch dev environment:', err);
  process.exit(1);
});
