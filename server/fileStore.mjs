import fs from 'node:fs';
import path from 'node:path';

const MAX_BODY_BYTES = 10 * 1024 * 1024; // 10 MB

export function readDataFile(filePath) {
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
      : parsed.schedules[0]?.id ?? '';

  return {
    exists: true,
    filePath,
    data: {
      activeScheduleId,
      schedules: parsed.schedules,
      settings: parsed.settings ?? undefined,
      classroomPlanner: parsed.classroomPlanner ?? undefined,
    },
  };
}

export function writeDataFile(filePath, state) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  if (fs.existsSync(filePath)) {
    const backupPath = path.join(dir, 'schedulus-data.backup.json');
    try {
      fs.copyFileSync(filePath, backupPath);
    } catch {
      // Non-fatal if backup copy fails
    }
  }

  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    activeScheduleId: state.activeScheduleId ?? '',
    schedules: state.schedules,
    ...(state.settings ? { settings: state.settings } : {}),
    ...(state.classroomPlanner
      ? { classroomPlanner: state.classroomPlanner }
      : {}),
  };

  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(payload);
}

/**
 * Handles GET /api/data and PUT /api/data for portable file persistence.
 * Returns true if the request was handled, false otherwise.
 */
export function attachDataApiMiddleware(req, res, filePath) {
  const url = (req.url || '').split('?')[0];
  if (url !== '/api/data') return false;

  if (req.method === 'GET') {
    try {
      const result = readDataFile(filePath);
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : 'Failed to read data file.',
      });
    }
    return true;
  }

  if (req.method === 'PUT' || req.method === 'POST') {
    const chunks = [];
    let totalBytes = 0;

    req.on('data', (chunk) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        sendJson(res, 413, { error: 'Payload too large.' });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (res.writableEnded) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const body = JSON.parse(raw);
        if (!body || !Array.isArray(body.schedules)) {
          sendJson(res, 400, { error: 'Invalid schedule payload.' });
          return;
        }
        writeDataFile(filePath, body);
        sendJson(res, 200, { ok: true, filePath });
      } catch (err) {
        sendJson(res, 400, {
          error: err instanceof Error ? err.message : 'Failed to save data file.',
        });
      }
    });

    return true;
  }

  sendJson(res, 405, { error: 'Method not allowed.' });
  return true;
}
