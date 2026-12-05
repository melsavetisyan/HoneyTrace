import { IncidentSeverity, IncidentType } from '@prisma/client';

export const R001_MIN_FAILURES = 5;
export const R001_WINDOW_MS = 60_000;
export const R002_MIN_FAILURES = 3;
export const R002_WINDOW_MS = 5 * 60_000;

const failure = 'cowrie.login.failed';
const success = 'cowrie.login.success';
const command = 'cowrie.command.input';

export const detectionEventTypes = [failure, success, command];

const rules = {
  R001: {
    type: IncidentType.SSH_BRUTE_FORCE,
    severity: IncidentSeverity.MEDIUM,
    description: 'Вероятный перебор учётных данных по серии неудачных SSH-входов.',
  },
  R002: {
    type: IncidentType.LOGIN_AFTER_FAILURES,
    severity: IncidentSeverity.HIGH,
    description: 'Успешный вход в эмуляцию Cowrie после серии отказов в той же сессии.',
  },
  R003: {
    type: IncidentType.POST_LOGIN_ACTIVITY,
    severity: IncidentSeverity.MEDIUM,
    description: 'После успешного входа в Cowrie зафиксирован ввод команды.',
  },
} as const;

export interface DetectionEvent {
  id: string;
  sensorId: string;
  sourceIp: string | null;
  protocol: string | null;
  sessionId: string | null;
  eventType: string;
  occurredAt: Date;
}

type RuleId = keyof typeof rules;

function incident(
  ruleId: RuleId,
  anchor: string,
  sourceIp: string,
  sessionId: string | null,
  evidence: DetectionEvent[],
) {
  return {
    ruleId,
    ...rules[ruleId],
    detectionKey: `${ruleId}:${anchor}`,
    sensorId: evidence[0].sensorId,
    sourceIp,
    sessionId,
    firstSeenAt: evidence[0].occurredAt,
    lastSeenAt: evidence[evidence.length - 1].occurredAt,
    eventCount: evidence.length,
    eventIds: evidence.map(({ id }) => id),
  };
}

function append(groups: Map<string, DetectionEvent[]>, key: string[], event: DetectionEvent) {
  const encoded = JSON.stringify(key);
  const group = groups.get(encoded);
  if (group) group.push(event);
  else groups.set(encoded, [event]);
}

function bruteForce(events: DetectionEvent[]) {
  const results: ReturnType<typeof incident>[] = [];
  let start = 0;
  let burstStart = 0;
  let burstEnd = -1;

  const emit = () => {
    if (burstEnd < 0) return;
    const evidence = events.slice(burstStart, burstEnd + 1);
    const first = evidence[0];
    if (first.sourceIp) results.push(incident('R001', first.id, first.sourceIp, null, evidence));
  };

  for (let end = 0; end < events.length; end++) {
    while (events[end].occurredAt.getTime() - events[start].occurredAt.getTime() > R001_WINDOW_MS) start++;
    if (end - start + 1 < R001_MIN_FAILURES) continue;
    if (start > burstEnd) {
      emit();
      burstStart = start;
    }
    burstEnd = end;
  }
  emit();
  return results;
}

function loginAfterFailures(events: DetectionEvent[]) {
  const results: ReturnType<typeof incident>[] = [];
  let failures: DetectionEvent[] = [];
  let previousSuccess = Number.NEGATIVE_INFINITY;

  for (const event of events) {
    if (event.eventType === failure) {
      failures.push(event);
      continue;
    }

    const time = event.occurredAt.getTime();
    const evidence = failures.filter(({ occurredAt }) => {
      const failedAt = occurredAt.getTime();
      return failedAt >= time - R002_WINDOW_MS && failedAt > previousSuccess && failedAt < time;
    });
    if (evidence.length >= R002_MIN_FAILURES && event.sourceIp) {
      results.push(incident('R002', event.id, event.sourceIp, event.sessionId, [...evidence, event]));
    }
    failures = [];
    previousSuccess = time;
  }
  return results;
}

function postLoginActivity(events: DetectionEvent[]) {
  const login = events.find((event) => event.eventType === success && event.sourceIp);
  if (!login?.sourceIp || !login.sessionId) return null;

  const inputs = events.filter((event) => event.eventType === command && event.occurredAt > login.occurredAt);
  return inputs.length ? incident('R003', login.sessionId, login.sourceIp, login.sessionId, [login, ...inputs]) : null;
}

export function detectIncidents(events: readonly DetectionEvent[]) {
  // Sort by occurrence time so an event arriving late is evaluated where it occurred.
  const ordered = [...events].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || a.id.localeCompare(b.id));
  const sshFailures = new Map<string, DetectionEvent[]>();
  const sessionLogins = new Map<string, DetectionEvent[]>();
  const sessionActivity = new Map<string, DetectionEvent[]>();

  for (const event of ordered) {
    const { sensorId, sourceIp, protocol, sessionId, eventType } = event;
    if (eventType === failure && protocol === 'ssh' && sourceIp) append(sshFailures, [sensorId, sourceIp, protocol], event);
    if ((eventType === failure || eventType === success) && sourceIp && protocol && sessionId) {
      append(sessionLogins, [sensorId, sourceIp, protocol, sessionId], event);
    }
    if ((eventType === success || eventType === command) && sessionId) {
      append(sessionActivity, [sensorId, sessionId], event);
    }
  }

  const incidents = [...sshFailures.values()].flatMap(bruteForce);
  incidents.push(...[...sessionLogins.values()].flatMap(loginAfterFailures));
  for (const group of sessionActivity.values()) {
    const candidate = postLoginActivity(group);
    if (candidate) incidents.push(candidate);
  }
  return incidents;
}
