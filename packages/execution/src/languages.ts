import type { Language } from "./types";
import { PermanentExecutionError } from "./errors";

export interface LanguageConfig {
  language: Language;
  label: string;
  ext: string;
  /** Default Judge0 CE 1.13.1 id. Overridable per environment and verified against GET /languages at startup. */
  judge0Id: number;
  /** The installed Judge0 language name must match this, or the mapping is rejected. */
  expectedName: RegExp;
  runtime: string;
}

/**
 * Defaults correspond to Judge0 CE 1.13.1's language table. They are NOT trusted blindly:
 * verifyLanguageMap() checks each id against the running instance's /languages response.
 * Override with JUDGE0_LANG_PYTHON=71 etc. if your Judge0 version differs.
 */
export const DEFAULT_LANGUAGES: Record<Language, LanguageConfig> = {
  PYTHON: { language: "PYTHON", label: "Python", ext: "py", judge0Id: 71, expectedName: /^Python \(3\./, runtime: "Python 3.8.1" },
  C: { language: "C", label: "C", ext: "c", judge0Id: 50, expectedName: /^C \(GCC/, runtime: "GCC 9.2.0" },
  CPP: { language: "CPP", label: "C++", ext: "cpp", judge0Id: 54, expectedName: /^C\+\+ \(GCC/, runtime: "GCC 9.2.0 (g++)" },
  JAVA: { language: "JAVA", label: "Java", ext: "java", judge0Id: 62, expectedName: /^Java \(OpenJDK/, runtime: "OpenJDK 13.0.1 (class must be Main)" },
  JAVASCRIPT: { language: "JAVASCRIPT", label: "JavaScript", ext: "js", judge0Id: 63, expectedName: /^JavaScript \(Node\.js/, runtime: "Node.js 12.14.0" },
};

export function languageMapFromEnv(env: Record<string, string | undefined> = process.env): Record<Language, LanguageConfig> {
  const out = { ...DEFAULT_LANGUAGES };
  for (const lang of Object.keys(out) as Language[]) {
    const v = env[`JUDGE0_LANG_${lang}`];
    if (v) {
      const id = Number(v);
      if (!Number.isInteger(id) || id <= 0) throw new PermanentExecutionError(`JUDGE0_LANG_${lang} must be a positive integer`);
      out[lang] = { ...out[lang], judge0Id: id };
    }
  }
  return out;
}

export interface LanguageVerification {
  language: Language;
  judge0Id: number;
  ok: boolean;
  installedName?: string;
  problem?: string;
}

/** Checks every mapped id exists in the installed Judge0 and that its name matches the expected language. */
export function verifyLanguageMap(map: Record<Language, LanguageConfig>, installed: { id: number; name: string }[]): LanguageVerification[] {
  return (Object.values(map)).map((cfg) => {
    const found = installed.find((l) => l.id === cfg.judge0Id);
    if (!found) return { language: cfg.language, judge0Id: cfg.judge0Id, ok: false, problem: `Judge0 has no language with id ${cfg.judge0Id}` };
    if (!cfg.expectedName.test(found.name)) {
      return { language: cfg.language, judge0Id: cfg.judge0Id, ok: false, installedName: found.name, problem: `id ${cfg.judge0Id} is "${found.name}", expected ${cfg.expectedName}` };
    }
    return { language: cfg.language, judge0Id: cfg.judge0Id, ok: true, installedName: found.name };
  });
}
