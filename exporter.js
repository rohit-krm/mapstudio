(function () {
  let isExporting = false;

  function getSupportedExportFormat() {
    const candidates = [
      { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
      { mime: 'video/mp4', ext: 'mp4' },
      { mime: 'video/webm;codecs=vp9', ext: 'webm' },
      { mime: 'video/webm', ext: 'webm' }
    ];

    for (const item of candidates) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(item.mime)) {
        return item;
      }
    }
    return { mime: 'video/webm', ext: 'webm' };
  }

  async function startExport(appState) {
    if (isExporting || !window.MapEngine) return;

    const map = window.MapEngine.getMapInstance();
    const overlayCanvas = window.MapEngine.getOverlayCanvas();
    if (!map || !overlayCanvas) return;

    const btnExport = document.getElementById('btn-export-video');
    const recPill = document.getElementById('recording-pill');
    const recPercent = document.getElementById('rec-percent');

    isExporting = true;
    btnExport.disabled = true;
    btnExport.textContent = 'Recording 60fps...';
    recPill.classList.remove('hidden');

    await document.fonts.ready;

    const mapCanvas = map.getCanvas();
    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = mapCanvas.width;
    compositeCanvas.height = mapCanvas.height;
    const compCtx = compositeCanvas.getContext('2d');

    // Capture at true 60 FPS
    const stream = compositeCanvas.captureStream(60);
    const format = getSupportedExportFormat();

    const recorder = new MediaRecorder(stream, {
      mimeType: format.mime,
      videoBitsPerSecond: 14_000_000 // 14 Mbps ultra-crisp 60fps
    });

    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    let compositeRaf = null;

    function drawCompositeFrame() {
      const w = compositeCanvas.width;
      const h = compositeCanvas.height;
      compCtx.clearRect(0, 0, w, h);

      // 1. Base 3D Map + Route
      compCtx.drawImage(mapCanvas, 0, 0, w, h);

      // 2. Vehicle, Flags & Hindi Labels
      compCtx.drawImage(overlayCanvas, 0, 0, w, h);

      // 3. Burn-in Telemetry HUD
      drawHudOnExport(compCtx, w, h);

      const scrubVal = Number(document.getElementById('timeline-scrubber').value) || 0;
      recPercent.textContent = `${Math.round(scrubVal / 10)}%`;

      if (isExporting) {
        compositeRaf = requestAnimationFrame(drawCompositeFrame);
      }
    }

    recorder.onstop = () => {
      cancelAnimationFrame(compositeRaf);
      const blob = new Blob(chunks, { type: format.mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const startSlug = (appState.start.displayLabel || 'start').replace(/\s+/g, '-');
      const endSlug = (appState.end.displayLabel || 'destination').replace(/\s+/g, '-');
      a.href = url;
      a.download = `${startSlug}-to-${endSlug}-60fps.${format.ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      isExporting = false;
      btnExport.disabled = false;
      btnExport.textContent = '⬇ Export 60fps MP4';
      recPill.classList.add('hidden');
    };

    recorder.start(150);
    drawCompositeFrame();

    window.MapEngine.replay(() => {
      setTimeout(() => {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, 400);
    });
  }

  function drawHudOnExport(c, canvasW, canvasH) {
    const speedTxt = document.getElementById('hud-speed').textContent;
    const covTxt = document.getElementById('hud-covered').textContent;
    const remTxt = document.getElementById('hud-remaining').textContent;

    const scale = Math.max(1, canvasW / 420);
    const boxW = 240 * scale;
    const boxH = 44 * scale;
    const margin = 14 * scale;
    const x = canvasW - boxW - margin;
    const y = margin;

    c.save();
    c.fillStyle = 'rgba(9, 13, 22, 0.72)';
    c.beginPath();
    c.roundRect(x, y, boxW, boxH, 10 * scale);
    c.fill();

    c.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    c.lineWidth = 1.2 * scale;
    c.stroke();

    const cols = [
      { label: 'SPEED', val: speedTxt },
      { label: 'COVERED', val: covTxt },
      { label: 'LEFT', val: remTxt }
    ];

    const colW = boxW / 3;
    cols.forEach((item, i) => {
      const cx = x + colW * i + colW / 2;
      c.fillStyle = '#94a3b8';
      c.font = `700 ${8.5 * scale}px Inter, sans-serif`;
      c.textAlign = 'center';
      c.fillText(item.label, cx, y + 15 * scale);

      c.fillStyle = '#22c55e';
      c.font = `800 ${11.5 * scale}px Inter, sans-serif`;
      c.fillText(item.val, cx, y + 32 * scale);
    });

    c.restore();
  }

  window.VideoExporter = {
    startExport
  };
})();
