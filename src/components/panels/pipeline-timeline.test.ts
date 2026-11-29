import { describe, expect, it } from 'vitest';
import { HERO_EXPERIMENT_SPEC_RUN_A } from '../../../fixtures/hero-spec';
import {
  PIPELINE_STAGES,
  type PipelineEvent,
} from '../../shared/events';
import type { ExperimentResult } from '../../shared/types';
import {
  MAX_STDOUT_LINES,
  type AgentTaskRecordedPayload,
  createInitialTimelineState,
  formatTaskTokens,
  reduceTimeline,
  reduceTimelineAll,
  selectActiveRun,
} from './pipeline-timeline';

const EXP_ID = '11111111-1111-4111-8111-111111111111';
const RUN_ID_1 = '22222222-2222-4222-8222-222222222222';
const RUN_ID_2 = '33333333-3333-4333-8333-333333333333';

function isoAt(offsetSeconds: number): string {
  return new Date(Date.UTC(2026, 10, 29, 10, 0, offsetSeconds)).toISOString();
}

function makeTask(
  overrides: Partial<AgentTaskRecordedPayload> = {},
): AgentTaskRecordedPayload {
  return {
    id: 'task-eval-1',
    taskKind: 'explain_gap',
    strategyId: 'v1',
    model: 'gemini-4-hydrogen',
    status: 'succeeded',
    promptTokens: 310,
    completionTokens: 92,
    costUsd: 0.001155,
    latencyMs: 1420,
    error: null,
    ...overrides,
  };
}

function makeResult(
  overrides: Partial<ExperimentResult> = {},
): ExperimentResult {
  return {
    exitCode: 0,
    sandboxId: 'sbx-live-001',
    stdout: 'impurity=0.42\npermutation=0.11\n',
    stderr: '',
    metrics: {
      rank_impurity_noise_20: 4,
      rank_permutation_noise_20: 11,
    },
    artifacts: [
      {
        path: '/output/metrics.json',
        sha256: 'abc123',
        bytes: 128,
      },
    ],
    durationMs: 3210,
    environment: {
      imageDigest: 'unknown',
      python: '3.12.7',
      packages: { 'scikit-learn': '1.5.2' },
      datasets: [{ name: 'breast-w', sha256: 'def456', bytes: 19177 }],
      seeds: [42],
      startedAt: isoAt(10),
    },
    ...overrides,
  };
}

