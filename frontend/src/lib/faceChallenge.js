const BASE_URL = (import.meta.env?.BASE_URL || '/').replace(/\/+$/, '');

export const MEDIAPIPE_WASM_BASE = `${BASE_URL}/mediapipe/wasm`;
export const MEDIAPIPE_MODEL_PATH = `${BASE_URL}/mediapipe/models/face_landmarker.task`;
export const INIT_TIMEOUT_MS = 25_000;

export class FaceDetectionError extends Error {
  constructor(code, message, cause) {
    super(message);
    this.name = 'FaceDetectionError';
    this.code = code;
    this.cause = cause;
  }
}

const ERROR_MESSAGES = {
  UNSUPPORTED_BROWSER:
    'Your browser does not support WebAssembly facial detection. Please use a modern version of Chrome, Edge, Safari, or Firefox.',
  WASM_LOAD_FAILED:
    'The facial detection runtime file failed to load. Please retry or contact support if the problem persists.',
  MODEL_MISSING:
    'The facial landmark model file is missing on the server. Please retry after assets finish loading.',
  ASSET_FETCH_FAILED:
    'Unable to download facial detection files right now. Check your network connection and click Retry.',
  INIT_TIMEOUT:
    'Facial detection took too long to initialize on this device. Close other heavy tabs and click Retry.',
  DETECTOR_INIT_FAILED:
    'Facial landmark detection could not start on this device. Try closing other camera apps and clicking Retry.',
};

let landmarkerInstance = null;
let landmarkerPromise = null;
let lastDelegate = null;

function withTimeout(promise, ms, onTimeoutError) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(onTimeoutError), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function isSpaHtmlResponse(res) {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return ct.includes('text/html');
}

/**
 * Verifies that self-hosted MediaPipe WASM and model assets are reachable and
 * are NOT mistakenly returning the SPA index.html fallback.
 */
export async function verifyMediaPipeAssets() {
  if (typeof WebAssembly === 'undefined') {
    throw new FaceDetectionError('UNSUPPORTED_BROWSER', ERROR_MESSAGES.UNSUPPORTED_BROWSER);
  }

  const checks = [
    { url: `${MEDIAPIPE_WASM_BASE}/vision_wasm_internal.js`, code: 'WASM_LOAD_FAILED' },
    { url: `${MEDIAPIPE_WASM_BASE}/vision_wasm_internal.wasm`, code: 'WASM_LOAD_FAILED' },
    { url: MEDIAPIPE_MODEL_PATH, code: 'MODEL_MISSING' },
  ];

  for (const item of checks) {
    let res;
    try {
      res = await fetch(item.url, { method: 'HEAD', cache: 'no-store' });
    } catch (err) {
      throw new FaceDetectionError('ASSET_FETCH_FAILED', ERROR_MESSAGES.ASSET_FETCH_FAILED, err);
    }

    if (!res.ok || isSpaHtmlResponse(res)) {
      throw new FaceDetectionError(item.code, ERROR_MESSAGES[item.code]);
    }
  }

  return true;
}

export function isFaceLandmarkerReady() {
  return Boolean(landmarkerInstance);
}

export function getFaceLandmarkerInfo() {
  return { ready: Boolean(landmarkerInstance), delegate: lastDelegate };
}

/**
 * Resets cached initialization promise/instance so Retry genuinely reinitializes
 * after a failed or corrupted detector state.
 */
export function resetFaceLandmarker() {
  if (landmarkerInstance) {
    try {
      landmarkerInstance.close?.();
    } catch {
      // ignore close errors
    }
    landmarkerInstance = null;
  }
  landmarkerPromise = null;
  lastDelegate = null;
}

async function createLandmarkerWithDelegate(vision, fileset, delegate) {
  return vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: MEDIAPIPE_MODEL_PATH,
      delegate,
    },
    runningMode: 'VIDEO',
    numFaces: 2, // detect multiple faces explicitly so we can warn users
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
}

