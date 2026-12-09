// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { ActionKind } from './protocol'

const KIND_BY_TOOL: Record<string, ActionKind> = {
  Read: 'read',
  Edit: 'edit',
  MultiEdit: 'edit',
  NotebookEdit: 'edit',
  Write: 'write',
  Bash: 'bash',
  BashOutput: 'bash',
  TaskOutput: 'bash',
  Grep: 'search',
  Glob: 'search',
  WebFetch: 'web',
  WebSearch: 'web',
  Task: 'task',
  Agent: 'task',
  Monitor: 'task',
  Workflow: 'task',
  TaskStop: 'task',
  KillBash: 'task',
  KillShell: 'task',
  SendMessage: 'message',
  PushNotification: 'web',
  RemoteTrigger: 'web',
  DesignSync: 'web',
  REPL: 'bash',
  Skill: 'skill'
}

export const SEND_SESSION_TOOL = 'mcp__message-bus__send_message_to_session'
export const START_SESSION_TOOL = 'mcp__message-bus__start_session'
export const READ_REPLY_TOOL = 'mcp__message-bus__read_session_reply'
export const LIST_SCHEDULES_TOOL = 'mcp__message-bus__list_schedules'
export const SAVE_SCHEDULE_TOOL = 'mcp__message-bus__save_schedule'
export const DELETE_SCHEDULE_TOOL = 'mcp__message-bus__delete_schedule'
export const WRAP_UP_TOOL = 'mcp__message-bus__wrap_up'
export const UPDATE_PLAN_TOOL = 'mcp__message-bus__update_plan'
export const REPORT_CODE_REVIEW_TOOL = 'mcp__message-bus__report_code_review'
export const BROWSER_TOOL_PREFIX = 'mcp__shanflow-browser__'
export const TERMINAL_TOOL_PREFIX = 'mcp__shanflow-terminal__'
export const COMPUTER_TOOL_PREFIX = 'mcp__shanflow-computer__'
export const CHROME_TOOL_PREFIX = 'mcp__claude-in-chrome__'

export function isSessionSend(toolName: string | undefined): boolean {
  return !!toolName?.includes('send_message_to_session')
}

export function isSessionStart(toolName: string | undefined): boolean {
  return toolName === START_SESSION_TOOL
}

export function classify(toolName: string): ActionKind {
  if (isSessionSend(toolName)) return 'message'
  if (toolName.startsWith(TERMINAL_TOOL_PREFIX)) return 'bash'
  return KIND_BY_TOOL[toolName] ?? 'other'
}

export const isWrapUp = (tool: string | undefined): boolean => tool === WRAP_UP_TOOL

export const isTurnChromeTool = (tool: string | undefined): boolean => tool === WRAP_UP_TOOL || tool === UPDATE_PLAN_TOOL

export const isCodeReview = (tool: string | undefined): boolean => tool === REPORT_CODE_REVIEW_TOOL
