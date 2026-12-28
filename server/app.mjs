import { createReadStream } from 'node:fs';
import { access, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { dirname, extname, join, resolve, sep } from 'node:path';

export const MAX_PROJECT_BYTES = 5 * 1024 * 1024;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,100}$/;
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const ROLES = new Set(['admin', 'user']);
const FILE_EXT = '.nettopo';
const SESSION_COOKIE = 'nettopo_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_LOGIN_FAILURES = 5;
const LOGIN_FAILURE_WINDOW_MS = 5 * 60 * 1000;
const AUTH_BODY_LIMIT = 16 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(body);
}

function slugify(name) {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  return slug || 'project';
}

function validateProject(value) {
  if (!isRecord(value)) throw httpError(400, 'Project data is not a valid NetTopo project.');
  if (value.format !== 'nettopo' || value.version !== 1) {
    throw httpError(400, 'Project data is not a valid NetTopo project.');
  }
  if (typeof value.name !== 'string' || value.name.length > 200) {
    throw httpError(400, 'Project name is invalid.');
  }
  if (!Array.isArray(value.nodes) || !Array.isArray(value.edges)) {
    throw httpError(400, 'Project data is not a valid NetTopo project.');
  }
  if (value.nodes.length > 3000 || value.edges.length > 8000) {
    throw httpError(400, 'Project has too many items.');
  }
  return value;
}

async function readBody(req, limit = MAX_PROJECT_BYTES, tooLargeMessage = 'Project file is too large.') {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) {
    throw httpError(413, tooLargeMessage);
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw httpError(413, tooLargeMessage);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function readProjectBody(req) {
  const text = await readBody(req);
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw httpError(400, 'Project data is not valid JSON.');
  }
  return validateProject(parsed);
}

async function readSmallJson(req) {
  const text = await readBody(req, AUTH_BODY_LIMIT, 'Request is too large.');
  try {
    return JSON.parse(text);
  } catch {
    throw httpError(400, 'Request data is not valid JSON.');
  }
}

// ---------- Auth ----------

function normalizeUsername(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

function validateUsername(username) {
  if (!USERNAME_PATTERN.test(username)) {
    throw httpError(400, 'Username must be 3-32 characters using letters, numbers, dots, dashes, or underscores.');
  }
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 200) {
    throw httpError(400, 'Password must be between 8 and 200 characters.');
  }
}

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, user) {
  const expected = Buffer.from(user.hash, 'hex');
  const actual = scryptSync(password, user.salt, 64);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

function publicUser(user) {
  return { username: user.username, role: user.role, createdAt: user.createdAt };
}

function sessionToken(req) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === SESSION_COOKIE) return part.slice(index + 1).trim();
  }
  return null;
}

