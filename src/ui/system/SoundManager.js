import { getVisualIntensity } from "./VisualIntensity"

const UI_SOUND_COOLDOWN_MS = 60
const SOUND_PLAY_COOLDOWN_MS = 300
const EVENT_SOUND_COOLDOWN_MS = 1800
const CRITICAL_SOUND_COOLDOWN_MS = 2600
const CAMERA_LOCK_COOLDOWN_MS = 900
const ENTRY_SOUND_COOLDOWN_MS = 1400
const AMBIENT_TICK_MIN_DELAY_MS = 10000
const AMBIENT_TICK_MAX_DELAY_MS = 30000
const AMBIENT_TICK_MIN_REDUCTION_MS = 3000
const AMBIENT_TICK_MAX_REDUCTION_MS = 6000
const AMBIENT_MIX_REFRESH_MS = 1200
const HIGH_STRESS_INTENSITY_THRESHOLD = 0.8
const BOOT_AMBIENT_TARGET_VOLUME = 0.05
const BOOT_AMBIENT_FADE_DURATION_MS = 1000
const BOOT_FINAL_TICK_DELAY_MS = 980
const BOOT_TONE_VOLUME = 0.034
const BOOT_TONE_PLAYBACK_RATE = 0.82
const BOOT_TICK_VOLUME = 0.026
const BOOT_TICK_PLAYBACK_RATE = 1.04

