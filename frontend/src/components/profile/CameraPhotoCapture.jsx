import { useCallback, useEffect, useRef, useState } from 'react';
import api from '../../lib/api';
import {
  assessFaceFrame,
  computeEyeOpenRatio,
  createBlinkTracker,
  createNodTracker,
  extractHeadPitch,
  getBlendshapeScore,
  loadFaceLandmarker,
} from '../../lib/faceChallenge';
import { AlertCircleIcon, Badge, Button, CheckCircleIcon, Checkbox, useToast } from '../ui';

const LOW_LIGHT_THRESHOLD = 48; // 0-255 average luminance

function mapCameraError(err) {
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera permission was denied. Allow camera access in your browser settings and try again.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera was found on this device. You can keep using your initials avatar instead.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your camera appears to be in use by another app or tab. Close it and try again.';
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return 'Your camera does not support the requested resolution. Please try again.';
  }
  return 'Unable to access the camera right now. Please check permissions and try again.';
}

function measureAverageBrightness(videoEl) {
  try {
    const sample = document.createElement('canvas');
    sample.width = 64;
    sample.height = 64;
    const ctx = sample.getContext('2d');
    if (!ctx) return 128;
    ctx.drawImage(videoEl, 0, 0, 64, 64);
    const { data } = ctx.getImageData(0, 0, 64, 64);
    let total = 0;
    const pixels = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      total += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    return total / pixels;
  } catch {
    return 128;
  }
}

const STEP_INSTRUCTIONS = {
  BLINK: 'Please blink your eyes.',
  NOD: 'Please nod your head down and return to the normal position.',
};

/**
 * Unified privacy-first camera component for both:
 *  1. Live profile photo capture (optional, EXIF stripped, private signed storage)
 *  2. Experimental blink & nod camera challenge (browser-side landmarks, NO raw video stored, NO public badge)
 */