function sessionCookie(token, maxAgeSeconds) {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function createAuthStore({ authDir, adminUser, adminPassword }) {
  const dir = resolve(authDir);
  const usersFile = join(dir, 'users.json');
  const users = [];
  const sessions = new Map();
  const loginFailures = new Map();
  let writeChain = Promise.resolve();

  function persist() {
    writeChain = writeChain
      .catch(() => {})
      .then(() => atomicWrite(usersFile, JSON.stringify({ users }, null, 2)));
    return writeChain;
  }

  async function init() {
    await mkdir(dir, { recursive: true });
    let raw = null;
    try {
      raw = await readFile(usersFile, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    if (raw !== null) {
      let parsed;
      try {
        parsed = JSON.parse(raw);
      } catch {
        throw new Error(`Users file is not valid JSON: ${usersFile}`);
      }
      if (!isRecord(parsed) || !Array.isArray(parsed.users)) {
        throw new Error(`Users file is invalid: ${usersFile}`);
      }
      for (const item of parsed.users) {
        if (
          !isRecord(item) ||
          typeof item.username !== 'string' ||
          typeof item.role !== 'string' ||
          !ROLES.has(item.role) ||
          typeof item.salt !== 'string' ||
          typeof item.hash !== 'string'
        ) {
          throw new Error(`Users file contains an invalid user: ${usersFile}`);
        }
        users.push({
          username: item.username,
          role: item.role,
          salt: item.salt,
          hash: item.hash,
          createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
        });
      }
    }
    if (users.length === 0) {
      const username = normalizeUsername(adminUser);
      validateUsername(username);
      validatePassword(adminPassword);
      const { salt, hash } = hashPassword(adminPassword);
      users.push({ username, role: 'admin', salt, hash, createdAt: Date.now() });
      await persist();
    }
  }

  function invalidateSessions(username, keepToken = null) {
    for (const [token, session] of sessions) {
      if (session.username === username && token !== keepToken) sessions.delete(token);
    }
  }

  return {
    init,
    authenticate(req) {
      const token = sessionToken(req);
      if (!token) return null;
      const session = sessions.get(token);
      if (!session) return null;
      if (session.expiresAt <= Date.now()) {
        sessions.delete(token);
        return null;
      }
      const user = users.find((item) => item.username === session.username);
      if (!user) {
        sessions.delete(token);
        return null;
      }
      return { user, token };
    },
    createSession(username) {
      const now = Date.now();
      for (const [token, session] of sessions) {
        if (session.expiresAt <= now) sessions.delete(token);
      }
      const token = randomBytes(32).toString('hex');
      sessions.set(token, { username, expiresAt: now + SESSION_TTL_MS });
      return token;
    },
    destroySession(token) {
      if (token) sessions.delete(token);
    },
    checkLoginAllowed(key) {
      const record = loginFailures.get(key);
      if (!record) return;
      if (Date.now() - record.first > LOGIN_FAILURE_WINDOW_MS) {
        loginFailures.delete(key);
        return;
      }
      if (record.count >= MAX_LOGIN_FAILURES) {
        throw httpError(429, 'Too many sign-in attempts. Try again later.');
      }
    },
    recordLoginFailure(key) {
      const now = Date.now();
      const record = loginFailures.get(key);
      if (!record || now - record.first > LOGIN_FAILURE_WINDOW_MS) {
        loginFailures.set(key, { count: 1, first: now });
      } else {
        record.count += 1;
      }
    },
    clearLoginFailures(key) {
      loginFailures.delete(key);
    },
    verifyCredentials(username, password) {
      const user = users.find((item) => item.username === username);
      if (!user || typeof password !== 'string' || !verifyPassword(password, user)) return null;
      return user;
    },
    listUsers() {
      return users.slice();
    },
    async addUser({ username, password, role }) {
      const normalized = normalizeUsername(username);
      validateUsername(normalized);
      validatePassword(password);
      if (!ROLES.has(role)) throw httpError(400, 'Role must be admin or user.');
      if (users.some((item) => item.username === normalized)) {
        throw httpError(409, 'That username already exists.');
      }
      const { salt, hash } = hashPassword(password);
      const user = { username: normalized, role, salt, hash, createdAt: Date.now() };
      users.push(user);
      await persist();
      return user;
    },
    async updateUser(actor, username, { role, password }) {
      const user = users.find((item) => item.username === username);
      if (!user) throw httpError(404, 'User not found.');
      if (role !== undefined) {
        if (!ROLES.has(role)) throw httpError(400, 'Role must be admin or user.');
        if (role !== user.role) {
          if (user.username === actor.username) throw httpError(400, 'You cannot change your own role.');
          if (user.role === 'admin' && role === 'user' && users.filter((item) => item.role === 'admin').length <= 1) {
            throw httpError(400, 'At least one admin is required.');
          }
          user.role = role;
        }
      }
      if (password !== undefined) {
        validatePassword(password);
        const { salt, hash } = hashPassword(password);
        user.salt = salt;
        user.hash = hash;
        invalidateSessions(user.username, user.username === actor.username ? actor.token : null);
      }
      await persist();
      return user;
    },
    async deleteUser(actor, username) {
      const index = users.findIndex((item) => item.username === username);
      if (index < 0) throw httpError(404, 'User not found.');
      const user = users[index];
      if (user.username === actor.username) throw httpError(400, 'You cannot delete your own account.');
      if (user.role === 'admin' && users.filter((item) => item.role === 'admin').length <= 1) {
        throw httpError(400, 'At least one admin is required.');
      }
      users.splice(index, 1);
      invalidateSessions(user.username);
      await persist();
    },
  };
}

function requireUser(req, auth) {
  const session = auth.authenticate(req);
  if (!session) throw httpError(401, 'Sign in required.');
  return session;
}

function requireAdmin(req, auth) {
  const session = requireUser(req, auth);
  if (session.user.role !== 'admin') throw httpError(403, 'Admin access required.');
  return session;
}

function assertSameOrigin(req) {
  if (req.method === 'GET' || req.method === 'HEAD') return;
  const origin = req.headers.origin;
  if (!origin) return;
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    throw httpError(403, 'Cross-origin request blocked.');
  }
  if (originHost !== req.headers.host) throw httpError(403, 'Cross-origin request blocked.');
}

async function handleAuthApi(req, res, pathname, auth) {
  if (pathname === '/api/auth/login') {
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');
      throw httpError(405, 'Method not allowed.');
    }
    const body = await readSmallJson(req);
    if (!isRecord(body)) throw httpError(400, 'Invalid request.');
    const username = normalizeUsername(body.username);
    const password = typeof body.password === 'string' ? body.password : '';
    const key = `${req.socket.remoteAddress ?? 'unknown'}|${username}`;
    auth.checkLoginAllowed(key);
    const user = auth.verifyCredentials(username, password);
    if (!user) {
      auth.recordLoginFailure(key);
      throw httpError(401, 'Invalid username or password.');
    }
    auth.clearLoginFailures(key);
    const token = auth.createSession(user.username);
    res.setHeader('set-cookie', sessionCookie(token, Math.floor(SESSION_TTL_MS / 1000)));
    sendJson(res, 200, { user: publicUser(user) });
    return;
  }

  if (pathname === '/api/auth/logout') {
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');
      throw httpError(405, 'Method not allowed.');
    }
    auth.destroySession(sessionToken(req));
    res.setHeader('set-cookie', sessionCookie('', 0));
    res.writeHead(204);
    res.end();
    return;
  }

  if (pathname === '/api/auth/me') {
    if (req.method !== 'GET') {
      res.setHeader('allow', 'GET');
      throw httpError(405, 'Method not allowed.');
    }
    const { user } = requireUser(req, auth);
    sendJson(res, 200, { user: publicUser(user) });
    return;
  }

  throw httpError(404, 'Not found.');
}

