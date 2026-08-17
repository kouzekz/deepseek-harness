/**
 * In-memory DeepSeek chat plugin: serves the Chinese chat page and streams
 * one conversation through `ctx.llm` over SSE.
 * @module simple-chat/plugin
 */

import { readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'
import {
  BlockAssembler,
  createAssistantMessage,
  createUserMessage,
  LlmError,
  type Message,
} from '@deepseek-ai/dsh-llm'

/** Stable Cordis plugin name. */
export const name = 'simple-chat'

/** Services required before routes can register. */
export const inject = ['llm', 'webServer']

const PROVIDER = 'deepseek-official'
const MODEL = 'deepseek-v4-flash'
const SYSTEM = "You are a helpful assistant. Reply in the user's language."
const MAX_BODY_BYTES = 64 * 1024
const INDEX_HTML = readFileSync(fileURLToPath(new URL('../public/index.html', import.meta.url)), 'utf8')
const MISSING_KEY = '未配置可用的 DeepSeek API Key。请在启动环境或仓库根目录 .env 中设置 DEEPSEEK_API_KEY。'

/**
 * Register `/` (chat page) and `/chat` (SSE turn) on the web server.
 * @param ctx - Host plugin context with `llm` and `webServer`.
 */
export function apply(ctx: Context): void {
  const history: Message[] = []
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/',
    handler: (req, res) => { handleIndex(req, res) },
  }), 'simple-chat: /')
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/chat',
    handler: (req, res) => handleChat(ctx, history, req, res),
  }), 'simple-chat: /chat')
}

function handleIndex(req: IncomingMessage, res: ServerResponse): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { allow: 'GET, HEAD' })
    res.end()
    return
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
  res.end(req.method === 'HEAD' ? undefined : INDEX_HTML)
}

async function handleChat(
  ctx: Context,
  history: Message[],
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== 'POST') {
    res.writeHead(405, { allow: 'POST' })
    res.end()
    return
  }
  let body: unknown
  try {
    body = await readJsonBody(req, MAX_BODY_BYTES)
  } catch (error) {
    jsonError(res, 400, error instanceof BodyLimitError ? '请求过大' : '请求体必须是 JSON')
    return
  }
  const text = typeof body === 'object' && body !== null && 'text' in body && typeof body.text === 'string'
    ? body.text.trim()
    : ''
  if (text.length === 0) {
    jsonError(res, 400, '消息不能为空')
    return
  }

  const user = createUserMessage({
    content: [{ type: 'text', text }],
    source: { kind: 'user' },
  })
  history.push(user)

  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache',
    connection: 'keep-alive',
  })

  const abort = new AbortController()
  res.on('close', () => {
    if (!res.writableEnded) abort.abort()
  })

  const assembler = new BlockAssembler()
  try {
    for await (const chunk of ctx.llm.stream({
      provider: PROVIDER,
      model: MODEL,
      messages: history,
      system: SYSTEM,
      signal: abort.signal,
    })) {
      assembler.push(chunk)
      if (chunk.type === 'text-delta' && chunk.text.length > 0) {
        writeSse(res, { type: 'delta', text: chunk.text })
      }
    }
  } catch (error) {
    writeSse(res, { type: 'error', message: describeThrown(error) })
    res.end()
    return
  }

  const finish = assembler.finish
  if (finish.kind === 'error' || finish.kind === 'aborted') {
    writeSse(res, { type: 'error', message: describeFailure(finish.failure.code, finish.failure.message) })
    res.end()
    return
  }

  history.push(createAssistantMessage({
    content: assembler.blocks(),
    source: { provider: PROVIDER, model: MODEL },
  }))
  writeSse(res, { type: 'done' })
  res.end()
}

function writeSse(res: ServerResponse, payload: { type: string; text?: string; message?: string }): void {
  if (res.writableEnded) return
  res.write(`data: ${JSON.stringify(payload)}\n\n`)
}

function jsonError(res: ServerResponse, status: number, message: string): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify({ error: message }))
}

function describeThrown(error: unknown): string {
  if (error instanceof LlmError) return describeFailure(error.code, error.message)
  return error instanceof Error && error.message.length > 0 ? error.message : '模型调用失败'
}

function describeFailure(code: string, message: string): string {
  switch (code) {
    case 'MISSING_CREDENTIAL':
    case 'INVALID_CREDENTIAL':
    case 'AUTH':
      return MISSING_KEY
    default:
      return message.length > 0 ? message : '模型调用失败'
  }
}

class BodyLimitError extends Error {
  constructor() {
    super('body too large')
    this.name = 'BodyLimitError'
  }
}

/**
 * Buffer one JSON request body up to `maxBytes`.
 * @param req - incoming HTTP request.
 * @param maxBytes - maximum accepted body size.
 * @returns the parsed JSON value.
 */
async function readJsonBody(req: IncomingMessage, maxBytes: number): Promise<unknown> {
  const declared = req.headers['content-length']
  if (declared !== undefined && Number(declared) > maxBytes) throw new BodyLimitError()
  const chunks: Buffer[] = []
  let received = 0
  for await (const chunk of req) {
    const buffer = chunk as Buffer
    received += buffer.byteLength
    if (received > maxBytes) throw new BodyLimitError()
    chunks.push(buffer)
  }
  const raw = Buffer.concat(chunks).toString('utf8')
  return JSON.parse(raw) as unknown
}
