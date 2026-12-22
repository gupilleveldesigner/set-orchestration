import { expect, mock, test } from 'claude-code/testing'

const MIN = 60_000

// One idle hour of a session, with the engine and the disk stood in for; returns how often it compacted.
async function idleHour($: any, on: any, { id = 'main', tokens = 170_000, ttl = '1h' } = {}) {
  let compacted = 0
  const clock = mock.clock(on)
  mock.env(on, { USERPROFILE: 'C:/Users/me' })
  on('session.id', () => ({ value: id }))
  on('session.usage', () => ({
    value: { context: { window: 1_000_000, tokens }, promptCache: { isWarm: true, ttl, expiresAt: 60 * MIN } },
  }))
  on('fs.list', () => ({ value: [{ name: 'wait-inbox.sh' }, { name: 'project' }] }))
  on('fs.read', (_: any, e: any) => {
    if (!/project[\\/].main$/.test(e.path)) throw new Error('ENOENT')
    return { value: 'main\n' }
  })
  on('session.compact', () => {
    compacted++
    return { skip: 'test' }
  })
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  await $.session.measure({ changed: ['promptCache'] })
  await clock.advance(54 * MIN)
  expect(compacted).toBe(0)
  await clock.advance(6 * MIN)
  return compacted
}

test('the main session compacts once, just before its cache expires', async ($, on) => {
  expect(await idleHour($, on)).toBe(1)
})
test('any other session is left alone', async ($, on) => {
  expect(await idleHour($, on, { id: 'other' })).toBe(0)
})
test('a small context is left alone', async ($, on) => {
  expect(await idleHour($, on, { tokens: 159_000 })).toBe(0)
})
test('a 5-minute cache is left alone', async ($, on) => {
  expect(await idleHour($, on, { ttl: '5m' })).toBe(0)
})
