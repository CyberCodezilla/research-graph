import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HERO_EXPERIMENT_SPEC_RUN_A } from '../../../fixtures/hero-spec';
import { PIPELINE_STAGES, type PipelineEvent } from '../../shared/events';
import { AgentMonitorPage } from './AgentMonitorPage';
import { PipelineTimelineBody } from './LivePipelineTimeline';
import { reduceTimelineAll } from './pipeline-timeline';

const EXP_ID = '11111111-1111-4111-8111-111111111111';
const RUN_ID = '22222222-2222-4222-8222-222222222222';
const PARENT_RUN_ID = '33333333-3333-4333-8333-333333333333';

function isoAt(sec: number): string {
  return new Date(Date.UTC(2026, 10, 29, 10, 0, sec)).toISOString();
}

function visibleText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ');
}

describe('AgentMonitorPage & PipelineTimelineBody (#75)', () => {
  it('renders honest demo notice in fixture mode and never fabricates a live timeline', () => {
    const html = renderToStaticMarkup(
      React.createElement(AgentMonitorPage, {
        workspaceId: 'research-graph',
        isLive: false,
      }),
    );
    const text = visibleText(html);

    expect(text).toContain('Fixture workspace');
    expect(text).toContain('requires a signed-in database workspace');
    expect(text).toContain('No stage timings, costs, or approvals are fabricated in demo mode');
    expect(text).toContain('Demo fixture · not measured');
    expect(text).not.toContain('Pipeline stages (fixed order)');
  });

  it('renders all 8 stages in order, task telemetry, Detach (never Pause), verdict, artifacts, and event log', () => {
    const events: PipelineEvent[] = [
      { seq: 1, experimentId: EXP_ID, at: isoAt(0), type: 'pipeline.started', mode: 'adapted' },
      { seq: 2, experimentId: EXP_ID, at: isoAt(1), type: 'stage.started', stage: 'PLAN_EXPERIMENT' },
      { seq: 3, experimentId: EXP_ID, at: isoAt(2), type: 'stage.finished', stage: 'PLAN_EXPERIMENT', status: 'succeeded', taskId: null, error: null },
      { seq: 4, experimentId: EXP_ID, at: isoAt(3), type: 'approval.requested', spec: HERO_EXPERIMENT_SPEC_RUN_A },
      { seq: 5, experimentId: EXP_ID, at: isoAt(4), type: 'approval.resolved', state: 'approved', approvedBy: 'user-1' },
      { seq: 6, experimentId: EXP_ID, at: isoAt(5), type: 'stage.started', stage: 'EXECUTE' },
      { seq: 7, experimentId: EXP_ID, at: isoAt(6), type: 'run.started', runId: RUN_ID, attempt: 1, sandboxId: 'sbx-9' },
      {
        seq: 8,
        experimentId: EXP_ID,
        at: isoAt(10),
        type: 'run.succeeded',
        runId: RUN_ID,
        result: {
          exitCode: 0,
          sandboxId: 'sbx-9',
          stdout: 'noise ranking measured\n',
          stderr: '',
          metrics: { rank_impurity_noise_20: 4 },
          artifacts: [{ path: '/output/metrics.json', sha256: 'abc', bytes: 120 }],
          durationMs: 4000,
          environment: {
            imageDigest: 'unknown',
            python: '3.12.7',
            packages: { 'scikit-learn': '1.5.2' },
            datasets: [{ name: 'breast-w', sha256: 'def', bytes: 19177 }],
            seeds: [42],
            startedAt: isoAt(6),
          },
        },
      },
      { seq: 9, experimentId: EXP_ID, at: isoAt(10), type: 'stage.finished', stage: 'EXECUTE', status: 'succeeded', taskId: null, error: null },
      { seq: 10, experimentId: EXP_ID, at: isoAt(11), type: 'stage.started', stage: 'EVALUATE' },
      {
        seq: 11,
        experimentId: EXP_ID,
        at: isoAt(12),
        type: 'agent_task.recorded',
        task: {
          id: 'task-1',
          taskKind: 'explain_gap',
          strategyId: 'v1',
          model: 'gemini-4-hydrogen',
          status: 'succeeded',
          promptTokens: 210,
          completionTokens: 45,
          costUsd: 0.000653,
          latencyMs: 950,
          error: null,
        },
      },
      { seq: 12, experimentId: EXP_ID, at: isoAt(13), type: 'stage.finished', stage: 'EVALUATE', status: 'succeeded', taskId: 'task-1', error: null },
      {
        seq: 13,
        experimentId: EXP_ID,
        at: isoAt(13),
        type: 'verdict.computed',
        runId: RUN_ID,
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
          explanation: 'Noise feature ranked in top 5 under impurity importance.',
        },
      },
      { seq: 14, experimentId: EXP_ID, at: isoAt(14), type: 'pipeline.completed', runId: RUN_ID },
    ];

    const timeline = reduceTimelineAll(events, EXP_ID);
    const html = renderToStaticMarkup(
      React.createElement(PipelineTimelineBody, {
        experimentId: EXP_ID,
        timeline,
        streamStatus: 'live',
        streamError: null,
        onDetach: () => undefined,
        onOpenRunExport: () => undefined,
      }),
    );
    const text = visibleText(html);

    // Fixed stage order
    let previousPos = -1;
    for (const stage of PIPELINE_STAGES) {
      const pos = html.indexOf(stage);
      expect(pos).toBeGreaterThan(previousPos);
      previousPos = pos;
    }

    // Telemetry from event, honesty on Detach vs Pause
    expect(text).toContain('gemini-4-hydrogen');
    expect(text).toContain('210 in / 45 out');
    expect(text).toContain('$0.0007');
    expect(text).toContain('950 ms');
    expect(text).toContain('Detach');
    expect(text).toContain('aborts run if this tab owns it');
    expect(text).not.toMatch(/\bPause\b/i);
    expect(text).toContain('match');
    expect(text).toContain('Export artifacts');
    expect(text).toContain('#14');
    expect(text).toContain('pipeline.completed');
  });

  it('renders inline approval gate and distinct REPAIR APPROVAL badge naming parent run', () => {
    const initialGateTimeline = reduceTimelineAll(
      [
        { seq: 1, experimentId: EXP_ID, at: isoAt(0), type: 'pipeline.started', mode: 'adapted' },
        { seq: 2, experimentId: EXP_ID, at: isoAt(1), type: 'approval.requested', spec: HERO_EXPERIMENT_SPEC_RUN_A },
      ],
      EXP_ID,
    );
    const initialText = visibleText(
      renderToStaticMarkup(
        React.createElement(PipelineTimelineBody, {
          experimentId: EXP_ID,
          timeline: initialGateTimeline,
          streamStatus: 'live',
          streamError: null,
        }),
      ),
    );
    expect(initialText).toContain('AWAIT_APPROVAL');
    expect(initialText).toContain('Approve & Execute');
    expect(initialText).toContain('Reject & Cancel Pipeline');
    expect(initialText).not.toContain('REPAIR APPROVAL');

    const repairGateTimeline = reduceTimelineAll(
      [
        { seq: 1, experimentId: EXP_ID, at: isoAt(0), type: 'pipeline.started', mode: 'adapted' },
        {
          seq: 2,
          experimentId: EXP_ID,
          at: isoAt(2),
          type: 'approval.requested',
          spec: HERO_EXPERIMENT_SPEC_RUN_A,
          repair: { parentRunId: PARENT_RUN_ID, attempt: 2 },
        },
      ],
      EXP_ID,
    );
    const repairText = visibleText(
      renderToStaticMarkup(
        React.createElement(PipelineTimelineBody, {
          experimentId: EXP_ID,
          timeline: repairGateTimeline,
          streamStatus: 'live',
          streamError: null,
        }),
      ),
    );
    expect(repairText).toContain('REPAIR APPROVAL');
    expect(repairText).toContain(PARENT_RUN_ID);
    expect(repairText).toContain('proposed next attempt 2');
    expect(repairText).toContain('Approve Repair & Execute');
  });

  it('renders cancelled state after gate rejection and disables actions on 409 conflict', () => {
    const conflictTimeline = reduceTimelineAll(
      [
        { seq: 1, experimentId: EXP_ID, at: isoAt(0), type: 'pipeline.started', mode: 'adapted' },
        { seq: 2, experimentId: EXP_ID, at: isoAt(1), type: 'approval.requested', spec: HERO_EXPERIMENT_SPEC_RUN_A },
      ],
      EXP_ID,
    );
    const conflictHtml = renderToStaticMarkup(
      React.createElement(PipelineTimelineBody, {
        experimentId: EXP_ID,
        timeline: conflictTimeline,
        streamStatus: 'live',
        streamError: null,
        approvalError: 'That approval gate has already been decided',
        approvalConflict: true,
      }),
    );
    expect(visibleText(conflictHtml)).toContain('That approval gate has already been decided');
    expect(conflictHtml).toContain('disabled=""');

    const cancelledTimeline = reduceTimelineAll(
      [
        { seq: 1, experimentId: EXP_ID, at: isoAt(0), type: 'pipeline.started', mode: 'adapted' },
        { seq: 2, experimentId: EXP_ID, at: isoAt(1), type: 'approval.requested', spec: HERO_EXPERIMENT_SPEC_RUN_A },
        { seq: 3, experimentId: EXP_ID, at: isoAt(2), type: 'approval.resolved', state: 'rejected', approvedBy: 'user-1' },
        { seq: 4, experimentId: EXP_ID, at: isoAt(3), type: 'pipeline.cancelled', reason: 'rejected' },
      ],
      EXP_ID,
    );
    const cancelledText = visibleText(
      renderToStaticMarkup(
        React.createElement(PipelineTimelineBody, {
          experimentId: EXP_ID,
          timeline: cancelledTimeline,
          streamStatus: 'closed',
          streamError: null,
        }),
      ),
    );
    expect(cancelledText).toContain('cancelled');
    expect(cancelledText).toContain('Pipeline cancelled (rejected) at gate');
    expect(cancelledText).not.toContain('Approve & Execute');
  });

  it('renders stage errors, detached state with Reconnect, and live shell without Pause or fake data', () => {
    const failedTimeline = reduceTimelineAll(
      [
        { seq: 1, experimentId: EXP_ID, at: isoAt(0), type: 'pipeline.started', mode: 'adapted' },
        { seq: 2, experimentId: EXP_ID, at: isoAt(1), type: 'stage.started', stage: 'EXECUTE' },
        { seq: 3, experimentId: EXP_ID, at: isoAt(2), type: 'run.started', runId: RUN_ID, attempt: 1, sandboxId: 'sbx-err' },
        { seq: 4, experimentId: EXP_ID, at: isoAt(5), type: 'run.failed', runId: RUN_ID, error: 'Non-zero exit (1)' },
        { seq: 5, experimentId: EXP_ID, at: isoAt(5), type: 'stage.finished', stage: 'EXECUTE', status: 'failed', taskId: null, error: 'Non-zero exit (1)' },
        { seq: 6, experimentId: EXP_ID, at: isoAt(6), type: 'pipeline.failed', error: 'Execution failed' },
      ],
      EXP_ID,
    );

    const detachedText = visibleText(
      renderToStaticMarkup(
        React.createElement(PipelineTimelineBody, {
          experimentId: EXP_ID,
          timeline: failedTimeline,
          streamStatus: 'detached',
          streamError: null,
          onReconnect: () => undefined,
        }),
      ),
    );
    expect(detachedText).toContain('Stage error details');
    expect(detachedText).toContain('Non-zero exit (1)');
    expect(detachedText).toContain('Reconnect');
    expect(detachedText).not.toMatch(/\bPause\b/i);

    const liveShellText = visibleText(
      renderToStaticMarkup(
        React.createElement(AgentMonitorPage, {
          workspaceId: '4d1befa8-82d1-45ba-81aa-fca0e2fe3c08',
          isLive: true,
        }),
      ),
    );
    expect(liveShellText).toContain('Live per-experiment pipeline timeline');
    expect(liveShellText).toContain('Loading experiments from database');
    expect(liveShellText).not.toMatch(/\bPause\b/i);
  });
});
