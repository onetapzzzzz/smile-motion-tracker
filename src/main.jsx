import React from 'react';
import { createRoot } from 'react-dom/client';
import { Brain, Camera, CircleDot, Download, Hand, Monitor, ScanFace, Smartphone, Sparkles, Video } from 'lucide-react';
import './styles.css';
import { useMotionTracking } from './useMotionTracking';

function StatusPill({ label, state }) {
  return (
    <span className={`status-pill status-pill--${state}`}>
      <span aria-hidden="true" />
      {label}
    </span>
  );
}

function Metric({ label, value, tone = 'default' }) {
  return (
    <div className={`metric metric--${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function App() {
  const {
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
    labels,
    samplesPerLabel,
    labelCounts,
    datasetStatus,
    prediction,
    stats,
    startCamera,
    stopCamera,
    toggleRecording,
    setOutputMode,
    setRenderMode,
    setActiveLabel,
    exportDataset,
  } = useMotionTracking();
  const activeCount = labelCounts[activeLabel] ?? 0;
  const isActiveLabelComplete = activeCount >= samplesPerLabel;

  return (
    <main className="app-shell">
      <section className="tracker">
        <div className={`camera-stage camera-stage--${outputMode}`}>
          <video ref={videoRef} className="camera-video" playsInline muted />
          <canvas ref={canvasRef} className="tracking-canvas" />
          {!isCameraActive && (
            <div className="empty-state">
              <ScanFace size={52} strokeWidth={1.6} />
              <h1>Smile Motion Tracker</h1>
              <p>Камера строит зеленую сетку точек на лице и руках, а движение сразу превращается в признаки для будущей AI-модели.</p>
              <button className="primary-action" onClick={startCamera}>
                <Camera size={18} />
                Включить камеру
              </button>
            </div>
          )}
          {isCameraActive && !isReady && (
            <div className="loading-banner">
              <span aria-hidden="true" />
              {modelStatus}
            </div>
          )}
          {error && <div className="error-banner">{error}</div>}
        </div>

        <aside className="control-panel">
          <div className="brand-row">
            <div className="brand-mark">
              <Sparkles size={22} />
            </div>
            <div>
              <h2>Live Capture</h2>
              <p>AR masks + call games</p>
            </div>
          </div>

          <div className="status-grid">
            <StatusPill label={isReady ? 'Vision model' : modelStatus} state={isReady ? 'ok' : 'wait'} />
            <StatusPill label="Camera" state={isCameraActive ? 'ok' : 'wait'} />
            <StatusPill label="Tracking" state={isTracking ? 'ok' : 'wait'} />
            <StatusPill label={processedStreamStatus} state={isCameraActive ? 'ok' : 'wait'} />
          </div>

          <div className="metrics-grid">
            <Metric label="Лицо" value={stats.facePoints} tone="green" />
            <Metric label="Руки" value={stats.handPoints} tone="green" />
            <Metric label="Движение" value={`${stats.motionScore}%`} />
            <Metric label="FPS" value={stats.fps} />
            <Metric label="Dataset" value={stats.samples} />
          </div>

          <div className="effect-panel">
            <div className="ai-card__header">
              <Monitor size={20} />
              <h3>Формат звонка</h3>
            </div>
            <div className="format-switch">
              <button
                className={outputMode === 'landscape' ? 'format-button format-button--active' : 'format-button'}
                onClick={() => setOutputMode('landscape')}
              >
                <Monitor size={17} />
                16:9
              </button>
              <button
                className={outputMode === 'portrait' ? 'format-button format-button--active' : 'format-button'}
                onClick={() => setOutputMode('portrait')}
              >
                <Smartphone size={17} />
                9:16
              </button>
            </div>
            <div className="format-switch">
              <button
                className={renderMode === 'pointsOnly' ? 'format-button format-button--active' : 'format-button'}
                onClick={() => setRenderMode('pointsOnly')}
              >
                Точки
              </button>
              <button
                className={renderMode === 'cameraPoints' ? 'format-button format-button--active' : 'format-button'}
                onClick={() => setRenderMode('cameraPoints')}
              >
                Камера + точки
              </button>
            </div>
            <div className="effect-list">
              <span>Neon Face Mask</span>
              <strong>on</strong>
              <span>Face / brows / tongue points</span>
              <strong>on</strong>
              <span>Output Stream</span>
              <strong>{isCameraActive ? 'ready' : 'idle'}</strong>
              <span>Render Mode</span>
              <strong>{renderMode === 'pointsOnly' ? 'points' : 'camera'}</strong>
            </div>
          </div>

          <div className="training-panel">
            <div className="ai-card__header">
              <Brain size={20} />
              <h3>Обучение жестов</h3>
            </div>
            <p className="dataset-status">{datasetStatus}</p>
            <div className="label-grid">
              {labels.map((label) => (
                <button
                  className={label === activeLabel ? 'label-button label-button--active' : 'label-button'}
                  key={label}
                  onClick={() => setActiveLabel(label)}
                >
                  <span>{label}</span>
                  <strong>
                    {labelCounts[label] ?? 0}/{samplesPerLabel}
                  </strong>
                </button>
              ))}
            </div>
            <div className="progress-track" aria-label={`Прогресс ${activeLabel}`}>
              <span style={{ width: `${Math.min(100, Math.round((activeCount / samplesPerLabel) * 100))}%` }} />
            </div>
            <div className="prediction-row">
              <span>Сейчас похоже на</span>
              <strong>{prediction.label}</strong>
              <em>{prediction.confidence}%</em>
            </div>
          </div>

          <div className="ai-card">
            <div className="ai-card__header">
              <CircleDot size={20} />
              <h3>AI draft</h3>
            </div>
            <p>
              Сейчас модуль собирает нормализованные точки, скорость движения и временные кадры. Позже сюда можно добавить классы жестов, запись датасета и обучение прямо в браузере.
            </p>
            <div className="sample-row">
              <span>Samples</span>
              <strong>{stats.samples}</strong>
            </div>
          </div>

          <div className="actions">
            <button onClick={isCameraActive ? stopCamera : startCamera}>
              <Video size={18} />
              {isCameraActive ? 'Остановить' : 'Запустить'}
            </button>
            <button onClick={toggleRecording} disabled={!isCameraActive || isActiveLabelComplete}>
              <Hand size={18} />
              {isActiveLabelComplete
                ? `Готово: ${activeLabel}`
                : isRecording
                  ? `Пауза: ${activeLabel}`
                  : `Запись: ${activeLabel}`}
            </button>
            <button onClick={exportDataset} disabled={stats.samples === 0}>
              <Download size={18} />
              Экспорт JSON
            </button>
          </div>
        </aside>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