const SOUND_LIBRARY = {
  unlock: {
    path: "/sounds/unlock.wav",
    volume: 0
  },
  uiClick: {
    path: "/sounds/ui-click.wav",
    volume: 0.08
  },
  modeToggle: {
    path: "/sounds/mode-toggle.wav",
    volume: 0.09
  },
  threatLow: {
    path: "/sounds/threat-low.wav",
    volume: 0.08
  },
  threatMedium: {
    path: "/sounds/threat-alert.wav",
    volume: 0.11
  },
  threatHigh: {
    path: "/sounds/critical-alert.wav",
    volume: 0.16
  },
  cameraLock: {
    path: "/sounds/camera-lock.wav",
    volume: 0.07
  },
  ambientTickSoft: {
    path: "/sounds/camera-lock.wav",
    volume: 0.045
  },
  ambientTickFine: {
    path: "/sounds/ui-click.wav",
    volume: 0.03
  },
  ambient: {
    path: "/sounds/ambient-bed.wav",
    volume: 0.035,
    loop: true
  }
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

function getErrorMessage(error) {
  if (error instanceof Error && error.message) {
    return error.message
  }

  return String(error ?? "Unknown audio error")
}

function getThreatPriorityScore(threat) {
  const priorityScore = Number(threat?.priorityScore ?? threat?.severity ?? 0)
  return Number.isFinite(priorityScore) ? clamp(priorityScore, 0, 100) : 0
}

function getRiskLevel(threat) {
  return String(threat?.intel?.riskLevel ?? "")
    .trim()
    .toUpperCase()
}

class SoundManager {
  constructor() {
    this.sounds = new Map()
    this.initialized = false
    this.unlocked = false
    this.unlockListenerAttached = false
    this.lastUiSoundAt = 0
    this.lastSoundAt = 0
    this.lastEventSoundAt = 0
    this.lastCriticalSoundAt = 0
    this.lastCameraLockAt = 0
    this.lastEntrySoundAt = 0
    this.lastPlayedAtByName = new Map()
    this.ambientTickTimeoutId = null
    this.ambientMixIntervalId = null
    this.ambientFadeFrameId = null
    this.bootTickTimeoutId = null
    this.bootSequenceRequested = false
    this.bootSequencePlayed = false
    this.bootAmbientFadeActive = false
    this.handleGlobalUnlock = this.handleGlobalUnlock.bind(this)
  }

  initialize() {
    if (typeof window === "undefined" || typeof Audio === "undefined") {
      return
    }

    if (!this.initialized) {
      Object.entries(SOUND_LIBRARY).forEach(([name, config]) => {
        this.sounds.set(name, this.createAudioElement(name, config))
      })
      this.initialized = true
    }

    this.attachUnlockListener()
  }

  destroy() {
    this.stopAmbient()
    this.detachUnlockListener()
    this.sounds.forEach((audio) => {
      audio.pause()
      audio.currentTime = 0
      audio.src = ""
    })
    this.sounds.clear()
    this.lastPlayedAtByName.clear()
    this.initialized = false
    this.unlocked = false
    this.lastSoundAt = 0
    this.lastUiSoundAt = 0
    this.lastEventSoundAt = 0
    this.lastCriticalSoundAt = 0
    this.lastCameraLockAt = 0
    this.lastEntrySoundAt = 0
    this.bootSequenceRequested = false
    this.bootSequencePlayed = false
    this.bootAmbientFadeActive = false
  }

  getRandomAmbientTickDelay() {
    const intensity = getVisualIntensity()
    const minDelay = Math.max(
      4000,
      AMBIENT_TICK_MIN_DELAY_MS - intensity * AMBIENT_TICK_MIN_REDUCTION_MS
    )
    const maxDelay = Math.max(
      minDelay + 1000,
      AMBIENT_TICK_MAX_DELAY_MS - intensity * AMBIENT_TICK_MAX_REDUCTION_MS
    )

    return Math.floor(
      minDelay + Math.random() * (maxDelay - minDelay)
    )
  }

  getAmbientTickSoundName() {
    return Math.random() >= 0.45 ? "ambientTickSoft" : "ambientTickFine"
  }

  clearAmbientTickTimer() {
    if (this.ambientTickTimeoutId !== null && typeof window !== "undefined") {
      window.clearTimeout(this.ambientTickTimeoutId)
    }

    this.ambientTickTimeoutId = null
  }

  clearAmbientFadeFrame() {
    if (this.ambientFadeFrameId !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(this.ambientFadeFrameId)
    }

    this.ambientFadeFrameId = null
  }

  clearAmbientMixInterval() {
    if (this.ambientMixIntervalId !== null && typeof window !== "undefined") {
      window.clearInterval(this.ambientMixIntervalId)
    }

    this.ambientMixIntervalId = null
  }

  clearBootTickTimeout() {
    if (this.bootTickTimeoutId !== null && typeof window !== "undefined") {
      window.clearTimeout(this.bootTickTimeoutId)
    }

    this.bootTickTimeoutId = null
  }

  clearBootSequenceTimers() {
    this.clearAmbientFadeFrame()
    this.clearBootTickTimeout()
  }

  isAmbientPlaying() {
    const ambientAudio = this.sounds.get("ambient")
    return Boolean(ambientAudio && !ambientAudio.paused)
  }

  getAmbientVolume() {
    return clamp(0.03 + getVisualIntensity() * 0.07, 0.03, 0.1)
  }

  refreshAmbientMix() {
    const ambientAudio = this.sounds.get("ambient")
    if (!ambientAudio) {
      return false
    }

    ambientAudio.volume = this.getAmbientVolume()
    return true
  }

  startAmbientMixInterval(refreshImmediately = true) {
    if (this.ambientMixIntervalId !== null || typeof window === "undefined") {
      return false
    }

    if (refreshImmediately) {
      this.refreshAmbientMix()
    }
    this.ambientMixIntervalId = window.setInterval(() => {
      if (!this.unlocked || !this.isAmbientPlaying() || this.bootAmbientFadeActive) {
        return
      }

      this.refreshAmbientMix()
    }, AMBIENT_MIX_REFRESH_MS)

    return true
  }

  createAudioElement(name, config) {
    const audio = new Audio(config.path)
    audio.preload = "auto"
    audio.volume = config.volume
    audio.loop = Boolean(config.loop)

    audio.addEventListener("error", () => {
      console.warn(
        `[SoundManager] Failed to load "${name}" from ${config.path}. Verify the file exists in /public/sounds/.`
      )
    })

    try {
      audio.load()
    } catch (error) {
      console.warn(
        `[SoundManager] Failed to preload "${name}": ${getErrorMessage(error)}`
      )
    }

    return audio
  }

  attachUnlockListener() {
    if (this.unlockListenerAttached || typeof window === "undefined") {
      return
    }

    window.addEventListener("click", this.handleGlobalUnlock, {
      capture: true,
      passive: true
    })
    this.unlockListenerAttached = true
  }

  detachUnlockListener() {
    if (!this.unlockListenerAttached || typeof window === "undefined") {
      return
    }

    window.removeEventListener("click", this.handleGlobalUnlock, true)
    this.unlockListenerAttached = false
  }

  async handleGlobalUnlock() {
    const didUnlock = await this.unlock()

    if (didUnlock) {
      this.detachUnlockListener()
    }
  }

  async unlock() {
    this.initialize()

    if (this.unlocked) {
      if (this.bootSequenceRequested && !this.bootSequencePlayed) {
        this.startBootSequence()
      } else {
        this.startAmbient()
      }
      return true
    }

    const unlockAudio = this.sounds.get("unlock")
    if (!unlockAudio) {
      return false
    }

    try {
      unlockAudio.muted = true
      unlockAudio.currentTime = 0
      const playPromise = unlockAudio.play()

      if (playPromise && typeof playPromise.then === "function") {
        await playPromise
      }

      unlockAudio.pause()
      unlockAudio.currentTime = 0
      unlockAudio.muted = false
      this.unlocked = true
      this.detachUnlockListener()
      if (this.bootSequenceRequested && !this.bootSequencePlayed) {
        this.startBootSequence()
      } else {
        this.startAmbient()
      }
      return true
    } catch (error) {
      unlockAudio.muted = false
      console.warn(
        `[SoundManager] Audio unlock failed: ${getErrorMessage(error)}`
      )
      return false
    }
  }

  getPriorityVolumeMultiplier(priorityScore, min = 0.72, max = 1.15) {
    const normalizedPriority = clamp(Number(priorityScore) || 0, 0, 100) / 100
    return min + (max - min) * normalizedPriority
  }

  resolveThreatTier(threat) {
    const riskLevel = getRiskLevel(threat)
    const priorityScore = getThreatPriorityScore(threat)

    if (
      riskLevel === "CRITICAL" ||
      riskLevel === "HIGH" ||
      priorityScore >= 75
    ) {
      return "high"
    }

    if (riskLevel === "MEDIUM" || priorityScore >= 45) {
      return "medium"
    }

    return "low"
  }

  shouldRateLimitPlayback(name, config, options = {}, now = Date.now()) {
    if (
      config?.loop ||
      name === "unlock" ||
      options.bypassCooldown === true
    ) {
      return false
    }

    const lastPlayedAt = this.lastPlayedAtByName.get(name) ?? 0

    return (
      now - this.lastSoundAt < SOUND_PLAY_COOLDOWN_MS ||
      now - lastPlayedAt < SOUND_PLAY_COOLDOWN_MS
    )
  }

  play(name, options = {}) {
    this.initialize()

    const audio = this.sounds.get(name)
    const config = SOUND_LIBRARY[name]

    if (!audio || !config) {
      console.warn(`[SoundManager] Sound "${name}" is not configured.`)
      return false
    }

    if (!this.unlocked && options.allowWhileLocked !== true && name !== "unlock") {
      return false
    }

    const now = Date.now()

    if (this.shouldRateLimitPlayback(name, config, options, now)) {
      return false
    }

    if (!config.loop && options.allowOverlap !== true && !audio.paused) {
      return false
    }

    try {
      if (options.restart !== false) {
        audio.pause()
        audio.currentTime = 0
      }

      audio.muted = false
      audio.playbackRate = clamp(options.playbackRate ?? 1, 0.75, 1.25)
      audio.volume = clamp(
        options.volume ?? config.volume * (options.volumeMultiplier ?? 1),
        0,
        1
      )

      if (!config.loop && options.bypassCooldown !== true) {
        this.lastSoundAt = now
        this.lastPlayedAtByName.set(name, now)
      }

      const playPromise = audio.play()
      if (playPromise && typeof playPromise.then === "function") {
        playPromise
          .then(() => {
            this.unlocked = true
            this.detachUnlockListener()

            if (
              name !== "ambient" &&
              options.suppressAmbientStart !== true &&
              !this.isAmbientPlaying()
            ) {
              this.startAmbient()
            }
          })
          .catch((error) => {
            console.warn(
              `[SoundManager] Failed to play "${name}": ${getErrorMessage(error)}`
            )
          })
      } else {
        this.unlocked = true
        this.detachUnlockListener()

        if (
          name !== "ambient" &&
          options.suppressAmbientStart !== true &&
          !this.isAmbientPlaying()
        ) {
          this.startAmbient()
        }
      }

      return true
    } catch (error) {
      console.warn(
        `[SoundManager] Failed to play "${name}": ${getErrorMessage(error)}`
      )
      return false
    }
  }

  startAmbient() {
    if (!this.unlocked) {
      return false
    }

    const ambientAudio = this.sounds.get("ambient")
    if (!ambientAudio) {
      return false
    }

    if (!ambientAudio.paused) {
      this.refreshAmbientMix()
      this.startAmbientMixInterval()
      this.scheduleAmbientTick()
      return true
    }

    const didStart = this.play("ambient", {
      restart: false,
      volume: this.getAmbientVolume()
    })

    if (didStart) {
      this.refreshAmbientMix()
      this.startAmbientMixInterval()
      this.scheduleAmbientTick()
    }

    return didStart
  }

  stopAmbient() {
    this.clearAmbientTickTimer()
    this.clearAmbientMixInterval()
    this.clearBootSequenceTimers()
    this.bootAmbientFadeActive = false

    const ambientAudio = this.sounds.get("ambient")
    if (!ambientAudio) {
      return false
    }

    ambientAudio.pause()
    ambientAudio.currentTime = 0

    const ambientTickSoft = this.sounds.get("ambientTickSoft")
    if (ambientTickSoft) {
      ambientTickSoft.pause()
      ambientTickSoft.currentTime = 0
    }

    const ambientTickFine = this.sounds.get("ambientTickFine")
    if (ambientTickFine) {
      ambientTickFine.pause()
      ambientTickFine.currentTime = 0
    }

    return true
  }

  startAmbientFade(targetVolume, durationMs = BOOT_AMBIENT_FADE_DURATION_MS) {
    const ambientAudio = this.sounds.get("ambient")
    if (!ambientAudio) {
      return false
    }

    this.clearAmbientFadeFrame()
    this.bootAmbientFadeActive = true

    const startingVolume = clamp(ambientAudio.volume, 0, 1)
    const clampedTargetVolume = clamp(targetVolume, 0, 1)

    if (
      typeof window === "undefined" ||
      typeof window.requestAnimationFrame !== "function"
    ) {
      ambientAudio.volume = clampedTargetVolume
      this.bootAmbientFadeActive = false
      this.startAmbientMixInterval(false)
      this.scheduleAmbientTick()
      return true
    }

    const startedAt = performance.now()
    const step = (timestamp) => {
      const progress = clamp((timestamp - startedAt) / durationMs, 0, 1)
      ambientAudio.volume =
        startingVolume + (clampedTargetVolume - startingVolume) * progress

      if (progress < 1) {
        this.ambientFadeFrameId = window.requestAnimationFrame(step)
        return
      }

      this.ambientFadeFrameId = null
      this.bootAmbientFadeActive = false
      this.startAmbientMixInterval(false)
      this.scheduleAmbientTick()
    }

    this.ambientFadeFrameId = window.requestAnimationFrame(step)
    return true
  }

  requestBootSequence() {
    this.initialize()

    if (this.bootSequencePlayed || this.bootSequenceRequested) {
      return false
    }

    this.bootSequenceRequested = true

    if (this.unlocked) {
      this.startBootSequence()
    }

    return true
  }

  startBootSequence() {
    if (!this.unlocked || this.bootSequencePlayed) {
      return false
    }

    const ambientAudio = this.sounds.get("ambient")
    if (!ambientAudio) {
      return false
    }

    this.bootSequenceRequested = false
    this.bootSequencePlayed = true
    this.clearBootSequenceTimers()
    this.clearAmbientMixInterval()
    this.clearAmbientTickTimer()

    if (ambientAudio.paused) {
      this.play("ambient", {
        restart: false,
        volume: 0
      })
    } else {
      ambientAudio.volume = 0
    }

    this.play("threatLow", {
      volume: BOOT_TONE_VOLUME,
      playbackRate: BOOT_TONE_PLAYBACK_RATE,
      suppressAmbientStart: true
    })

    if (typeof window !== "undefined") {
      this.bootTickTimeoutId = window.setTimeout(() => {
        this.bootTickTimeoutId = null
        this.play("cameraLock", {
          volume: BOOT_TICK_VOLUME,
          playbackRate: BOOT_TICK_PLAYBACK_RATE,
          suppressAmbientStart: true
        })
      }, BOOT_FINAL_TICK_DELAY_MS)
    }

    this.startAmbientFade(BOOT_AMBIENT_TARGET_VOLUME, BOOT_AMBIENT_FADE_DURATION_MS)
    return true
  }

  scheduleAmbientTick() {
    if (
      !this.unlocked ||
      typeof window === "undefined" ||
      this.ambientTickTimeoutId !== null
    ) {
      return false
    }

    this.ambientTickTimeoutId = window.setTimeout(() => {
      this.ambientTickTimeoutId = null

      if (!this.unlocked || !this.isAmbientPlaying()) {
        return
      }

      this.play(this.getAmbientTickSoundName(), {
        volumeMultiplier: 0.85 + Math.random() * 0.45
      })

      this.scheduleAmbientTick()
    }, this.getRandomAmbientTickDelay())

    return true
  }

  playUIClick() {
    const now = Date.now()
    if (now - this.lastUiSoundAt < UI_SOUND_COOLDOWN_MS) {
      return false
    }

    this.lastUiSoundAt = now
    return this.play("uiClick", {
      allowWhileLocked: true
    })
  }

  playModeToggle() {
    const now = Date.now()
    if (now - this.lastUiSoundAt < UI_SOUND_COOLDOWN_MS) {
      return false
    }

    this.lastUiSoundAt = now
    return this.play("modeToggle", {
      allowWhileLocked: true
    })
  }

  playThreatAlert(threat) {
    const now = Date.now()
    if (now - this.lastEventSoundAt < EVENT_SOUND_COOLDOWN_MS) {
      return false
    }

    this.lastEventSoundAt = now

    const tier = this.resolveThreatTier(threat)
    const priorityScore = getThreatPriorityScore(threat)
    const name =
      tier === "high"
        ? "threatHigh"
        : tier === "medium"
          ? "threatMedium"
          : "threatLow"

    return this.play(name, {
      volumeMultiplier: this.getPriorityVolumeMultiplier(priorityScore, 0.8, 1.12)
    })
  }

  playThreatDetected(threat = null) {
    return this.playThreatAlert(threat)
  }

  playThreatEntry(threat = null) {
    const now = Date.now()
    if (now - this.lastEntrySoundAt < ENTRY_SOUND_COOLDOWN_MS) {
      return false
    }

    this.lastEntrySoundAt = now

    const tier = this.resolveThreatTier(threat)
    const priorityScore = getThreatPriorityScore(threat)
    const name = tier === "high" ? "threatMedium" : "threatLow"

    return this.play(name, {
      volumeMultiplier: this.getPriorityVolumeMultiplier(priorityScore, 0.7, 0.9)
    })
  }

  playCriticalAlert(threat = null) {
    const now = Date.now()
    if (now - this.lastCriticalSoundAt < CRITICAL_SOUND_COOLDOWN_MS) {
      return false
    }

    const intensity = getVisualIntensity()
    this.lastCriticalSoundAt = now
    this.lastEventSoundAt = now

    return this.play("threatHigh", {
      volumeMultiplier: this.getPriorityVolumeMultiplier(
        getThreatPriorityScore(threat) || 100,
        0.95,
        1.18
      ),
      playbackRate: intensity > HIGH_STRESS_INTENSITY_THRESHOLD ? 0.9 : 1
    })
  }

  playCameraLock(threat = null) {
    const now = Date.now()
    if (now - this.lastCameraLockAt < CAMERA_LOCK_COOLDOWN_MS) {
      return false
    }

    this.lastCameraLockAt = now
    return this.play("cameraLock", {
      volumeMultiplier: this.getPriorityVolumeMultiplier(
        getThreatPriorityScore(threat),
        0.8,
        1.05
      )
    })
  }
}

const soundManager = new SoundManager()

export { SoundManager }
export default soundManager
