import { constants } from 'node:fs';
import { open, readdir, type FileHandle } from 'node:fs/promises';
import { join } from 'node:path';
import type { Prisma } from '@prisma/client';
import { normalizeCowrieRecord } from './normalize';

const batchSize = 250;
const maxLineBytes = 64 * 1024;
const cowrieLog = /^cowrie\.json(?:\.\d{4}[-_]\d{1,2}[-_]\d{1,2})?$/;

export interface CowrieStore {
  readPosition(sensorId: string, fileId: string): Promise<bigint>;
  commit(
    sensorId: string,
    fileId: string,
    start: bigint,
    end: bigint,
    events: Prisma.EventCreateManyInput[],
  ): Promise<void>;
}

async function readBatch(file: FileHandle, start: number, size: number, accept: (line: string, offset: number) => void) {
  const chunk = Buffer.alloc(16 * 1024);
  const line = Buffer.alloc(maxLineBytes);
  let offset = start;
  let lineStart = start;
  let lineSize = 0;
  let completed = 0;

  while (offset < size) {
    const { bytesRead } = await file.read(chunk, 0, Math.min(chunk.length, size - offset), offset);
    if (!bytesRead) break;
    const data = chunk.subarray(0, bytesRead);

    for (let startInChunk = 0; startInChunk < bytesRead;) {
      const newline = data.indexOf(10, startInChunk);
      const end = newline < 0 ? bytesRead : newline;
      const fragmentSize = end - startInChunk;
      if (lineSize + fragmentSize <= line.length) data.copy(line, lineSize, startInChunk, end);
      lineSize += fragmentSize;
      if (newline < 0) break;

      if (lineSize <= line.length) accept(line.toString('utf8', 0, lineSize), lineStart);
      lineStart = offset + newline + 1;
      lineSize = 0;
      completed++;
      if (completed === batchSize) return lineStart;
      startInChunk = newline + 1;
    }
    offset += bytesRead;
  }
  // The writer can still be appending the last line.
  return lineStart;
}

export async function importCowrieLogs(directory: string, sensorId: string, store: CowrieStore) {
  const files = await readdir(directory, { withFileTypes: true });
  for (const entry of files.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile() || !cowrieLog.test(entry.name)) continue;

    const file = await open(join(directory, entry.name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
      .catch((error: NodeJS.ErrnoException) => {
        // The active name can disappear between readdir and open during rotation.
        if (error.code !== 'ENOENT' && error.code !== 'ELOOP') throw error;
        return null;
      });
    if (!file) continue;

    try {
      const stat = await file.stat({ bigint: true });
      if (!stat.isFile() || stat.size === 0n) continue;
      if (stat.birthtimeNs <= 0n) throw new Error('Cowrie volume must provide a file creation timestamp');
      if (stat.size > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Cowrie log exceeds supported file size');
      // Inode and birth time survive a rename and distinguish a reused inode.
      const fileId = `${stat.ino}-${stat.birthtimeNs}`;
      const start = await store.readPosition(sensorId, fileId);
      if (start === stat.size) continue;
      // A file might have grown after stat and been read by another poller.
      // Cowrie rotates by rename and creates a new file.
      if (start > stat.size) continue;

      const events: Prisma.EventCreateManyInput[] = [];
      const end = await readBatch(file, Number(start), Number(stat.size), (line, offset) => {
        const event = normalizeCowrieRecord(line, sensorId, `${fileId}:${offset}`);
        if (event) events.push(event);
      });
      if (BigInt(end) > start) await store.commit(sensorId, fileId, start, BigInt(end), events);
    } finally {
      await file.close();
    }
  }
}
