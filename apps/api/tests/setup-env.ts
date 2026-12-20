// Loaded before app modules so env validation sees test values.
process.env.NODE_ENV = "test";
process.env.DATABASE_URL ??= "postgresql://judge:judge_dev_pw@localhost:5432/judge_test";
process.env.REDIS_URL ??= "redis://localhost:6379";
process.env.APP_URL = "http://app.test";
process.env.CORS_ORIGINS = "http://app.test";
process.env.EXECUTION_QUEUE_PREFIX = "vntest";
