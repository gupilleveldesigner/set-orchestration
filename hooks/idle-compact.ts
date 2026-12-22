import type { EngineInterface, Register, Timer } from 'claude-code'

// Claude Code's own idle compaction starts at 200,000 tokens and can only be lowered for every session at once.
// This does the same from 160,000 tokens, and only in the main session: the one whose id is in <board inbox>/.main.
const MIN_TOKENS = 160_000
const LEAD_MS = 5 * 60_000

let timer: Timer | undefined

async function isMainSession($: EngineInterface) {
  const home = (await $.env.get('USERPROFILE')) ?? (await $.env.get('HOME'))
  const inbox = `${home}/.claude/board-inbox`
  const id = await $.session.id()
  for (const { name } of await $.fs.list(inbox).catch(() => [])) {
    const main = await $.fs.read(`${inbox}/${name}/.main`).catch(() => '')
    if (main.trim() === id) return true
  }
  return false
}

async function arm($: EngineInterface) {
  const { context, promptCache } = await $.session.usage()
  const left = (promptCache?.expiresAt ?? 0) - (await $.clock.now())
  timer?.cancel()
  if (promptCache?.ttl !== '1h' || left <= 0 || (context.tokens ?? 0) < MIN_TOKENS) return
  if (left > LEAD_MS) timer = $.clock.after(left - LEAD_MS, () => arm($))
  // Rejects while a turn runs; that turn's next request moves the expiry and arms the timer again.
  else if (await isMainSession($)) await $.session.compact().catch(() => {})
}

export const register: Register = on => {
  on('session.measure', { changed: 'promptCache' }, async ($, e, next) => {
    await arm($)
    return next(e)
  })
}
