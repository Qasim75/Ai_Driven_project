-- AlterEnum
ALTER TYPE "ReferenceValidationStatus" ADD VALUE 'RUNNING';

-- CreateEnum
CREATE TYPE "OutputComparison" AS ENUM ('EXACT', 'TRAILING_WHITESPACE', 'TOKENS');

-- CreateEnum
CREATE TYPE "TestAttemptStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "SubmissionStatus" AS ENUM ('QUEUED', 'RUNNING', 'ACCEPTED', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'OUTPUT_LIMIT_EXCEEDED', 'INTERNAL_ERROR', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CaseVerdict" AS ENUM ('PASSED', 'WRONG_ANSWER', 'COMPILATION_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT_EXCEEDED', 'MEMORY_LIMIT_EXCEEDED', 'OUTPUT_LIMIT_EXCEEDED', 'INTERNAL_ERROR', 'SKIPPED');

-- AlterTable
ALTER TABLE "problems" ADD COLUMN     "outputComparison" "OutputComparison" NOT NULL DEFAULT 'TRAILING_WHITESPACE';

-- AlterTable
ALTER TABLE "reference_solutions" ADD COLUMN     "validationDetails" JSONB;

-- CreateTable
CREATE TABLE "reference_validations" (
    "id" TEXT NOT NULL,
    "referenceSolutionId" TEXT NOT NULL,
    "status" "ReferenceValidationStatus" NOT NULL,
    "message" VARCHAR(500) NOT NULL,
    "passedCount" INTEGER NOT NULL DEFAULT 0,
    "totalCount" INTEGER NOT NULL DEFAULT 0,
    "details" JSONB,
    "triggeredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reference_validations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_attempts" (
    "id" TEXT NOT NULL,
    "testAssignmentId" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deadlineAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "status" "TestAttemptStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submissions" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "testId" TEXT,
    "testAttemptId" TEXT,
    "clientKey" VARCHAR(64),
    "attemptNumber" INTEGER NOT NULL,
    "language" "Language" NOT NULL,
    "sourceCode" TEXT NOT NULL,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'QUEUED',
    "passedCount" INTEGER NOT NULL DEFAULT 0,
    "totalCount" INTEGER NOT NULL DEFAULT 0,
    "rawScore" DECIMAL(8,2),
    "score" DECIMAL(8,2),
    "totalMarks" INTEGER NOT NULL,
    "penaltyPercent" INTEGER NOT NULL DEFAULT 0,
    "executionTimeMs" INTEGER,
    "memoryKb" INTEGER,
    "errorMessage" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "submissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_results" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "testCaseId" TEXT,
    "ordinal" INTEGER NOT NULL,
    "isHidden" BOOLEAN NOT NULL,
    "weight" INTEGER NOT NULL,
    "status" "CaseVerdict" NOT NULL,
    "executionTimeMs" INTEGER,
    "memoryKb" INTEGER,
    "awardedWeight" INTEGER NOT NULL DEFAULT 0,
    "stdoutPreview" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "submission_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "test_problem_scores" (
    "id" TEXT NOT NULL,
    "testAttemptId" TEXT NOT NULL,
    "problemId" TEXT NOT NULL,
    "score" DECIMAL(8,2) NOT NULL,
    "totalMarks" INTEGER NOT NULL,
    "countedSubmissionId" TEXT,
    "gradedSubmissions" INTEGER NOT NULL DEFAULT 0,
    "wrongAttempts" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_problem_scores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "code_runs" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "problemId" TEXT,
    "language" "Language" NOT NULL,
    "sourceCode" TEXT NOT NULL,
    "stdin" TEXT NOT NULL DEFAULT '',
    "status" "SubmissionStatus" NOT NULL DEFAULT 'QUEUED',
    "stdout" TEXT,
    "stderr" TEXT,
    "compileOutput" TEXT,
    "executionTimeMs" INTEGER,
    "memoryKb" INTEGER,
    "exitCode" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "code_runs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "reference_validations_referenceSolutionId_createdAt_idx" ON "reference_validations"("referenceSolutionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "test_attempts_testAssignmentId_key" ON "test_attempts"("testAssignmentId");

-- CreateIndex
CREATE INDEX "test_attempts_deadlineAt_idx" ON "test_attempts"("deadlineAt");

-- CreateIndex
CREATE INDEX "submissions_studentId_problemId_testId_idx" ON "submissions"("studentId", "problemId", "testId");

-- CreateIndex
CREATE INDEX "submissions_testId_problemId_idx" ON "submissions"("testId", "problemId");

-- CreateIndex
CREATE INDEX "submissions_testAttemptId_problemId_idx" ON "submissions"("testAttemptId", "problemId");

-- CreateIndex
CREATE INDEX "submissions_status_idx" ON "submissions"("status");

-- CreateIndex
CREATE UNIQUE INDEX "submissions_studentId_clientKey_key" ON "submissions"("studentId", "clientKey");

-- CreateIndex
CREATE INDEX "submission_results_testCaseId_idx" ON "submission_results"("testCaseId");

-- CreateIndex
CREATE UNIQUE INDEX "submission_results_submissionId_ordinal_key" ON "submission_results"("submissionId", "ordinal");

-- CreateIndex
CREATE UNIQUE INDEX "test_problem_scores_testAttemptId_problemId_key" ON "test_problem_scores"("testAttemptId", "problemId");

-- CreateIndex
CREATE INDEX "code_runs_studentId_createdAt_idx" ON "code_runs"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "code_runs_createdAt_idx" ON "code_runs"("createdAt");

-- AddForeignKey
ALTER TABLE "reference_validations" ADD CONSTRAINT "reference_validations_referenceSolutionId_fkey" FOREIGN KEY ("referenceSolutionId") REFERENCES "reference_solutions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reference_validations" ADD CONSTRAINT "reference_validations_triggeredById_fkey" FOREIGN KEY ("triggeredById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_attempts" ADD CONSTRAINT "test_attempts_testAssignmentId_fkey" FOREIGN KEY ("testAssignmentId") REFERENCES "test_assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_testId_fkey" FOREIGN KEY ("testId") REFERENCES "tests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_testAttemptId_fkey" FOREIGN KEY ("testAttemptId") REFERENCES "test_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_results" ADD CONSTRAINT "submission_results_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_problem_scores" ADD CONSTRAINT "test_problem_scores_testAttemptId_fkey" FOREIGN KEY ("testAttemptId") REFERENCES "test_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_problem_scores" ADD CONSTRAINT "test_problem_scores_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "code_runs" ADD CONSTRAINT "code_runs_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "code_runs" ADD CONSTRAINT "code_runs_problemId_fkey" FOREIGN KEY ("problemId") REFERENCES "problems"("id") ON DELETE SET NULL ON UPDATE CASCADE;
