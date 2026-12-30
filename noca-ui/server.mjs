import http from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.NOCA_UI_PORT || 4173);
const cli = process.env.NOCA_CLI || 'noca';
const timeoutMs = 120_000;
let cachedSnapshot = null;
let snapshotInFlight = null;
const operations = new Map();

function runNoca(args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(cli, ['--output', 'json', ...args], {
      cwd: process.env.NOCA_CWD || process.cwd(),
      timeout: options.timeout ?? timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
      env: process.env,
    }, (error, stdout, stderr) => {
      let value = null;
      try { value = stdout.trim() ? JSON.parse(stdout) : null; } catch {}
      if (error) {
        const detail = stderr.trim() || stdout.trim() || error.message;
        reject(Object.assign(new Error(detail), { code: error.code, status: 500 }));
        return;
      }
      resolve(value);
    });
  });
}

function startNocaBackground(args) {
  const id = `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const child = spawn(cli, ['--output', 'json', ...args], { cwd: process.env.NOCA_CWD || process.cwd(), env: process.env });
  const op = { id, args, state: 'running', stdout: '', stderr: '', started_at: new Date().toISOString() };
  operations.set(id, op);
  child.stdout.on('data', chunk => { op.stdout += chunk; });
  child.stderr.on('data', chunk => { op.stderr += chunk; });
  child.on('error', error => { op.state = 'failed'; op.error = error.message; op.finished_at = new Date().toISOString(); });
  child.on('close', code => { op.state = code === 0 ? 'finished' : 'failed'; op.code = code; op.finished_at = new Date().toISOString(); if (code !== 0) op.error = op.stderr.trim() || op.stdout.trim() || `CLI exited with code ${code}`; });
  return id;
}

function parseJsonOutput(raw) {
  try { return raw.trim() ? JSON.parse(raw) : null; } catch { return null; }
}

function conversationFromEvents(task, events) {
  const messages = [{ role: 'user', content: task.original_query || task.query || '', task_id: task.task_id }];
  for (const event of events?.events || []) {
    const data = event.data || {};
    if (event.type === 'audit' && data.event === 'model_response') {
      const parts = data.response?.parts || [];
      const clarification = parts.find(part => part.tool_name === 'clarify');
      if (clarification) {
        const args = parseJsonOutput(clarification.args || '{}');
        if (args?.question) messages.push({ role: 'assistant', content: args.question, request_id: data.request_id, kind: 'question' });
      } else {
        const text = parts.filter(part => typeof part.content === 'string' && part.part_kind !== 'thinking').map(part => part.content).join('\n').trim();
        if (text) messages.push({ role: 'assistant', content: text });
      }
    }
  }
  for (const request of task.requests || []) {
    if (request.response?.answer) messages.push({ role: 'user', content: request.response.answer, request_id: request.id });
  }
  return messages;
}

async function snapshot() {
  const calls = [
    ['gateway', 'status'],
    ['vm', 'list'],
    ['sandbox', 'list'],
    ['router', 'status'],
  ];
  const results = await Promise.all(calls.map(async ([name, ...args]) => {
    try { return [name, await runNoca([name, ...args])]; }
    catch (error) { return [name, { error: error.message }]; }
  }));
  const result = Object.fromEntries(results);
  const errors = [];
  for (const [scope, value] of Object.entries(result)) {
    if (value?.error) errors.push({ scope, message: value.error });
  }
  const sandboxes = result.sandbox?.sandboxes || [];
  const tasks = [];
  await Promise.all(sandboxes.map(async sandbox => {
    const name = sandbox.name || sandbox.id;
    try {
      const listed = await runNoca(['task', 'list', name]);
      for (const task of listed?.tasks || []) {
        let detail = {};
        try { detail = await runNoca(['task', 'status', name, '--task-id', task.task_id]); }
        catch (error) { errors.push({ scope: `task:${name}/${task.task_id}`, message: error.message }); }
        tasks.push({ sandbox: name, ...task, ...detail });
      }
    } catch (error) {
      if (sandbox.state !== 'missing') errors.push({ scope: `tasks:${name}`, message: error.message });
    }
  }));
  return { ...result, tasks, errors };
}

function refreshSnapshot() {
  if (!snapshotInFlight) {
    snapshotInFlight = snapshot().then(value => {
      cachedSnapshot = value;
      return value;
    }).finally(() => { snapshotInFlight = null; });
  }
  return snapshotInFlight;
}

async function getSnapshot() {
  if (cachedSnapshot) {
    refreshSnapshot();
    return cachedSnapshot;
  }
  return refreshSnapshot();
}

async function body(req) {
  let data = '';
  for await (const chunk of req) data += chunk;
  return data ? JSON.parse(data) : {};
}

function json(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function route(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === 'GET' && url.pathname === '/api/health') {
    return json(res, 200, { ok: true, cli });
  }
  if (req.method === 'GET' && url.pathname === '/api/operation') {
    const op = operations.get(url.searchParams.get('id'));
    return op ? json(res, 200, op) : json(res, 404, { ok: false, error: 'Operation not found' });
  }
  if (req.method === 'GET' && url.pathname === '/api/chat/state') {
    const sandbox = String(url.searchParams.get('sandbox') || '').trim();
    const taskId = String(url.searchParams.get('taskId') || '').trim();
    if (!sandbox || !taskId) return json(res, 400, { ok: false, error: 'sandbox and taskId are required' });
    try {
      const [task, events] = await Promise.all([
        runNoca(['task', 'status', sandbox, '--task-id', taskId]),
        runNoca(['task', 'events', sandbox, '--task-id', taskId, '--after', '0', '--limit', '500']),
      ]);
      return json(res, 200, { ok: true, task, messages: conversationFromEvents(task, events), events: events.events || [] });
    } catch (error) { return json(res, 200, { ok: false, error: error.message }); }
  }
  if (req.method === 'GET' && url.pathname === '/api/snapshot') return json(res, 200, await getSnapshot());
  if (req.method === 'POST' && url.pathname === '/api/action') {
    const input = await body(req);
    const allowed = new Map([
      ['gateway-start', ['gateway', 'start']],
      ['gateway-stop', ['gateway', 'stop']],
      ['refresh', []],
      ['vm-create', ['vm', 'create']],
    ]);
    let args = allowed.get(input.action);
    if (input.action === 'sandbox-create') {
      args = ['sandbox', 'create'];
      if (input.name) args.push('--name', String(input.name).trim());
      if (input.parser) args.push('--parser');
      if (input.lite) args.push('--lite');
    }
    if (input.action === 'sandbox-link') {
      if (!input.sandbox || !input.vm) return json(res, 400, { ok: false, error: 'Sandbox and VM are required' });
      args = ['sandbox', 'link', String(input.sandbox), String(input.vm)];
    }
    if (input.action === 'task-start') {
      const sandbox = String(input.sandbox || '').trim();
      const taskId = String(input.taskId || '').trim();
      const query = String(input.query || '').trim();
      if (!sandbox || !taskId || !query) return json(res, 400, { ok: false, error: 'Sandbox, task ID, and task query are required' });
      if (!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(sandbox) || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(taskId)) {
        return json(res, 400, { ok: false, error: 'Invalid sandbox or task ID' });
      }
      args = ['task', 'start', sandbox, '--task-id', taskId, '--query', query];
    }
    if (input.action === 'task-resume' || input.action === 'task-stop' || input.action === 'task-destroy') {
      const sandbox = String(input.sandbox || '').trim();
      const taskId = String(input.taskId || '').trim();
      if (!sandbox || !taskId) return json(res, 400, { ok: false, error: 'Sandbox and task ID are required' });
      const command = input.action === 'task-resume' ? 'start' : input.action.slice(5);
      args = ['task', command, sandbox, '--task-id', taskId];
    }
    if (input.action === 'task-respond') {
      const sandbox = String(input.sandbox || '').trim();
      const taskId = String(input.taskId || '').trim();
      const requestId = String(input.requestId || '').trim();
      const message = String(input.message || '').trim();
      if (!sandbox || !taskId || !requestId || !message) return json(res, 400, { ok: false, error: 'Sandbox, task ID, request ID, and response are required' });
      args = ['task', 'respond', sandbox, '--task-id', taskId, '--request-id', requestId, '--message', message];
    }
    if (!args) return json(res, 400, { error: 'Unsupported action' });
    if (input.action === 'refresh') return json(res, 200, await getSnapshot());
    const actionTimeout = ['gateway-', 'vm-create', 'sandbox-'].some(prefix => input.action.startsWith(prefix)) ? 10 * 60 * 1000 : timeoutMs;
    try { return json(res, 200, { ok: true, result: await runNoca(args, { timeout: actionTimeout }) }); }
    catch (error) { return json(res, error.status || 500, { ok: false, error: error.message, cli, args }); }
  }
  if (req.method === 'POST' && url.pathname === '/api/chat') {
    const input = await body(req);
    const sandbox = String(input.sandbox || '').trim();
    const taskId = String(input.taskId || '').trim();
    if (!sandbox) return json(res, 400, { ok: false, error: 'Sandbox is required' });
    try {
      if (input.kind === 'start') {
        const query = String(input.message || '').trim();
        if (!query) return json(res, 400, { ok: false, error: 'Message is required' });
        const id = taskId || `chat-${Date.now().toString(36)}`;
        const operation = startNocaBackground(['task', 'start', sandbox, '--task-id', id, '--query', query]);
        return json(res, 202, { ok: true, taskId: id, operation });
      }
      if (input.kind === 'respond') {
        const requestId = String(input.requestId || '').trim();
        const message = String(input.message || '').trim();
        const decision = String(input.decision || '').trim();
        if (!taskId || !requestId || (!message && !['approve', 'deny'].includes(decision))) return json(res, 400, { ok: false, error: 'taskId, requestId, and a message or approval decision are required' });
        const responseArgs = ['task', 'respond', sandbox, '--task-id', taskId, '--request-id', requestId];
        if (decision) responseArgs.push('--decision', decision); else responseArgs.push('--message', message);
        await runNoca(responseArgs);
        const operation = startNocaBackground(['task', 'start', sandbox, '--task-id', taskId]);
        return json(res, 202, { ok: true, taskId, operation });
      }
      if (input.kind === 'stop') {
        await runNoca(['task', 'stop', sandbox, '--task-id', taskId]);
        return json(res, 200, { ok: true, taskId });
      }
      if (input.kind === 'resume') {
        const operation = startNocaBackground(['task', 'start', sandbox, '--task-id', taskId]);
        return json(res, 202, { ok: true, taskId, operation });
      }
      return json(res, 400, { ok: false, error: 'Unsupported chat action' });
    } catch (error) { return json(res, 500, { ok: false, error: error.message }); }
  }
  if (req.method === 'GET') {
    const requested = url.pathname === '/' ? '/chat.html' : url.pathname;
    if (!requested.startsWith('/')) return json(res, 400, { error: 'Invalid path' });
    try {
      const file = await readFile(path.join(root, 'public', requested));
      const type = requested.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain; charset=utf-8';
      res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
      return res.end(file);
    } catch { return json(res, 404, { error: 'Not found' }); }
  }
  return json(res, 404, { error: 'Not found' });
}

http.createServer((req, res) => route(req, res).catch(error => json(res, 500, { error: error.message })))
  .listen(port, '127.0.0.1', () => console.log(`NOCA UI: http://127.0.0.1:${port}`));
