// Copyright (c) 2026 Mai Hữu Lợi. Licensed under PolyForm Strict 1.0.0.
import type { CanUseTool, PermissionResult } from '@anthropic-ai/claude-agent-sdk'
import type { PermissionMode } from '@shared/protocol'
import {
  DELETE_SCHEDULE_TOOL,
  LIST_SCHEDULES_TOOL,
  READ_REPLY_TOOL,
  REPORT_CODE_REVIEW_TOOL,
  SAVE_SCHEDULE_TOOL,
  SEND_SESSION_TOOL,
  UPDATE_PLAN_TOOL,
  WRAP_UP_TOOL
} from '@shared/tool-kind'
import { toolDanger } from '../../tool-danger'
import { isBrowserTool } from '../../browser/tool-rows'
import { isTerminalTool } from '../../terminal/tool-rows'
import { isComputerTool } from '../../computer/tool-rows'
import { CHECK_MERMAID_TOOL } from '../diagram-tool'
import { PERMISSION_HELD, UNATTENDED_DENY } from '../../prompts/permission-waits'
import type { PermissionOutcome, StartTurnParams } from '../types'

const APP_GATED = new Set([
  SEND_SESSION_TOOL,
  LIST_SCHEDULES_TOOL,
  SAVE_SCHEDULE_TOOL,
  DELETE_SCHEDULE_TOOL,
  WRAP_UP_TOOL,
  UPDATE_PLAN_TOOL,
  READ_REPLY_TOOL,
  REPORT_CODE_REVIEW_TOOL
])

const PLAN_SAFE_TOOLS = new Set<string>([
  'Read', 'Grep', 'Glob', 'LS', 'NotebookRead',
  'WebFetch', 'WebSearch', 'ToolSearch', CHECK_MERMAID_TOOL,
  'BashOutput', 'TaskOutput',
  'ListMcpResourcesTool', 'ReadMcpResourceTool', 'ReadMcpResourceDirTool',
  'TodoWrite',
  'Task',
  'ExitPlanMode', 'EnterPlanMode', 'AskUserQuestion',
  WRAP_UP_TOOL,
  UPDATE_PLAN_TOOL,
  READ_REPLY_TOOL,
  REPORT_CODE_REVIEW_TOOL
])

export function isBlockedInPlanMode(toolName: string): boolean {
  return !PLAN_SAFE_TOOLS.has(toolName)
}

const PLAN_MODE_DENY =
  'Plan mode is on — file edits and commands are blocked until you present a plan and the user approves it. Use ExitPlanMode to share your plan instead of running this tool.'

const KEEP_PLANNING_DENY =
  'The user chose to keep planning — the plan is not approved yet. Keep refining your plan and present it again with ExitPlanMode when ready. Do not start editing or running commands.'

const PLAN_HELD =
  "The user hasn't reviewed your plan yet — they may be away. The plan stays open on their screen and their decision will arrive as their next message, so don't call ExitPlanMode again or start the work until then. A one-line acknowledgment is enough."

function waitedOutNotice(toolName: string, outcome: Pick<PermissionOutcome, 'timedOut' | 'held'>): string | undefined {
  if (outcome.timedOut) return UNATTENDED_DENY
  if (!outcome.held) return undefined
  return toolName === 'ExitPlanMode' ? PLAN_HELD : PERMISSION_HELD
}

function isSelfGated(toolName: string): boolean {
  return isBrowserTool(toolName) || isTerminalTool(toolName) || isComputerTool(toolName)
}

export function createCanUseTool(params: StartTurnParams, getPermissionMode: () => PermissionMode): CanUseTool {
  return async (toolName, input, options): Promise<PermissionResult> => {
    if (toolName === 'AskUserQuestion') {
      const answer = await params.askQuestion(input, options.toolUseID, options.signal)
      return answer != null
        ? { behavior: 'deny', message: answer, interrupt: false }
        : {
            behavior: 'deny',
            message:
              "The user dismissed the question without answering. Continue using your best judgment based on what you already know; don't re-ask.",
            interrupt: false
          }
    }
    if (isSelfGated(toolName)) return { behavior: 'allow', updatedInput: input }
    if (getPermissionMode() === 'plan' && isBlockedInPlanMode(toolName)) {
      if (!options.signal.aborted)
        params.emit({
          type: 'permission.autodenied',
          sessionId: params.sessionId,
          denial: {
            toolName,
            toolUseId: options.toolUseID,
            message: PLAN_MODE_DENY,
            reason: 'Plan mode blocks changes until you approve a plan.',
            reasonType: 'plan_mode',
            ...(options.agentID !== undefined ? { agentId: options.agentID } : {})
          }
        })
      return { behavior: 'deny', message: PLAN_MODE_DENY, interrupt: false, decisionClassification: 'user_reject' }
    }
    if (toolName === 'ExitPlanMode') {
      const mode = getPermissionMode()
      if (mode === 'bypass' || mode === 'auto') return { behavior: 'allow', updatedInput: input }
    }
    if (APP_GATED.has(toolName)) return { behavior: 'allow', updatedInput: input }
    const { decision, classification, timedOut, held } = await params.requestPermission({
      toolName,
      input,
      danger: toolDanger(toolName, input),
      agentId: options.agentID,
      escalationReason: options.decisionReason,
      toolUseId: options.toolUseID,
      signal: options.signal
    })
    if (decision === 'allow') return { behavior: 'allow', updatedInput: input, decisionClassification: classification }
    const waited = waitedOutNotice(toolName, { timedOut, held })
    if (waited) return { behavior: 'deny', message: waited, interrupt: false, decisionClassification: classification }
    if (toolName === 'ExitPlanMode')
      return { behavior: 'deny', message: KEEP_PLANNING_DENY, interrupt: false, decisionClassification: classification }
    return { behavior: 'deny', message: 'User denied this action.', interrupt: true, decisionClassification: classification }
  }
}
