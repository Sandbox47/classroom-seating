import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const distDir = path.join(rootDir, 'dist');
const releaseDir = path.join(rootDir, 'release');
const buildTmpDir = path.join(releaseDir, '.build');

if (!fs.existsSync(distDir)) {
  console.error('Error: dist/ folder not found. Run "npm run build" first.');
  process.exit(1);
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

function collectDistAssets(dir, baseDir = dir, acc = {}) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectDistAssets(fullPath, baseDir, acc);
    } else if (entry.isFile()) {
      const relPath = '/' + path.relative(baseDir, fullPath).replace(/\\/g, '/');
      const ext = path.extname(entry.name).toLowerCase();
      const mime = MIME_TYPES[ext] || 'application/octet-stream';
      const base64 = fs.readFileSync(fullPath).toString('base64');
      acc[relPath] = { mime, base64 };
    }
  }
  return acc;
}

const assets = collectDistAssets(distDir);
if (!assets['/index.html']) {
  console.error('Error: dist/index.html missing.');
  process.exit(1);
}

fs.rmSync(buildTmpDir, { recursive: true, force: true });
fs.mkdirSync(buildTmpDir, { recursive: true });

const serverBundleSource = `'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
let sea = null;
try {
  sea = require('node:sea');
} catch (_) {
  sea = null;
}

const EMBEDDED_ASSETS = ${JSON.stringify(assets)};

const MAX_BODY_BYTES = 10 * 1024 * 1024;
const noOpen = process.argv.includes('--no-open') || process.env.SCHEDULUS_NO_OPEN === '1';

function resolveDataFilePath() {
  if (process.env.SCHEDULUS_DATA_FILE) {
    return path.resolve(process.env.SCHEDULUS_DATA_FILE);
  }
  const baseDir = sea && typeof sea.isSea === 'function' && sea.isSea()
    ? path.dirname(process.execPath)
    : process.cwd();
  try {
    fs.accessSync(baseDir, fs.constants.W_OK);
    return path.join(baseDir, 'schedulus-data.json');
  } catch (_) {
    return path.join(os.homedir(), 'schedulus-data.json');
  }
}

const DATA_FILE_PATH = resolveDataFilePath();

function readDataFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return { exists: false, filePath, data: null };
  }
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw);
  if (!parsed || !Array.isArray(parsed.schedules)) {
    throw new Error('Invalid schedulus data file format.');
  }
  const activeScheduleId =
    typeof parsed.activeScheduleId === 'string' &&
    parsed.schedules.some((s) => s.id === parsed.activeScheduleId)
      ? parsed.activeScheduleId
      : (parsed.schedules[0] && parsed.schedules[0].id) || '';
  return {
    exists: true,
    filePath,
    data: {
      activeScheduleId,
      schedules: parsed.schedules,
      settings: parsed.settings || undefined,
      classroomPlanner: parsed.classroomPlanner || undefined,
    },
  };
}

function writeDataFile(filePath, state) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  if (fs.existsSync(filePath)) {
    try {
      fs.copyFileSync(filePath, path.join(dir, 'schedulus-data.backup.json'));
    } catch (_) {}
  }
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    activeScheduleId: state.activeScheduleId || '',
    schedules: state.schedules,
    ...(state.settings ? { settings: state.settings } : {}),
    ...(state.classroomPlanner ? { classroomPlanner: state.classroomPlanner } : {}),
  };
  const tmpPath = filePath + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function sendJson(res, statusCode, body) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function handleApi(req, res) {
  if (req.method === 'GET') {
    try {
      sendJson(res, 200, readDataFile(DATA_FILE_PATH));
    } catch (err) {
      sendJson(res, 500, { error: err && err.message ? err.message : 'Read error' });
    }
    return;
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    const chunks = [];
    let totalBytes = 0;
    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        sendJson(res, 413, { error: 'Payload too large' });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (res.writableEnded) return;
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!body || !Array.isArray(body.schedules)) {
          sendJson(res, 400, { error: 'Invalid schedule payload' });
          return;
        }
        writeDataFile(DATA_FILE_PATH, body);
        sendJson(res, 200, { ok: true, filePath: DATA_FILE_PATH });
      } catch (err) {
        sendJson(res, 400, { error: err && err.message ? err.message : 'Write error' });
      }
    });
    return;
  }

  sendJson(res, 405, { error: 'Method not allowed' });
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/api/data') {
    handleApi(req, res);
    return;
  }

  const assetKey = urlPath === '/' ? '/index.html' : urlPath;
  const asset = EMBEDDED_ASSETS[assetKey] || EMBEDDED_ASSETS['/index.html'];
  const buf = Buffer.from(asset.base64, 'base64');

  res.statusCode = 200;
  res.setHeader('Content-Type', asset.mime);
  if (assetKey.startsWith('/assets/')) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  } else {
    res.setHeader('Cache-Control', 'no-cache');
  }
  res.end(buf);
});

function openBrowser(url) {
  try {
    if (process.platform === 'linux') {
      spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'win32') {
      spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
    }
  } catch (_) {}
}

function listenWithFallback(startPort, maxPort) {
  let port = startPort;
  const tryListen = () => {
    server.once('error', (err) => {
      if (err && err.code === 'EADDRINUSE' && port < maxPort) {
        port += 1;
        tryListen();
      } else {
        console.error('Failed to start server:', err);
        process.exit(1);
      }
    });
    server.listen(port, '127.0.0.1', () => {
      const appUrl = 'http://127.0.0.1:' + port;
      console.log('Schedulus is running at ' + appUrl);
      console.log('Portable data file: ' + DATA_FILE_PATH);
      console.log('Press Ctrl+C to stop.');
      if (!noOpen) {
        openBrowser(appUrl);
      }
    });
  };
  tryListen();
}

const preferredPort = Number(process.env.PORT) || 5173;
listenWithFallback(preferredPort, Math.max(preferredPort + 26, 5199));

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
`;

