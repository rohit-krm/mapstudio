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

    const stream = compositeCanvas.captureStream(60);
    const format = getSupportedExportFormat();

    const recorder = new MediaRecorder(stream, {
      mimeType: format.mime,
      videoBitsPerSecond: 14_000_000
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

      // 3. Optional Draggable Title Overlay (burned in at user's exact dragged position)
      drawDraggableTitleOnExport(compCtx, w, h, appState);

      // 4. Burn-in Integer Speedometer + Mini Progress Bar HUD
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

  function drawDraggableTitleOnExport(c, canvasW, canvasH, appState) {
    if (!appState.titleEnabled || !appState.titleText || !appState.titleText.trim()) return;

    const text = appState.titleText.trim();
    const scale = Math.max(1, canvasW / 380);
    const cx = (appState.titlePos.xPct / 100) * canvasW;
    const cy = (appState.titlePos.yPct / 100) * canvasH;

    c.save();
    c.font = `800 ${14 * scale}px "Noto Sans Devanagari", "Inter", sans-serif`;
    const textW = c.measureText(text).width;
    const boxW = textW + 28 * scale;
    const boxH = 34 * scale;
    const x = cx - boxW / 2;
    const y = cy - boxH / 2;

    c.fillStyle = 'rgba(9, 13, 22, 0.84)';
    c.beginPath();
    c.roundRect(x, y, boxW, boxH, 10 * scale);
    c.fill();

    c.strokeStyle = 'rgba(0, 229, 255, 0.6)';
    c.lineWidth = 1.5 * scale;
    c.stroke();

    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(text, cx, cy + 1 * scale);
    c.restore();
  }

  function drawHudOnExport(c, canvasW, canvasH) {
    const speedNum = document.getElementById('hud-speed').textContent || '0';
    const covNum = document.getElementById('hud-covered').textContent || '0';
    const totNum = document.getElementById('hud-total').textContent || '0';
    const pctStr = document.getElementById('hud-progress-fill').style.width || '0%';
    const pct = Math.max(0, Math.min(1, (parseFloat(pctStr) || 0) / 100));

    const scale = Math.max(1, canvasW / 380);
    const boxW = 180 * scale;
    const boxH = 44 * scale;
    const margin = 12 * scale;
    const x = canvasW - boxW - margin;
    const y = margin;

    c.save();
    c.fillStyle = 'rgba(9, 13, 22, 0.76)';
    c.beginPath();
    c.roundRect(x, y, boxW, boxH, 12 * scale);
    c.fill();

    c.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    c.lineWidth = 1.2 * scale;
    c.stroke();

    // Speed (Left)
    c.fillStyle = '#00e5ff';
    c.font = `800 ${18 * scale}px Inter, sans-serif`;
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    const speedX = x + 12 * scale;
    const rowY = y + 23 * scale;
    c.fillText(speedNum, speedX, rowY);

    const numW = c.measureText(speedNum).width;
    c.fillStyle = '#94a3b8';
    c.font = `700 ${9.5 * scale}px Inter, sans-serif`;
    c.fillText(' KM/H', speedX + numW, rowY);

    // Covered / Total km (Right)
    c.fillStyle = '#22c55e';
    c.font = `800 ${12 * scale}px Inter, sans-serif`;
    c.textAlign = 'right';
    c.fillText(`${covNum} / ${totNum} km`, x + boxW - 12 * scale, rowY);

    // Mini Progress Track
    const trackX = x + 12 * scale;
    const trackY = y + 32 * scale;
    const trackW = boxW - 24 * scale;
    const trackH = 4.5 * scale;

    c.fillStyle = 'rgba(255, 255, 255, 0.16)';
    c.beginPath();
    c.roundRect(trackX, trackY, trackW, trackH, trackH / 2);
    c.fill();

    const fillW = trackW * pct;
    if (fillW > 0) {
      const grad = c.createLinearGradient(trackX, 0, trackX + trackW, 0);
      grad.addColorStop(0, '#00e5ff');
      grad.addColorStop(1, '#22c55e');
      c.fillStyle = grad;
      c.beginPath();
      c.roundRect(trackX, trackY, fillW, trackH, trackH / 2);
      c.fill();
    }

    // Progress Indicator Dot
    const dotX = trackX + fillW;
    const dotY = trackY + trackH / 2;
    c.beginPath();
    c.arc(dotX, dotY, 4.2 * scale, 0, Math.PI * 2);
    c.fillStyle = '#ffffff';
    c.fill();
    c.lineWidth = 1.8 * scale;
    c.strokeStyle = '#22c55e';
    c.stroke();

    c.restore();
  }

  window.VideoExporter = {
    startExport
  };
})();
