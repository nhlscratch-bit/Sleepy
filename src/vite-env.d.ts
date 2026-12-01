/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface Window {
  onYouTubeIframeAPIReady?: () => void
}

interface Navigator {
  audioSession?: { type: 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' }
}
