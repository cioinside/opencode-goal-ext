# Changelog

## 0.8.2-ext.2 (2026-08-25) — opencode-goal-ext

### Added

- `goal.notes: string[]` field on the goal state. Records short snippets (decisions, clarifications, answers to questions) the model must keep in mind across turns and after compaction.
- `goal_note` (canonical) and `note_goal` (legacy) agent tools — append a note to the active goal. Notes persist to `state.json` and re-appear in the system prompt of every subsequent turn via a new `<goal_notes>` block.
- Plain-text `/goal note <text>` subcommand for HTTP API / web UI users (the `/goal` plain-text path from 0.8.2-ext.1). Mirrors the agent tool but returns the staged control envelope.
- `goal_status` output now lists user notes (count and entries) so they are visible to anyone reading the status.
- Smoke scenario 5 (`/goal note` adds and status reflects) and scenario 6 (`/goal note` without text rejected).
- Unit tests for `appendGoalNote` (happy path, empty/oversize/quota rejections), `buildGoalBlock` with notes, and `formatStatus` with notes.

### Changed

- `buildGoalState` accepts optional `meta.notes` (already-clipped array of strings).
- `normalizePersistedGoal` re-hydrates `notes` from state.json (clipped to `MAX_GOAL_NOTES` entries, each capped at `MAX_GOAL_NOTE_LENGTH` characters).
- `KNOWN_SUBCOMMANDS` for the plain-text path now includes `note`.

### Constants

- `MAX_GOAL_NOTE_LENGTH = 500` — per-note character cap.
- `MAX_GOAL_NOTES = 10` — total notes per goal. Reaching it surfaces a clear error so the user knows to remove one first.

### Verified

- 398/398 unit tests pass.
- `npm run smoke:plain-text` passes (9 scenarios).
- Tarball deploys to all 6 opencode caches; live server (PID 1770038) reloads cleanly.

## 0.8.2-ext.1 (2026-08-25) — opencode-goal-ext

Forked from [opencode-goal-plugin v0.8.2](https://github.com/willytop8/OpenCode-goal-plugin). Added plain-text `/goal ...` command support for HTTP API / web UI; see [README.md](README.md) and git history `0c8b344..3a219eb` for details.
