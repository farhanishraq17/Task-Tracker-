// Attachment storage: private Vercel Blob when BLOB_READ_WRITE_TOKEN is set, otherwise the local data/files folder.
// Files are only ever served through this router, so the login (when enabled) protects them too.
import { Router } from 'express';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { put, del, get } from '@vercel/blob';
import { FILES_DIR, bad } from './db.js';

export const useBlob = () => !!process.env.BLOB_READ_WRITE_TOKEN;
// ponytail: server-side upload is capped by Vercel's 4.5 MB request body; use client uploads (handleUpload) if bigger files are needed.
export const MAX_HOSTED_UPLOAD = 4.5 * 1024 * 1024;

export async function saveFile(name, buffer) {
  if (useBlob()) {
    if (buffer.length > MAX_HOSTED_UPLOAD) throw bad('Hosted uploads are limited to 4.5 MB', 413);
    await put(name, buffer, { access: 'private', addRandomSuffix: false });
  } else fs.writeFileSync(path.join(FILES_DIR, name), buffer);
}

export async function removeFile(name) {
  if (useBlob()) await del(name).catch(() => {}); // already gone is fine
  else fs.rmSync(path.join(FILES_DIR, name), { force: true });
}

const r = Router();
r.get('/:name', async (req, res) => {
  const name = req.params.name;
  if (!/^[\w.\- ()[\]]+$/.test(name) || name.includes('..')) throw bad('Invalid file name', 404);
  if (!useBlob()) return express.static(FILES_DIR)(req, res, () => res.status(404).end());
  const f = await get(name, { access: 'private' });
  if (!f || f.statusCode !== 200) throw bad('File not found', 404);
  res.setHeader('Content-Type', f.blob.contentType || 'application/octet-stream');
  res.setHeader('Content-Length', f.blob.size);
  res.setHeader('Cache-Control', 'private, max-age=3600');
  Readable.fromWeb(f.stream).pipe(res);
});
export default r;
