import { MASKS } from './maskRegistry';

const HAND_CONNECTIONS = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];

export class EffectRenderer {
  constructor() {
    this.mask = MASKS.neonFace;
  }

  render({ canvas, video, facePoints = [], handSets = [], now, prediction, outputMode, renderMode }) {
    const sourceWidth = video.videoWidth;
    const sourceHeight = video.videoHeight;
    if (!sourceWidth || !sourceHeight) {
      return {};
    }

    const { width, height } = getOutputSize(outputMode);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    const ctx = canvas.getContext('2d');
    const frame = getCoverFrame(sourceWidth, sourceHeight, width, height);
    ctx.clearRect(0, 0, width, height);
    if (renderMode === 'pointsOnly') {
      this.#drawPointsOnlyBackground(ctx, width, height);
    } else {
      ctx.save();
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, width - frame.x - frame.width, frame.y, frame.width, frame.height);
      ctx.restore();
      this.#drawVideoGrade(ctx, width, height);
    }
    this.#drawMask(ctx, facePoints, frame, now);
    this.#drawFacePointCloud(ctx, facePoints, frame);
    this.#drawEyebrows(ctx, facePoints, frame);
    this.#drawTongueProxy(ctx, facePoints, frame, width, height);
    handSets.forEach((hand) => this.#drawHand(ctx, hand, frame));
    this.#drawHud(ctx, width, height, prediction);

    return {};
  }

  resetGame() {
  }

