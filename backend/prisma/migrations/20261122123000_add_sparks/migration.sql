-- CreateTable
CREATE TABLE "Spark" (
    "id" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "caption" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "Spark_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SparkMedia" (
    "id" UUID NOT NULL,
    "sparkId" UUID,
    "ownerId" UUID NOT NULL,
    "status" "CloudMediaStatus" NOT NULL DEFAULT 'PENDING',
    "storageKey" VARCHAR(255) NOT NULL,
    "url" TEXT NOT NULL,
    "mimeType" VARCHAR(120) NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "SparkMedia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SparkHype" (
    "id" UUID NOT NULL,
    "sparkId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SparkHype_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Spark_authorId_createdAt_idx" ON "Spark"("authorId", "createdAt");

-- CreateIndex
CREATE INDEX "Spark_createdAt_idx" ON "Spark"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SparkMedia_sparkId_key" ON "SparkMedia"("sparkId");

-- CreateIndex
CREATE UNIQUE INDEX "SparkMedia_storageKey_key" ON "SparkMedia"("storageKey");

-- CreateIndex
CREATE INDEX "SparkMedia_ownerId_createdAt_idx" ON "SparkMedia"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "SparkMedia_status_createdAt_idx" ON "SparkMedia"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SparkHype_sparkId_userId_key" ON "SparkHype"("sparkId", "userId");

-- CreateIndex
CREATE INDEX "SparkHype_sparkId_idx" ON "SparkHype"("sparkId");

-- AddForeignKey
ALTER TABLE "Spark" ADD CONSTRAINT "Spark_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SparkMedia" ADD CONSTRAINT "SparkMedia_sparkId_fkey" FOREIGN KEY ("sparkId") REFERENCES "Spark"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SparkMedia" ADD CONSTRAINT "SparkMedia_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SparkHype" ADD CONSTRAINT "SparkHype_sparkId_fkey" FOREIGN KEY ("sparkId") REFERENCES "Spark"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SparkHype" ADD CONSTRAINT "SparkHype_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
