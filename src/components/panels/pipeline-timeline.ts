import {
  PIPELINE_STAGES,
  type PipelineEvent,
  type PipelineStage,
  type StageStatus,
} from '../../shared/events';

export type AgentTaskRecordedPayload = Extract<
  PipelineEvent,
  { type: 'agent_task.recorded' }
>['task'];
import type {
  ExperimentResult,
  ExperimentSpec,
  Mode,
  Verdict,
  VerdictDetail,
} from '../../shared/types';

export const MAX_STDOUT_LINES = 200;
export const MAX_EVENT_LOG_ENTRIES = 200;

export type TimelineStageStatus = 'idle' | 'running' | StageStatus;

export type TimelinePipelineStatus =
  | 'idle'
  | 'running'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface TimelineStageRow {
  stage: PipelineStage;
  status: TimelineStageStatus;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  error: string | null;
  taskId: string | null;
  task: AgentTaskRecordedPayload | null;
  /** Number of times this stage started ( >1 during repair retries ). */
  starts: number;
}

export interface TimelineRepairGateInfo {
  parentRunId: string;
  attempt?: number;
}

export interface TimelineApprovalGate {
  seq: number;
  requestedAt: string;
  spec: ExperimentSpec;
  repair: TimelineRepairGateInfo | null;
}

export interface TimelineResolvedApproval {
  seq: number;
  state: 'approved' | 'rejected';
  approvedBy: string | null;
  resolvedAt: string;
}

export interface TimelineArtifactSummary {
  path: string;
  sha256: string;
  bytes: number;
}

export interface TimelineRunState {
  runId: string;
  attempt: number | null;
  sandboxId: string | null;
  status: 'running' | 'succeeded' | 'failed' | 'timeout';
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  budgetMs: number | null;
  metrics: Record<string, number> | null;
  artifacts: TimelineArtifactSummary[];
  error: string | null;
  /** Bounded tail of stdout lines (at most `MAX_STDOUT_LINES`). */
  stdoutTail: string[];
  /** Number of earlier completed lines evicted past `MAX_STDOUT_LINES`. */
  truncatedStdoutLines: number;
  /** True once one or more `run.stdout` chunks have been reduced for this run. */
  hasStreamedStdout: boolean;
  /** Incomplete trailing text waiting for the next newline in `run.stdout`. */
  pendingStdoutLine: string;
  committedStdoutLines: string[];
}

export interface TimelineVerdictState {
  runId: string;
  verdict: Verdict;
  detail: VerdictDetail;
  at: string;
}

export interface TimelineEventLogEntry {
  seq: number;
  type: PipelineEvent['type'];
  at: string;
  summary: string;
}

export interface TimelineState {
  experimentId: string | null;
  status: TimelinePipelineStatus;
  mode: Mode | null;
  startedAt: string | null;
  finishedAt: string | null;
  lastSeq: number;
  stages: TimelineStageRow[];
  tasksById: Record<string, AgentTaskRecordedPayload>;
  recordedTasks: AgentTaskRecordedPayload[];
  pendingApproval: TimelineApprovalGate | null;
  lastResolvedApproval: TimelineResolvedApproval | null;
  runs: TimelineRunState[];
  activeRunId: string | null;
  verdict: TimelineVerdictState | null;
  completedRunId: string | null;
  failureError: string | null;
  cancellationReason: string | null;
  events: TimelineEventLogEntry[];
  droppedEventLogCount: number;
}

export const STAGE_LABELS: Readonly<Record<PipelineStage, string>> = {
  INGEST_SOURCE: 'Ingest source',
  EXTRACT_CLAIMS: 'Extract claims',
  PROPOSE_EDGES: 'Propose edges',
  PLAN_EXPERIMENT: 'Plan experiment',
  AWAIT_APPROVAL: 'Await approval',
  EXECUTE: 'Execute sandbox',
  EVALUATE: 'Evaluate result',
  BRANCH_WHAT_IF: 'Branch what-if',
};

function createInitialStageRow(stage: PipelineStage): TimelineStageRow {
  return {
    stage,
    status: 'idle',
    startedAt: null,
    finishedAt: null,
    durationMs: null,
    error: null,
    taskId: null,
    task: null,
    starts: 0,
  };
}

