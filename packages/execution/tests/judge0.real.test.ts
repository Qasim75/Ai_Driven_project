/**
 * REAL Judge0 integration tests. They execute actual programs in all five languages inside Judge0's sandbox.
 * Skipped unless JUDGE0_URL points at a running Judge0 CE (e.g. `docker compose up -d judge0-server judge0-workers`):
 *   JUDGE0_URL=http://localhost:2358 JUDGE0_AUTH_TOKEN=... npm run test:real -w @vn/execution
 * No test double is used here.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { Judge0Client } from "../src/judge0";
import { Judge0ExecutionEngine } from "../src/engine";
import { languageMapFromEnv } from "../src/languages";
import type { Language } from "../src/types";

const URL_ = process.env.JUDGE0_URL;
const d = URL_ ? describe : describe.skip;
const limits = { timeLimitMs: 2000, memoryLimitMb: 128, maxOutputKb: 64 };

const SUM: Record<Language, string> = {
  PYTHON: "a, b = map(int, input().split())\nprint(a + b)\n",
  C: "#include <stdio.h>\nint main(){long long a,b;scanf(\"%lld %lld\",&a,&b);printf(\"%lld\\n\",a+b);return 0;}\n",
  CPP: "#include <iostream>\nint main(){long long a,b;std::cin>>a>>b;std::cout<<a+b<<\"\\n\";}\n",
  JAVA: "import java.util.*;\npublic class Main{public static void main(String[] x){Scanner s=new Scanner(System.in);long a=s.nextLong(),b=s.nextLong();System.out.println(a+b);}}\n",
  JAVASCRIPT: "const [a,b]=require('fs').readFileSync(0,'utf8').trim().split(/\\s+/).map(Number);console.log(a+b);\n",
};
const CE: Record<Language, string> = { PYTHON: "def f(:\n", C: "int main(){ return 0 }\n", CPP: "int main(){ undefined_fn(); }\n", JAVA: "public class Main{ void x( }\n", JAVASCRIPT: "function (\n" };
const RE: Record<Language, string> = {
  PYTHON: "print(1 // 0)\n", C: "#include <stdlib.h>\nint main(){ int *p = 0; *p = 1; return 0; }\n", CPP: "int main(){ throw 1; }\n",
  JAVA: "public class Main{public static void main(String[] a){ int[] x = new int[1]; x[2] = 1; }}\n", JAVASCRIPT: "null.x;\n",
};
const TLE: Record<Language, string> = { PYTHON: "while True: pass\n", C: "int main(){ volatile int x=0; for(;;) x++; }\n", CPP: "int main(){ volatile int x=0; for(;;) x++; }\n", JAVA: "public class Main{public static void main(String[] a){ while(true){} }}\n", JAVASCRIPT: "for(;;){}\n" };

let engine: Judge0ExecutionEngine;
d("real Judge0", () => {
  beforeAll(async () => {
    engine = new Judge0ExecutionEngine({ client: new Judge0Client({ baseUrl: URL_!, authToken: process.env.JUDGE0_AUTH_TOKEN }), languages: languageMapFromEnv() });
    const ok = await engine.checkHealth();
    expect(ok, JSON.stringify(engine.languageStatus())).toBe(true); // also verifies the language ids against /languages
  }, 60_000);

  for (const lang of Object.keys(SUM) as Language[]) {
    it(`${lang}: accepted, compilation error, runtime error, time limit`, async () => {
      const ok = await engine.runCases(lang, SUM[lang], [{ id: "1", input: "2 3", expectedOutput: "5" }, { id: "2", input: "-7 7", expectedOutput: "0" }], limits, "TRAILING_WHITESPACE");
      expect(ok.results.map((r) => r.verdict)).toEqual(["PASSED", "PASSED"]);
      const wrong = await engine.runCases(lang, SUM[lang], [{ id: "1", input: "2 3", expectedOutput: "6" }], limits, "TRAILING_WHITESPACE");
      expect(wrong.results[0]!.verdict).toBe("WRONG_ANSWER");
      const ce = await engine.runCases(lang, CE[lang], [{ id: "1", input: "", expectedOutput: "" }], limits, "EXACT");
      if (lang === "PYTHON" || lang === "JAVASCRIPT") expect(["COMPILATION_ERROR", "RUNTIME_ERROR"]).toContain(ce.results[0]!.verdict); // interpreted: syntax errors surface at run time
      else expect(ce.compileError).toBeTruthy();
      expect((await engine.runOnce(lang, RE[lang], "", limits)).verdict).toBe("RUNTIME_ERROR");
      expect((await engine.runOnce(lang, TLE[lang], "", { ...limits, timeLimitMs: 1000 })).verdict).toBe("TIME_LIMIT_EXCEEDED");
    }, 120_000);
  }

  it("memory limit exceeded (C++)", async () => {
    const src = "#include <vector>\n#include <cstdio>\nint main(){ std::vector<char> v; for(;;){ v.resize(v.size()+(1<<24)); v.back()=1; } }\n";
    expect((await engine.runOnce("CPP", src, "", { ...limits, memoryLimitMb: 64 })).verdict).toMatch(/MEMORY_LIMIT_EXCEEDED|RUNTIME_ERROR/);
  }, 60_000);
});
