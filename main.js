(function () {
  const video = document.getElementById("video");
  const trackCanvas = document.getElementById("trackCanvas");
  const fxCanvas = document.getElementById("fxCanvas");
  const trackCtx = trackCanvas.getContext("2d");

  const startBtn = document.getElementById("startBtn");
  const clearBtn = document.getElementById("clearBtn");
  const permissionOverlay = document.getElementById("permissionOverlay");
  const permissionBtn = document.getElementById("permissionBtn");
  const modeText = document.getElementById("modeText");
  const modeIndicator = document.getElementById("modeIndicator");
  const statusLabel = document.getElementById("statusLabel");
  const statusDetail = document.getElementById("statusDetail");
  const detectBanner = document.getElementById("detectBanner");
  const detectName = document.getElementById("detectName");
  const targetHint = document.getElementById("targetHint");

  const theater = new ShapeTheater(fxCanvas);

  let stroke = [];
  let isPinching = false;
  let pinchStableFrames = 0;
  let released = false;
  let lastPoint = null;
  let bannerTimeout = null;

  function resizeTrack() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    trackCanvas.width = window.innerWidth * dpr;
    trackCanvas.height = window.innerHeight * dpr;
    trackCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resizeTrack);
  resizeTrack();

  function setStatus(label, detail) {
    statusLabel.textContent = label;
    statusDetail.textContent = detail;
  }
  function setMode(text, active) {
    modeText.textContent = text;
    modeIndicator.classList.toggle("active", !!active);
  }

  /* -------- MediaPipe Hands -------- */
  const hands = new Hands({
    locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
  });
  hands.setOptions({
    maxNumHands: 1,
    modelComplexity: 1,
    minDetectionConfidence: 0.65,
    minTrackingConfidence: 0.6,
  });
  hands.onResults(onResults);

  let camera = null;

  async function start() {
    permissionOverlay.classList.add("hidden");
    startBtn.disabled = true;
    startBtn.textContent = "STARTING…";
    setStatus("INITIALIZING", "Requesting camera access…");
    try {
      camera = new Camera(video, {
        onFrame: async () => {
          await hands.send({ image: video });
        },
        width: 1280,
        height: 720,
      });
      await camera.start();
      startBtn.textContent = "CAMERA ON";
      clearBtn.disabled = false;
      targetHint.disabled = false;
      setMode("READY", false);
      setStatus("TRACKING READY", "Show your hand — pinch thumb + index to draw a shape in the air.");
    } catch (err) {
      console.error(err);
      setStatus("CAMERA BLOCKED", "Camera permission was denied or unavailable. Check browser settings and reload.");
      startBtn.disabled = false;
      startBtn.textContent = "ENABLE CAMERA";
      permissionOverlay.classList.remove("hidden");
    }
  }

  startBtn.addEventListener("click", start);
  permissionBtn.addEventListener("click", start);
  clearBtn.addEventListener("click", () => {
    stroke = [];
    theater.clear();
    trackCtx.clearRect(0, 0, trackCanvas.width, trackCanvas.height);
    hideBanner();
    setStatus("CLEARED", "Draw a new shape in the air.");
  });

  function showBanner(name, score) {
    const meta = AirDrawRecognizer.DISPLAY_META[name] || { icon: "?", label: name.toUpperCase() };
    detectName.textContent = `${meta.icon}  ${meta.label}`;
    detectBanner.classList.add("show");
    clearTimeout(bannerTimeout);
    bannerTimeout = setTimeout(() => detectBanner.classList.remove("show"), 2400);
    setStatus("AI DETECTED: " + meta.label, `Match confidence ${(score * 100).toFixed(0)}% — animating…`);
  }
  function hideBanner() {
    detectBanner.classList.remove("show");
    setStatus("TRACKING READY", "Show your hand — pinch thumb + index to draw a shape in the air.");
  }

  /* -------- gesture + drawing -------- */
  function onResults(results) {
    trackCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
      if (isPinching) endStroke();
      isPinching = false;
      pinchStableFrames = 0;
      return;
    }

    const lm = results.multiHandLandmarks[0];
    // Mirror x to match the mirrored video for an intuitive "air mirror".
    const toScreen = (p) => ({ x: (1 - p.x) * window.innerWidth, y: p.y * window.innerHeight });

    const thumbTip = toScreen(lm[4]);
    const indexTip = toScreen(lm[8]);
    const wrist = toScreen(lm[0]);
    const middleMcp = toScreen(lm[9]);

    // normalize pinch distance by hand size so it works at any depth
    const handScale = distance(wrist, middleMcp) || 1;
    const pinchDist = distance(thumbTip, indexTip) / handScale;
    const pinchNow = pinchDist < 0.55;

    drawSkeleton(lm, toScreen, pinchNow);

    if (pinchNow) {
      pinchStableFrames++;
      if (pinchStableFrames >= 2) {
        if (!isPinching) {
          isPinching = true;
          stroke = [];
          lastPoint = null;
          hideBanner();
          setMode("DRAWING", true);
          setStatus("CAPTURING STROKE", "Trace the shape, then release the pinch.");
        }
        const pt = { x: indexTip.x, y: indexTip.y };
        if (!lastPoint || distance(lastPoint, pt) > 2) {
          stroke.push(pt);
          lastPoint = pt;
        }
      }
    } else {
      pinchStableFrames = 0;
      if (isPinching) endStroke();
    }

    drawStrokeTrail();
  }

  function endStroke() {
    isPinching = false;
    setMode("READY", false);
    const captured = stroke.slice();
    stroke = [];
    lastPoint = null;

    if (captured.length < 8) {
      setStatus("STROKE TOO SHORT", "Trace a fuller shape before releasing.");
      return;
    }

    const result = AirDrawRecognizer.recognizeStroke(captured);
    const wanted = targetHint.value;

    if (!result) {
      setStatus("NOT RECOGNIZED", "Try tracing airplane, heart, sun, star or circle more clearly.");
      return;
    }
    if (wanted && wanted !== result.name) {
      setStatus("NOT A MATCH", `Looked more like ${result.name.toUpperCase()} than ${wanted.toUpperCase()}. Try again.`);
      return;
    }

    const origin = centroidOf(captured);
    showBanner(result.name, result.score);
    theater.play(result.name, origin);

    // let the drawn trail fade out
    setTimeout(() => trackCtx.clearRect(0, 0, trackCanvas.width, trackCanvas.height), 250);
  }

  function centroidOf(pts) {
    let x = 0, y = 0;
    for (const p of pts) { x += p.x; y += p.y; }
    return { x: x / pts.length, y: y / pts.length };
  }
  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function drawSkeleton(lm, toScreen, pinching) {
    const HAND_CONNECTIONS = [
      [0,1],[1,2],[2,3],[3,4],
      [0,5],[5,6],[6,7],[7,8],
      [5,9],[9,10],[10,11],[11,12],
      [9,13],[13,14],[14,15],[15,16],
      [13,17],[17,18],[18,19],[19,20],
      [0,17],
    ];
    trackCtx.strokeStyle = pinching ? "rgba(255,107,91,0.85)" : "rgba(63,224,208,0.55)";
    trackCtx.lineWidth = 2;
    HAND_CONNECTIONS.forEach(([a, b]) => {
      const pa = toScreen(lm[a]), pb = toScreen(lm[b]);
      trackCtx.beginPath();
      trackCtx.moveTo(pa.x, pa.y);
      trackCtx.lineTo(pb.x, pb.y);
      trackCtx.stroke();
    });
    const tip = toScreen(lm[8]);
    trackCtx.beginPath();
    trackCtx.arc(tip.x, tip.y, pinching ? 8 : 5, 0, Math.PI * 2);
    trackCtx.fillStyle = pinching ? "#ff6b5b" : "#3fe0d0";
    trackCtx.shadowColor = pinching ? "#ff6b5b" : "#3fe0d0";
    trackCtx.shadowBlur = 14;
    trackCtx.fill();
    trackCtx.shadowBlur = 0;
  }

  function drawStrokeTrail() {
    if (stroke.length < 2) return;
    trackCtx.beginPath();
    trackCtx.moveTo(stroke[0].x, stroke[0].y);
    for (let i = 1; i < stroke.length; i++) trackCtx.lineTo(stroke[i].x, stroke[i].y);
    trackCtx.strokeStyle = "rgba(139,127,255,0.85)";
    trackCtx.lineWidth = 4;
    trackCtx.lineCap = "round";
    trackCtx.lineJoin = "round";
    trackCtx.shadowColor = "rgba(139,127,255,0.7)";
    trackCtx.shadowBlur = 10;
    trackCtx.stroke();
    trackCtx.shadowBlur = 0;
  }
})();
