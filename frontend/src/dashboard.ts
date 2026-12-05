export interface EventRow {
  id: string;
  sensorId: string;
  occurredAt: string;
  eventType: string;
  sourceIp: string | null;
  sourcePort: number | null;
  destinationPort: number | null;
  protocol: string | null;
  sessionId: string | null;
}

export type IncidentType = 'SSH_BRUTE_FORCE' | 'LOGIN_AFTER_FAILURES' | 'POST_LOGIN_ACTIVITY';
export type Severity = 'HIGH' | 'MEDIUM';

export interface IncidentRow {
  id: string;
  ruleId: string;
  type: IncidentType;
  severity: Severity;
  sensorId: string;
  sourceIp: string;
  lastSeenAt: string;
}

export interface IncidentDetail extends IncidentRow {
  firstSeenAt: string;
  sessionId: string | null;
  eventCount: number;
  events: EventRow[];
}

export interface SessionRow {
  sensorId: string;
  sessionId: string;
  sourceIp: string | null;
  eventCount: number;
  startedAt: string;
  lastSeenAt: string;
}

export const incidentNames: Record<IncidentType, string> = {
  SSH_BRUTE_FORCE: 'SSH brute force',
  LOGIN_AFTER_FAILURES: 'Login after failures',
  POST_LOGIN_ACTIVITY: 'Post-login activity',
};

export const ruleReasons: Record<string, string> = {
  R001: 'At least five failed SSH logins were recorded within 60 seconds for the same sensor, source IP and protocol.',
  R002: 'A successful honeypot login followed at least three failures within five minutes in the same session, with the same source IP, sensor and protocol.',
  R003: 'A command-input event occurred after a successful honeypot login in the same session. No command text is retained in HoneyTrace.',
};

export const number = new Intl.NumberFormat('en-US');
export const dateTime = new Intl.DateTimeFormat('en-GB', {
  month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'UTC',
});
export function eventName(type: string) {
  return type.replace(/^cowrie\./, '').split(/[._]/).join(' ');
}

export function sessionPath(row: { sensorId: string; sessionId: string }) {
  return `/sessions/${encodeURIComponent(row.sensorId)}/${encodeURIComponent(row.sessionId)}`;
}
