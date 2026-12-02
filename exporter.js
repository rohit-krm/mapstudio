(function () {
  let isExporting = false;

  function getExportDimensions(ratio) {
    // Full HD 1080p dimensions aligned to 16px macroblocks
    if (ratio === '16:9') return { width: 1920, height: 1088, dprScale: 2.5 };
    if (ratio === '1:1') return { width: 1088, height: 1088, dprScale: 2.2 };
    return { width: 1088, height: 1920, dprScale: 2.5 }; // Default 9:16 Reels/Shorts Full HD
  }

  async function waitForMapTileSettled(map) {
    map.triggerRepaint();
    await new Promise((resolve) => {
      let resolved = false;
      const done = () => {
        if (resolved) return;
        resolved = true;
        resolve();
      };

      if (map.loaded() && map.areTilesLoaded()) {
        requestAnimationFrame(done);
        return;
      }

      const onRender = () => {
        if (map.areTilesLoaded()) {
          map.off('render', onRender);
          done();
        }
      };

      map.on('render', onRender);
      // Safety cap so export never hangs if a remote tile times out
      setTimeout(() => {
        map.off('render', onRender);
        done();
      }, 280);
    });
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
    btnExport.textContent = 'Encoding 1080p MP4...';
    recPill.classList.remove('hidden');
    recPercent.textContent = '0%';

    await document.fonts.ready;

    const { width, height, dprScale } = getExportDimensions(appState.ratio);

    // Switch MapEngine into deterministic 60fps Full HD mode
    window.MapEngine.startDeterministicExport(width, height, dprScale);
    await waitForMapTileSettled(map);

    const mapCanvas = map.getCanvas();
    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = width;
    compositeCanvas.height = height;
    const compCtx = compositeCanvas.getContext('2d', { alpha: false });

    const startSlug = (appState.start.displayLabel || 'start').replace(/\s+/g, '-');
    const endSlug = (appState.end.displayLabel || 'destination').replace(/\s+/g, '-');

    let exportedOk = false;

    try {
      if (typeof VideoEncoder !== 'undefined' && typeof Mp4Muxer !== 'undefined') {
        try {
          exportedOk = await exportWithMp4Muxer({
            appState,
            map,
            mapCanvas,
            overlayCanvas,
            compositeCanvas,
            compCtx,
            width,
            height,
            recPercent,
            filename: `${startSlug}-to-${endSlug}-1080p.mp4`
          });
        } catch (err) {
          console.warn('WebCodecs MP4 failed, switching to fallback:', err);
        }
      }

      if (!exportedOk) {
        await exportWithMediaRecorder({
          appState,
          map,
          mapCanvas,
          overlayCanvas,
          compositeCanvas,
          compCtx,
          width,
          height,
          recPercent,
          filenameBase: `${startSlug}-to-${endSlug}-1080p`
        });
      }
    } finally {
      window.MapEngine.finishDeterministicExport();
      isExporting = false;
      btnExport.disabled = false;
      btnExport.textContent = '⬇ Export 60fps MP4';
      recPill.classList.add('hidden');
    }
  }

  function renderComposite(compCtx, mapCanvas, overlayCanvas, width, height, isNight) {
    compCtx.fillStyle = isNight ? '#060c18' : '#0f1c14';
    compCtx.fillRect(0, 0, width, height);
    compCtx.drawImage(mapCanvas, 0, 0, width, height);
    compCtx.drawImage(overlayCanvas, 0, 0, width, height);
    drawHudOnExport(compCtx, width, height);
  }

  async function exportWithMp4Muxer({
    appState,
    map,
    mapCanvas,
    overlayCanvas,
    compositeCanvas,
    compCtx,
    width,
    height,
    recPercent,
    filename
  }) {
    const fps = 60;
    const dt = 1 / fps;
    const isNight = appState.theme === 'night';
    let encodedChunksCount = 0;
    let encoderFailed = false;

    const muxer = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: {
        codec: 'avc',
        width,
        height
      },
      fastStart: 'in-memory'
    });

    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        encodedChunksCount++;
        muxer.addVideoChunk(chunk, meta);
      },
      error: (e) => {
        console.error('VideoEncoder error:', e);
        encoderFailed = true;
      }
    });

    const codecCandidates = ['avc1.64002a', 'avc1.4d002a', 'avc1.42002a', 'avc1.42E01E'];
    let selectedCodec = null;
    for (const c of codecCandidates) {
      try {
        const support = await VideoEncoder.isConfigSupported({
          codec: c,
          width,
          height,
          bitrate: 20_000_000, // 20 Mbps crisp Full HD bitrate
          framerate: fps
        });
        if (support.supported) {
          selectedCodec = c;
          break;
        }
      } catch {
        // try next
      }
    }

    if (!selectedCodec) return false;

    encoder.configure({
      codec: selectedCodec,
      width,
      height,
      bitrate: 20_000_000,
      framerate: fps
    });

    let frameIndex = 0;
    const frameDurationUs = Math.round(1_000_000 / fps);
    const maxFrames = fps * 90; // 90s safety limit

    while (frameIndex < maxFrames && !encoderFailed) {
      const { done, progress } = window.MapEngine.stepDeterministicFrame(dt);
      await waitForMapTileSettled(map);

      renderComposite(compCtx, mapCanvas, overlayCanvas, width, height, isNight);

      while (encoder.encodeQueueSize > 6 && !encoderFailed) {
        await new Promise((r) => setTimeout(r, 8));
      }

      if (encoder.state === 'configured' && !encoderFailed) {
        const timestampUs = frameIndex * frameDurationUs;
        const frame = new VideoFrame(compositeCanvas, {
          timestamp: timestampUs,
          duration: frameDurationUs
        });
        encoder.encode(frame, { keyFrame: frameIndex % 60 === 0 });
        frame.close();
        frameIndex++;
      }

      recPercent.textContent = `${Math.min(100, Math.round(progress * 100))}%`;

      if (done) {
        // Hold final destination frame smoothly for 0.4s (24 frames)
        for (let tail = 0; tail < 24 && !encoderFailed; tail++) {
          renderComposite(compCtx, mapCanvas, overlayCanvas, width, height, isNight);
          const timestampUs = frameIndex * frameDurationUs;
          const frame = new VideoFrame(compositeCanvas, {
            timestamp: timestampUs,
            duration: frameDurationUs
          });
          encoder.encode(frame, { keyFrame: false });
          frame.close();
          frameIndex++;
        }
        break;
      }
    }

    if (encoderFailed || encodedChunksCount < 10) {
      try {
        encoder.close();
      } catch {}
      return false;
    }

    await encoder.flush();
    encoder.close();
    muxer.finalize();

    const { buffer } = muxer.target;
    if (!buffer || buffer.byteLength < 50_000) {
      return false;
    }

    const blob = new Blob([buffer], { type: 'video/mp4' });
    triggerDownload(blob, filename);
    return true;
  }

  async function exportWithMediaRecorder({
    appState,
    map,
    mapCanvas,
    overlayCanvas,
    compositeCanvas,
    compCtx,
    width,
    height,
    recPercent,
    filenameBase
  }) {
    const fps = 60;
    const dt = 1 / fps;
    const isNight = appState.theme === 'night';
    const stream = compositeCanvas.captureStream(fps);
    const mime = MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm';
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';

    const recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: 20_000_000
    });

    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    recorder.start(150);

    let frameIndex = 0;
    const maxFrames = fps * 90;

    while (frameIndex < maxFrames) {
      const { done, progress } = window.MapEngine.stepDeterministicFrame(dt);
      await waitForMapTileSettled(map);
      renderComposite(compCtx, mapCanvas, overlayCanvas, width, height, isNight);
      recPercent.textContent = `${Math.min(100, Math.round(progress * 100))}%`;
      frameIndex++;
      if (done) break;
    }

    await new Promise((resolve) => {
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mime });
        triggerDownload(blob, `${filenameBase}.${ext}`);
        resolve();
      };
      if (recorder.state !== 'inactive') recorder.stop();
      else resolve();
    });
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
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
    const y = margin + 12 * scale;

    c.save();
    c.fillStyle = 'rgba(9, 13, 22, 0.76)';
    c.beginPath();
    c.roundRect(x, y, boxW, boxH, 12 * scale);
    c.fill();

    c.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    c.lineWidth = 1.2 * scale;
    c.stroke();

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

    c.fillStyle = '#22c55e';
    c.font = `800 ${12 * scale}px Inter, sans-serif`;
    c.textAlign = 'right';
    c.fillText(`${covNum} / ${totNum} km`, x + boxW - 12 * scale, rowY);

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
