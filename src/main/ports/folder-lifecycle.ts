// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
export interface FolderLifecycle {
  worktreeAdded(projectId: string, path: string, name: string): void
  worktreeRemoved(projectId: string, path: string): Promise<void>
  projectRemoved(projectId: string): void
}
