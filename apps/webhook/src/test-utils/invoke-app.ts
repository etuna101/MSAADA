import { PassThrough } from 'node:stream';
import { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import type { Express } from 'express';

export interface InvokeOptions {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: string | Buffer;
}

export interface InvokeResult {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  json: <T = unknown>() => T;
}

/**
 * Invokes an Express application in-memory without binding a TCP socket.
 * This allows fast, deterministic HTTP + middleware testing in restricted environments.
 */
export async function invokeApp(app: Express, options: InvokeOptions): Promise<InvokeResult> {
  const socket = new PassThrough() as unknown as Socket;
  const req = new IncomingMessage(socket);
  req.method = options.method.toUpperCase();
  req.url = options.url;

  const normalizedHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(options.headers ?? {})) {
    normalizedHeaders[k.toLowerCase()] = v;
  }

  const bodyBuf =
    options.body === undefined
      ? Buffer.alloc(0)
      : typeof options.body === 'string'
        ? Buffer.from(options.body, 'utf8')
        : options.body;

  if (bodyBuf.length > 0 && !normalizedHeaders['content-length']) {
    normalizedHeaders['content-length'] = String(bodyBuf.length);
  }
  req.headers = normalizedHeaders;

  const res = new ServerResponse(req);
  const chunks: Buffer[] = [];

  const originalWrite = res.write.bind(res);
  const originalEnd = res.end.bind(res);

  const toChunkBuffer = (chunk: unknown, encoding?: BufferEncoding): Buffer | null => {
    if (Buffer.isBuffer(chunk)) return chunk;
    if (chunk instanceof Uint8Array) return Buffer.from(chunk);
    if (typeof chunk === 'string') return Buffer.from(chunk, encoding ?? 'utf8');
    return null;
  };

  return new Promise<InvokeResult>((resolve, reject) => {
    res.write = ((
      chunk: unknown,
      encoding?: BufferEncoding | ((err?: Error | null) => void),
      cb?: (err?: Error | null) => void,
    ) => {
      const buf = toChunkBuffer(chunk, typeof encoding === 'string' ? encoding : undefined);
      if (buf) chunks.push(buf);
      return originalWrite(chunk, encoding as BufferEncoding, cb);
    }) as typeof res.write;

    res.end = ((chunk?: unknown, encoding?: BufferEncoding | (() => void), cb?: () => void) => {
      const buf = toChunkBuffer(chunk, typeof encoding === 'string' ? encoding : undefined);
      if (buf) chunks.push(buf);
      const result = originalEnd(chunk, encoding as BufferEncoding, cb);
      const text = Buffer.concat(chunks).toString('utf8');
      resolve({
        status: res.statusCode,
        headers: res.getHeaders() as Record<string, string | string[] | undefined>,
        text,
        json: <T = unknown>() => JSON.parse(text) as T,
      });
      return result;
    }) as typeof res.end;

    res.on('error', reject);

    app(req, res);

    // Emit request body asynchronously so Express body-parser listeners attach first
    queueMicrotask(() => {
      if (bodyBuf.length > 0) {
        req.push(bodyBuf);
      }
      req.push(null);
    });
  });
}