describe('pipeline-timeline reducer', () => {
  it('initializes all eight PIPELINE_STAGES in fixed order', () => {
    const initial = createInitialTimelineState(EXP_ID);
    expect(initial.stages.map((row) => row.stage)).toEqual(PIPELINE_STAGES);
    expect(initial.stages.every((row) => row.status === 'idle')).toBe(true);
    expect(initial.status).toBe('idle');
    expect(initial.pendingApproval).toBeNull();
  });

  it('reduces a full success path with stages, task telemetry, gate, run, verdict and completion', () => {
    const task = makeTask();
    const events: PipelineEvent[] = [
      { seq: 1, experimentId: EXP_ID, at: isoAt(0), type: 'pipeline.started', mode: 'adapted' },
      { seq: 2, experimentId: EXP_ID, at: isoAt(1), type: 'stage.started', stage: 'PLAN_EXPERIMENT' },
      { seq: 3, experimentId: EXP_ID, at: isoAt(2), type: 'stage.finished', stage: 'PLAN_EXPERIMENT', status: 'succeeded', taskId: null, error: null },
      { seq: 4, experimentId: EXP_ID, at: isoAt(3), type: 'approval.requested', spec: HERO_EXPERIMENT_SPEC_RUN_A },
      { seq: 5, experimentId: EXP_ID, at: isoAt(6), type: 'approval.resolved', state: 'approved', approvedBy: 'researcher-1' },
      { seq: 6, experimentId: EXP_ID, at: isoAt(7), type: 'stage.started', stage: 'EXECUTE' },
      { seq: 7, experimentId: EXP_ID, at: isoAt(8), type: 'run.started', runId: RUN_ID_1, attempt: 1, sandboxId: null },
      { seq: 8, experimentId: EXP_ID, at: isoAt(9), type: 'run.stdout', runId: RUN_ID_1, chunk: 'fitting RF...\n' },
      { seq: 9, experimentId: EXP_ID, at: isoAt(11), type: 'run.succeeded', runId: RUN_ID_1, result: makeResult() },
      { seq: 10, experimentId: EXP_ID, at: isoAt(12), type: 'stage.finished', stage: 'EXECUTE', status: 'succeeded', taskId: null, error: null },
      { seq: 11, experimentId: EXP_ID, at: isoAt(13), type: 'stage.started', stage: 'EVALUATE' },
      { seq: 12, experimentId: EXP_ID, at: isoAt(15), type: 'stage.finished', stage: 'EVALUATE', status: 'succeeded', taskId: task.id, error: null },
      { seq: 13, experimentId: EXP_ID, at: isoAt(16), type: 'agent_task.recorded', task },
      {
        seq: 14,
        experimentId: EXP_ID,
        at: isoAt(17),
        type: 'verdict.computed',
        runId: RUN_ID_1,
        verdict: 'match',
        detail: {
          checks: [
            {
              metric: 'rank_impurity_noise_20',
              op: 'lte',
              threshold: 5,
              tolerance: null,
              measured: 4,
              passed: true,
            },
          ],
          explanation: 'Impurity importance ranked high-cardinality noise at position 4.',
        },
      },
      { seq: 15, experimentId: EXP_ID, at: isoAt(18), type: 'pipeline.completed', runId: RUN_ID_1 },
    ];

    const state = reduceTimelineAll(events, EXP_ID);

    expect(state.status).toBe('completed');
    expect(state.mode).toBe('adapted');
    expect(state.completedRunId).toBe(RUN_ID_1);
    expect(state.pendingApproval).toBeNull();
    expect(state.lastResolvedApproval).toEqual({
      seq: 5,
      state: 'approved',
      approvedBy: 'researcher-1',
      resolvedAt: isoAt(6),
    });

    const stageByName = Object.fromEntries(state.stages.map((s) => [s.stage, s]));
    expect(stageByName.INGEST_SOURCE.status).toBe('idle');
    expect(stageByName.PLAN_EXPERIMENT.status).toBe('succeeded');
    expect(stageByName.PLAN_EXPERIMENT.durationMs).toBe(1000);
    expect(stageByName.AWAIT_APPROVAL.status).toBe('succeeded');
    expect(stageByName.AWAIT_APPROVAL.durationMs).toBe(3000);
    expect(stageByName.EXECUTE.status).toBe('succeeded');
    expect(stageByName.EXECUTE.durationMs).toBe(5000);
    expect(stageByName.EVALUATE.status).toBe('succeeded');
    expect(stageByName.EVALUATE.durationMs).toBe(2000);
    expect(stageByName.EVALUATE.taskId).toBe(task.id);
    expect(stageByName.EVALUATE.task).toEqual(task);

    const activeRun = selectActiveRun(state);
    expect(activeRun?.sandboxId).toBe('sbx-live-001');
    expect(activeRun?.metrics).toEqual({
      rank_impurity_noise_20: 4,
      rank_permutation_noise_20: 11,
    });
    expect(activeRun?.stdoutTail).toEqual(['fitting RF...']);
    expect(state.verdict?.verdict).toBe('match');
    expect(state.events).toHaveLength(15);
    expect(state.events.map((entry) => entry.seq)).toEqual(
      Array.from({ length: 15 }, (_, idx) => idx + 1),
    );
  });

  it('links agent_task.recorded both before and after stage.finished', () => {
    const taskBefore = makeTask({ id: 'task-before', model: 'gemini-3.8-flash' });
    const taskAfter = makeTask({ id: 'task-after', model: 'gemini-4-hydrogen' });

    const beforeState = reduceTimelineAll(
      [
        { seq: 1, experimentId: EXP_ID, at: isoAt(1), type: 'stage.started', stage: 'PLAN_EXPERIMENT' },
        { seq: 2, experimentId: EXP_ID, at: isoAt(2), type: 'agent_task.recorded', task: taskBefore },
        { seq: 3, experimentId: EXP_ID, at: isoAt(3), type: 'stage.finished', stage: 'PLAN_EXPERIMENT', status: 'succeeded', taskId: 'task-before', error: null },
      ],
      EXP_ID,
    );
    expect(beforeState.stages.find((s) => s.stage === 'PLAN_EXPERIMENT')?.task).toEqual(taskBefore);

    const afterState = reduceTimelineAll(
      [
        { seq: 1, experimentId: EXP_ID, at: isoAt(1), type: 'stage.started', stage: 'EVALUATE' },
        { seq: 2, experimentId: EXP_ID, at: isoAt(2), type: 'stage.finished', stage: 'EVALUATE', status: 'succeeded', taskId: 'task-after', error: null },
        { seq: 3, experimentId: EXP_ID, at: isoAt(3), type: 'agent_task.recorded', task: taskAfter },
      ],
      EXP_ID,
    );
    expect(afterState.stages.find((s) => s.stage === 'EVALUATE')?.task).toEqual(taskAfter);
  });

  it('reduces stage failure and pipeline failure with error text', () => {
    const state = reduceTimelineAll(
      [
        { seq: 1, experimentId: EXP_ID, at: isoAt(0), type: 'pipeline.started', mode: 'adapted' },
        { seq: 2, experimentId: EXP_ID, at: isoAt(1), type: 'stage.started', stage: 'EXECUTE' },
        { seq: 3, experimentId: EXP_ID, at: isoAt(2), type: 'run.started', runId: RUN_ID_1, attempt: 1, sandboxId: 'sbx-fail' },
        { seq: 4, experimentId: EXP_ID, at: isoAt(4), type: 'run.failed', runId: RUN_ID_1, error: 'Non-zero exit (1)' },
        { seq: 5, experimentId: EXP_ID, at: isoAt(4), type: 'stage.finished', stage: 'EXECUTE', status: 'failed', taskId: null, error: 'Non-zero exit (1)' },
        { seq: 6, experimentId: EXP_ID, at: isoAt(5), type: 'pipeline.failed', error: 'The experiment script failed' },
      ],
      EXP_ID,
    );

    expect(state.status).toBe('failed');
    expect(state.failureError).toBe('The experiment script failed');
    const execute = state.stages.find((s) => s.stage === 'EXECUTE');
    expect(execute?.status).toBe('failed');
    expect(execute?.error).toBe('Non-zero exit (1)');
    expect(execute?.durationMs).toBe(3000);
    const run = selectActiveRun(state);
    expect(run?.status).toBe('failed');
    expect(run?.error).toBe('Non-zero exit (1)');
  });

  it('reduces run.timeout and marks open running stage failed when budget expires', () => {
    const state = reduceTimelineAll(
      [
        { seq: 1, experimentId: EXP_ID, at: isoAt(0), type: 'pipeline.started', mode: 'adapted' },
        { seq: 2, experimentId: EXP_ID, at: isoAt(1), type: 'stage.started', stage: 'EXECUTE' },
        { seq: 3, experimentId: EXP_ID, at: isoAt(2), type: 'run.started', runId: RUN_ID_1, attempt: 1, sandboxId: 'sbx-slow' },
        { seq: 4, experimentId: EXP_ID, at: isoAt(241), type: 'run.timeout', runId: RUN_ID_1, budgetMs: 240_000 },
        { seq: 5, experimentId: EXP_ID, at: isoAt(241), type: 'pipeline.failed', error: 'Pipeline stream budget of 240000 ms exhausted' },
      ],
      EXP_ID,
    );

    expect(state.status).toBe('failed');
    expect(state.failureError).toContain('240000 ms');
    const run = selectActiveRun(state);
    expect(run?.status).toBe('timeout');
    expect(run?.budgetMs).toBe(240_000);
    const execute = state.stages.find((s) => s.stage === 'EXECUTE');
    expect(execute?.status).toBe('failed');
    expect(execute?.durationMs).toBe(240_000);
  });

  it('reduces a rejected approval gate into pipeline.cancelled', () => {
    const state = reduceTimelineAll(
      [
        { seq: 1, experimentId: EXP_ID, at: isoAt(0), type: 'pipeline.started', mode: 'adapted' },
        { seq: 2, experimentId: EXP_ID, at: isoAt(1), type: 'stage.started', stage: 'PLAN_EXPERIMENT' },
        { seq: 3, experimentId: EXP_ID, at: isoAt(2), type: 'stage.finished', stage: 'PLAN_EXPERIMENT', status: 'succeeded', taskId: null, error: null },
        { seq: 4, experimentId: EXP_ID, at: isoAt(3), type: 'approval.requested', spec: HERO_EXPERIMENT_SPEC_RUN_A },
        { seq: 5, experimentId: EXP_ID, at: isoAt(5), type: 'approval.resolved', state: 'rejected', approvedBy: 'researcher-1' },
        { seq: 6, experimentId: EXP_ID, at: isoAt(6), type: 'pipeline.cancelled', reason: 'rejected' },
      ],
      EXP_ID,
    );

    expect(state.status).toBe('cancelled');
    expect(state.cancellationReason).toBe('rejected');
    expect(state.pendingApproval).toBeNull();
    expect(state.lastResolvedApproval?.state).toBe('rejected');
    const awaitStage = state.stages.find((s) => s.stage === 'AWAIT_APPROVAL');
    expect(awaitStage?.status).toBe('cancelled');
    expect(state.runs).toHaveLength(0);
  });

  it('preserves repair metadata on approval.requested and tracks second attempt run', () => {
    const repairTask = makeTask({
      id: 'task-repair-1',
      taskKind: 'repair_script',
      model: 'gemini-3.8-flash',
    });

    const atRepairGate = reduceTimelineAll(
      [
        { seq: 1, experimentId: EXP_ID, at: isoAt(0), type: 'pipeline.started', mode: 'adapted' },
        { seq: 2, experimentId: EXP_ID, at: isoAt(1), type: 'run.started', runId: RUN_ID_1, attempt: 1, sandboxId: 'sbx-1' },
        { seq: 3, experimentId: EXP_ID, at: isoAt(2), type: 'run.failed', runId: RUN_ID_1, error: 'Missing metrics.json' },
        { seq: 4, experimentId: EXP_ID, at: isoAt(3), type: 'agent_task.recorded', task: repairTask },
        {
          seq: 5,
          experimentId: EXP_ID,
          at: isoAt(4),
          type: 'approval.requested',
          spec: HERO_EXPERIMENT_SPEC_RUN_A,
          repair: { parentRunId: RUN_ID_1, attempt: 2 },
        },
      ],
      EXP_ID,
    );

    expect(atRepairGate.pendingApproval).toEqual({
      seq: 5,
      requestedAt: isoAt(4),
      spec: HERO_EXPERIMENT_SPEC_RUN_A,
      repair: { parentRunId: RUN_ID_1, attempt: 2 },
    });
    expect(atRepairGate.recordedTasks).toEqual([repairTask]);

    const afterRepairComplete = [
      { seq: 6, experimentId: EXP_ID, at: isoAt(6), type: 'approval.resolved', state: 'approved', approvedBy: 'researcher-1' },
      { seq: 7, experimentId: EXP_ID, at: isoAt(7), type: 'run.started', runId: RUN_ID_2, attempt: 2, sandboxId: 'sbx-2' },
      { seq: 8, experimentId: EXP_ID, at: isoAt(9), type: 'run.succeeded', runId: RUN_ID_2, result: makeResult() },
      { seq: 9, experimentId: EXP_ID, at: isoAt(10), type: 'pipeline.completed', runId: RUN_ID_2 },
    ].reduce<ReturnType<typeof reduceTimeline>>(
      (state, evt) => reduceTimeline(state, evt as PipelineEvent),
      atRepairGate,
    );

    expect(afterRepairComplete.pendingApproval).toBeNull();
    expect(afterRepairComplete.status).toBe('completed');
    expect(afterRepairComplete.runs).toHaveLength(2);
    expect(selectActiveRun(afterRepairComplete)?.runId).toBe(RUN_ID_2);
    expect(selectActiveRun(afterRepairComplete)?.attempt).toBe(2);
  });

  it('ignores duplicate or out-of-order seq events defensively', () => {
    const s1 = reduceTimeline(
      createInitialTimelineState(EXP_ID),
      { seq: 2, experimentId: EXP_ID, at: isoAt(2), type: 'stage.started', stage: 'PLAN_EXPERIMENT' },
    );

    // Duplicate seq 2
    const sDup = reduceTimeline(
      s1,
      { seq: 2, experimentId: EXP_ID, at: isoAt(3), type: 'stage.finished', stage: 'PLAN_EXPERIMENT', status: 'succeeded', taskId: null, error: null },
    );
    expect(sDup).toBe(s1);

    // Out-of-order earlier seq 1
    const sOutOfOrder = reduceTimeline(
      s1,
      { seq: 1, experimentId: EXP_ID, at: isoAt(1), type: 'pipeline.started', mode: 'adapted' },
    );
    expect(sOutOfOrder).toBe(s1);
    expect(sOutOfOrder.lastSeq).toBe(2);
    expect(sOutOfOrder.events).toHaveLength(1);
  });

  it('bounds run.stdout tail to the last MAX_STDOUT_LINES lines', () => {
    const totalLines = MAX_STDOUT_LINES + 45;
    const allLines = Array.from({ length: totalLines }, (_, idx) => `line-${idx + 1}`);
    const state = reduceTimelineAll(
      [
        { seq: 1, experimentId: EXP_ID, at: isoAt(0), type: 'run.started', runId: RUN_ID_1, attempt: 1, sandboxId: null },
        { seq: 2, experimentId: EXP_ID, at: isoAt(1), type: 'run.stdout', runId: RUN_ID_1, chunk: allLines.slice(0, 120).join('\n') + '\n' },
        { seq: 3, experimentId: EXP_ID, at: isoAt(2), type: 'run.stdout', runId: RUN_ID_1, chunk: allLines.slice(120).join('\n') + '\n' },
      ],
      EXP_ID,
    );

    const run = selectActiveRun(state);
    expect(run?.stdoutTail).toHaveLength(MAX_STDOUT_LINES);
    expect(run?.stdoutTail[0]).toBe('line-46');
    expect(run?.stdoutTail[MAX_STDOUT_LINES - 1]).toBe(`line-${totalLines}`);
    expect(run?.truncatedStdoutLines).toBe(45);
  });

  it('keeps attempt null when a run is observed mid-flight without run.started and formats partial null tokens honestly', () => {
    const midRunState = reduceTimelineAll(
      [
        {
          seq: 5,
          experimentId: EXP_ID,
          at: isoAt(8),
          type: 'run.failed',
          runId: RUN_ID_1,
          error: 'Process exited with code 1',
        },
      ],
      EXP_ID,
    );
    expect(selectActiveRun(midRunState)?.attempt).toBeNull();
    expect(formatTaskTokens(null, null)).toBe('—');
    expect(formatTaskTokens(120, null)).toBe('120 in / — out');
    expect(formatTaskTokens(null, 45)).toBe('— in / 45 out');
  });
});
