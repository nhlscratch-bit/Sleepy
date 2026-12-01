class SleepyTimer extends AudioWorkletProcessor {
  constructor() {
    super()
    this.remaining = 0
    this.fadeSent = false
    this.doneSent = false
    this.port.onmessage = (event) => {
      const data = event.data || {}
      if (data.type === 'arm') {
        this.remaining = Math.max(0, Number(data.seconds) || 0)
        this.fadeSent = false
        this.doneSent = false
      } else if (data.type === 'cancel') {
        this.remaining = 0
        this.fadeSent = false
        this.doneSent = false
      }
    }
  }

  process() {
    if (this.remaining > 0) {
      this.remaining -= 128 / sampleRate
      if (!this.fadeSent && this.remaining <= 12) {
        this.fadeSent = true
        this.port.postMessage({ type: 'fade' })
      }
      if (!this.doneSent && this.remaining <= 0) {
        this.doneSent = true
        this.remaining = 0
        this.port.postMessage({ type: 'done' })
      }
    }
    return true
  }
}

registerProcessor('sleepy-timer', SleepyTimer)
