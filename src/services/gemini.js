/* ═══════════════════════════════════════════════════════════════
   Ghost Copilot — Gemini AI Service
   Unified transcription + response via Google Gemini multimodal.
   Called from main.js via IPC; runs in the main process.
   ═══════════════════════════════════════════════════════════════ */

/**
 * NOTE: This module is imported and used directly inside main.js
 * for simplicity. The core Gemini logic (init, streaming, system
 * prompt) lives in main.js. This file serves as a reference for
 * the Gemini integration patterns and can be used if the codebase
 * grows and needs refactoring.
 *
 * Key patterns used:
 *
 * 1. MULTIMODAL AUDIO INPUT:
 *    Gemini 2.5 Flash accepts audio natively. We send WebM chunks
 *    as base64 inline data alongside a text prompt in a single
 *    generateContentStream() call. No separate transcription step.
 *
 *    contents: [{
 *      role: 'user',
 *      parts: [
 *        { inlineData: { mimeType: 'audio/webm', data: base64 } },
 *        { text: 'Analyze this audio...' }
 *      ]
 *    }]
 *
 * 2. STREAMING RESPONSES:
 *    We use generateContentStream() and iterate with for-await-of
 *    to push chunks back to the renderer in real time.
 *
 * 3. SYSTEM PROMPT:
 *    Passed via config.systemInstruction to enforce the
 *    🎯🔑🚀 output format on every response.
 *
 * 4. SUPPORTED AUDIO FORMATS:
 *    Gemini accepts: audio/webm, audio/mp3, audio/wav,
 *    audio/aac, audio/ogg, audio/flac, audio/m4a
 *    We use audio/webm (native MediaRecorder output) to avoid
 *    any format conversion overhead.
 */

module.exports = {
  /**
   * Supported audio MIME types for Gemini multimodal input.
   */
  SUPPORTED_AUDIO_TYPES: [
    'audio/webm',
    'audio/webm;codecs=opus',
    'audio/mp3',
    'audio/mpeg',
    'audio/wav',
    'audio/aac',
    'audio/ogg',
    'audio/flac',
    'audio/m4a',
  ],

  /**
   * Normalize MIME type to a Gemini-compatible format.
   * MediaRecorder may produce 'audio/webm;codecs=opus' which
   * Gemini expects as just 'audio/webm'.
   */
  normalizeMimeType(mimeType) {
    if (!mimeType) return 'audio/webm';
    // Strip codec suffix — Gemini only needs the base type
    return mimeType.split(';')[0].trim();
  },
};
