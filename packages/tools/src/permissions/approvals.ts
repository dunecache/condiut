import { randomUUID } from 'node:crypto';

export type ApprovalDecision = 'approved' | 'denied';
export type ApprovalScope = 'once' | 'always-for-session';

export interface ApprovalRequest {
  id: string;
  sessionId: string;
  tool: string;
  inputHash: string;
  rule: string;
  scope: ApprovalScope;
}

export interface ApprovalResolution {
  requestId: string;
  decision: ApprovalDecision;
  scope: ApprovalScope;
}

export interface ApprovalAuditRecord {
  requestId: string;
  sessionId: string;
  tool: string;
  inputHash: string;
  rule: string;
  decision: ApprovalDecision;
  resolvedAt: string;
  timedOut: boolean;
}

export interface ApprovalFlowDeps {
  emit(request: ApprovalRequest): void;
  audit(record: ApprovalAuditRecord): Promise<void>;
  defaultTimeoutMs?: number;
}

interface Pending {
  resolve: (resolution: ApprovalResolution) => void;
  timer: ReturnType<typeof setTimeout>;
  request: ApprovalRequest;
}

/**
 * Approval round-trip over the event bus. Timeout defaults to deny and every decision is audited.
 */
export class ApprovalFlow {
  private readonly pending = new Map<string, Pending>();

  constructor(private readonly deps: ApprovalFlowDeps) {}

  /** Emit a request and wait for a client decision; denial on timeout is the safe default. */
  request(input: Omit<ApprovalRequest, 'id'>): Promise<ApprovalResolution> {
    const request: ApprovalRequest = { ...input, id: `appr_${randomUUID()}` };
    return new Promise((resolve) => {
      const timeoutMs = this.deps.defaultTimeoutMs ?? 30_000;
      const timer = setTimeout(() => {
        this.pending.delete(request.id);
        void this.deps.audit({
          ...request,
          requestId: request.id,
          decision: 'denied',
          resolvedAt: new Date().toISOString(),
          timedOut: true,
        });
        resolve({ requestId: request.id, decision: 'denied', scope: request.scope });
      }, timeoutMs);
      this.pending.set(request.id, { resolve, timer, request });
      this.deps.emit(request);
    });
  }

  /** Client-side resolution (called by the API approve/deny operation). */
  resolve(resolution: ApprovalResolution): boolean {
    const entry = this.pending.get(resolution.requestId);
    if (entry === undefined) return false;
    clearTimeout(entry.timer);
    this.pending.delete(resolution.requestId);
    void this.deps.audit({
      ...entry.request,
      requestId: entry.request.id,
      decision: resolution.decision,
      resolvedAt: new Date().toISOString(),
      timedOut: false,
    });
    entry.resolve(resolution);
    return true;
  }

  pendingRequests(): ApprovalRequest[] {
    return [...this.pending.values()].map((entry) => entry.request);
  }
}
