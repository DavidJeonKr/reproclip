import assert from 'node:assert/strict'
import test from 'node:test'
import { chunkQueue, frameSize, record, requireAudio } from './stream.js'

test('scales by height without stretching or upscaling', () => {
  assert.deepEqual(frameSize(2560, 1600, 720), { width: 1152, height: 720 })
  assert.deepEqual(frameSize(640, 480, 1080), { width: 640, height: 480 })
  assert.throws(() => frameSize(0, 0, 720), /dimensions/)
})

test('awaits each write before converting the next chunk and drains the final chunk', async () => {
  const events = []
  const queue = chunkQueue(async bytes => {
    assert.ok(bytes instanceof Uint8Array)
    events.push(`start ${bytes[0]}`)
    await new Promise(resolve => setImmediate(resolve))
    events.push(`end ${bytes[0]}`)
  }, assert.fail)
  queue.push(new Blob([]))
  for (const n of [1, 2]) {
    queue.push({ size: 1, async arrayBuffer() {
      events.push(`read ${n}`)
      return Uint8Array.of(n).buffer
    } })
  }
  await queue.drain()
  assert.deepEqual(events, ['read 1', 'start 1', 'end 1', 'read 2', 'start 2', 'end 2'])
})

test('a rejected write reports once and prevents later writes', async () => {
  const errors = []
  const queue = chunkQueue(async () => { throw new Error('disk full') }, e => errors.push(e.message))
  queue.push(new Blob(['a']))
  queue.push(new Blob(['b']))
  await queue.drain()
  assert.deepEqual(errors, ['disk full'])
})

test('temporary audio mute is tolerated but an ended track fails recording', () => {
  const track = Object.assign(new EventTarget(), { readyState: 'live', enabled: true })
  const errors = []
  requireAudio({ getAudioTracks: () => [track] }, 'Microphone', error => errors.push(error.message))
  track.dispatchEvent(new Event('mute'))
  track.dispatchEvent(new Event('unmute'))
  assert.deepEqual(errors, [])
  track.dispatchEvent(new Event('ended'))
  assert.deepEqual(errors, ['Microphone audio ended'])
})

test('unusable microphone tracks cannot silently produce video-only output', () => {
  const live = { readyState: 'live', enabled: true }
  for (const override of [{ muted: true }, { enabled: false }, { readyState: 'ended' }]) {
    assert.throws(() => requireAudio({ getAudioTracks: () => [{ ...live, ...override }] }, 'Microphone'), /Microphone/)
  }
})

test('missing requested system audio releases synthetic screen before finishing once', async () => {
  const events = []
  const screen = { readyState: 'live', addEventListener() {}, stop() { events.push('released') } }
  const bridge = {
    onStop() {}, onIndicator() {}, started: assert.fail, chunk: assert.fail,
    finished(message) { events.push(message) }
  }
  await record({ systemAudio: true }, bridge, {
    async getDisplayMedia(constraints) {
      assert.deepEqual(constraints, { video: true, audio: true })
      return { getTracks: () => [screen], getVideoTracks: () => [screen], getAudioTracks: () => [] }
    }
  })
  assert.deepEqual(events, ['released', 'System audio unavailable'])
})