async function handleUsersApi(req, res, pathname, auth) {
  const actor = requireAdmin(req, auth);

  if (pathname === '/api/users') {
    if (req.method === 'GET') {
      sendJson(res, 200, auth.listUsers().map(publicUser));
      return;
    }
    if (req.method === 'POST') {
      const body = await readSmallJson(req);
      if (!isRecord(body)) throw httpError(400, 'Invalid request.');
      const user = await auth.addUser({ username: body.username, password: body.password, role: body.role });
      sendJson(res, 201, publicUser(user));
      return;
    }
    res.setHeader('allow', 'GET, POST');
    throw httpError(405, 'Method not allowed.');
  }

  const raw = pathname.slice('/api/users/'.length);
  if (!raw || raw.includes('/')) throw httpError(404, 'Not found.');
  let username;
  try {
    username = normalizeUsername(decodeURIComponent(raw));
  } catch {
    throw httpError(400, 'Invalid username.');
  }
  if (!USERNAME_PATTERN.test(username)) throw httpError(400, 'Invalid username.');

  if (req.method === 'PUT') {
    const body = await readSmallJson(req);
    if (!isRecord(body)) throw httpError(400, 'Invalid request.');
    const user = await auth.updateUser(actor, username, { role: body.role, password: body.password });
    sendJson(res, 200, publicUser(user));
    return;
  }
  if (req.method === 'DELETE') {
    await auth.deleteUser(actor, username);
    res.writeHead(204);
    res.end();
    return;
  }
  res.setHeader('allow', 'PUT, DELETE');
  throw httpError(405, 'Method not allowed.');
}

// ---------- Projects ----------

function projectMeta(id, project, info) {
  return {
    id,
    name: project.name.trim() || 'Untitled topology',
    updatedAt: info.mtimeMs,
    size: info.size,
    createdBy: typeof project.createdBy === 'string' ? project.createdBy : null,
    updatedBy: typeof project.updatedBy === 'string' ? project.updatedBy : null,
  };
}

function storedProject(project, createdBy, updatedBy) {
  return {
    format: project.format,
    version: project.version,
    name: project.name,
    nodes: project.nodes,
    edges: project.edges,
    createdBy,
    updatedBy,
  };
}

async function fileExists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function createProjectId(dataDir, name) {
  const slug = slugify(name);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const id = `${slug}-${randomBytes(4).toString('hex')}`;
    if (!(await fileExists(join(dataDir, `${id}${FILE_EXT}`)))) return id;
  }
  throw httpError(500, 'Could not create a project id.');
}

