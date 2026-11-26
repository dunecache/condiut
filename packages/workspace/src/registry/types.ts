/** Persisted binding of project ↔ worktree ↔ branch ↔ agent ↔ session (M5). */
export interface WorkspaceAssignment {
  id: string;
  projectId: string;
  path: string;
  branch: string;
  agentId?: string;
  sessionId?: string;
  readOnly: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceInfoView {
  path: string;
  branch: string;
  status: string[];
  readOnly: boolean;
}

export interface ConflictReport {
  contestedFiles: string[];
  workspaces: string[];
}
