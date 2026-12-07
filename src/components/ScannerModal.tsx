// ===== Сканер посадочных талонов: камера с автофокусом, фото, ручной ввод =====
import { useCallback, useEffect, useRef, useState } from 'react';
import type { BarcodeFormat, DecodeHintType } from '@zxing/library';
import type { BrowserMultiFormatReader } from '@zxing/browser';
import { createBarcodeDecoder } from '../data/barcodeDecode';

type Hints = Map<DecodeHintType, unknown>;

type Status =
  | { t: 'starting' }
  | { t: 'scanning' }
  | { t: 'ok' }
  | { t: 'error'; text: string }
  | { t: 'photo'; text: string }
  | { t: 'manual' };

interface Capabilities {
  torch?: boolean;
  zoom?: { min: number; max: number; step: number };
  focusMode?: string[];
  exposureMode?: string[];
  whiteBalanceMode?: string[];
}

interface AdvancedTrackConstraint {
  focusMode?: string;
  pointsOfInterest?: Array<{ x: number; y: number }>;
  exposureMode?: string;
  whiteBalanceMode?: string;
  torch?: boolean;
  zoom?: number;
}

interface NativeBarcodeDetector {
  detect: (src: Blob | ImageBitmap) => Promise<Array<{ rawValue: string }>>;
}

function beep900(): void {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 900;
    gain.gain.value = 0.2;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    setTimeout(() => ctx.close().catch(() => undefined), 500);
  } catch {
    /* без звука */
  }
}

function applyTrackConstraint(track: MediaStreamTrack, c: AdvancedTrackConstraint): void {
  void track
    .applyConstraints({ advanced: [c] } as unknown as MediaTrackConstraints)
    .catch(() => undefined);
}

// Запасной путь открытия фото через <img>, если createImageBitmap не справился
function bitmapViaImg(file: File): Promise<ImageBitmap> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      createImageBitmap(img)
        .then(resolve, reject)
        .finally(() => URL.revokeObjectURL(url));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('img'));
    };
    img.src = url;
  });
}