const bundlePath = path.join(buildTmpDir, 'server-bundle.cjs');
const blobPath = path.join(buildTmpDir, 'sea-prep.blob');
const seaConfigPath = path.join(buildTmpDir, 'sea-config.json');

fs.writeFileSync(bundlePath, serverBundleSource, 'utf8');
fs.writeFileSync(
  seaConfigPath,
  JSON.stringify(
    {
      main: bundlePath,
      output: blobPath,
      disableExperimentalSEAWarning: true,
      useCodeCache: false,
    },
    null,
    2
  ),
  'utf8'
);

console.log('Generating Node SEA blob...');
execFileSync(process.execPath, ['--experimental-sea-config', seaConfigPath], {
  stdio: 'inherit',
});

const exeName = process.platform === 'win32' ? 'schedulus.exe' : 'schedulus';
const targetExePath = path.join(releaseDir, exeName);
const stagedExePath = path.join(buildTmpDir, exeName);

fs.copyFileSync(process.execPath, stagedExePath);

if (process.platform === 'darwin') {
  try {
    execFileSync('codesign', ['--remove-signature', stagedExePath], {
      stdio: 'inherit',
    });
  } catch {
    // Continue if codesign is unavailable
  }
}

const postjectCli = path.join(rootDir, 'node_modules', 'postject', 'dist', 'cli.js');
const postjectArgs = [
  postjectCli,
  stagedExePath,
  'NODE_SEA_BLOB',
  blobPath,
  '--sentinel-fuse',
  'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2',
];
if (process.platform === 'darwin') {
  postjectArgs.push('--macho-segment-name', 'NODE_SEA');
}

console.log('Injecting SEA blob into portable executable...');
execFileSync(process.execPath, postjectArgs, { stdio: 'inherit' });

if (process.platform !== 'win32') {
  fs.chmodSync(stagedExePath, 0o755);
}

if (process.platform === 'darwin') {
  try {
    execFileSync('codesign', ['--sign', '-', stagedExePath], { stdio: 'inherit' });
  } catch {
    // Non-fatal
  }
}

if (process.platform === 'win32' && fs.existsSync(targetExePath)) {
  fs.rmSync(targetExePath, { force: true });
}
fs.renameSync(stagedExePath, targetExePath);

fs.rmSync(buildTmpDir, { recursive: true, force: true });

const platformInstructions =
  process.platform === 'win32'
    ? `How to run (Windows):
  Double-click "${exeName}" (or run .\\${exeName} in PowerShell / Command Prompt).
  If Windows SmartScreen appears because the binary is unsigned, click
  "More info" -> "Run anyway".`
    : process.platform === 'darwin'
      ? `How to run (macOS):
  Open Terminal in this folder and run:
    chmod +x ./${exeName} && ./${exeName}
  If macOS Gatekeeper blocks the unsigned binary on first launch, run:
    xattr -d com.apple.quarantine ./${exeName}
  or Right-click -> Open.`
      : `How to run (Linux):
  Open a terminal in this folder and run:
    chmod +x ./${exeName} && ./${exeName}`;

const readmeText = `Schedulus — Portable Schedule & Classroom Seating Planner
========================================================

${platformInstructions}

What happens when you run it:
  1. Starts a local web server (default http://127.0.0.1:5173) and opens your browser.
  2. Automatically reads and saves all schedules, classrooms, teacher/student profiles,
     weekly seating plans, and settings to "schedulus-data.json" right next to this executable.

Sharing / USB transfer:
  - Copy both "${exeName}" and "schedulus-data.json" onto a USB stick or folder
    to move your app, schedules, and classroom data to another machine running the same OS.
  - Or share just "schedulus-data.json" across any OS and load it via the
    Schedule menu -> "Import / Merge File (.json)".

Optional flags / environment variables:
  --no-open                     Do not auto-open the browser
  PORT=5180                     Use a custom port
  SCHEDULUS_DATA_FILE=/path     Use a custom path for schedulus-data.json
`;

fs.writeFileSync(path.join(releaseDir, 'README.txt'), readmeText, 'utf8');

const sizeMb = (fs.statSync(targetExePath).size / (1024 * 1024)).toFixed(1);
console.log(`Built portable executable: ${targetExePath} (${sizeMb} MB)`);
