export function frameSize(width, height, limit) {
  if (!(width > 0 && height > 0 && limit > 0)) throw new Error('Invalid capture dimensions')
  const outputHeight = Math.min(height, limit)
  return { width: Math.max(1, Math.round(width * outputHeight / height)), height: outputHeight }
}

export function chunkQueue(write, fail) {
  let pending = Promise.resolve()
  let failed = false
  return {
    push(blob) {
      if (!blob.size) return
      pending = pending.then(async () => {
        if (!failed) await write(new Uint8Array(await blob.arrayBuffer()))
      }).catch(error => {
        failed = true
        fail(error)
      })
    },
    drain: () => pending
  }
}

function indicators({ clicks, keys }) {
  let shortcut
  let points = []
  return {
    add({ kind, x, y, label }) {
      const time = performance.now()
      if (keys && kind === 'keys' && label) shortcut = { label, time }
      if (clicks && ['click', 'drag', 'scroll'].includes(kind) && x >= 0 && x <= 1 && y >= 0 && y <= 1) {
        points.push({ x, y, time, kind })
        if (points.length > 48) points.shift()
      }
    },
    draw(ctx, width, height) {
      const now = performance.now()
      const unit = height / 720
      points = points.filter(p => now - p.time < 450)
      ctx.save()
      ctx.strokeStyle = '#ffcb32'
      ctx.lineWidth = 4 * unit
      ctx.lineCap = 'round'
      for (const [index, point] of points.entries()) {
        const x = point.x * width
        const y = point.y * height
        const age = (now - point.time) / 450
        const previous = points[index - 1]
        ctx.globalAlpha = 1 - age
        if (previous && point.kind === 'drag' && point.time - previous.time < 150) {
          ctx.beginPath()
          ctx.moveTo(previous.x * width, previous.y * height)
          ctx.lineTo(x, y)
          ctx.stroke()
        }
        if (point.kind !== 'click' && index !== points.length - 1) continue
        ctx.beginPath()
        ctx.arc(x, y, (16 + age * 14) * unit, 0, Math.PI * 2)
        ctx.fillStyle = '#ffcb3244'
        ctx.fill()
        ctx.stroke()
      }
      if (shortcut && now - shortcut.time < 1200) {
        ctx.globalAlpha = Math.min(1, (1200 - now + shortcut.time) / 200)
        ctx.font = `bold ${26 * unit}px sans-serif`
        ctx.textAlign = 'center'
        const size = Math.min(width * 0.85, ctx.measureText(shortcut.label).width)
        ctx.fillStyle = '#111111da'
        ctx.fillRect((width - size) / 2 - 14 * unit, 18 * unit, size + 28 * unit, 46 * unit)
        ctx.fillStyle = 'white'
        ctx.fillText(shortcut.label, width / 2, 50 * unit, size)
      }
      ctx.restore()
    }
  }
}

export function requireAudio(stream, name, fail) {
  const track = stream.getAudioTracks().find(track => track.readyState === 'live' && track.enabled && !track.muted)
  if (!track) throw new Error(`${name} audio unavailable`)
  if (fail) track.addEventListener('ended', () => fail(new Error(`${name} audio ended`)))
  return track
}

export async function record(options, bridge, devices = navigator.mediaDevices) {
  const tracks = new Set()
  let audioContext, video, interval, timeout, recorder, recorderDone
  let errorMessage = ''
  let stopping = false
  let signalStop
  const stopped = new Promise(resolve => { signalStop = resolve })
  function stop() {
    stopping = true
    signalStop()
  }
  function fail(error) {
    errorMessage ||= error?.message || String(error || 'Recording failed')
    stop()
  }
  function own(stream) {
    for (const track of stream.getTracks()) tracks.add(track)
    return stream
  }
  function acquire(request) {
    return Promise.race([stopped, request.then(stream => {
      if (!stopping) return own(stream)
      for (const track of stream.getTracks()) track.stop()
    })])
  }
  const queue = chunkQueue(bytes => bridge.chunk(bytes), fail)
  try {
    bridge.onStop(stop)
    const overlay = indicators(options)
    bridge.onIndicator(event => overlay.add(event))
    const { fps, height: limit, seconds, systemAudio, mic } = options
    const display = await acquire(devices.getDisplayMedia({ video: true, audio: systemAudio }))
    if (stopping) return
    const [screen] = display.getVideoTracks()
    if (screen?.readyState !== 'live') throw new Error('Screen video unavailable')
    screen.addEventListener('ended', stop)
    const audio = []
    if (systemAudio) audio.push(requireAudio(display, 'System', fail))
    if (mic) {
      const microphone = await acquire(devices.getUserMedia({ audio: true, video: false }))
      if (stopping) return
      audio.push(requireAudio(microphone, 'Microphone', fail))
    }

    video = document.createElement('video')
    video.muted = true
    video.srcObject = new MediaStream([screen])
    video.onerror = () => fail(video.error)
    await Promise.race([video.play(), stopped])
    if (stopping) return
    const { width, height } = frameSize(video.videoWidth, video.videoHeight, limit)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d', { alpha: false })
    const output = own(canvas.captureStream(fps))
    if (audio.length === 2) {
      audioContext = new AudioContext()
      const mixed = audioContext.createMediaStreamDestination()
      own(mixed.stream)
      for (const track of audio) {
        audioContext.createMediaStreamSource(new MediaStream([track])).connect(mixed)
      }
      await Promise.race([audioContext.resume(), stopped])
      if (stopping) return
      output.addTrack(requireAudio(mixed.stream, 'Mixed'))
    } else if (audio.length) {
      output.addTrack(audio[0])
    }

    function draw() {
      try {
        ctx.drawImage(video, 0, 0, width, height)
        overlay.draw(ctx, width, height)
      } catch (error) {
        fail(error)
      }
    }
    const mimeType = audio.length ? 'video/webm;codecs=vp8,opus' : 'video/webm;codecs=vp8'
    recorder = new MediaRecorder(output, { mimeType })
    recorder.ondataavailable = event => queue.push(event.data)
    recorder.onerror = event => fail(event.error)
    recorder.addEventListener('start', () => bridge.started(), { once: true })
    recorder.start(500)
    recorderDone = new Promise(resolve => {
      recorder.onstop = () => {
        stop()
        resolve()
      }
    })
    timeout = setTimeout(stop, seconds * 1000)
    interval = setInterval(draw, 1000 / fps)
    draw()
    await stopped
  } catch (error) {
    fail(error)
  } finally {
    clearTimeout(timeout)
    clearInterval(interval)
    try {
      if (recorderDone && recorder.state !== 'inactive') recorder.stop()
      await recorderDone
    } catch (error) {
      fail(error)
    }
    for (const track of tracks) track.stop()
    if (video) video.srcObject = null
    if (audioContext) await audioContext.close().catch(fail)
    await queue.drain()
    bridge.finished(errorMessage)
  }
}

if (typeof window !== 'undefined' && window.recorder) {
  window.recorder.onBegin(options => record(options, window.recorder))
}
