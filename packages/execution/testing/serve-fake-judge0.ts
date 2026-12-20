/**
 * TEST DOUBLE launcher, for E2E tests of the pipeline/UI on machines that can't run Judge0 (e.g. no cgroup v1).
 * It does NOT execute code: programs are directives such as "@echo" (see fake-judge0.ts). Never deploy this.
 *   npx tsx packages/execution/testing/serve-fake-judge0.ts 2358
 */
import http from "node:http";
import { startFakeJudge0 } from "./fake-judge0";

const port = Number(process.argv[2] ?? 2358);
startFakeJudge0({ authToken: process.env.JUDGE0_AUTH_TOKEN }).then((fake) => {
  // Forward a fixed port to the double's random port.
  const target = new URL(fake.url);
  http.createServer((req, res) => {
    const p = http.request({ host: target.hostname, port: target.port, path: req.url, method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); });
    p.on("error", () => { res.writeHead(502); res.end(); });
    req.pipe(p);
  }).listen(port, "127.0.0.1", () => console.log(`[TEST DOUBLE] fake Judge0 (no real execution) on http://127.0.0.1:${port}`));
});
