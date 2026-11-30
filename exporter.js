(function () {
  let isExporting = false;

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
    btnExport.textContent = 'Recording...';
    recPill.classList.remove('hidden');

    await document.fonts.ready;

    const mapCanvas = map.getCanvas();
    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = mapCanvas.width;
    compositeCanvas.height = mapCanvas.height;
    const compCtx = compositeCanvas.getContext('2d');

    const stream = compositeCanvas.captureStream(30);
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 10_000_000 // 10 Mbps crisp HD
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

      // 3. Burn-in Telemetry HUD into Exported Video
      drawHudOnExport(compCtx, w, h);

      const scrubVal = Number(document.getElementById('timeline-scrubber').value) || 0;
      recPercent.textContent = `${Math.round(scrubVal / 10)}%`;

      if (isExporting) {
        compositeRaf = requestAnimationFrame(drawCompositeFrame);
      }
    }

    recorder.onstop = () => {
      cancelAnimationFrame(compositeRaf);
      const blob = new Blob(chunks, { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const startSlug = (appState.start.displayLabel || 'start').replace(/\s+/g, '-');
      const endSlug = (appState.end.displayLabel || 'destination').replace(/\s+/g, '-');
      a.href = url;
      a.download = `${startSlug}-to-${endSlug}-route.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      isExporting = false;
      btnExport.disabled = false;
      btnExport.textContent = '⬇ Export HD Video';
      recPill.classList.add('hidden');
    };

    recorder.start(200);
    drawCompositeFrame();

    // Replay animation from 0% to 100% and stop recorder on completion
    window.MapEngine.replay(() => {
      setTimeout(() => {
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      }, 450);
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

      c.fillStyle = '#00e5ff';
      c.font = `800 ${11.5 * scale}px Inter, sans-serif`;
      c.fillText(item.val, cx, y + 32 * scale);
    });

    c.restore();
  }

  window.VideoExporter = {
    startExport
  };
})();