  #drawVideoGrade(ctx, width, height) {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, 'rgba(50, 255, 126, 0.08)');
    gradient.addColorStop(0.52, 'rgba(0, 0, 0, 0)');
    gradient.addColorStop(1, 'rgba(80, 145, 255, 0.12)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  #drawPointsOnlyBackground(ctx, width, height) {
    ctx.fillStyle = '#030706';
    ctx.fillRect(0, 0, width, height);

    const gradient = ctx.createRadialGradient(width * 0.5, height * 0.35, 20, width * 0.5, height * 0.45, width * 0.58);
    gradient.addColorStop(0, 'rgba(50, 255, 126, 0.14)');
    gradient.addColorStop(0.55, 'rgba(80, 145, 255, 0.07)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }

  #drawMask(ctx, facePoints, frame, now) {
    if (!facePoints.length) return;

    const pulse = 0.65 + Math.sin(now / 170) * 0.18;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(50, 255, 126, 0.9)';
    ctx.shadowBlur = 16;
    ctx.strokeStyle = `rgba(50, 255, 126, ${pulse})`;
    ctx.lineWidth = 3;

    this.mask.faceConnections.forEach(([start, end]) => {
      const a = facePoints[start];
      const b = facePoints[end];
      if (!a || !b) return;
      const pointA = projectPoint(a, frame);
      const pointB = projectPoint(b, frame);
      ctx.beginPath();
      ctx.moveTo(pointA.x, pointA.y);
      ctx.lineTo(pointB.x, pointB.y);
      ctx.stroke();
    });

    ctx.fillStyle = '#32ff7e';
    this.mask.accentPoints.forEach((index) => {
      const point = facePoints[index];
      if (!point) return;
      const projected = projectPoint(point, frame);
      ctx.beginPath();
      ctx.arc(projected.x, projected.y, 4.6, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  #drawFacePointCloud(ctx, facePoints, frame) {
    if (!facePoints.length) return;

    ctx.save();
    ctx.fillStyle = 'rgba(50, 255, 126, 0.82)';
    ctx.shadowColor = 'rgba(50, 255, 126, 0.72)';
    ctx.shadowBlur = 7;

    facePoints.forEach((point, index) => {
      const radius = this.mask.mouthPoints.includes(index) ? 3.2 : 1.65;
      const projected = projectPoint(point, frame);
      ctx.beginPath();
      ctx.arc(projected.x, projected.y, radius, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  #drawEyebrows(ctx, facePoints, frame) {
    if (!facePoints.length) return;

    ctx.save();
    ctx.fillStyle = '#b8ffd0';
    ctx.shadowColor = 'rgba(50, 255, 126, 0.95)';
    ctx.shadowBlur = 12;

    this.mask.eyebrowPoints.forEach((index) => {
      const point = facePoints[index];
      if (!point) return;
      const projected = projectPoint(point, frame);
      ctx.beginPath();
      ctx.arc(projected.x, projected.y, 3.8, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  #drawTongueProxy(ctx, facePoints, frame, canvasWidth, canvasHeight) {
    const upperLip = facePoints[13];
    const lowerLip = facePoints[14];
    const leftMouth = facePoints[78];
    const rightMouth = facePoints[308];
    if (!upperLip || !lowerLip || !leftMouth || !rightMouth) return;

    const mouthOpen = Math.hypot(upperLip.x - lowerLip.x, upperLip.y - lowerLip.y);
    if (mouthOpen < 0.024) return;

    const tongue = findTongueCluster(ctx, facePoints, frame, canvasWidth, canvasHeight);
    if (!tongue) return;

    const radius = Math.max(4, Math.min(10, tongue.radius));

    ctx.save();
    ctx.fillStyle = '#32ff7e';
    ctx.strokeStyle = 'rgba(184, 255, 208, 0.9)';
    ctx.shadowColor = 'rgba(50, 255, 126, 0.95)';
    ctx.shadowBlur = 14;

    const points = [
      [tongue.x, tongue.y],
      [tongue.x - radius * 1.25, tongue.y + radius * 0.78],
      [tongue.x + radius * 1.25, tongue.y + radius * 0.78],
      [tongue.x, tongue.y + radius * 1.5],
    ];

    points.forEach(([x, y]) => {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    ctx.restore();
  }

  #drawHand(ctx, hand, frame) {
    ctx.save();
    ctx.strokeStyle = 'rgba(50, 255, 126, 0.7)';
    ctx.lineWidth = 3;
    ctx.shadowColor = 'rgba(50, 255, 126, 0.7)';
    ctx.shadowBlur = 12;

    HAND_CONNECTIONS.forEach(([start, end]) => {
      const a = hand[start];
      const b = hand[end];
      if (!a || !b) return;
      const pointA = projectPoint(a, frame);
      const pointB = projectPoint(b, frame);
      ctx.beginPath();
      ctx.moveTo(pointA.x, pointA.y);
      ctx.lineTo(pointB.x, pointB.y);
      ctx.stroke();
    });

    ctx.fillStyle = '#32ff7e';
    hand.forEach((point) => {
      const projected = projectPoint(point, frame);
      ctx.beginPath();
      ctx.arc(projected.x, projected.y, 5, 0, Math.PI * 2);
      ctx.fill();
    });

    ctx.restore();
  }

  #drawHud(ctx, width, height, prediction) {
    ctx.save();
    ctx.fillStyle = 'rgba(5, 12, 11, 0.68)';
    ctx.strokeStyle = 'rgba(50, 255, 126, 0.35)';
    ctx.lineWidth = 1;
    roundRect(ctx, 18, 18, 260, 74, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#32ff7e';
    ctx.font = '700 24px Inter, system-ui, sans-serif';
    ctx.fillText('AR Mask', 36, 50);

    ctx.fillStyle = 'rgba(238, 248, 241, 0.78)';
    ctx.font = '500 15px Inter, system-ui, sans-serif';
    ctx.fillText(`${prediction?.label ?? 'Gesture'} ${prediction?.confidence ?? 0}%`, 36, 76);
    ctx.restore();
  }
}

function getOutputSize(outputMode) {
  return outputMode === 'portrait' ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}

function getCoverFrame(sourceWidth, sourceHeight, width, height) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const frameWidth = sourceWidth * scale;
  const frameHeight = sourceHeight * scale;
  return {
    x: (width - frameWidth) / 2,
    y: (height - frameHeight) / 2,
    width: frameWidth,
    height: frameHeight,
  };
}

function projectPoint(point, frame) {
  return {
    x: frame.x + (1 - point.x) * frame.width,
    y: frame.y + point.y * frame.height,
  };
}

function findTongueCluster(ctx, facePoints, frame, canvasWidth, canvasHeight) {
  const mouthIndexes = [13, 14, 78, 80, 81, 82, 87, 88, 178, 308, 310, 311, 312, 317, 318, 402];
  const mouthPoints = mouthIndexes.map((index) => facePoints[index]).filter(Boolean).map((point) => projectPoint(point, frame));
  if (mouthPoints.length < 4) return null;

  const bounds = mouthPoints.reduce(
    (acc, point) => ({
      minX: Math.min(acc.minX, point.x),
      maxX: Math.max(acc.maxX, point.x),
      minY: Math.min(acc.minY, point.y),
      maxY: Math.max(acc.maxY, point.y),
    }),
    { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity },
  );

  const mouthWidth = Math.max(1, bounds.maxX - bounds.minX);
  const mouthHeight = Math.max(1, bounds.maxY - bounds.minY);
  const x = clamp(Math.floor(bounds.minX - mouthWidth * 0.2), 0, canvasWidth - 1);
  const y = clamp(Math.floor(bounds.minY + mouthHeight * 0.12), 0, canvasHeight - 1);
  const width = clamp(Math.ceil(mouthWidth * 1.4), 1, canvasWidth - x);
  const height = clamp(Math.ceil(mouthHeight * 1.95), 1, canvasHeight - y);
  if (width < 8 || height < 8) return null;

  let image;
  try {
    image = ctx.getImageData(x, y, width, height);
  } catch {
    return null;
  }

  let count = 0;
  let sumX = 0;
  let sumY = 0;
  const data = image.data;

  for (let row = 0; row < height; row += 2) {
    for (let col = 0; col < width; col += 2) {
      const index = (row * width + col) * 4;
      const red = data[index];
      const green = data[index + 1];
      const blue = data[index + 2];
      const saturation = Math.max(red, green, blue) - Math.min(red, green, blue);
      const isTongueLike = red > 104 && red > green * 1.18 && red > blue * 0.9 && green > 32 && saturation > 34;
      const isBelowMouthCenter = row > height * 0.28;

      if (isTongueLike && isBelowMouthCenter) {
        count += 1;
        sumX += col;
        sumY += row;
      }
    }
  }

  const sampledPixels = Math.max(1, Math.floor(width / 2) * Math.floor(height / 2));
  const coverage = count / sampledPixels;
  if (count < 10 || coverage < 0.018) return null;

  return {
    x: x + sumX / count,
    y: y + sumY / count,
    radius: Math.sqrt(count) * 1.35,
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}
