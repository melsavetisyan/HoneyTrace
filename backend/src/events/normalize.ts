import { isIP } from 'node:net';
import type { Prisma } from '@prisma/client';

const eventTypes = new Set([
  'cowrie.session.connect', 'cowrie.session.closed', 'cowrie.session.file_upload',
  'cowrie.session.file_download', 'cowrie.session.file_download.failed',
  'cowrie.session.params', 'cowrie.login.success', 'cowrie.login.failed',
  'cowrie.client.version', 'cowrie.client.kex', 'cowrie.client.size',
  'cowrie.client.fingerprint', 'cowrie.command.input', 'cowrie.command.failed',
  'cowrie.log.open', 'cowrie.log.closed', 'cowrie.direct-tcpip.request',
  'cowrie.direct-tcpip.data',
]);

function port(value: unknown): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 65535 ? value : null;
}

function timestamp(value: unknown): Date | null {
  if (typeof value !== 'string' ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(value)) return null;

  const date = new Date(value);
  const utcWallTime = new Date(value.slice(0, 19) + 'Z');
  if (!Number.isFinite(date.getTime()) || !Number.isFinite(utcWallTime.getTime()) ||
      utcWallTime.toISOString().slice(0, 19) !== value.slice(0, 19)) return null;
  return date;
}

export function normalizeCowrieRecord(
  line: string,
  sensorId: string,
  sourceRecordId: string,
): Prisma.EventCreateManyInput | null {
  let record: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(line);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    record = parsed as Record<string, unknown>;
  } catch {
    return null;
  }

  const occurredAt = timestamp(record.timestamp);
  if (!occurredAt || typeof record.eventid !== 'string' || !record.eventid.trim()) return null;

  const eventType = eventTypes.has(record.eventid) ? record.eventid : 'cowrie.unknown';
  const details: Prisma.InputJsonObject = {
    ...(eventType === 'cowrie.session.closed' && typeof record.duration === 'number' &&
      Number.isFinite(record.duration) && record.duration >= 0 ? { duration: record.duration } : {}),
    ...(typeof record.late === 'boolean' ? { late: record.late } : {}),
  };

  return {
    sensorId,
    eventType,
    sessionId: typeof record.session === 'string' && /^[a-f0-9]{12}$/i.test(record.session) ? record.session.toLowerCase() : null,
    sourceIp: typeof record.src_ip === 'string' && !record.src_ip.includes('%') && isIP(record.src_ip) ? record.src_ip : null,
    sourcePort: port(record.src_port),
    destinationPort: port(record.dst_port),
    protocol: record.protocol === 'ssh' || record.protocol === 'telnet' ? record.protocol : null,
    occurredAt,
    details,
    sourceRecordId,
  };
}
