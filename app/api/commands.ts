import {
  Commands,
  type CommandInvocation,
  type CommandOutcome,
  type CommandRequest,
} from "rencal/native"

export type { CommandInvocation, CommandOutcome, CommandRequest }

/** Drain `rencal do` requests queued since the last call. */
export function takePendingCommands(): Promise<CommandRequest[]> {
  return Commands.takePending()
}

/** Report how a drained request went; `rencal do` prints it. */
export function respondToCommand(id: number, outcome: CommandOutcome): Promise<void> {
  return Commands.respond(id, outcome)
}
