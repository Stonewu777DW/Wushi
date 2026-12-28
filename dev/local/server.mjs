// Local stand-in for the parts of Supabase the app calls: password auth, storage, and a proxy to PostgREST.
// Also serves the web build from dist/. Local development only: no real security.
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createServer, request } from 'node:http';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const SECRET = 'local-only-secret-local-only-secret';
const FILES = '/tmp/klore-local/files';
const DIST = join(dirname(fileURLToPath(import.meta.url)), '../../dist');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.ttf': 'font/ttf', '.mp4': 'video/mp4' };

const b64 = (x) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const jwt = (claims) => {
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(claims)}`;
  return `${body}.${createHmac('sha256', SECRET).update(body).digest('base64url')}`;
};
const sub = (req) => { try { return JSON.parse(Buffer.from((req.headers.authorization ?? '').split('.')[1], 'base64url')).sub; } catch { return null; } };
// Values go in as psql variables, quoted by :'name'.
const sql = (text, vars = {}) => execFileSync('psql', ['-h', 'localhost', '-p', '5433', '-U', 'postgres', '-AtqX', '-v', 'ON_ERROR_STOP=1',
  ...Object.entries(vars).flatMap(([k, v]) => ['-v', `${k}=${v}`]), 'app'], { input: text, stdio: ['pipe', 'pipe', 'pipe'] }).toString().trim();
const userJson = (where, vars) => { const r = sql(`select json_build_object('id', id, 'aud', 'authenticated', 'role', 'authenticated', 'email', email, 'user_metadata', raw_user_meta_data, 'app_metadata', '{}'::json, 'created_at', created_at) from auth.users where ${where}`, vars); return r ? JSON.parse(r) : null; };
const session = (user) => ({ access_token: jwt({ sub: user.id, role: 'authenticated', aud: 'authenticated', exp: Math.floor(Date.now() / 1000) + 86400 }), token_type: 'bearer', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: sql(`insert into auth.sessions (user_id) values (:'id') returning id`, { id: user.id }), user });

function auth(req, url, body) {
  const data = body.length ? JSON.parse(body) : {};
  if (url.pathname === '/auth/v1/signup') {
    try {
      sql(`insert into auth.users (email, encrypted_password, raw_user_meta_data) values (:'email', extensions.crypt(:'pw', extensions.gen_salt('bf', 4)), :'meta')`,
        { email: data.email, pw: data.password, meta: JSON.stringify(data.data ?? {}) });
    } catch { return [422, { error_code: 'user_already_exists', msg: 'User already registered' }]; }
    return [200, session(userJson(`email = :'email'`, { email: data.email }))];
  }
  if (url.pathname === '/auth/v1/token') {
    const user = url.searchParams.get('grant_type') === 'refresh_token'
      ? userJson(`id = (select user_id from auth.sessions where id::text = :'id')`, { id: data.refresh_token })
      : userJson(`email = :'email' and encrypted_password = extensions.crypt(:'pw', encrypted_password)`, { email: data.email, pw: data.password });
    return user ? [200, session(user)] : [400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' }];
  }
  if (url.pathname === '/auth/v1/user') {
    if (req.method === 'PUT' && data.password) sql(`update auth.users set encrypted_password = extensions.crypt(:'pw', extensions.gen_salt('bf', 4)) where id = :'id'`, { pw: data.password, id: sub(req) });
    return [200, userJson(`id = :'id'`, { id: sub(req) })];
  }
  return [200, {}]; // logout
}

function storage(req, res, url, body, json) {
  const path = decodeURIComponent(url.pathname.replace('/storage/v1/object/', ''));
  const file = (p) => join(FILES, normalize(`/${p}`));
  const send = (p) => existsSync(file(p)) ? (res.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream', 'access-control-allow-origin': '*' }), res.end(readFileSync(file(p)))) : json(404, { error: 'not_found', message: 'Object not found' });
  if (req.method === 'GET') return send(path.replace(/^(public|sign|authenticated)\//, ''));
  if (path.startsWith('sign/')) {
    const target = path.slice(5), data = JSON.parse(body);
    if (!data.paths) return json(200, { signedURL: `/object/sign/${target}?token=local` });
    return json(200, data.paths.map((p) => existsSync(file(`${target}/${p}`)) ? { path: p, signedURL: `/object/sign/${target}/${p}?token=local`, error: null } : { path: p, signedURL: null, error: 'Object not found' }));
  }
  if (req.method === 'DELETE') { for (const p of JSON.parse(body).prefixes ?? []) rmSync(file(`${path}/${p}`), { force: true }); return json(200, []); }
  mkdirSync(dirname(file(path)), { recursive: true });
  writeFileSync(file(path), body);
  json(200, { Key: path, Id: path });
}

createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  const json = (status, value) => { res.writeHead(status, { 'content-type': 'application/json', ...cors }); res.end(JSON.stringify(value)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (url.pathname.startsWith('/rest/v1')) {
    const headers = { ...req.headers };
    if (!sub(req)) delete headers.authorization; // the publishable key is not a JWT: anonymous
    const up = request({ port: 3001, method: req.method, path: req.url.replace('/rest/v1', '') || '/', headers }, (r) => { res.writeHead(r.statusCode, { ...r.headers, ...cors }); r.pipe(res); });
    up.on('error', (e) => json(502, { message: e.message }));
    return req.pipe(up);
  }
  // Edge functions: run one by hand, see README.md.
  if (url.pathname.startsWith('/functions/v1')) {
    const up = request({ port: 8000, method: req.method, path: req.url, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => json(404, { message: 'Function not running' }));
    return req.pipe(up);
  }
  const chunks = [];
  req.on('data', (c) => chunks.push(c)).on('end', () => {
    const body = Buffer.concat(chunks);
    try {
      if (url.pathname.startsWith('/auth/v1')) return json(...auth(req, url, body));
      if (url.pathname.startsWith('/storage/v1')) return storage(req, res, url, body, json);
      const asset = join(DIST, normalize(decodeURIComponent(url.pathname)));
      const target = url.pathname !== '/' && existsSync(asset) && extname(asset) ? asset : join(DIST, 'index.html');
      res.writeHead(200, { 'content-type': TYPES[extname(target)] ?? 'application/octet-stream' });
      res.end(readFileSync(target));
    } catch (e) { json(500, { message: String(e) }); }
  });
}).listen(54321);
