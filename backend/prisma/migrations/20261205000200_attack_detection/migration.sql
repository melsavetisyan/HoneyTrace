-- CreateEnum
CREATE TYPE "IncidentSeverity" AS ENUM ('MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "IncidentType" AS ENUM ('SSH_BRUTE_FORCE', 'LOGIN_AFTER_FAILURES', 'POST_LOGIN_ACTIVITY');

-- CreateTable
CREATE TABLE "Incident" (
    "id" UUID NOT NULL,
    "ruleId" VARCHAR(4) NOT NULL,
    "type" "IncidentType" NOT NULL,
    "severity" "IncidentSeverity" NOT NULL,
    "sensorId" VARCHAR(64) NOT NULL,
    "sourceIp" VARCHAR(45) NOT NULL,
    "sessionId" VARCHAR(12),
    "firstSeenAt" TIMESTAMPTZ(3) NOT NULL,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL,
    "eventCount" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "detectionKey" VARCHAR(64) NOT NULL,

    CONSTRAINT "Incident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IncidentEvent" (
    "incidentId" UUID NOT NULL,
    "eventId" UUID NOT NULL,

    CONSTRAINT "IncidentEvent_pkey" PRIMARY KEY ("incidentId","eventId")
);

-- CreateTable
CREATE TABLE "DetectionCheckpoint" (
    "sensorId" VARCHAR(64) NOT NULL,
    "eventCount" INTEGER NOT NULL,

    CONSTRAINT "DetectionCheckpoint_pkey" PRIMARY KEY ("sensorId")
);

-- CreateIndex
CREATE INDEX "Incident_lastSeenAt_id_idx" ON "Incident"("lastSeenAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Incident_sensorId_detectionKey_key" ON "Incident"("sensorId", "detectionKey");

-- CreateIndex
CREATE INDEX "IncidentEvent_eventId_idx" ON "IncidentEvent"("eventId");

-- CreateIndex
CREATE INDEX "Event_eventType_sensorId_idx" ON "Event"("eventType", "sensorId");

-- AddForeignKey
ALTER TABLE "IncidentEvent" ADD CONSTRAINT "IncidentEvent_incidentId_fkey" FOREIGN KEY ("incidentId") REFERENCES "Incident"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IncidentEvent" ADD CONSTRAINT "IncidentEvent_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;
