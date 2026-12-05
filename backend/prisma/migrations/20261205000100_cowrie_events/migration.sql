-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "Event" (
    "id" UUID NOT NULL,
    "sensorId" VARCHAR(64) NOT NULL,
    "eventType" VARCHAR(64) NOT NULL,
    "sessionId" VARCHAR(12),
    "sourceIp" VARCHAR(45),
    "sourcePort" INTEGER,
    "destinationPort" INTEGER,
    "protocol" VARCHAR(6),
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "details" JSONB NOT NULL,
    "sourceRecordId" VARCHAR(80) NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CowrieCheckpoint" (
    "sensorId" VARCHAR(64) NOT NULL,
    "fileId" VARCHAR(64) NOT NULL,
    "position" BIGINT NOT NULL DEFAULT 0,

    CONSTRAINT "CowrieCheckpoint_pkey" PRIMARY KEY ("sensorId","fileId")
);

-- CreateIndex
CREATE INDEX "Event_occurredAt_id_idx" ON "Event"("occurredAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "Event_sensorId_sourceRecordId_key" ON "Event"("sensorId", "sourceRecordId");

