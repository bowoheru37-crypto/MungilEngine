/**
 * MungilLang compiler integration for media sidecar jobs.
 *
 * MungilLang's deterministic Typed IR/bytecode remains unchanged. This compiler
 * links normal .mg modules through the canonical compiler and validates a small,
 * versioned media manifest beside the executable program. The network operation
 * is executed later by the capability-gated video runtime, never by the VM.
 */
import {
  compileMungilProject,
  type MungilProjectCompileOptions,
  type MungilProjectModuleSource,
  type MungilProjectCompileResult,
} from './mungilLang.ts';
import {
  normalizeMungilVideoRequest,
  type MungilVideoRequest,
  type NormalizedMungilVideoRequest,
} from './mungilVideo.ts';

export const MUNGIL_VIDEO_MAX_JOBS_PER_PROJECT = 16;

export interface MungilVideoProgramJobSource {
  readonly id: string;
  readonly request: MungilVideoRequest;
  readonly after?: readonly string[];
}

export interface MungilVideoProjectSource {
  readonly modules: readonly MungilProjectModuleSource[];
  readonly entryModule: string;
  readonly jobs: readonly MungilVideoProgramJobSource[];
}

export interface MungilCompiledVideoJob {
  readonly id: string;
  readonly request: NormalizedMungilVideoRequest;
  readonly dependencies: readonly string[];
}

export interface MungilVideoProjectCompileResult {
  readonly ok: boolean;
  readonly language: MungilProjectCompileResult | null;
  readonly jobs: readonly MungilCompiledVideoJob[];
  readonly errors: readonly string[];
}

const JOB_ID = /^[A-Za-z][A-Za-z0-9_-]{0,47}$/;

export function compileMungilVideoProject(
  source: MungilVideoProjectSource,
  options: MungilProjectCompileOptions = {},
): MungilVideoProjectCompileResult {
  if (!source || !Array.isArray(source.jobs) || source.jobs.length > MUNGIL_VIDEO_MAX_JOBS_PER_PROJECT) {
    return { ok: false, language: null, jobs: [], errors: ['Video project must contain no more than 16 media jobs.'] };
  }

  const language = compileMungilProject(source.modules, source.entryModule, options);
  if (!language.ok) {
    return { ok: false, language, jobs: [], errors: language.diagnostics.map((item) => item.message) };
  }

  const ids = new Set<string>();
  const byId = new Map<string, MungilCompiledVideoJob>();
  const errors: string[] = [];
  for (const raw of source.jobs) {
    if (!raw || typeof raw.id !== 'string' || !JOB_ID.test(raw.id) || ids.has(raw.id)) {
      errors.push('Video job identifiers must be unique, bounded identifiers.');
      continue;
    }
    ids.add(raw.id);
    const validation = normalizeMungilVideoRequest(raw.request);
    if (!validation.ok) {
      errors.push(raw.id + ': ' + validation.error);
      continue;
    }
    const dependencies = raw.after ?? [];
    if (!Array.isArray(dependencies) || dependencies.length > MUNGIL_VIDEO_MAX_JOBS_PER_PROJECT ||
        dependencies.some((dependency) => typeof dependency !== 'string' || !JOB_ID.test(dependency) || dependency === raw.id)) {
      errors.push(raw.id + ': invalid dependency list.');
      continue;
    }
    byId.set(raw.id, {
      id: raw.id,
      request: validation.value,
      dependencies: [...new Set(dependencies)],
    });
  }

  if (errors.length > 0) return { ok: false, language, jobs: [], errors };
  for (const job of byId.values()) {
    for (const dependency of job.dependencies) {
      if (!byId.has(dependency)) errors.push(job.id + ': unknown dependency "' + dependency + '".');
    }
  }
  if (errors.length > 0) return { ok: false, language, jobs: [], errors };

  // Stable topological ordering preserves source order among independent jobs.
  const ordered: MungilCompiledVideoJob[] = [];
  const complete = new Set<string>();
  while (ordered.length < byId.size) {
    let progressed = false;
    for (const job of byId.values()) {
      if (complete.has(job.id) || !job.dependencies.every((dependency) => complete.has(dependency))) continue;
      ordered.push(job);
      complete.add(job.id);
      progressed = true;
    }
    if (!progressed) {
      errors.push('Video job dependency graph contains a cycle.');
      return { ok: false, language, jobs: [], errors };
    }
  }

  return { ok: true, language, jobs: ordered, errors: [] };
}
