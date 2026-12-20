-- CreateEnum
CREATE TYPE "Difficulty" AS ENUM ('EASY', 'MEDIUM', 'HARD');

-- CreateEnum
CREATE TYPE "ProblemStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "Language" AS ENUM ('PYTHON', 'C', 'CPP', 'JAVA', 'JAVASCRIPT');

-- CreateEnum
CREATE TYPE "ProblemScoring" AS ENUM ('PARTIAL', 'ALL_OR_NOTHING');

-- CreateEnum
CREATE TYPE "TestCaseCategory" AS ENUM ('BASIC', 'EDGE', 'BOUNDARY', 'LARGE', 'RANDOM');

-- CreateEnum
CREATE TYPE "ReferenceValidationStatus" AS ENUM ('PENDING', 'PASSED', 'FAILED');

-- CreateEnum
CREATE TYPE "TestStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "TestScoringMode" AS ENUM ('PARTIAL', 'ALL_OR_NOTHING');

-- CreateEnum
CREATE TYPE "SubmissionPolicy" AS ENUM ('BEST', 'LAST');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('ASSIGNED', 'JOINED');

-- CreateEnum
CREATE TYPE "AssignmentSource" AS ENUM ('TEACHER', 'ACCESS_CODE');

-- CreateTable
CREATE TABLE "problems" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "statement" TEXT NOT NULL DEFAULT '',
    "inputFormat" TEXT NOT NULL DEFAULT '',
    "outputFormat" TEXT NOT NULL DEFAULT '',
    "constraints" TEXT NOT NULL DEFAULT '',
    "explanation" TEXT,
    "category" VARCHAR(60),
    "difficulty" "Difficulty" NOT NULL DEFAULT 'EASY',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "marks" INTEGER NOT NULL DEFAULT 100,
    "scoringMode" "ProblemScoring" NOT NULL DEFAULT 'PARTIAL',
    "timeLimitMs" INTEGER NOT NULL DEFAULT 2000,
    "memoryLimitMb" INTEGER NOT NULL DEFAULT 256,
    "maxOutputKb" INTEGER NOT NULL DEFAULT 64,
    "stopOnFirstFailure" BOOLEAN NOT NULL DEFAULT false,
    "enabledLanguages" "Language"[] DEFAULT ARRAY['PYTHON', 'C', 'CPP', 'JAVA', 'JAVASCRIPT']::"Language"[],
    "teacherNotes" TEXT,
    "status" "ProblemStatus" NOT NULL DEFAULT 'DRAFT',
    "isShared" BOOLEAN NOT NULL DEFAULT true,
    "practiceEnabled" BOOLEAN NOT NULL DEFAULT false,
    "publishedWithPendingValidation" BOOLEAN NOT NULL DEFAULT false,
    "authorId" TEXT NOT NULL,
    "sourceProblemId" TEXT,
    "publishedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "problems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_cases" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "input" TEXT NOT NULL,
    "expectedOutput" TEXT NOT NULL,
    "description" VARCHAR(300),
    "isHidden" BOOLEAN NOT NULL DEFAULT true,
    "weight" INTEGER NOT NULL DEFAULT 1,
    "order" INTEGER NOT NULL DEFAULT 0,
    "category" "TestCaseCategory" NOT NULL DEFAULT 'BASIC',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "problem_starter_codes" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "language" "Language" NOT NULL,
    "sourceCode" TEXT NOT NULL,
    "functionSignature" VARCHAR(500),
    "instructions" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "problem_starter_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reference_solutions" (
    "id" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "language" "Language" NOT NULL,
    "sourceCode" TEXT NOT NULL,
    "validationStatus" "ReferenceValidationStatus" NOT NULL DEFAULT 'PENDING',
    "validationMessage" VARCHAR(500),
    "validatedAt" TIMESTAMP(3),
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reference_solutions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tests" (
    "id" TEXT NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "allowedLanguages" "Language"[] DEFAULT ARRAY['PYTHON', 'C', 'CPP', 'JAVA', 'JAVASCRIPT']::"Language"[],
    "maxSubmissionsPerProblem" INTEGER,
    "scoringMode" "TestScoringMode" NOT NULL DEFAULT 'PARTIAL',
    "submissionPolicy" "SubmissionPolicy" NOT NULL DEFAULT 'BEST',
    "wrongAttemptPenalty" INTEGER NOT NULL DEFAULT 0,
    "accessCode" VARCHAR(12) NOT NULL,
    "allowCodeJoin" BOOLEAN NOT NULL DEFAULT false,
    "passwordHash" TEXT,
    "status" "TestStatus" NOT NULL DEFAULT 'DRAFT',
    "createdById" TEXT NOT NULL,
    "sourceTestId" TEXT,
    "publishedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_problems" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "marks" INTEGER NOT NULL,

    CONSTRAINT "test_problems_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_assignments" (
    "id" TEXT NOT NULL,
    "testId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'ASSIGNED',
    "source" "AssignmentSource" NOT NULL DEFAULT 'TEACHER',
    "assignedById" TEXT,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "joinedAt" TIMESTAMP(3),

    CONSTRAINT "test_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "problems_slug_key" ON "problems"("slug");

-- CreateIndex
CREATE INDEX "problems_authorId_idx" ON "problems"("authorId");

-- CreateIndex
CREATE INDEX "problems_status_idx" ON "problems"("status");

-- CreateIndex
CREATE INDEX "problems_difficulty_idx" ON "problems"("difficulty");

-- CreateIndex
CREATE INDEX "problems_updatedAt_idx" ON "problems"("updatedAt");

-- CreateIndex
CREATE INDEX "problems_tags_idx" ON "problems" USING GIN ("tags");

-- CreateIndex
CREATE INDEX "test_cases_problemId_isHidden_order_idx" ON "test_cases"("problemId", "isHidden", "order");

-- CreateIndex
CREATE UNIQUE INDEX "problem_starter_codes_problemId_language_key" ON "problem_starter_codes"("problemId", "language");

-- CreateIndex
CREATE UNIQUE INDEX "reference_solutions_problemId_language_key" ON "reference_solutions"("problemId", "language");

-- CreateIndex
CREATE UNIQUE INDEX "tests_accessCode_key" ON "tests"("accessCode");

-- CreateIndex
CREATE INDEX "tests_createdById_idx" ON "tests"("createdById");

-- CreateIndex
CREATE INDEX "tests_status_idx" ON "tests"("status");

-- CreateIndex
CREATE INDEX "tests_startsAt_idx" ON "tests"("startsAt");

-- CreateIndex
CREATE INDEX "test_problems_problemId_idx" ON "test_problems"("problemId");

-- CreateIndex
CREATE UNIQUE INDEX "test_problems_testId_problemId_key" ON "test_problems"("testId", "problemId");

-- CreateIndex
CREATE INDEX "test_assignments_studentId_idx" ON "test_assignments"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "test_assignments_testId_studentId_key" ON "test_assignments"("testId", "studentId");

-- AddForeignKey
ALTER TABLE "problems" ADD CONSTRAINT "problems_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "problems" ADD CONSTRAINT "problems_sourceProblemId_fkey" FOREIGN KEY ("sourceProblemId") REFERENCES "problems"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_cases" ADD CONSTRAINT "test_cases_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "problem_starter_codes" ADD CONSTRAINT "problem_starter_codes_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reference_solutions" ADD CONSTRAINT "reference_solutions_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reference_solutions" ADD CONSTRAINT "reference_solutions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tests" ADD CONSTRAINT "tests_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tests" ADD CONSTRAINT "tests_sourceTestId_fkey" FOREIGN KEY ("sourceTestId") REFERENCES "tests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_problems" ADD CONSTRAINT "test_problems_testId_fkey" FOREIGN KEY ("testId") REFERENCES "tests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_problems" ADD CONSTRAINT "test_problems_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_assignments" ADD CONSTRAINT "test_assignments_testId_fkey" FOREIGN KEY ("testId") REFERENCES "tests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_assignments" ADD CONSTRAINT "test_assignments_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_assignments" ADD CONSTRAINT "test_assignments_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
