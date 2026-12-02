(function () {
  let isExporting = false;

  function getExportDimensions(ratio) {
    if (ratio === '16:9') return { width: 1920, height: 1088, dprScale: 2.5 };
    if (ratio === '1:1') return { width: 1088, height: 1088, dprScale: 2.2 };
    return { width: 1088, height: 1920, dprScale: 2.5 };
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
      setTimeout(() => {
        map.off('render', onRender);
        done();
      }, 280);
    });
  }

  function renderComposite(compCtx, mapCanvas, overlayCanvas, width, height, isNight, telemetry) {
    compCtx.fillStyle = isNight ? '#060c18' : '#0f1c14';
    compCtx.fillRect(0, 0, width, height);
    compCtx.drawImage(mapCanvas, 0, 0, width, height);
    compCtx.drawImage(overlayCanvas, 0, 0, width, height);
    if (window.HudOverlay && telemetry) {
      window.HudOverlay.drawExportTelemetryHud(compCtx, width, telemetry);
    }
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
      video: { codec: 'avc', width, height },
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
          bitrate: 20_000_000,
          framerate: fps
        });
        if (support.supported) {
          selectedCodec = c;
          break;
        }
      } catch {}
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
    const maxFrames = fps * 90;

    while (frameIndex < maxFrames && !encoderFailed) {
      const { done, progress, telemetry } = window.MapEngine.stepDeterministicFrame(dt);
      await waitForMapTileSettled(map);

      renderComposite(compCtx, mapCanvas, overlayCanvas, width, height, isNight, telemetry);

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
        // Hold final destination frame smoothly for 0.8s (48 frames) with arrival pulse
        const tailFrames = 48;
        for (let tail = 0; tail < tailFrames && !encoderFailed; tail++) {
          const tailTelemetry = window.MapEngine.renderExportTailFrame((tail + 1) / tailFrames);
          renderComposite(compCtx, mapCanvas, overlayCanvas, width, height, isNight, tailTelemetry);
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
    if (!buffer || buffer.byteLength < 50_000) return false;

    triggerDownload(new Blob([buffer], { type: 'video/mp4' }), filename);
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
      const { done, progress, telemetry } = window.MapEngine.stepDeterministicFrame(dt);
      await waitForMapTileSettled(map);
      renderComposite(compCtx, mapCanvas, overlayCanvas, width, height, isNight, telemetry);
      recPercent.textContent = `${Math.min(100, Math.round(progress * 100))}%`;
      frameIndex++;
      if (done) break;
    }

    await new Promise((resolve) => {
      recorder.onstop = () => {
        triggerDownload(new Blob(chunks, { type: mime }), `${filenameBase}.${ext}`);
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

  window.VideoExporter = { startExport };
})();