export default function CameraPhotoCapture({
  avatarUrl,
  showAvatar = false,
  initials = 'RM',
  onPhotoChange,
  onShowAvatarChange,
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const previewUrlRef = useRef(null);
  const rafRef = useRef(null);
  const lastVideoTimeRef = useRef(-1);
  const challengeSessionRef = useRef(null);

  const [mode, setMode] = useState('idle'); // 'idle' | 'requesting' | 'live' | 'preview' | 'challenge_consent' | 'challenge' | 'challenge_done'
  const [error, setError] = useState('');
  const [lowLightWarning, setLowLightWarning] = useState(false);
  const [capturedBlob, setCapturedBlob] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showPermissionInfo, setShowPermissionInfo] = useState(false);

  // Experimental blink & nod challenge state (shares the exact same camera stream!)
  const [livenessConsent, setLivenessConsent] = useState(false);
  const [challengeData, setChallengeData] = useState(null);
  const [currentStepIdx, setCurrentStepIdx] = useState(0);
  const [completedSteps, setCompletedSteps] = useState([]);
  const [challengeHint, setChallengeHint] = useState('Loading camera check…');
  const [glassesHint, setGlassesHint] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [challengeResult, setChallengeResult] = useState(null);
  const [livenessStatus, setLivenessStatus] = useState(null);
  const toast = useToast();

  const stopLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const stopCameraTracks = useCallback(() => {
    stopLoop();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, [stopLoop]);

  const clearCapturedPreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl('');
    setCapturedBlob(null);
    setLowLightWarning(false);
  }, []);

  useEffect(() => {
    api
      .get('/liveness/status')
      .then((res) => setLivenessStatus(res.data?.liveness || null))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const handlePageHide = () => stopCameraTracks();
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      stopCameraTracks();
      clearCapturedPreview();
    };
  }, [stopCameraTracks, clearCapturedPreview]);

  useEffect(() => {
    if ((mode === 'live' || mode === 'challenge') && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play().catch(() => {});
    }
  }, [mode]);

  async function acquireCameraStream() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('UNSUPPORTED');
    }
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'user' },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
    } catch (err) {
      if (err?.name === 'OverconstrainedError' || err?.name === 'ConstraintNotSatisfiedError') {
        return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      throw err;
    }
  }

  async function startCamera() {
    setError('');
    setLowLightWarning(false);
    clearCapturedPreview();
    setMode('requesting');
    setShowPermissionInfo(false);

    try {
      const stream = await acquireCameraStream();
      streamRef.current = stream;
      setMode('live');
    } catch (err) {
      stopCameraTracks();
      setMode('idle');
      if (err?.message === 'UNSUPPORTED') {
        setError('Camera capture is not supported in this browser. Try Chrome, Edge, Safari, or Firefox.');
      } else {
        setError(mapCameraError(err));
      }
    }
  }

  function handleCloseCamera() {
    stopCameraTracks();
    clearCapturedPreview();
    challengeSessionRef.current = null;
    setError('');
    setGlassesHint(false);
    setMode('idle');
  }

  function handleCapture() {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setError('Camera preview is still loading. Please wait a moment and try again.');
      return;
    }

    const brightness = measureAverageBrightness(video);
    setLowLightWarning(brightness < LOW_LIGHT_THRESHOLD);

    const canvas = document.createElement('canvas');
    const maxDim = 1024;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(200, Math.round(video.videoWidth * scale));
    const height = Math.max(200, Math.round(video.videoHeight * scale));
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setError('Unable to capture photo frame.');
      return;
    }

    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, width, height);

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError('Failed to encode captured photo. Please try again.');
          return;
        }
        stopCameraTracks();
        const url = URL.createObjectURL(blob);
        previewUrlRef.current = url;
        setCapturedBlob(blob);
        setPreviewUrl(url);
        setMode('preview');
      },
      'image/webp',
      0.88,
    );
  }

  async function handleConfirmPhoto() {
    if (!capturedBlob) return;
    setUploading(true);
    setError('');
    try {
      const contentType = capturedBlob.type || 'image/webp';
      const res = await api.post('/profile/photo', capturedBlob, {
        headers: { 'Content-Type': contentType },
      });
      clearCapturedPreview();
      setMode('idle');
      onPhotoChange?.(res.data);
      toast.success('Profile photo saved privately. Metadata was stripped automatically.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to upload photo. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDeletePhoto() {
    setDeleting(true);
    setError('');
    try {
      await api.delete('/profile/photo');
      onPhotoChange?.({ avatarUrl: null, hasPhoto: false, showAvatar: false });
      toast.info('Profile photo removed.');
    } catch (err) {
      setError(err.response?.data?.error?.message || 'Unable to remove photo.');
    } finally {
      setDeleting(false);
    }
  }

  async function reportChallengeError(ch, errorCode) {
    if (!ch) return;
    try {
      const res = await api.post('/liveness/challenges/submit', {
        challengeId: ch.challengeId,
        nonce: ch.nonce,
        errorCode,
      });
      setChallengeResult(res.data);
      setLivenessStatus({ status: res.data.status, experimentalOnly: true, publicBadge: false });
    } catch {
      // ignore if already expired
    }
  }

  async function startBlinkNodChallenge() {
    if (!livenessConsent) {
      setError('Please tick the consent box before starting the camera check.');
      return;
    }

    setError('');
    setChallengeResult(null);
    setCompletedSteps([]);
    setCurrentStepIdx(0);
    setGlassesHint(false);
    setChallengeHint('Starting camera and loading face check…');
    setMode('requesting');

    let ch = null;
    try {
      const res = await api.post('/liveness/challenges', { consentGiven: true });
      ch = res.data.challenge;
      setChallengeData(ch);
      setSecondsLeft(Math.max(1, Math.round((new Date(ch.expiresAt).getTime() - Date.now()) / 1000)));
    } catch (err) {
      setMode('challenge_consent');
      setError(err.response?.data?.error?.message || 'Unable to start challenge right now.');
      return;
    }

    let stream;
    try {
      stream = await acquireCameraStream();
      streamRef.current = stream;
    } catch (err) {
      stopCameraTracks();
      await reportChallengeError(ch, 'PERMISSION_DENIED');
      setMode('challenge_done');
      setError(err?.message === 'UNSUPPORTED' ? 'Camera is not supported in this browser.' : mapCameraError(err));
      return;
    }

    let landmarker;
    try {
      landmarker = await loadFaceLandmarker();
    } catch {
      stopCameraTracks();
      await reportChallengeError(ch, 'DETECTION_FAILED');
      setMode('challenge_done');
      setError('We could not load facial landmark detection. Check your connection and try again.');
      return;
    }

    const session = {
      challenge: ch,
      sequence: ch.sequence,
      stepIdx: 0,
      trackers: ch.sequence.map((s) => (s === 'BLINK' ? createBlinkTracker() : createNodTracker())),
      timings: [],
      stepStartedAtMs: performance.now(),
      expiresAtMs: new Date(ch.expiresAt).getTime(),
      submitted: false,
      lastBrightnessCheck: 0,
      brightness: 128,
    };
    challengeSessionRef.current = session;
    lastVideoTimeRef.current = -1;
    setChallengeHint(STEP_INSTRUCTIONS[ch.sequence[0]]);
    setMode('challenge');

    const tick = async () => {
      const active = challengeSessionRef.current;
      if (!active || active.submitted) return;

      const remaining = Math.max(0, Math.ceil((active.expiresAtMs - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (Date.now() >= active.expiresAtMs) {
        active.submitted = true;
        stopCameraTracks();
        await reportChallengeError(active.challenge, 'TIMEOUT');
        setMode('challenge_done');
        return;
      }

      const video = videoRef.current;
      if (video && video.readyState >= 2 && video.currentTime !== lastVideoTimeRef.current) {
        lastVideoTimeRef.current = video.currentTime;
        const nowMs = performance.now();

        if (nowMs - active.lastBrightnessCheck > 1000) {
          active.brightness = measureAverageBrightness(video);
          active.lastBrightnessCheck = nowMs;
        }

        let results;
        try {
          results = landmarker.detectForVideo(video, nowMs);
        } catch {
          active.submitted = true;
          stopCameraTracks();
          await reportChallengeError(active.challenge, 'DETECTION_FAILED');
          setMode('challenge_done');
          return;
        }

        const quality = assessFaceFrame(results, active.brightness);
        if (!quality.ok) {
          setChallengeHint(quality.message);
        } else {
          const stepName = active.sequence[active.stepIdx];
          const tracker = active.trackers[active.stepIdx];
          let state;
          if (stepName === 'BLINK') {
            const left = getBlendshapeScore(results, 'eyeBlinkLeft');
            const right = getBlendshapeScore(results, 'eyeBlinkRight');
            const blinkScore = left !== null && right !== null ? (left + right) / 2 : null;
            const earRatio = computeEyeOpenRatio(results.faceLandmarks?.[0]);
            state = tracker.update({ blinkScore, earRatio, nowMs });

            if (!state.done && nowMs - active.stepStartedAtMs > 6000) {
              setGlassesHint(true);
            }
          } else {
            const pitch = extractHeadPitch(results);
            state = tracker.update({ pitch, nowMs });
          }

          if (state.done) {
            const timing = tracker.getTiming();
            active.timings.push(timing);
            setCompletedSteps((prev) => [...prev, stepName]);
            setGlassesHint(false);

            if (active.stepIdx + 1 < active.sequence.length) {
              active.stepIdx += 1;
              active.stepStartedAtMs = nowMs;
              setCurrentStepIdx(active.stepIdx);
              setChallengeHint(STEP_INSTRUCTIONS[active.sequence[active.stepIdx]]);
            } else {
              active.submitted = true;
              stopCameraTracks();
              try {
                const submitRes = await api.post('/liveness/challenges/submit', {
                  challengeId: active.challenge.challengeId,
                  nonce: active.challenge.nonce,
                  stepTimings: active.timings,
                });
                setChallengeResult(submitRes.data);
                setLivenessStatus({
                  status: submitRes.data.status,
                  experimentalOnly: true,
                  publicBadge: false,
                });
              } catch (err) {
                setError(err.response?.data?.error?.message || 'Unable to save challenge result.');
              }
              setMode('challenge_done');
              return;
            }
          } else {
            setChallengeHint(STEP_INSTRUCTIONS[stepName]);
          }
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  }

  return (
    <div className="space-y-3 rounded-control border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-4">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt="Your profile photo"
            referrerPolicy="no-referrer"
            className="h-16 w-16 shrink-0 rounded-full border border-border object-cover shadow-sm"
          />
        ) : (
          <div
            className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-navy text-xl font-bold text-white shadow-sm"
            aria-hidden="true"
          >
            {initials}
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-navy">Optional profile photo</p>
            {livenessStatus?.status && livenessStatus.status !== 'NOT_STARTED' ? (
              <Badge variant="neutral">Check: {livenessStatus.status}</Badge>
            ) : null}
          </div>
          <p className="text-xs leading-relaxed text-ink-secondary">
            Capture a live photo with your camera. EXIF/GPS metadata is removed and photos are stored privately.
            Taking a photo or trying the blink/nod check does not verify identity or add a public badge.
          </p>
        </div>
      </div>

      {mode === 'idle' ? (
        <div className="space-y-3">
          {showPermissionInfo ? (
            <div className="rounded-control border border-accent-border bg-accent-soft/60 p-3 text-xs text-ink-secondary space-y-2">
              <p className="font-semibold text-navy">Why we ask for camera permission</p>
              <p>
                Your browser will ask to use your camera solely so you can preview and take a profile photo.
                Nothing is saved or uploaded until you click <strong>Confirm photo</strong>.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={startCamera}>
                  Allow &amp; open camera
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => setShowPermissionInfo(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setShowPermissionInfo(true)}>
                {avatarUrl ? 'Replace with camera' : 'Take photo with camera'}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => { setError(''); setMode('challenge_consent'); }}>
                Experimental blink &amp; nod check
              </Button>
              {avatarUrl ? (
                <Button
                  type="button"
                  variant="danger-outline"
                  size="sm"
                  loading={deleting}
                  onClick={handleDeletePhoto}
                >
                  Remove photo
                </Button>
              ) : null}
            </div>
          )}

          {avatarUrl && onShowAvatarChange ? (
            <Checkbox
              id="cam-show-avatar"
              label="Show my profile photo in roommate discovery"
              description="Leave unchecked to keep showing your initials only."
              checked={showAvatar}
              onChange={(e) => onShowAvatarChange(e.target.checked)}
            />
          ) : null}
        </div>
      ) : null}

      {mode === 'challenge_consent' ? (
        <div className="space-y-3 rounded-control border border-border bg-surface-subtle p-3.5 text-xs text-ink-secondary">
          <div className="space-y-1">
            <p className="font-semibold text-navy">Experimental blink &amp; nod camera check</p>
            <p>
              You will be asked to follow two random prompts (<strong>blink</strong> and <strong>nod</strong> in random order).
              Frames are analyzed <strong>locally in your browser</strong>—no video or facial templates are stored.
              This experimental check does <strong>not</strong> guarantee identity and is never displayed as a public genuine badge.
            </p>
          </div>
          <Checkbox
            id="liveness-consent"
            label="I consent to temporary local camera processing for this experimental check"
            checked={livenessConsent}
            onChange={(e) => setLivenessConsent(e.target.checked)}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="accent" onClick={startBlinkNodChallenge}>
              Start check
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => { setError(''); setMode('idle'); }}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {mode === 'requesting' ? (
        <div className="rounded-control border border-border bg-surface-subtle p-4 text-center text-xs text-ink-secondary space-y-2">
          <p>{challengeHint || 'Waiting for camera permission in your browser…'}</p>
          <Button type="button" variant="ghost" size="sm" onClick={handleCloseCamera}>
            Cancel
          </Button>
        </div>
      ) : null}

      {mode === 'live' ? (
        <div className="space-y-3">
          <div className="relative overflow-hidden rounded-card border border-border bg-navy-950 aspect-[4/3] max-w-md mx-auto">
            <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover -scale-x-100" />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button type="button" variant="accent" onClick={handleCapture}>
              Capture photo
            </Button>
            <Button type="button" variant="secondary" onClick={handleCloseCamera}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {mode === 'challenge' && challengeData ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              {challengeData.sequence.map((step, idx) => {
                const done = completedSteps.includes(step);
                const active = idx === currentStepIdx && !done;
                return (
                  <span
                    key={step}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold ${
                      done
                        ? 'bg-emerald-100 text-emerald-800'
                        : active
                        ? 'bg-accent text-white'
                        : 'bg-surface-muted text-ink-muted'
                    }`}
                  >
                    {done ? <CheckCircleIcon size={12} /> : null}
                    {idx + 1}. {step === 'BLINK' ? 'Blink' : 'Nod'}
                  </span>
                );
              })}
            </div>
            <span className="font-semibold text-ink-muted tabular-nums">{secondsLeft}s left</span>
          </div>

          <div className="relative overflow-hidden rounded-card border border-border bg-navy-950 aspect-[4/3] max-w-md mx-auto">
            <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover -scale-x-100" />
            <div className="absolute bottom-3 left-3 right-3 rounded-control bg-navy-950/80 px-3 py-2 text-center text-xs font-medium text-white backdrop-blur-sm">
              {challengeHint}
            </div>
          </div>

          {glassesHint ? (
            <p className="text-center text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-control px-3 py-1.5">
              Wearing glasses? Try reducing glare or adjusting your angle slightly, then blink clearly.
            </p>
          ) : null}

          <div className="flex justify-center">
            <Button type="button" variant="secondary" size="sm" onClick={handleCloseCamera}>
              Cancel check
            </Button>
          </div>
        </div>
      ) : null}

      {mode === 'challenge_done' ? (
        <div className="space-y-3 rounded-control border border-border bg-surface-subtle p-4 text-xs">
          {challengeResult?.status === 'PASSED' ? (
            <div className="flex items-start gap-2.5 text-emerald-900">
              <CheckCircleIcon size={16} className="mt-0.5 shrink-0 text-emerald-600" />
              <div className="space-y-1">
                <p className="font-semibold">Experimental check completed</p>
                <p>{challengeResult.message}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-1 text-ink-secondary">
              <p className="font-semibold text-navy">Status: {challengeResult?.status || 'RETRY_REQUIRED'}</p>
              <p>{challengeResult?.message || error || 'Please try the camera check again.'}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => { setError(''); setMode('challenge_consent'); }}>
              Try again
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => { setError(''); setMode('idle'); }}>
              Done
            </Button>
          </div>
        </div>
      ) : null}

      {mode === 'preview' && previewUrl ? (
        <div className="space-y-3">
          <div className="overflow-hidden rounded-card border border-border bg-surface-subtle aspect-[4/3] max-w-md mx-auto">
            <img src={previewUrl} alt="Captured photo preview" className="h-full w-full object-cover" />
          </div>
          {lowLightWarning ? (
            <div className="rounded-control border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Lighting looks a little low — try facing a window or brighter light for a clearer photo.
            </div>
          ) : null}
          <p className="text-center text-[11px] text-ink-muted">
            Preview only — your photo has not been uploaded yet.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button type="button" variant="accent" loading={uploading} onClick={handleConfirmPhoto}>
              {uploading ? 'Saving photo...' : 'Confirm photo'}
            </Button>
            <Button type="button" variant="secondary" disabled={uploading} onClick={startCamera}>
              Retake
            </Button>
            <Button type="button" variant="ghost" disabled={uploading} onClick={handleCloseCamera}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-control border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
        >
          <AlertCircleIcon size={15} className="mt-0.5 shrink-0 text-red-600" />
          <span>{error}</span>
        </div>
      ) : null}
    </div>
  );
}