export function createInitialTimelineState(
  experimentId: string | null = null,
): TimelineState {
  return {
    experimentId,
    status: 'idle',
    mode: null,
    startedAt: null,
    finishedAt: null,
    lastSeq: 0,
    stages: PIPELINE_STAGES.map(createInitialStageRow),
    tasksById: {},
    recordedTasks: [],
    pendingApproval: null,
    lastResolvedApproval: null,
    runs: [],
    activeRunId: null,
    verdict: null,
    completedRunId: null,
    failureError: null,
    cancellationReason: null,
    events: [],
    droppedEventLogCount: 0,
  };
}

export function computeDurationMs(
  startedAt: string | null,
  finishedAt: string | null,
): number | null {
  if (!startedAt || !finishedAt) return null;
  const start = Date.parse(startedAt);
  const end = Date.parse(finishedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return Math.max(0, end - start);
}

function appendStdoutText(
  run: TimelineRunState,
  chunk: string,
  fromStream: boolean,
): TimelineRunState {
  if (chunk.length === 0) {
    return fromStream ? { ...run, hasStreamedStdout: true } : run;
  }

  const normalized = (run.pendingStdoutLine + chunk).replace(/\r\n/g, '\n');
  const parts = normalized.split('\n');
  const nextPending = parts.pop() ?? '';
  const combinedCommitted =
    parts.length > 0 ? [...run.committedStdoutLines, ...parts] : run.committedStdoutLines;

  let truncated = run.truncatedStdoutLines;
  let boundedCommitted = combinedCommitted;
  if (combinedCommitted.length > MAX_STDOUT_LINES) {
    truncated += combinedCommitted.length - MAX_STDOUT_LINES;
    boundedCommitted = combinedCommitted.slice(-MAX_STDOUT_LINES);
  }

  const tailSource =
    nextPending.length > 0 ? [...boundedCommitted, nextPending] : boundedCommitted;
  const stdoutTail = tailSource.slice(-MAX_STDOUT_LINES);

  return {
    ...run,
    hasStreamedStdout: run.hasStreamedStdout || fromStream,
    committedStdoutLines: boundedCommitted,
    pendingStdoutLine: nextPending,
    truncatedStdoutLines: truncated,
    stdoutTail,
  };
}

function summarizeEvent(event: PipelineEvent): string {
  switch (event.type) {
    case 'pipeline.started':
      return `Pipeline started (${event.mode})`;
    case 'stage.started':
      return `${event.stage} started`;
    case 'stage.finished':
      return `${event.stage} ${event.status}${event.error ? `: ${event.error}` : ''}`;
    case 'agent_task.recorded':
      return `Task ${event.task.taskKind} (${event.task.model}) ${event.task.status}`;
    case 'node.upserted':
      return `Node upserted (${event.node.type})`;
    case 'edge.upserted':
      return `Edge upserted (${event.edge.relation})`;
    case 'approval.requested':
      return event.repair
        ? `Repair gate requested (parent ${event.repair.parentRunId})`
        : 'Approval gate requested';
    case 'approval.resolved':
      return `Approval ${event.state}${event.approvedBy ? ` by ${event.approvedBy}` : ''}`;
    case 'run.started':
      return `Run attempt ${event.attempt} started`;
    case 'run.stdout':
      return `Run stdout (${event.chunk.length} chars)`;
    case 'run.succeeded':
      return `Run succeeded (${event.result.durationMs} ms)`;
    case 'run.failed':
      return `Run failed: ${event.error}`;
    case 'run.timeout':
      return `Run timed out (${event.budgetMs} ms budget)`;
    case 'verdict.computed':
      return `Verdict computed: ${event.verdict}`;
    case 'pipeline.completed':
      return `Pipeline completed${event.runId ? ` (run ${event.runId})` : ''}`;
    case 'pipeline.failed':
      return `Pipeline failed: ${event.error}`;
    case 'pipeline.cancelled':
      return `Pipeline cancelled (${event.reason})`;
  }
}

function appendEventLog(
  events: TimelineEventLogEntry[],
  dropped: number,
  event: PipelineEvent,
): { events: TimelineEventLogEntry[]; droppedEventLogCount: number } {
  const entry: TimelineEventLogEntry = {
    seq: event.seq,
    type: event.type,
    at: event.at,
    summary: summarizeEvent(event),
  };
  const next = [...events, entry];
  if (next.length <= MAX_EVENT_LOG_ENTRIES) {
    return { events: next, droppedEventLogCount: dropped };
  }
  const extra = next.length - MAX_EVENT_LOG_ENTRIES;
  return {
    events: next.slice(-MAX_EVENT_LOG_ENTRIES),
    droppedEventLogCount: dropped + extra,
  };
}

function updateStage(
  stages: TimelineStageRow[],
  target: PipelineStage,
  updater: (row: TimelineStageRow) => TimelineStageRow,
): TimelineStageRow[] {
  return stages.map((row) => (row.stage === target ? updater(row) : row));
}

function upsertRun(
  runs: TimelineRunState[],
  runId: string,
  createFallback: () => TimelineRunState,
  updater: (run: TimelineRunState) => TimelineRunState,
): TimelineRunState[] {
  const index = runs.findIndex((run) => run.runId === runId);
  if (index === -1) {
    return [...runs, updater(createFallback())];
  }
  return runs.map((run, idx) => (idx === index ? updater(run) : run));
}

function artifactsFromResult(result: ExperimentResult): TimelineArtifactSummary[] {
  return result.artifacts.map((artifact) => ({
    path: artifact.path,
    sha256: artifact.sha256,
    bytes: artifact.bytes,
  }));
}

function closeOpenRunningStages(
  stages: TimelineStageRow[],
  terminalStatus: 'failed' | 'cancelled',
  at: string,
  errorText: string | null,
): TimelineStageRow[] {
  return stages.map((row) => {
    if (row.status !== 'running') return row;
    return {
      ...row,
      status: terminalStatus,
      finishedAt: at,
      durationMs: computeDurationMs(row.startedAt, at),
      error: row.error ?? errorText,
    };
  });
}

/**
 * Pure reducer turning a `PipelineEvent` stream (live or replayed) into the
 * structured timeline view state for one experiment.
 *
 * Defensive guarantees:
 * - Ignores malformed/non-positive/duplicate/out-of-order `seq <= state.lastSeq`.
 * - Ignores events from another `experimentId` once locked onto an experiment.
 * - Links `stage.finished.taskId` and `agent_task.recorded.task.id` regardless
 *   of which event arrives first.
 */
export function reduceTimeline(
  state: TimelineState,
  event: PipelineEvent,
): TimelineState {
  if (
    typeof event.seq !== 'number' ||
    !Number.isFinite(event.seq) ||
    event.seq <= state.lastSeq
  ) {
    return state;
  }

  if (state.experimentId !== null && event.experimentId !== state.experimentId) {
    return state;
  }

  const log = appendEventLog(state.events, state.droppedEventLogCount, event);
  const base: TimelineState = {
    ...state,
    experimentId: state.experimentId ?? event.experimentId,
    lastSeq: event.seq,
    events: log.events,
    droppedEventLogCount: log.droppedEventLogCount,
  };

  switch (event.type) {
    case 'pipeline.started':
      return {
        ...base,
        status: 'running',
        mode: event.mode,
        startedAt: base.startedAt ?? event.at,
      };

    case 'stage.started':
      return {
        ...base,
        status: base.status === 'idle' ? 'running' : base.status,
        stages: updateStage(base.stages, event.stage, (row) => ({
          ...row,
          status: 'running',
          startedAt: event.at,
          finishedAt: null,
          durationMs: null,
          error: null,
          taskId: null,
          task: null,
          starts: row.starts + 1,
        })),
      };

    case 'stage.finished': {
      const taskId = event.taskId ?? null;
      const attachedTask = taskId ? (base.tasksById[taskId] ?? null) : null;
      return {
        ...base,
        stages: updateStage(base.stages, event.stage, (row) => ({
          ...row,
          status: event.status,
          finishedAt: event.at,
          durationMs: computeDurationMs(row.startedAt, event.at),
          error: event.error,
          taskId,
          task: attachedTask,
        })),
      };
    }

    case 'agent_task.recorded': {
      const nextTasksById: Record<string, AgentTaskRecordedPayload> = {
        ...base.tasksById,
        [event.task.id]: event.task,
      };
      const nextRecordedTasks = base.recordedTasks.some((t) => t.id === event.task.id)
        ? base.recordedTasks.map((t) => (t.id === event.task.id ? event.task : t))
        : [...base.recordedTasks, event.task];
      const nextStages = base.stages.map((row) =>
        row.taskId === event.task.id ? { ...row, task: event.task } : row,
      );
      return {
        ...base,
        tasksById: nextTasksById,
        recordedTasks: nextRecordedTasks,
        stages: nextStages,
      };
    }

    case 'approval.requested':
      return {
        ...base,
        status: base.status === 'idle' ? 'running' : base.status,
        pendingApproval: {
          seq: event.seq,
          requestedAt: event.at,
          spec: event.spec,
          repair: event.repair
            ? {
                parentRunId: event.repair.parentRunId,
                ...(event.repair.attempt !== undefined
                  ? { attempt: event.repair.attempt }
                  : {}),
              }
            : null,
        },
        stages: updateStage(base.stages, 'AWAIT_APPROVAL', (row) =>
          row.status === 'running'
            ? row
            : {
                ...row,
                status: 'running',
                startedAt: event.at,
                finishedAt: null,
                durationMs: null,
                error: null,
                starts: row.starts + 1,
              },
        ),
      };

    case 'approval.resolved':
      return {
        ...base,
        pendingApproval: null,
        lastResolvedApproval: {
          seq: event.seq,
          state: event.state,
          approvedBy: event.approvedBy,
          resolvedAt: event.at,
        },
        stages: updateStage(base.stages, 'AWAIT_APPROVAL', (row) =>
          row.status === 'running' || row.status === 'idle'
            ? {
                ...row,
                status: event.state === 'approved' ? 'succeeded' : 'cancelled',
                finishedAt: event.at,
                durationMs: computeDurationMs(row.startedAt, event.at),
                error: event.state === 'rejected' ? 'Rejected at approval gate' : null,
              }
            : row,
        ),
      };

    case 'run.started': {
      const nextRuns = upsertRun(
        base.runs,
        event.runId,
        () => ({
          runId: event.runId,
          attempt: event.attempt,
          sandboxId: event.sandboxId,
          status: 'running',
          startedAt: event.at,
          finishedAt: null,
          durationMs: null,
          budgetMs: null,
          metrics: null,
          artifacts: [],
          error: null,
          stdoutTail: [],
          truncatedStdoutLines: 0,
          hasStreamedStdout: false,
          pendingStdoutLine: '',
          committedStdoutLines: [],
        }),
        (existing) => ({
          ...existing,
          attempt: event.attempt,
          sandboxId: event.sandboxId ?? existing.sandboxId,
          status: 'running',
          startedAt: existing.startedAt || event.at,
        }),
      );
      return {
        ...base,
        runs: nextRuns,
        activeRunId: event.runId,
      };
    }

    case 'run.stdout': {
      const nextRuns = upsertRun(
        base.runs,
        event.runId,
        () => ({
          runId: event.runId,
          attempt: null,
          sandboxId: null,
          status: 'running',
          startedAt: event.at,
          finishedAt: null,
          durationMs: null,
          budgetMs: null,
          metrics: null,
          artifacts: [],
          error: null,
          stdoutTail: [],
          truncatedStdoutLines: 0,
          hasStreamedStdout: true,
          pendingStdoutLine: '',
          committedStdoutLines: [],
        }),
        (run) => appendStdoutText(run, event.chunk, true),
      );
      return {
        ...base,
        runs: nextRuns,
        activeRunId: base.activeRunId ?? event.runId,
      };
    }

    case 'run.succeeded': {
      const nextRuns = upsertRun(
        base.runs,
        event.runId,
        () => ({
          runId: event.runId,
          attempt: null,
          sandboxId: event.result.sandboxId ?? null,
          status: 'succeeded',
          startedAt: event.at,
          finishedAt: event.at,
          durationMs: event.result.durationMs,
          budgetMs: null,
          metrics: { ...event.result.metrics },
          artifacts: artifactsFromResult(event.result),
          error: null,
          stdoutTail: [],
          truncatedStdoutLines: 0,
          hasStreamedStdout: false,
          pendingStdoutLine: '',
          committedStdoutLines: [],
        }),
        (existing) => {
          const updatedBase: TimelineRunState = {
            ...existing,
            status: 'succeeded',
            sandboxId: event.result.sandboxId ?? existing.sandboxId,
            finishedAt: event.at,
            durationMs: event.result.durationMs,
            metrics: { ...event.result.metrics },
            artifacts: artifactsFromResult(event.result),
            error: null,
          };
          if (!existing.hasStreamedStdout && event.result.stdout.length > 0) {
            return appendStdoutText(updatedBase, event.result.stdout, false);
          }
          return updatedBase;
        },
      );
      return {
        ...base,
        runs: nextRuns,
        activeRunId: event.runId,
      };
    }

    case 'run.failed': {
      const nextRuns = upsertRun(
        base.runs,
        event.runId,
        () => ({
          runId: event.runId,
          attempt: null,
          sandboxId: null,
          status: 'failed',
          startedAt: event.at,
          finishedAt: event.at,
          durationMs: null,
          budgetMs: null,
          metrics: null,
          artifacts: [],
          error: event.error,
          stdoutTail: [],
          truncatedStdoutLines: 0,
          hasStreamedStdout: false,
          pendingStdoutLine: '',
          committedStdoutLines: [],
        }),
        (existing) => ({
          ...existing,
          status: 'failed',
          finishedAt: event.at,
          durationMs: computeDurationMs(existing.startedAt, event.at),
          error: event.error,
        }),
      );
      return {
        ...base,
        runs: nextRuns,
        activeRunId: event.runId,
      };
    }

    case 'run.timeout': {
      const nextRuns = upsertRun(
        base.runs,
        event.runId,
        () => ({
          runId: event.runId,
          attempt: null,
          sandboxId: null,
          status: 'timeout',
          startedAt: event.at,
          finishedAt: event.at,
          durationMs: null,
          budgetMs: event.budgetMs,
          metrics: null,
          artifacts: [],
          error: `Run timed out after ${event.budgetMs} ms`,
          stdoutTail: [],
          truncatedStdoutLines: 0,
          hasStreamedStdout: false,
          pendingStdoutLine: '',
          committedStdoutLines: [],
        }),
        (existing) => ({
          ...existing,
          status: 'timeout',
          finishedAt: event.at,
          durationMs: computeDurationMs(existing.startedAt, event.at),
          budgetMs: event.budgetMs,
          error: existing.error ?? `Run timed out after ${event.budgetMs} ms`,
        }),
      );
      return {
        ...base,
        runs: nextRuns,
        activeRunId: event.runId,
      };
    }

    case 'verdict.computed':
      return {
        ...base,
        verdict: {
          runId: event.runId,
          verdict: event.verdict,
          detail: event.detail,
          at: event.at,
        },
      };

    case 'pipeline.completed':
      return {
        ...base,
        status: 'completed',
        finishedAt: event.at,
        completedRunId: event.runId,
        pendingApproval: null,
      };

    case 'pipeline.failed':
      return {
        ...base,
        status: 'failed',
        finishedAt: event.at,
        failureError: event.error,
        pendingApproval: null,
        stages: closeOpenRunningStages(
          base.stages,
          'failed',
          event.at,
          event.error,
        ),
      };

    case 'pipeline.cancelled':
      return {
        ...base,
        status: 'cancelled',
        finishedAt: event.at,
        cancellationReason: event.reason,
        pendingApproval: null,
        stages: closeOpenRunningStages(
          base.stages,
          'cancelled',
          event.at,
          null,
        ),
      };

    case 'node.upserted':
    case 'edge.upserted':
      return base;
  }
}

export function reduceTimelineAll(
  events: readonly PipelineEvent[],
  experimentId: string | null = null,
): TimelineState {
  return events.reduce(
    (state, event) => reduceTimeline(state, event),
    createInitialTimelineState(experimentId),
  );
}

export function selectActiveRun(state: TimelineState): TimelineRunState | null {
  if (state.activeRunId) {
    const match = state.runs.find((run) => run.runId === state.activeRunId);
    if (match) return match;
  }
  return state.runs.at(-1) ?? null;
}

export function formatDurationMs(durationMs: number | null): string {
  if (durationMs === null || !Number.isFinite(durationMs)) return '—';
  if (durationMs < 1000) return `${Math.round(durationMs)} ms`;
  return `${(durationMs / 1000).toFixed(2)}s`;
}

export function formatTaskCostUsd(costUsd: number | null): string {
  if (costUsd === null || !Number.isFinite(costUsd)) return '—';
  return `$${costUsd.toFixed(4)}`;
}

export function formatTaskTokens(
  promptTokens: number | null,
  completionTokens: number | null,
): string {
  if (promptTokens === null && completionTokens === null) return '—';
  const prompt = promptTokens !== null ? promptTokens.toLocaleString() : '—';
  const completion = completionTokens !== null ? completionTokens.toLocaleString() : '—';
  return `${prompt} in / ${completion} out`;
}