/**
 * Loads (or reuses) a single healthy MediaPipe Face Landmarker instance using
 * self-hosted WASM and model assets matching the installed @mediapipe/tasks-vision version.
 * Never leaves a permanently rejected promise cached.
 */
export async function loadFaceLandmarker({ forceReset = false } = {}) {
  if (forceReset) {
    resetFaceLandmarker();
  }

  if (landmarkerInstance) {
    return landmarkerInstance;
  }

  if (landmarkerPromise) {
    return landmarkerPromise;
  }

  const initTask = (async () => {
    await verifyMediaPipeAssets();

    let vision;
    try {
      vision = await import('@mediapipe/tasks-vision');
    } catch (err) {
      throw new FaceDetectionError('WASM_LOAD_FAILED', ERROR_MESSAGES.WASM_LOAD_FAILED, err);
    }

    let fileset;
    try {
      fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_BASE);
    } catch (err) {
      throw new FaceDetectionError('WASM_LOAD_FAILED', ERROR_MESSAGES.WASM_LOAD_FAILED, err);
    }

    // Try GPU delegate first, then fall back cleanly to CPU (mobile/older WebGL support).
    try {
      const detector = await createLandmarkerWithDelegate(vision, fileset, 'GPU');
      lastDelegate = 'GPU';
      return detector;
    } catch {
      try {
        const detector = await createLandmarkerWithDelegate(vision, fileset, 'CPU');
        lastDelegate = 'CPU';
        return detector;
      } catch (err) {
        const msg = String(err?.message || '').toLowerCase();
        if (msg.includes('wasm')) {
          throw new FaceDetectionError('WASM_LOAD_FAILED', ERROR_MESSAGES.WASM_LOAD_FAILED, err);
        }
        if (msg.includes('model') || msg.includes('fetch') || msg.includes('404')) {
          throw new FaceDetectionError('MODEL_MISSING', ERROR_MESSAGES.MODEL_MISSING, err);
        }
        throw new FaceDetectionError('DETECTOR_INIT_FAILED', ERROR_MESSAGES.DETECTOR_INIT_FAILED, err);
      }
    }
  })();

  landmarkerPromise = withTimeout(
    initTask,
    INIT_TIMEOUT_MS,
    new FaceDetectionError('INIT_TIMEOUT', ERROR_MESSAGES.INIT_TIMEOUT),
  )
    .then((detector) => {
      landmarkerInstance = detector;
      return detector;
    })
    .catch((err) => {
      // Critical: clear cached rejected promise so subsequent Retry attempts actually re-run!
      landmarkerPromise = null;
      landmarkerInstance = null;
      lastDelegate = null;
      if (err instanceof FaceDetectionError) throw err;
      throw new FaceDetectionError('DETECTOR_INIT_FAILED', ERROR_MESSAGES.DETECTOR_INIT_FAILED, err);
    });

  return landmarkerPromise;
}

export function nextDetectionTimestamp(lastTimestampRef) {
  const now = Math.floor(performance.now());
  const next = now > lastTimestampRef.current ? now : lastTimestampRef.current + 1;
  lastTimestampRef.current = next;
  return next;
}

export function getBlendshapeScore(result, name) {
  const categories = result?.faceBlendshapes?.[0]?.categories;
  if (!Array.isArray(categories)) return null;
  const hit = categories.find((c) => c.categoryName === name);
  return hit ? Number(hit.score) : null;
}