async function atomicWrite(file, text) {
  const temp = `${file}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(temp, text, 'utf8');
  try {
    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

async function listProjects(res, dataDir) {
  const entries = await readdir(dataDir, { withFileTypes: true });
  const projects = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(FILE_EXT))
      .map(async (entry) => {
        const id = entry.name.slice(0, -FILE_EXT.length);
        if (!ID_PATTERN.test(id)) return null;
        const file = join(dataDir, entry.name);
        try {
          const [raw, info] = await Promise.all([readFile(file, 'utf8'), stat(file)]);
          const project = validateProject(JSON.parse(raw));
          return projectMeta(id, project, info);
        } catch {
          // Ignore unreadable or invalid files so one bad file does not break the list.
          return null;
        }
      }),
  );
  const result = projects.filter((item) => item !== null).sort((a, b) => b.updatedAt - a.updatedAt);
  sendJson(res, 200, result);
}

async function readProject(res, file) {
  let raw;
  try {
    raw = await readFile(file, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') throw httpError(404, 'Project not found.');
    throw error;
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw httpError(422, 'Project file is invalid.');
  }
  validateProject(parsed);
  res.writeHead(200, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(raw),
    'cache-control': 'no-store',
  });
  res.end(raw);
}

async function createProject(req, res, dataDir, user) {
  const project = await readProjectBody(req);
  const id = await createProjectId(dataDir, project.name);
  const file = join(dataDir, `${id}${FILE_EXT}`);
  const stored = storedProject(project, user.username, user.username);
  await atomicWrite(file, JSON.stringify(stored, null, 2));
  const info = await stat(file);
  sendJson(res, 201, projectMeta(id, stored, info));
}

async function previousCreator(file) {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    return isRecord(parsed) && typeof parsed.createdBy === 'string' ? parsed.createdBy : null;
  } catch {
    return null;
  }
}

async function replaceProject(req, res, file, id, user) {
  if (!(await fileExists(file))) throw httpError(404, 'Project not found.');
  const project = await readProjectBody(req);
  const createdBy = await previousCreator(file);
  const stored = storedProject(project, createdBy, user.username);
  await atomicWrite(file, JSON.stringify(stored, null, 2));
  const info = await stat(file);
  sendJson(res, 200, projectMeta(id, stored, info));
}

async function removeProject(res, file) {
  try {
    await rm(file);
  } catch (error) {
    if (error.code === 'ENOENT') throw httpError(404, 'Project not found.');
    throw error;
  }
  res.writeHead(204);
  res.end();
}

async function handleApi(req, res, pathname, ctx) {
  assertSameOrigin(req);
  const { dataDir, auth } = ctx;

  if (pathname.startsWith('/api/auth/')) return handleAuthApi(req, res, pathname, auth);
  if (pathname === '/api/users' || pathname.startsWith('/api/users/')) {
    return handleUsersApi(req, res, pathname, auth);
  }

  if (pathname === '/api/projects' || pathname.startsWith('/api/projects/')) {
    const { user } = requireUser(req, auth);

    if (pathname === '/api/projects') {
      if (req.method === 'GET') return listProjects(res, dataDir);
      if (req.method === 'POST') return createProject(req, res, dataDir, user);
      res.setHeader('allow', 'GET, POST');
      throw httpError(405, 'Method not allowed.');
    }

    const rawId = pathname.slice('/api/projects/'.length);
    if (!rawId || rawId.includes('/')) throw httpError(404, 'Not found.');
    let id;
    try {
      id = decodeURIComponent(rawId);
    } catch {
      throw httpError(400, 'Invalid project id.');
    }
    if (!ID_PATTERN.test(id)) throw httpError(400, 'Invalid project id.');
    const file = join(dataDir, `${id}${FILE_EXT}`);

    if (req.method === 'GET') return readProject(res, file);
    if (req.method === 'PUT') return replaceProject(req, res, file, id, user);
    if (req.method === 'DELETE') return removeProject(res, file);
    res.setHeader('allow', 'GET, PUT, DELETE');
    throw httpError(405, 'Method not allowed.');
  }

  throw httpError(404, 'Not found.');
}

async function serveStatic(req, res, pathname, root) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('allow', 'GET, HEAD');
    throw httpError(405, 'Method not allowed.');
  }
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    throw httpError(400, 'Invalid path.');
  }
  const relative = decoded === '/' ? '/index.html' : decoded;
  const target = resolve(root, `.${relative}`);
  if (target !== root && !target.startsWith(`${root}${sep}`)) throw httpError(403, 'Forbidden.');

  let file = target;
  let info;
  try {
    info = await stat(file);
    if (info.isDirectory()) {
      file = join(file, 'index.html');
      info = await stat(file);
    }
  } catch {
    // Fall back to index.html for extension-less paths; missing assets still return 404.
    if (extname(relative)) throw httpError(404, 'Not found.');
    file = join(root, 'index.html');
    try {
      info = await stat(file);
    } catch {
      throw httpError(404, 'Not found.');
    }
  }

  res.writeHead(200, {
    'content-type': MIME_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': info.size,
    'cache-control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=31536000, immutable',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  createReadStream(file).pipe(res);
}

export function createNettopoServer({
  distDir,
  dataDir,
  authDir = dirname(resolve(dataDir)),
  adminUser = 'admin',
  adminPassword = 'admin1234',
}) {
  const root = resolve(distDir);
  const data = resolve(dataDir);
  const ready = mkdir(data, { recursive: true });
  const auth = createAuthStore({ authDir, adminUser, adminPassword });
  let authReady = null;

  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        await ready;
        if (!authReady) authReady = auth.init();
        await authReady;
        await handleApi(req, res, url.pathname, { dataDir: data, auth });
        return;
      }
      await serveStatic(req, res, url.pathname, root);
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 500;
      if (status >= 500) console.error(error);
      if (res.headersSent) {
        res.end();
        return;
      }
      sendJson(res, status, { error: status >= 500 ? 'Server error.' : error?.message ?? 'Request failed.' });
    }
  });
}
