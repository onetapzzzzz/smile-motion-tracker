export function createProcessedVideoStream(canvas, fps = 30) {
  if (!canvas?.captureStream) {
    return null;
  }

  return canvas.captureStream(fps);
}
