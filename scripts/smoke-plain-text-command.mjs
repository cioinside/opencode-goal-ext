// Smoke test for plain-text `/goal ...` handling.
//
// In a TUI session, slash commands are caught by the opencode client before
// they reach the server, which fires `command.execute.before`. Web UI and
// HTTP API clients do not have that step, so a `/goal ...` user message
// arrives at the plugin as plain text via `chat.message`. This test exercises
// that path end-to-end against the real plugin module without touching
// the user's persisted goal state.

import assert from "node:assert/strict"
import { GoalPlugin } from "opencode-goal-ext"

const sessionID = `smoke-plain-${Date.now()}`
let messageCounter = 0
const lifecycleMessages = []

const client = {
  app: {
    log: async (input) => {
      if (input?.body?.message) lifecycleMessages.push(input.body.message)
    },
  },
  session: {
    messages: async () => ({ data: [] }),
    promptAsync: async () => ({}),
  },
}

// persistState:false so the test never touches ~/.opencode-goal-plugin/.
const hooks = await GoalPlugin({ client }, {
  minDelayMs: 1,
  persistState: false,
  // The new plain-text path relies on the same persistence-less mode used by
  // the slash smoke test, so the rest of the contract matches.
})

assert.equal(typeof hooks["chat.message"], "function", "chat.message hook must be present")
assert.equal(
  typeof hooks["experimental.chat.messages.transform"],
  "function",
  "experimental.chat.messages.transform hook must be present",
)

const chatMessageHook = hooks["chat.message"]
const messagesTransformHook = hooks["experimental.chat.messages.transform"]

function makeUserMessage(text) {
  messageCounter += 1
  const messageID = `msg-plain-${messageCounter}`
  return {
    info: { id: messageID, role: "user", sessionID },
    parts: [{ type: "text", text, id: `part-${messageCounter}`, messageID, sessionID }],
  }
}

async function sendPlainTextCommand(text) {
  const message = makeUserMessage(text)
  await chatMessageHook(
    { sessionID, messageID: message.info.id, agent: "build", model: { providerID: "test", modelID: "test" } },
    { message: message.info, parts: message.parts },
  )
  // Apply the staged transform — this is what opencode would do before
  // sending the request to the model provider.
  const transformOutput = { messages: [message] }
  await messagesTransformHook({}, transformOutput)
  return { messageID: message.info.id, message, transformOutput }
}

// --- Scenario 1: plain-text /goal set <objective> creates a goal ---

{
  const { messageID, transformOutput } = await sendPlainTextCommand("/goal ship a smoke test")
  assert.equal(transformOutput.messages.length, 1)
  const parts = transformOutput.messages[0].parts
  assert.equal(parts.length, 1, "raw text must be replaced by single plugin part")
  assert.equal(parts[0].type, "text")
  assert.equal(parts[0].synthetic, true, "replacement part must be marked synthetic")
  assert.equal(
    parts[0].metadata?.["opencode-goal-plugin"]?.kind,
    "command",
    "replacement part must be marked as command",
  )
  assert.equal(parts[0].metadata?.["opencode-goal-plugin"]?.id, messageID)
  // work-policy means the model should treat this as a fresh task; the
  // control envelope is intentionally NOT applied. The result text is
  // a short status string the model can acknowledge and proceed from.
  assert.equal(parts[0].metadata?.["opencode-goal-plugin"]?.policy, "work")
  assert.doesNotMatch(parts[0].text, /<goal_command_control>/)
  assert.match(parts[0].text, /Goal (?:set|active)/)
}

// --- Scenario 2: plain-text /goal status returns the active goal ---

{
  const { message, transformOutput } = await sendPlainTextCommand("/goal status")
  const parts = transformOutput.messages[0].parts
  assert.equal(parts[0].text, message.parts[0].text || "")
  assert.match(parts[0].text, /<goal_command_control>/)
  assert.match(parts[0].text, /Active goal: ship a smoke test/)
  assert.match(parts[0].text, /State: active/)
}

