# Changelog

## 0.8.2-ext.1 (2026-08-25) — opencode-goal-ext

Forked from [opencode-goal-plugin v0.8.2](https://github.com/willytop8/OpenCode-goal-plugin). This release adds plain-text `/goal ...` command support so the goal workflow is reachable from OpenCode's HTTP API and web UI, not only from the TUI slash-command path.

### Added

- Plain-text `/goal <objective>` handling for HTTP API / web UI users.
- `parseGoalSubcommand`, `executePlainTextGoalCommand`, `createPlainTextGoal` helpers at the top of `createGoalPlugin`.
- `plainTextCommandResults: new Map()` field in `createRuntimeState` to stage replacement parts by user message id.
- Plain-text routing in the `chat.message` hook — detects `isPlainCommand && !commandTurn && currentMessageID` and routes through the new executor.
- `experimental.chat.messages.transform` hook to consume staged parts by `message.info.id` and replace `message.parts` in place.
- `scripts/smoke-plain-text-command.mjs` with 7 scenarios (set, status, pause, resume, advanced-flag rejection, clear, lifecycle).
- `npm run smoke:plain-text` script.
- `package.json` keywords: `plain-text`, `http-api`, `web-ui`.
- `package.json` upstream field pointing at the original project for attribution.

### Changed

- `buildGoalState` moved to module scope (above `createGoalPlugin`) so the plain-text helpers can reach it without crossing the `buildAgentToolHandlers` closure boundary.

### Fixed

- Plain-text path does NOT set `runtime.activeCommandTurns`. The slash-command path retires it via `retireCompletedCommandTurnOnIdle`; the plain-text path has no matching retire hook, so leaving it set would block tool calls for every subsequent turn until the session is restarted.

### Verified

- 394/394 unit tests pass.
- `npm run smoke`, `smoke:plain-text`, `smoke:packed-host`, `smoke:packed-tools`, `verify` all green.
- End-to-end on live OpenCode 1.18.22 (PID 1761558): `POST /session/{id}/message` with `{"parts":[{"type":"text","text":"/goal ..."}]}` creates an active goal, persists it to `state.json`, model treats the routed text as a fresh user instruction, and `POST /goal status` returns the full status block.
