import { useCallback, useEffect, useRef, useState } from 'react';
import { FaceLandmarker, FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { EffectRenderer } from './engine/effectRenderer';
import { createProcessedVideoStream } from './engine/processedVideoStream';
import { MotionLearner } from './motionLearner';

const MODEL_BASE = 'https://storage.googleapis.com/mediapipe-models';
const FACE_MODEL = `${MODEL_BASE}/face_landmarker/face_landmarker/float16/latest/face_landmarker.task`;
const HAND_MODEL = `${MODEL_BASE}/hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task`;
const WASM_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const TRAINING_LABELS = ['Нейтрально', 'Улыбка', 'Левая рука', 'Правая рука'];
const SAMPLES_PER_LABEL = 900;

export function useMotionTracking() {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const faceRef = useRef(null);
  const handRef = useRef(null);
  const streamRef = useRef(null);
  const processedStreamRef = useRef(null);
  const frameRef = useRef(0);
  const learnerRef = useRef(new MotionLearner());
  const rendererRef = useRef(new EffectRenderer());
  const recordingRef = useRef(false);
  const activeLabelRef = useRef(TRAINING_LABELS[0]);
  const lastFrameRef = useRef({ at: 0, fps: 0 });
  const modelPromiseRef = useRef(null);

  const [error, setError] = useState('');
  const [isReady, setIsReady] = useState(false);
  const [modelStatus, setModelStatus] = useState('Загрузка моделей');
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isTracking, setIsTracking] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [processedStreamStatus, setProcessedStreamStatus] = useState('Processed stream idle');
  const [outputMode, setOutputMode] = useState('landscape');
  const [renderMode, setRenderMode] = useState('cameraPoints');
  const [activeLabel, setActiveLabelState] = useState(TRAINING_LABELS[0]);
  const [datasetStatus, setDatasetStatus] = useState('Датасет не загружен');
  const [prediction, setPrediction] = useState({ label: 'Недостаточно данных', confidence: 0 });
  const [labelCounts, setLabelCounts] = useState(() => learnerRef.current.countsByLabel(TRAINING_LABELS));
  const [stats, setStats] = useState({
    facePoints: 0,
    handPoints: 0,
    motionScore: 0,
    fps: 0,
    samples: 0,
  });

  const loadModels = useCallback(() => {
    if (modelPromiseRef.current) {
      return modelPromiseRef.current;
    }

    modelPromiseRef.current = (async () => {
      try {
        setModelStatus('Подготовка WASM');
        const vision = await FilesetResolver.forVisionTasks(WASM_BASE);
        setModelStatus('Загрузка лица и рук');
        const [faceLandmarker, handLandmarker] = await Promise.all([
          FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: FACE_MODEL,
              delegate: 'GPU',
            },
            outputFaceBlendshapes: false,
            runningMode: 'VIDEO',
            numFaces: 1,
          }),
          HandLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: HAND_MODEL,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numHands: 2,
          }),
        ]);

        faceRef.current = faceLandmarker;
        handRef.current = handLandmarker;
        setIsReady(true);
        setModelStatus('Модели готовы');
      } catch {
        modelPromiseRef.current = null;
        setModelStatus('Модели не загрузились');
        setError('Не удалось загрузить модели трекинга. Проверь интернет и перезагрузи страницу.');
      }
    })();

    return modelPromiseRef.current;
  }, []);

  useEffect(() => {
    loadModels();

    const slowTimer = window.setTimeout(() => {
      if (!faceRef.current || !handRef.current) {
        setModelStatus('Модели еще скачиваются');
      }
    }, 3500);

    return () => {
      window.clearTimeout(slowTimer);
      faceRef.current?.close();
      handRef.current?.close();
    };
  }, [loadModels]);

  useEffect(() => {
    let disposed = false;

    async function loadDataset() {
      try {
        setDatasetStatus('Загрузка датасета');
        const response = await fetch('/dataset.json', { cache: 'force-cache' });
        if (!response.ok) {
          throw new Error('Dataset not found');
        }

        const dataset = await response.json();
        const importedCount = learnerRef.current.importDataset(dataset);
        if (!disposed) {
          setDatasetStatus(`Датасет загружен: ${importedCount}`);
          setLabelCounts(learnerRef.current.countsByLabel(TRAINING_LABELS));
          setStats((current) => ({
            ...current,
            samples: learnerRef.current.count,
          }));
        }
      } catch {
        if (!disposed) {
          setDatasetStatus('Датасет не найден');
        }
      }
    }

    loadDataset();

    return () => {
      disposed = true;
    };
  }, []);

  const track = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const faceLandmarker = faceRef.current;
    const handLandmarker = handRef.current;

    if (!video || !canvas || video.readyState < 2) {
      frameRef.current = requestAnimationFrame(track);
      return;
    }

    const now = performance.now();
    const canTrack = Boolean(faceLandmarker && handLandmarker);
    const faceResult = canTrack ? faceLandmarker.detectForVideo(video, now) : null;
    const handResult = canTrack ? handLandmarker.detectForVideo(video, now) : null;
    const facePoints = faceResult?.faceLandmarks?.[0] ?? [];
    const handSets = handResult?.landmarks ?? [];
    const handPoints = handSets.flat();
    let sample = null;
    let classification = prediction;

    if (canTrack) {
      sample = learnerRef.current.update({ facePoints, handSets });
      if (recordingRef.current) {
        learnerRef.current.record(sample, activeLabelRef.current);
        if (learnerRef.current.isLabelComplete(activeLabelRef.current)) {
          recordingRef.current = false;
          setIsRecording(false);
        }
      }
      classification = learnerRef.current.classify(sample);
    }

    rendererRef.current.render({
      canvas,
      video,
      facePoints,
      handSets,
      now,
      prediction: classification,
      outputMode,
      renderMode,
    });

    const delta = now - lastFrameRef.current.at;
    const fps = delta > 0 ? Math.round(1000 / delta) : lastFrameRef.current.fps;
    lastFrameRef.current = { at: now, fps };

    setIsTracking(facePoints.length > 0 || handPoints.length > 0);
    setPrediction(classification);
    setLabelCounts(learnerRef.current.countsByLabel(TRAINING_LABELS));
    setStats({
      facePoints: facePoints.length,
      handPoints: handPoints.length,
      motionScore: sample?.motionScore ?? 0,
      fps,
      samples: learnerRef.current.count,
    });

    frameRef.current = requestAnimationFrame(track);
  }, [outputMode, prediction, renderMode]);

  const startCamera = useCallback(async () => {
    setError('');
    loadModels();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
        },
        audio: false,
      });

      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      rendererRef.current.resetGame();
      processedStreamRef.current = createProcessedVideoStream(canvasRef.current, 30);
      setProcessedStreamStatus(processedStreamRef.current ? 'Processed stream ready' : 'Processed stream unavailable');
      setIsCameraActive(true);
      frameRef.current = requestAnimationFrame(track);
    } catch {
      setError('Браузер не дал доступ к камере. Разреши доступ и открой приложение через localhost.');
    }
  }, [loadModels, track]);

  const stopCamera = useCallback(() => {
    cancelAnimationFrame(frameRef.current);
    streamRef.current?.getTracks().forEach((trackItem) => trackItem.stop());
    processedStreamRef.current?.getTracks().forEach((trackItem) => trackItem.stop());
    streamRef.current = null;
    processedStreamRef.current = null;
    recordingRef.current = false;
    setIsRecording(false);
    setIsCameraActive(false);
    setIsTracking(false);
    setProcessedStreamStatus('Processed stream idle');
  }, []);

  const toggleRecording = useCallback(() => {
    recordingRef.current = !recordingRef.current;
    setIsRecording(recordingRef.current);
  }, []);

  const setActiveLabel = useCallback((label) => {
    activeLabelRef.current = label;
    setActiveLabelState(label);
  }, []);

  const exportDataset = useCallback(() => {
    const dataset = learnerRef.current.exportDataset();
    const blob = new Blob([JSON.stringify(dataset, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `smile-motion-dataset-${new Date().toISOString().slice(0, 19)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, []);

  const getProcessedStream = useCallback(() => processedStreamRef.current, []);

  useEffect(() => stopCamera, [stopCamera]);

  return {
    videoRef,
    canvasRef,
    error,
    isReady,
    modelStatus,
    isCameraActive,
    isTracking,
    isRecording,
    processedStreamStatus,
    outputMode,
    renderMode,
    activeLabel,
    labels: TRAINING_LABELS,
    samplesPerLabel: SAMPLES_PER_LABEL,
    labelCounts,
    datasetStatus,
    prediction,
    stats,
    startCamera,
    stopCamera,
    getProcessedStream,
    setOutputMode,
    setRenderMode,
    toggleRecording,
    setActiveLabel,
    exportDataset,
  };
}
