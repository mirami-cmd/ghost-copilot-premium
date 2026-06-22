/* ═══════════════════════════════════════════════════════════════
   Ghost Copilot — Audio Capture Service (Renderer-side)
   Captures system audio via desktopCapturer → MediaRecorder.
   Produces WebM/Opus chunks for direct Gemini multimodal input.
   ═══════════════════════════════════════════════════════════════ */

/**
 * AudioCaptureService
 *
 * Usage (from app.js):
 *   const audio = new AudioCaptureService();
 *   audio.onChunk = (base64, mimeType) => { ... };
 *   await audio.start();
 *   audio.stop();
 */
class AudioCaptureService {
  constructor() {
    /** @type {MediaStream|null} */
    this.stream = null;
    /** @type {MediaRecorder|null} */
    this.recorder = null;
    /** @type {boolean} */
    this.isRecording = false;
    /** @type {Function|null} Callback: (base64: string, mimeType: string) => void */
    this.onChunk = null;
    /** @type {Function|null} Callback: (error: string) => void */
    this.onError = null;
    /** @type {number} Chunk interval in milliseconds */
    this.chunkInterval = 8000; // 8-second chunks
    /** @type {string} Preferred MIME type */
    this.mimeType = this._selectMimeType();
  }

  /**
   * Select the best available MIME type.
   * Prefer webm/opus (Gemini-native, smallest size).
   */
  _selectMimeType() {
    const preferred = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/ogg;codecs=opus',
      'audio/mp4',
    ];
    for (const type of preferred) {
      if (MediaRecorder.isTypeSupported(type)) return type;
    }
    return ''; // Let browser choose default
  }

  /**
   * Start capturing system audio.
   * Uses navigator.mediaDevices.getDisplayMedia which triggers
   * the auto-grant handler in main.js (setDisplayMediaRequestHandler).
   */
  async start() {
    if (this.isRecording) return;

    try {
      // Request system audio via getDisplayMedia.
      // main.js auto-grants this via setDisplayMediaRequestHandler
      // with { video: screenSource, audio: 'loopback' }
      this.stream = await navigator.mediaDevices.getDisplayMedia({
        audio: {
          autoGainControl: false,
          echoCancellation: false,
          noiseSuppression: false,
        },
        video: {
          width:     { ideal: 1 },
          height:    { ideal: 1 },
          frameRate: { ideal: 1 },
        },
      });

      // Stop video tracks immediately — we only need audio
      const videoTracks = this.stream.getVideoTracks();
      videoTracks.forEach((track) => track.stop());

      // Create audio-only stream
      const audioTracks = this.stream.getAudioTracks();
      if (audioTracks.length === 0) {
        throw new Error('No audio tracks available. Check system audio settings.');
      }
      const audioStream = new MediaStream(audioTracks);

      // Create MediaRecorder
      const recorderOptions = {};
      if (this.mimeType) recorderOptions.mimeType = this.mimeType;
      this.recorder = new MediaRecorder(audioStream, recorderOptions);

      // Collect chunks
      this.recorder.ondataavailable = async (event) => {
        if (event.data.size > 0 && this.onChunk) {
          const base64 = await this._blobToBase64(event.data);
          // Normalize MIME type for Gemini (strip codec suffix)
          const cleanMime = this.mimeType.split(';')[0] || 'audio/webm';
          this.onChunk(base64, cleanMime);
        }
      };

      this.recorder.onerror = (event) => {
        console.error('[Audio] Recorder error:', event.error);
        if (this.onError) this.onError(event.error.message);
      };

      this.recorder.onstop = () => {
        this.isRecording = false;
      };

      // Start recording with timed chunks
      this.recorder.start(this.chunkInterval);
      this.isRecording = true;
      console.log(`[Audio] Recording started — ${this.mimeType} @ ${this.chunkInterval}ms chunks`);

    } catch (err) {
      console.error('[Audio] Start error:', err);
      this.isRecording = false;
      if (this.onError) this.onError(err.message);
      throw err;
    }
  }

  /**
   * Stop capturing audio.
   */
  stop() {
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.stop();
    }
    if (this.stream) {
      this.stream.getTracks().forEach((track) => track.stop());
      this.stream = null;
    }
    this.isRecording = false;
    console.log('[Audio] Recording stopped');
  }

  /**
   * Toggle recording on/off.
   * @returns {boolean} New recording state
   */
  async toggle() {
    if (this.isRecording) {
      this.stop();
    } else {
      await this.start();
    }
    return this.isRecording;
  }

  /**
   * Convert a Blob to a base64 string (without the data URL prefix).
   * @param {Blob} blob
   * @returns {Promise<string>}
   */
  _blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        // reader.result is "data:audio/webm;base64,AAAA..."
        // We only need the base64 part after the comma
        const base64 = reader.result.split(',')[1];
        resolve(base64);
      };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
}

// Export for use in app.js
window.AudioCaptureService = AudioCaptureService;
