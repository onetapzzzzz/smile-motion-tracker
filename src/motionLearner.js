export class MotionLearner {
  constructor(limitPerLabel = 900) {
    this.limitPerLabel = limitPerLabel;
    this.samples = [];
    this.previous = null;
  }

  update(frame) {
    const points = [...frame.facePoints, ...frame.handSets.flat()];
    const motionScore = this.#motionScore(points);
    const sample = {
      at: performance.now(),
      motionScore,
      faceCount: frame.facePoints.length,
      handCount: frame.handSets.flat().length,
      vector: this.#featureVector(frame, motionScore),
      points: {
        face: frame.facePoints.map(toTuple),
        hands: frame.handSets.map((hand) => hand.map(toTuple)),
      },
    };

    this.previous = points;
    return sample;
  }

  record(sample, label) {
    this.samples.push({
      ...sample,
      label,
    });

    const labeled = this.samples.filter((item) => item.label === label);
    if (labeled.length > this.limitPerLabel) {
      const firstIndex = this.samples.findIndex((item) => item.label === label);
      if (firstIndex >= 0) {
        this.samples.splice(firstIndex, 1);
      }
    }
  }

  classify(sample, k = 5) {
    const labeled = this.samples.filter((item) => item.label && item.vector?.length);
    if (labeled.length < 3 || !sample.vector?.length) {
      return { label: 'Недостаточно данных', confidence: 0 };
    }

    const nearest = labeled
      .map((item) => ({
        label: item.label,
        distance: vectorDistance(sample.vector, item.vector),
      }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, Math.min(k, labeled.length));

    const votes = nearest.reduce((acc, item) => {
      const weight = 1 / (item.distance + 0.0001);
      acc[item.label] = (acc[item.label] ?? 0) + weight;
      return acc;
    }, {});
    const total = Object.values(votes).reduce((sum, value) => sum + value, 0);
    const [label, score] = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];

    return {
      label,
      confidence: Math.round((score / total) * 100),
    };
  }

  countsByLabel(labels) {
    return labels.reduce((acc, label) => {
      acc[label] = this.samples.filter((sample) => sample.label === label).length;
      return acc;
    }, {});
  }

  importDataset(dataset) {
    if (!dataset?.samples?.length) {
      return 0;
    }

    const imported = dataset.samples
      .filter((sample) => sample.label && Array.isArray(sample.vector))
      .map((sample) => ({
        label: sample.label,
        vector: sample.vector,
        motionScore: sample.motionScore ?? 0,
        faceCount: sample.faceCount ?? 0,
        handCount: sample.handCount ?? 0,
      }));

    this.samples = imported;
    return imported.length;
  }

  isLabelComplete(label) {
    return this.samples.filter((sample) => sample.label === label).length >= this.limitPerLabel;
  }

  exportDataset() {
    return {
      version: 1,
      createdAt: new Date().toISOString(),
      sampleCount: this.samples.length,
      samples: this.samples,
    };
  }

  get count() {
    return this.samples.length;
  }

  #featureVector(frame, motionScore) {
    const face = normalizePoints(frame.facePoints, 478);
    const hands = [
      ...normalizePoints(frame.handSets[0] ?? [], 21),
      ...normalizePoints(frame.handSets[1] ?? [], 21),
    ];
    return [
      motionScore / 100,
      frame.facePoints.length / 478,
      frame.handSets.flat().length / 42,
      ...face,
      ...hands,
    ];
  }

  #motionScore(points) {
    if (!this.previous || this.previous.length === 0 || points.length === 0) {
      return 0;
    }

    const count = Math.min(points.length, this.previous.length);
    let total = 0;

    for (let i = 0; i < count; i += 1) {
      const dx = points[i].x - this.previous[i].x;
      const dy = points[i].y - this.previous[i].y;
      total += Math.hypot(dx, dy);
    }

    return Math.min(100, Math.round((total / count) * 4500));
  }
}

function toTuple({ x, y, z = 0 }) {
  return [round(x), round(y), round(z)];
}

function normalizePoints(points, targetCount) {
  if (!points.length) {
    return Array.from({ length: targetCount * 2 }, () => 0);
  }

  const center = points.reduce(
    (acc, point) => {
      acc.x += point.x;
      acc.y += point.y;
      return acc;
    },
    { x: 0, y: 0 },
  );
  center.x /= points.length;
  center.y /= points.length;

  const spread =
    points.reduce((sum, point) => sum + Math.hypot(point.x - center.x, point.y - center.y), 0) /
      points.length || 1;

  const vector = [];
  for (let i = 0; i < targetCount; i += 1) {
    const point = points[i];
    if (!point) {
      vector.push(0, 0);
    } else {
      vector.push(round((point.x - center.x) / spread), round((point.y - center.y) / spread));
    }
  }

  return vector;
}

function vectorDistance(a, b) {
  const count = Math.min(a.length, b.length);
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    const diff = a[i] - b[i];
    total += diff * diff;
  }
  return Math.sqrt(total / count);
}

function round(value) {
  return Math.round(value * 10000) / 10000;
}
