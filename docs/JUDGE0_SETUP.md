# Judge0 setup

Violet Nexus uses a **self-hosted Judge0 CE 1.13.1** (`judge0/judge0:1.13.1`), started by `docker-compose.yml`. No public Judge0 instance and no RapidAPI key are used.

> **Verification status:** this setup has **not** been started successfully in the development sandbox, because Docker Hub was blocked there and the image couldn't be pulled. The compose file passes `docker compose config`; everything else on this page must be checked on your machine. MODULE_4_REPORT.md lists what is unverified.

## Requirements
- Linux host (or a Linux VM) with Docker Engine 24+ and Compose v2.
- **cgroup v1.** Judge0 1.13.x's sandbox (isolate) needs cgroup v1. Most current distributions boot with cgroup v2, so Judge0's workers fail and every submission ends with Internal Error.
  Check with `stat -fc %T /sys/fs/cgroup/`: `tmpfs` = v1 (good); `cgroup2fs` = v2 (needs the change below).
  On Ubuntu/Debian with GRUB, Judge0's deployment guide switches to v1 like this:
  ```bash
  sudo sed -i 's/^GRUB_CMDLINE_LINUX="/GRUB_CMDLINE_LINUX="systemd.unified_cgroup_hierarchy=0 /' /etc/default/grub
  sudo update-grub && sudo reboot
  ```
- `judge0-server` and `judge0-workers` run with `privileged: true`. This is required by isolate. **Only these two containers are privileged**; never give other services that flag.

### Windows
Judge0 does not run natively on Windows. Options, from most to least reliable:
1. **A Linux VM** (Hyper-V, VirtualBox, or a cloud VM) with Ubuntu 22.04 and the GRUB change above. Run the whole stack there, or only Judge0 and point `JUDGE0_URL` at it over a private network.
2. **WSL2 + Docker Desktop.** WSL2 kernels use cgroup v2 by default. A commonly reported workaround is adding a kernel command line in `%UserProfile%\.wslconfig`:
   ```ini
   [wsl2]
   kernelCommandLine = systemd.unified_cgroup_hierarchy=0
   ```
   then `wsl --shutdown` and restarting Docker Desktop. **Not verified by us;** whether it works depends on the WSL kernel and Docker Desktop versions. If submissions still end in Internal Error, use option 1.
3. Without Judge0 the platform still works: Run/Submit return a clear 503 message and reference validation stays *pending*.

PowerShell equivalents of the commands below: use `Copy-Item .env.example .env` instead of `cp`, and set variables with `$env:JUDGE0_URL="http://127.0.0.1:2358"` instead of `VAR=value cmd`.

## Configure
```bash
cp .env.example .env
# Generate long random values for these four:
openssl rand -hex 32   # JUDGE0_AUTH_TOKEN   (our API/worker send it as X-Auth-Token)
openssl rand -hex 32   # JUDGE0_AUTHZ_TOKEN  (Judge0 privileged endpoints; unused by us)
openssl rand -hex 24   # JUDGE0_DB_PASSWORD
openssl rand -hex 24   # JUDGE0_REDIS_PASSWORD
```
Never commit `.env`. Optional: `JUDGE0_WORKERS` (parallel sandboxes, default 2), `WORKER_CONCURRENCY` (our queue consumers, default 4).

Sandbox limits are set in `docker-compose.yml` (`judge0-server` → `environment`): defaults (`CPU_TIME_LIMIT=2`, `WALL_TIME_LIMIT=6`, `MEMORY_LIMIT=262144` KB) and caps (`MAX_CPU_TIME_LIMIT=20`, `MAX_WALL_TIME_LIMIT=30`, `MAX_MEMORY_LIMIT=1048576` KB, `MAX_MAX_FILE_SIZE=10240` KB, `MAX_MAX_PROCESSES_AND_OR_THREADS=120`). Network access, callbacks, command-line arguments, compiler options and additional files are all disabled. Each submission also sends its own problem's limits (EXECUTION_ENGINE_DOCUMENTATION.md).

## Start
```bash
docker compose up -d --build
docker compose ps                      # judge0-db / judge0-redis healthy; judge0-server, judge0-workers, worker running
docker compose logs -f worker          # expect "Judge0 available; language ids verified" and one line per language
```
Judge0 needs ~30–60 s on first start (it migrates its own database). The worker and API re-check every 30 s, so starting order doesn't matter.

## Network isolation
- `judge0-db` and `judge0-redis` are only on `judge0-internal`, a Docker network with `internal: true` (no route out, no route from the host).
- `judge0-server` is on `judge0-internal` and `judge0`; only `api` and `worker` join `judge0`. It has **no published port**, so neither its API nor anything else of Judge0 is reachable from outside the compose project.
- Every Judge0 API request must carry `X-Auth-Token: $JUDGE0_AUTH_TOKEN`.

## Check languages (do this once per Judge0 version)
```bash
docker compose -f docker-compose.yml -f docker-compose.judge0-dev.yml up -d judge0-server judge0-workers
curl -s -H "X-Auth-Token: $JUDGE0_AUTH_TOKEN" http://127.0.0.1:2358/languages | jq '.[] | select(.name|test("Python|^C |C\\+\\+|Java \\(|JavaScript"))'
```
Expected for 1.13.1: 71 Python (3.8.1), 50 C (GCC 9.2.0), 54 C++ (GCC 9.2.0), 62 Java (OpenJDK 13.0.1), 63 JavaScript (Node.js 12.14.0). If yours differ, set `JUDGE0_LANG_PYTHON=…` etc. for both `api` and `worker`. The app also verifies this automatically and disables any language whose id/name doesn't match (Admin → Dashboard → system health shows which).

`docker-compose.judge0-dev.yml` publishes Judge0 on **127.0.0.1:2358 only**, for development and tests. Don't use it in production.

## Real integration tests
```bash
docker compose -f docker-compose.yml -f docker-compose.judge0-dev.yml up -d judge0-server judge0-workers
JUDGE0_URL=http://127.0.0.1:2358 JUDGE0_AUTH_TOKEN=<your token> npm run test:judge0
```
Runs `packages/execution/tests/judge0.real.test.ts`: for each of the five languages an accepted program, a wrong answer, a compilation error, a runtime error and a time-limit case, plus a memory-limit case in C++. Real E2E: start the API and worker with `JUDGE0_URL=http://127.0.0.1:2358`, then `E2E_EXECUTION=1 E2E_REAL_JUDGE0=1 npm run test:e2e -- tests/e2e/module4.spec.ts`.

## Troubleshooting
| Symptom | Likely cause / fix |
|---|---|
| Every submission → "Judge error" (INTERNAL_ERROR), Judge0 logs mention cgroups | cgroup v2 host; see Requirements. |
| Admin dashboard: judge0 "down", "Judge0 has no language with id …" | Judge0 version differs: check `/languages`, set `JUDGE0_LANG_*`. |
| Run/Submit return 503 "Code execution is unavailable" | API can't reach Judge0 (`docker compose logs api`), wrong token (401 in logs), or admin turned off `execution.enabled`. |
| Submissions stay "Queued" | worker not running (`docker compose ps worker`) or Redis down; after 10 min they are marked "Timed out in the execution queue". |
| Java always fails with memory errors | the JVM needs headroom: use ≥ 256 MB memory limit for Java problems. |
| `401` from Judge0 | `JUDGE0_AUTH_TOKEN` differs between `.env` and the running Judge0 container: recreate it (`docker compose up -d --force-recreate judge0-server judge0-workers`). |
