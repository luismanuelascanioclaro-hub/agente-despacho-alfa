// Lector de QR por cámara (celular o webcam). Usa BarcodeDetector si existe; si no, jsQR.
// Nota: la cámara solo funciona en páginas HTTPS (o localhost).
(function () {
  async function start(video, onText) {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
      audio: false
    });
    video.srcObject = stream;
    video.setAttribute("playsinline", "");
    await video.play();

    let running = true;
    let last = "";
    let lastTs = 0;
    const detector = "BarcodeDetector" in window ? new BarcodeDetector({ formats: ["qr_code"] }) : null;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });

    async function loop() {
      if (!running) return;
      if (video.readyState >= 2) {
        try {
          let text = null;
          if (detector) {
            const r = await detector.detect(video);
            if (r.length) text = r[0].rawValue;
          } else if (window.jsQR) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            ctx.drawImage(video, 0, 0);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const c = window.jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
            if (c) text = c.data;
          }
          if (text && (text !== last || Date.now() - lastTs > 4000)) {
            last = text;
            lastTs = Date.now();
            onText(text);
          }
        } catch (e) {}
      }
      setTimeout(loop, 250);
    }
    loop();

    return function stop() {
      running = false;
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    };
  }

  window.AlfaQrScanner = {
    start,
    supported: Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
  };
})();
