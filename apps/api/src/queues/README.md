# Background jobs (BullMQ)

Prepared, not active. Planned queues, all on the shared Redis connection in `src/lib/redis.ts`
(already created with `maxRetriesPerRequest: null`, which BullMQ needs):

| Queue | Producer | Consumer (separate worker process) | Module |
|---|---|---|---|
| `execution` | submissions | execution worker → Judge0 | 4 |
| `ai-judge` | submissions | AI judge worker | 5 |
| `email` | auth | email worker → SMTP | 2 |

`bullmq` is added as a dependency in the module that first uses it, to avoid an unused dependency now.