function dist(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/**
 * Geometric Eye Aspect Ratio fallback when blendshapes are unavailable.
 * MediaPipe FaceMesh eye indices (left: 33,133,159,145; right: 362,263,386,374).
 */
export function computeEyeOpenRatio(landmarks) {
  if (!Array.isArray(landmarks) || landmarks.length < 387) return null;
  const leftW = dist(landmarks[33], landmarks[133]);
  const leftH = dist(landmarks[159], landmarks[145]);
  const rightW = dist(landmarks[362], landmarks[263]);
  const rightH = dist(landmarks[386], landmarks[374]);
  if (leftW <= 0 || rightW <= 0) return null;
  return (leftH / leftW + rightH / rightW) / 2;
}

/**
 * Extracts downward head pitch in radians from MediaPipe's 4x4 facial
 * transformation matrix, falling back to nose-vs-eye geometric pitch ratio.
 */
export function extractHeadPitch(result) {
  const matrixData = result?.facialTransformationMatrixes?.[0]?.data;
  if (matrixData && matrixData.length >= 16) {
    const m21 = matrixData[9];
    const m22 = matrixData[10];
    if (Number.isFinite(m21) && Number.isFinite(m22)) {
      return Math.atan2(-m21, m22);
    }
  }

  const lm = result?.faceLandmarks?.[0];
  if (!Array.isArray(lm) || lm.length < 264) return null;
  const eyeMidY = (lm[33].y + lm[263].y) / 2;
  const eyeDist = dist(lm[33], lm[263]);
  const noseTipY = lm[1].y;
  if (eyeDist <= 0.001) return null;
  return (noseTipY - eyeMidY) / eyeDist;
}

/**
 * Assesses frame quality and returns simple user-friendly guidance.
 */
export function assessFaceFrame(result, brightness = 128) {
  if (brightness < 42) {
    return {
      ok: false,
      code: 'LOW_LIGHT',
      message: 'Poor lighting detected. Move to a brighter area facing a light source.',
    };
  }

  const faces = result?.faceLandmarks || [];
  if (faces.length === 0) {
    return {
      ok: false,
      code: 'NO_FACE',
      message: 'Please position your face inside the camera frame.',
    };
  }
  if (faces.length > 1) {
    return {
      ok: false,
      code: 'MULTIPLE_FACES',
      message: 'Multiple faces detected. Please make sure only you are in the camera frame.',
    };
  }

  const lm = faces[0];
  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  for (const pt of lm) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const faceWidth = maxX - minX;
  const faceHeight = maxY - minY;
  if (minX < 0.02 || maxX > 0.98 || minY < 0.02 || maxY > 0.98) {
    return {
      ok: false,
      code: 'OUT_OF_FRAME',
      message: 'Please position your whole face inside the camera frame.',
    };
  }
  if (faceWidth > 0.72 || faceHeight > 0.85) {
    return {
      ok: false,
      code: 'FACE_TOO_CLOSE',
      message: 'You are too close. Move back slightly.',
    };
  }
  if (faceWidth < 0.14 || faceHeight < 0.18) {
    return {
      ok: false,
      code: 'FACE_TOO_FAR',
      message: 'Move a little closer to the camera.',
    };
  }

  return { ok: true, code: null, message: 'Face detected' };
}

/**
 * Multi-frame eye blink state machine:
 * OPEN (>=2 frames) -> CLOSED (>=1 frame) -> OPEN (>=2 frames).
 * A single closed frame or normal gaze shift never counts as a blink.
 */
export function createBlinkTracker() {
  let phase = 'WAIT_OPEN'; // WAIT_OPEN -> WAIT_CLOSE -> WAIT_REOPEN -> DONE
  let openFrames = 0;
  let closedFrames = 0;
  let reopenFrames = 0;
  let frameCount = 0;
  let startedAtMs = null;
  let peakAtMs = null;
  let completedAtMs = null;

  return {
    update({ blinkScore, earRatio, nowMs }) {
      if (phase === 'DONE') return { done: true, phase, frameCount, startedAtMs, peakAtMs, completedAtMs };

      const isClosed =
        blinkScore !== null ? blinkScore >= 0.45 : earRatio !== null ? earRatio < 0.18 : false;
      const isOpen =
        blinkScore !== null ? blinkScore <= 0.25 : earRatio !== null ? earRatio > 0.24 : false;

      if (startedAtMs === null) startedAtMs = nowMs;
      frameCount += 1;

      if (phase === 'WAIT_OPEN') {
        if (isOpen) {
          openFrames += 1;
          if (openFrames >= 2) {
            phase = 'WAIT_CLOSE';
          }
        } else {
          openFrames = 0;
        }
      } else if (phase === 'WAIT_CLOSE') {
        if (isClosed) {
          closedFrames += 1;
          if (peakAtMs === null) peakAtMs = nowMs;
          phase = 'WAIT_REOPEN';
        }
      } else if (phase === 'WAIT_REOPEN') {
        if (isClosed) {
          closedFrames += 1;
        } else if (isOpen) {
          reopenFrames += 1;
          if (reopenFrames >= 2 && closedFrames >= 1) {
            phase = 'DONE';
            completedAtMs = nowMs;
          }
        } else {
          reopenFrames = 0;
        }
      }

      return { done: phase === 'DONE', phase, frameCount, startedAtMs, peakAtMs, completedAtMs };
    },
    getTiming() {
      return {
        step: 'BLINK',
        startedAtMs: startedAtMs ?? 0,
        peakAtMs: peakAtMs ?? startedAtMs ?? 0,
        completedAtMs: completedAtMs ?? 0,
        frameCount,
      };
    },
  };
}

/**
 * Multi-frame head nod state machine using 3D head pitch:
 * CALIBRATE neutral baseline (>=5 stable frames) -> WAIT_DOWN (delta >= 0.13 rad for >=2 frames) -> WAIT_NEUTRAL (|delta| <= 0.08 rad for >=2 frames) -> DONE.
 */
export function createNodTracker() {
  let phase = 'CALIBRATE';
  const baselineSamples = [];
  let baselinePitch = 0;
  let downFrames = 0;
  let neutralFrames = 0;
  let maxDelta = 0;
  let frameCount = 0;
  let startedAtMs = null;
  let peakAtMs = null;
  let completedAtMs = null;

  return {
    update({ pitch, nowMs }) {
      if (phase === 'DONE') return { done: true, phase, frameCount, startedAtMs, peakAtMs, completedAtMs };
      if (pitch === null || !Number.isFinite(pitch)) {
        return { done: false, phase, frameCount, startedAtMs, peakAtMs, completedAtMs };
      }

      if (startedAtMs === null) startedAtMs = nowMs;
      frameCount += 1;

      if (phase === 'CALIBRATE') {
        baselineSamples.push(pitch);
        if (baselineSamples.length >= 5) {
          baselinePitch = baselineSamples.reduce((a, b) => a + b, 0) / baselineSamples.length;
          phase = 'WAIT_DOWN';
        }
      } else if (phase === 'WAIT_DOWN') {
        const delta = pitch - baselinePitch;
        if (delta >= 0.13) {
          downFrames += 1;
          if (delta > maxDelta) {
            maxDelta = delta;
            peakAtMs = nowMs;
          }
          if (downFrames >= 2) {
            phase = 'WAIT_NEUTRAL';
          }
        } else {
          downFrames = 0;
        }
      } else if (phase === 'WAIT_NEUTRAL') {
        const delta = pitch - baselinePitch;
        if (delta > maxDelta) {
          maxDelta = delta;
          peakAtMs = nowMs;
        }
        if (Math.abs(delta) <= 0.08) {
          neutralFrames += 1;
          if (neutralFrames >= 2) {
            phase = 'DONE';
            completedAtMs = nowMs;
          }
        } else {
          neutralFrames = 0;
        }
      }

      return { done: phase === 'DONE', phase, frameCount, startedAtMs, peakAtMs, completedAtMs };
    },
    getTiming() {
      return {
        step: 'NOD',
        startedAtMs: startedAtMs ?? 0,
        peakAtMs: peakAtMs ?? startedAtMs ?? 0,
        completedAtMs: completedAtMs ?? 0,
        frameCount,
      };
    },
  };
}
