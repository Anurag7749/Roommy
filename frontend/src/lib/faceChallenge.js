const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22/wasm';
const FACE_LANDMARKER_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

let landmarkerPromise = null;

/**
 * Lazily loads MediaPipe Face Landmarker in the browser only when the user
 * explicitly consents and starts the experimental blink/nod camera challenge.
 * All video frames stay strictly in browser memory and are discarded immediately.
 */
export async function loadFaceLandmarker() {
  if (landmarkerPromise) return landmarkerPromise;

  landmarkerPromise = (async () => {
    const vision = await import('@mediapipe/tasks-vision');
    const fileset = await vision.FilesetResolver.forVisionTasks(WASM_CDN);
    return vision.FaceLandmarker.createFromOptions(fileset, {
      baseOptions: {
        modelAssetPath: FACE_LANDMARKER_MODEL,
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numFaces: 2, // detect multiple faces explicitly so we can warn clearly
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
  })().catch(async (err) => {
    // Fallback to CPU delegate if GPU WebGL initialization fails on older mobile browsers
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_CDN);
      return await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: FACE_LANDMARKER_MODEL,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numFaces: 2,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: true,
      });
    } catch {
      landmarkerPromise = null;
      throw err;
    }
  });

  return landmarkerPromise;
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
 * Uses MediaPipe FaceMesh eye indices (left: 33,133,159,145; right: 362,263,386,374).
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
    // Column-major 4x4 matrix: forward vector row/col pitch estimate (x-axis rotation)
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
  // As the user nods down, noseTipY moves further below eyeMidY -> positive increase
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
      message: 'Lighting is too low. Move to a brighter spot facing a light source.',
    };
  }

  const faces = result?.faceLandmarks || [];
  if (faces.length === 0) {
    return {
      ok: false,
      code: 'NO_FACE',
      message: 'No face detected. Center your face inside the camera frame.',
    };
  }
  if (faces.length > 1) {
    return {
      ok: false,
      code: 'MULTIPLE_FACES',
      message: 'Multiple faces detected. Please make sure only you are in view.',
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
      message: 'Keep your whole face inside the camera frame.',
    };
  }
  if (faceWidth > 0.72 || faceHeight > 0.85) {
    return {
      ok: false,
      code: 'FACE_TOO_CLOSE',
      message: 'You are a little too close. Move back slightly.',
    };
  }
  if (faceWidth < 0.14 || faceHeight < 0.18) {
    return {
      ok: false,
      code: 'FACE_TOO_FAR',
      message: 'Move a little closer to the camera.',
    };
  }

  return { ok: true, code: null, message: '' };
}

/**
 * Multi-frame eye blink state machine: OPEN (>=2 frames) -> CLOSED (>=1 frame) -> OPEN (>=2 frames).
 * A single closed frame never counts as a completed blink.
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

      // Prefer blendshape score (0=open, 1=closed); fallback to EAR (higher=open, lower=closed)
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

      return {
        done: phase === 'DONE',
        phase,
        frameCount,
        startedAtMs,
        peakAtMs,
        completedAtMs,
      };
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
 * CALIBRATE neutral baseline (>=5 frames) -> WAIT_DOWN (delta >= 0.14 for >=2 frames) -> WAIT_NEUTRAL (return within 0.08 for >=2 frames) -> DONE.
 */
export function createNodTracker() {
  let phase = 'CALIBRATE'; // CALIBRATE -> WAIT_DOWN -> WAIT_NEUTRAL -> DONE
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
        if (delta >= 0.14) {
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

      return {
        done: phase === 'DONE',
        phase,
        frameCount,
        startedAtMs,
        peakAtMs,
        completedAtMs,
      };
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