export default function ScannerModal({
  open,
  onClose,
  onScan,
}: {
  open: boolean;
  onClose: () => void;
  onScan: (text: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const readerRef = useRef<BrowserMultiFormatReader | null>(null);
  const controlsRef = useRef<{ stop: () => void } | null>(null);
  const devicesRef = useRef<MediaDeviceInfo[]>([]);
  const deviceIdxRef = useRef(0);
  const afTimerRef = useRef<number | null>(null);

  const [status, setStatus] = useState<Status>({ t: 'starting' });
  const [flash, setFlash] = useState(false);
  const [canTorch, setCanTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const [zoomMax, setZoomMax] = useState(1);
  const [manualValue, setManualValue] = useState('');

  const stopAll = useCallback(() => {
    if (afTimerRef.current !== null) {
      clearInterval(afTimerRef.current);
      afTimerRef.current = null;
    }
    try {
      controlsRef.current?.stop();
    } catch {
      /* уже остановлено */
    }
    controlsRef.current = null;
    readerRef.current = null;
    const video = videoRef.current;
    const stream = video?.srcObject as MediaStream | null;
    stream?.getTracks().forEach((t) => t.stop());
    if (video) video.srcObject = null;
  }, []);

  const handleSuccess = useCallback(
    (text: string) => {
      setStatus({ t: 'ok' });
      setFlash(true);
      try {
        navigator.vibrate?.(80);
      } catch {
        /* без вибрации */
      }
      beep900();
      setTimeout(() => {
        setFlash(false);
        stopAll();
        onScan(text);
      }, 350);
    },
    [onScan, stopAll]
  );

  // Агрессивный автофокус: непрерывный режим + импульсный single-shot по центру кадра
  const startAggressiveFocus = useCallback((track: MediaStreamTrack) => {
    if (afTimerRef.current !== null) {
      clearInterval(afTimerRef.current);
      afTimerRef.current = null;
    }
    let caps: Capabilities | undefined;
    try {
      caps = (track.getCapabilities?.() ?? undefined) as unknown as Capabilities | undefined;
    } catch {
      caps = undefined;
    }
    const modes = caps?.focusMode || [];
    const center = [{ x: 0.5, y: 0.5 }];
    if (modes.includes('continuous')) {
      applyTrackConstraint(track, { focusMode: 'continuous', pointsOfInterest: center });
    }
    if ((caps?.exposureMode || []).includes('continuous')) {
      applyTrackConstraint(track, { exposureMode: 'continuous' });
    }
    if ((caps?.whiteBalanceMode || []).includes('continuous')) {
      applyTrackConstraint(track, { whiteBalanceMode: 'continuous' });
    }
    if (modes.includes('single-shot') || modes.length === 0) {
      // Импульсная перефокусировка — камера «охотится» за кодом
      afTimerRef.current = window.setInterval(() => {
        applyTrackConstraint(track, { focusMode: 'single-shot', pointsOfInterest: center });
      }, 1200);
    }
  }, []);

  const startCamera = useCallback(async () => {
    if (!open || status.t === 'ok') return;
    setStatus({ t: 'starting' });
    setTorchOn(false);
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('нет getUserMedia — нужен HTTPS или localhost');
      }
      const [{ BrowserMultiFormatReader }, zx] = await Promise.all([
        import('@zxing/browser'),
        import('@zxing/library'),
      ]);
      const hints: Hints = new Map();
      hints.set(zx.DecodeHintType.TRY_HARDER, true);
      hints.set(zx.DecodeHintType.POSSIBLE_FORMATS, [
        zx.BarcodeFormat.QR_CODE,
        zx.BarcodeFormat.PDF_417,
        zx.BarcodeFormat.DATA_MATRIX,
        zx.BarcodeFormat.AZTEC,
        zx.BarcodeFormat.CODE_128,
      ] as BarcodeFormat[]);
      const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
      readerRef.current = reader;

      const devices = await BrowserMultiFormatReader.listVideoInputDevices();
      devicesRef.current = devices;
      if (deviceIdxRef.current >= devices.length) deviceIdxRef.current = 0;
      const chosen = devices[deviceIdxRef.current];

      const base: MediaStreamConstraints = {
        video: {
          width: { ideal: 1920 },
          height: { ideal: 1080 },
          frameRate: { ideal: 30 },
          facingMode: { ideal: 'environment' },
          ...(chosen ? { deviceId: { exact: chosen.deviceId } } : {}),
        },
      };

      const videoEl = videoRef.current;
      if (!videoEl) return;
      const controls = await reader.decodeFromConstraints(base, videoEl, (result) => {
        if (result) handleSuccess(result.getText());
      });
      controlsRef.current = { stop: () => controls.stop() };
      setStatus({ t: 'scanning' });

      const stream = videoEl.srcObject as MediaStream | null;
      const track = stream?.getVideoTracks()[0];
      if (track) {
        startAggressiveFocus(track);
        try {
          const caps = (await track.getCapabilities?.()) as unknown as Capabilities | undefined;
          if (caps?.torch) setCanTorch(true);
          setZoomMax(caps?.zoom?.max || 1);
          setZoom(null);
        } catch {
          /* возможности не поддерживаются */
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStatus({
        t: 'error',
        text:
          msg.includes('Permission') || msg.includes('NotAllowed') || msg.includes('secure')
            ? 'Нет доступа к камере. Разрешите доступ в браузере; на телефоне откройте приложение по HTTPS (npm run dev:https).'
            : 'Камера не работает на этом устройстве. Используйте «Из фото» или ручной ввод.',
      });
    }
  }, [open, status.t, handleSuccess, startAggressiveFocus]);

  useEffect(() => {
    if (!open) {
      stopAll();
      setStatus({ t: 'starting' });
      setManualValue('');
      setCanTorch(false);
      setTorchOn(false);
      setZoom(null);
      setZoomMax(1);
      deviceIdxRef.current = 0;
      return;
    }
    void startCamera();
    return () => stopAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const switchCamera = () => {
    stopAll();
    deviceIdxRef.current = (deviceIdxRef.current + 1) % Math.max(devicesRef.current.length, 1);
    setStatus({ t: 'starting' });
    setTimeout(() => void startCamera(), 60);
  };

  const toggleTorch = async () => {
    const video = videoRef.current;
    const stream = video?.srcObject as MediaStream | null;
    const track = stream?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      applyTrackConstraint(track, { torch: next });
      setTorchOn(next);
    } catch {
      setCanTorch(false);
    }
  };

  const applyZoom = async (v: number) => {
    setZoom(v);
    const video = videoRef.current;
    const stream = video?.srcObject as MediaStream | null;
    const track = stream?.getVideoTracks()[0];
    if (!track) return;
    applyTrackConstraint(track, { zoom: v });
  };

  // ---------- Декодирование фото ----------
  const decodePhoto = async (file: File) => {
    setStatus({ t: 'photo', text: 'Читаем фото…' });
    try {
      // 1. Нативный детектор браузера (Android/Chrome) — самый надёжный
      const Det = (window as unknown as { BarcodeDetector?: new (o?: { formats?: string[] }) => NativeBarcodeDetector })
        .BarcodeDetector;
      if (Det) {
        try {
          const det = new Det({
            formats: ['pdf417', 'qr_code', 'data_matrix', 'aztec', 'code_128', 'code_39', 'ean_13', 'itf'],
          });
          const found = await det.detect(file);
          const hit = found.find((f) => f.rawValue);
          if (hit) {
            handleSuccess(hit.rawValue);
            return;
          }
        } catch {
          /* нативный не справился — идём в пиксельный пайплайн */
        }
      }

      // 2. Открываем изображение (createImageBitmap → запасной <img>)
      let bitmap: ImageBitmap;
      try {
        bitmap = await createImageBitmap(file);
      } catch {
        bitmap = await bitmapViaImg(file);
      }
      const w0 = bitmap.width;
      const h0 = bitmap.height;
      const long = Math.max(w0, h0);

      // 3. Пиксельный пайплайн: масштабы × повороты × кропы
      const decoder = await createBarcodeDecoder();
      const targets: number[] = [Math.min(long, 4000), 2400, 1800, 1300, 900, 600];
      if (long < 900) targets.unshift(long * 3, long * 2);
      const seen = new Set<number>();
      const scales: Array<{ w: number; h: number }> = [];
      for (const t of targets) {
        const tt = Math.max(200, Math.round(t));
        if (seen.has(tt)) continue;
        seen.add(tt);
        const k = tt / long;
        scales.push({ w: Math.max(1, Math.round(w0 * k)), h: Math.max(1, Math.round(h0 * k)) });
      }

      const rotations = [0, 90, 180, 270];
      const crops = [1, 0.7, 0.5];
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('canvas недоступен');

      const plan: Array<{ w: number; h: number; rot: number; crop: number }> = [];
      for (const s of scales) {
        for (const rot of rotations) {
          for (const crop of crops) plan.push({ w: s.w, h: s.h, rot, crop });
        }
      }

      for (let i = 0; i < plan.length; i++) {
        const a = plan[i];
        if (i % 4 === 0) setStatus({ t: 'photo', text: `Ищем код на фото… (${i + 1}/${plan.length})` });
        const cw = Math.max(1, Math.round(a.w * a.crop));
        const ch = Math.max(1, Math.round(a.h * a.crop));
        canvas.width = cw;
        canvas.height = ch;
        ctx.save();
        ctx.translate(cw / 2, ch / 2);
        ctx.rotate((a.rot * Math.PI) / 180);
        ctx.drawImage(bitmap, -a.w / 2, -a.h / 2, a.w, a.h);
        ctx.restore();
        const data = ctx.getImageData(0, 0, cw, ch);
        const text = decoder(data);
        if (text) {
          handleSuccess(text);
          return;
        }
        await new Promise((r) => setTimeout(r, 0));
      }
      setStatus({
        t: 'photo',
        text: 'Код на фото не найден. Сфотографируйте код крупнее, ровнее и без бликов — или введите вручную.',
      });
    } catch {
      setStatus({
        t: 'photo',
        text: 'Браузер не смог обработать это фото (формат не поддерживается). Переснимите в JPG или введите код вручную.',
      });
    }
  };

  const manualSubmit = () => {
    const v = manualValue.trim();
    if (!v) return;
    stopAll();
    onScan(v);
  };

  if (!open) return null;

  const statusText =
    status.t === 'starting'
      ? 'Запускаем камеру…'
      : status.t === 'scanning'
        ? 'Наведите камеру на код'
        : status.t === 'ok'
          ? '✓ Код считан'
          : status.t === 'error'
            ? status.text
            : status.t === 'photo'
              ? status.text
              : '';

  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-black">
      <div className="flex items-center justify-between px-4 pt-4 pb-2">
        <div>
          <div className="text-[17px] font-bold text-white">Скан кода</div>
          <div className="text-[12px] text-gray-400">Основная камера · автофокус · фото · вручную</div>
        </div>
        <button
          type="button"
          onClick={() => {
            stopAll();
            onClose();
          }}
          className="rounded-xl bg-gray-900/80 px-3 py-2 text-[14px] font-bold text-gray-200"
        >
          Закрыть
        </button>
      </div>

      <div className="relative flex-1 overflow-hidden">
        <video ref={videoRef} autoPlay muted playsInline className="h-full w-full object-cover" />
        {/* Квадратик-видоискатель с уголками и лучом */}
        {status.t === 'scanning' && (
          <>
            <div className="pointer-events-none absolute left-1/2 top-1/2 h-[62vmin] w-[62vmin] max-h-[320px] max-w-[320px] -translate-x-1/2 -translate-y-1/2">
              <div className="absolute left-0 top-0 h-8 w-8 rounded-tl-xl border-l-4 border-t-4 border-emerald-400" />
              <div className="absolute right-0 top-0 h-8 w-8 rounded-tr-xl border-r-4 border-t-4 border-emerald-400" />
              <div className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-xl border-b-4 border-l-4 border-emerald-400" />
              <div className="absolute bottom-0 right-0 h-8 w-8 rounded-br-xl border-b-4 border-r-4 border-emerald-400" />
              <div className="scanner-beam absolute inset-x-2 h-0.5 bg-emerald-300 shadow-[0_0_16px_4px_rgba(52,211,153,0.7)]" />
            </div>
            <div className="scanner-ring pointer-events-none absolute inset-6 rounded-3xl border border-emerald-400/30" />
          </>
        )}
        {flash && <div className="scan-flash pointer-events-none absolute inset-0 bg-emerald-400/60" />}
        {status.t !== 'ok' && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent p-4">
            <div
              className={
                status.t === 'error'
                  ? 'text-[14px] font-semibold text-rose-300'
                  : status.t === 'photo'
                    ? 'text-[14px] font-semibold text-amber-300'
                    : 'text-[14px] font-semibold text-emerald-300'
              }
            >
              {statusText}
            </div>
            {status.t === 'error' && (
              <button
                type="button"
                onClick={() => {
                  setStatus({ t: 'starting' });
                  void startCamera();
                }}
                className="mt-2 rounded-xl bg-gray-800 px-4 py-2 text-[14px] font-bold text-gray-100"
              >
                Повторить
              </button>
            )}
          </div>
        )}
      </div>

      {status.t === 'manual' ? (
        <div className="bg-gray-950 p-4">
          <input
            className="field-input font-mono text-[14px]"
            placeholder="Код вручную (сканер-пистолет тоже пишет сюда)"
            value={manualValue}
            autoFocus
            onChange={(e) => setManualValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') manualSubmit();
            }}
          />
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onClick={manualSubmit}
              className="flex-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-[15px] font-bold text-white"
            >
              ОК
            </button>
            <button
              type="button"
              onClick={() => setStatus({ t: 'starting' })}
              className="rounded-xl bg-gray-800 px-4 py-2.5 text-[15px] font-bold text-gray-200"
            >
              К камере
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-gray-950 p-3 pb-6">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={switchCamera}
              className="flex-1 rounded-xl bg-gray-800 px-2 py-3 text-[14px] font-bold text-gray-100"
            >
              🔄 Сменить камеру
            </button>
            <label className="flex-1 cursor-pointer rounded-xl bg-gray-800 px-2 py-3 text-center text-[14px] font-bold text-gray-100">
              🖼 Из фото
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void decodePhoto(f);
                  e.currentTarget.value = '';
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => setStatus({ t: 'manual' })}
              className="flex-1 rounded-xl bg-gray-800 px-2 py-3 text-[14px] font-bold text-gray-100"
            >
              ⌨️ Вручную
            </button>
          </div>
          {(canTorch || zoomMax > 1) && (
            <div className="mt-2 flex items-center gap-3">
              {canTorch && (
                <button
                  type="button"
                  onClick={() => void toggleTorch()}
                  className={
                    'rounded-xl px-3 py-2 text-[14px] font-bold ' +
                    (torchOn ? 'bg-amber-400 text-gray-950' : 'bg-gray-800 text-gray-100')
                  }
                >
                  🔦
                </button>
              )}
              {zoomMax > 1 && (
                <input
                  type="range"
                  min={1}
                  max={zoomMax}
                  step={0.1}
                  value={zoom ?? 1}
                  onChange={(e) => void applyZoom(Number(e.target.value))}
                  className="w-full accent-emerald-400"
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
