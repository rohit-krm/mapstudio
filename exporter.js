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
    btnExport.textContent = 'Encoding MP4...';
    recPill.classList.remove('hidden');

    await document.fonts.ready;

    map.triggerRepaint();
    await new Promise((resolve) => {
      if (map.loaded()) {
        requestAnimationFrame(resolve);
      } else {
        map.once('idle', resolve);
      }
    });

    const mapCanvas = map.getCanvas();
    // Align to 16px macroblock boundaries (required by hardware H.264 encoders)
    const width = Math.max(320, mapCanvas.width & ~15);
    const height = Math.max(320, mapCanvas.height & ~15);

    const compositeCanvas = document.createElement('canvas');
    compositeCanvas.width = width;
    compositeCanvas.height = height;
    const compCtx = compositeCanvas.getContext('2d', { alpha: false });

    const startSlug = (appState.start.displayLabel || 'start').replace(/\s+/g, '-');
    const endSlug = (appState.end.displayLabel || 'destination').replace(/\s+/g, '-');

    let exportedOk = false;

    if (typeof VideoEncoder !== 'undefined' && typeof Mp4Muxer !== 'undefined') {
      try {
        exportedOk = await exportWithMp4Muxer({
          appState,
          mapCanvas,
          overlayCanvas,
          compositeCanvas,
          compCtx,
          width,
          height,
          recPercent,
          filename: `${startSlug}-to-${endSlug}.mp4`
        });
      } catch (err) {
        console.warn('WebCodecs MP4 failed, switching to fallback:', err);
      }
    }

    if (!exportedOk) {
      await exportWithMediaRecorder({
        appState,
        mapCanvas,
        overlayCanvas,
        compositeCanvas,
        compCtx,
        width,
        height,
        recPercent,
        filenameBase: `${startSlug}-to-${endSlug}`
      });
    }

    isExporting = false;
    btnExport.disabled = false;
    btnExport.textContent = '⬇ Export 60fps MP4';
    recPill.classList.add('hidden');
  }

  function renderComposite(compCtx, mapCanvas, overlayCanvas, width, height, isNight) {
    compCtx.fillStyle = isNight ? '#060c18' : '#0f1c14';
    compCtx.fillRect(0, 0, width, height);
    compCtx.drawImage(mapCanvas, 0, 0, width, height);
    // overlayCanvas already renders compass directions, stops, vehicle, and Bottom-Left Watermark!
    compCtx.drawImage(overlayCanvas, 0, 0, width, height);
    drawHudOnExport(compCtx, width, height);
  }

  async function exportWithMp4Muxer({
    appState,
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

    const codecCandidates = ['avc1.42E01E', 'avc1.42001f', 'avc1.4d002a', 'avc1.640028'];
    let selectedCodec = null;
    for (const c of codecCandidates) {
      try {
        const support = await VideoEncoder.isConfigSupported({
          codec: c,
          width,
          height,
          bitrate: 8_000_000,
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
      bitrate: 8_000_000,
      framerate: fps
    });

    let finished = false;
    let frameIndex = 0;
    const frameDurationUs = Math.round(1_000_000 / fps);

    await new Promise((resolve) => {
      function captureStep() {
        if (encoderFailed) {
          finished = true;
          resolve();
          return;
        }

        if (!finished) {
          renderComposite(compCtx, mapCanvas, overlayCanvas, width, height, isNight);

          if (encoder.state === 'configured' && encoder.encodeQueueSize <= 8) {
            const timestampUs = frameIndex * frameDurationUs;
            const frame = new VideoFrame(compositeCanvas, {
              timestamp: timestampUs,
              duration: frameDurationUs
            });
            encoder.encode(frame, { keyFrame: frameIndex % 60 === 0 });
            frame.close();
            frameIndex++;
          }

          const scrubVal = Number(document.getElementById('timeline-scrubber').value) || 0;
          recPercent.textContent = `${Math.round(scrubVal / 10)}%`;

          requestAnimationFrame(captureStep);
        } else {
          resolve();
        }
      }

      window.MapEngine.replay(() => {
        setTimeout(() => {
          finished = true;
        }, 350);
      });

      requestAnimationFrame(captureStep);
    });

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
    mapCanvas,
    overlayCanvas,
    compositeCanvas,
    compCtx,
    width,
    height,
    recPercent,
    filenameBase
  }) {
    const isNight = appState.theme === 'night';
    const stream = compositeCanvas.captureStream(60);
    const mime = MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : 'video/webm';
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';

    const recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: 12_000_000
    });

    const chunks = [];
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };

    let raf = null;
    function step() {
      renderComposite(compCtx, mapCanvas, overlayCanvas, width, height, isNight);
      const scrubVal = Number(document.getElementById('timeline-scrubber').value) || 0;
      recPercent.textContent = `${Math.round(scrubVal / 10)}%`;
      raf = requestAnimationFrame(step);
    }

    await new Promise((resolve) => {
      recorder.onstop = () => {
        cancelAnimationFrame(raf);
        const blob = new Blob(chunks, { type: mime });
        triggerDownload(blob, `${filenameBase}.${ext}`);
        resolve();
      };

      recorder.start(150);
      step();

      window.MapEngine.replay(() => {
        setTimeout(() => {
          if (recorder.state !== 'inactive') recorder.stop();
        }, 400);
      });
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
    const y = margin + 12 * scale; // Positioned just below top translucent compass label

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