// --- Scenario 3: plain-text /goal pause flips the goal state ---

{
  const { transformOutput } = await sendPlainTextCommand("/goal pause")
  const parts = transformOutput.messages[0].parts
  assert.match(parts[0].text, /<goal_command_control>/)
  assert.match(parts[0].text, /Goal paused/)
}

// --- Scenario 4: plain-text /goal resume re-activates the goal ---

{
  const { transformOutput } = await sendPlainTextCommand("/goal resume")
  const parts = transformOutput.messages[0].parts
  assert.equal(
    parts[0].metadata?.["opencode-goal-plugin"]?.policy,
    "work",
    "resume should bypass the control envelope and start work",
  )
  assert.doesNotMatch(parts[0].text, /<goal_command_control>/)
  assert.match(parts[0].text, /Goal resumed/)
}

// --- Scenario 5: plain-text /goal note <text> appends a user note ---

{
  const { transformOutput } = await sendPlainTextCommand(
    "/goal note Yes, please handle both input validation and error reporting.",
  )
  const parts = transformOutput.messages[0].parts
  assert.match(parts[0].text, /<goal_command_control>/)
  assert.match(parts[0].text, /Note added/)
  assert.match(parts[0].text, /\(1\/10\)/)

  // After the note is recorded, /goal status must surface it so the user can
  // see exactly what the goal system captured.
  const { transformOutput: status } = await sendPlainTextCommand("/goal status")
  assert.match(status.messages[0].parts[0].text, /Notes \(1\/10\)/)
  assert.match(status.messages[0].parts[0].text, /Yes, please handle both input validation and error reporting\./)
}

// --- Scenario 6: plain-text /goal note without text is rejected ---

{
  const { transformOutput } = await sendPlainTextCommand("/goal note")
  const parts = transformOutput.messages[0].parts
  assert.match(parts[0].text, /No note text provided/)
}

// --- Scenario 7: plain-text /goal with advanced flag is rejected ---

{
  const { transformOutput } = await sendPlainTextCommand("/goal set new objective --max-turns 5")
  const parts = transformOutput.messages[0].parts
  assert.match(parts[0].text, /Plain-text.*not supported/)
}

// --- Scenario 8: plain-text /goal clear removes the goal ---

{
  const { transformOutput } = await sendPlainTextCommand("/goal clear")
  const parts = transformOutput.messages[0].parts
  assert.match(parts[0].text, /<goal_command_control>/)
  assert.match(parts[0].text, /Goal cleared/)

  // After clear, /goal status should report no active goal.
  const { transformOutput: after } = await sendPlainTextCommand("/goal status")
  assert.match(after.messages[0].parts[0].text, /No active goal/)
}

// --- Scenario 9: bare-objective path treats unknown first token as condition ---

{
  // The plain-text path treats any unknown first token as a bare objective
  // (so `/goal fix the login flow` creates a goal "fix the login flow"
  // instead of rejecting the unknown subcommand). We test the rejection
  // path via an objective containing a flag the parser cannot honour:
  const { transformOutput } = await sendPlainTextCommand("/goal set up CI --max-turns 5")
  const parts = transformOutput.messages[0].parts
  assert.match(parts[0].text, /Plain-text.*not supported/)
  assert.match(parts[0].text, /goal_set tool/)
}

// --- Lifecycle messages should reflect the active/paused/cleared transitions ---

assert.ok(
  lifecycleMessages.some((m) => /Goal (?:active|started)/i.test(m)),
  `expected a goal-active lifecycle message, got: ${JSON.stringify(lifecycleMessages)}`,
)
assert.ok(
  lifecycleMessages.some((m) => /Goal paused/i.test(m)),
  `expected a goal-paused lifecycle message, got: ${JSON.stringify(lifecycleMessages)}`,
)
assert.ok(
  lifecycleMessages.some((m) => /Goal cleared/i.test(m)),
  `expected a goal-cleared lifecycle message, got: ${JSON.stringify(lifecycleMessages)}`,
)

console.log("opencode-goal-plugin plain-text command smoke passed")