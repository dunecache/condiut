import { describe, expect, it } from 'vitest';
import { ApprovalFlow, type ApprovalAuditRecord, type ApprovalRequest } from './approvals.js';

function setup(timeoutMs = 1000) {
  const emitted: ApprovalRequest[] = [];
  const audited: ApprovalAuditRecord[] = [];
  const flow = new ApprovalFlow({
    emit: (request) => {
      emitted.push(request);
    },
    audit: async (record) => {
      audited.push(record);
    },
    defaultTimeoutMs: timeoutMs,
  });
  return { flow, emitted, audited };
}

const input = {
  sessionId: 'sess_1',
  tool: 'fs.edit',
  inputHash: 'hash',
  rule: 'ask',
  scope: 'once' as const,
};

describe('approval flow', () => {
  it('round-trips an approval over the bus and audits the decision', async () => {
    const { flow, emitted, audited } = setup();
    const pending = flow.request(input);
    expect(emitted).toHaveLength(1);
    expect(flow.pendingRequests()).toHaveLength(1);
    expect(
      flow.resolve({ requestId: emitted[0]?.id ?? '', decision: 'approved', scope: 'once' }),
    ).toBe(true);
    expect(await pending).toMatchObject({ decision: 'approved' });
    expect(audited[0]).toMatchObject({
      tool: 'fs.edit',
      inputHash: 'hash',
      decision: 'approved',
      timedOut: false,
    });
  });

  it('denies on timeout within the configured window', async () => {
    const { flow, audited } = setup(20);
    const result = await flow.request(input);
    expect(result.decision).toBe('denied');
    expect(audited[0]).toMatchObject({ decision: 'denied', timedOut: true });
  });
});
