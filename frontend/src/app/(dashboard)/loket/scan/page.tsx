'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertBanner, Button, Card, StatusBadge } from '@/components/ui';
import { useQueueStore } from '@/features/queue/store/QueueContext';
import type { BookingQueueRecord } from '@/features/queue/types/queue.types';
import { usePageSearchListener } from '@/lib/usePageSearch';

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
}

export default function LoketScanQrPage() {
  const { bookings, checkInBooking } = useQueueStore();

  const [codeInput, setCodeInput] = useState('');
  const [scannedCode, setScannedCode] = useState('');
  const [autoCheckIn, setAutoCheckIn] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [recentScans, setRecentScans] = useState<Array<{ code: string; name: string; time: string }>>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  usePageSearchListener(
    useCallback((q) => {
      setCodeInput(q);
      if (q.trim()) setScannedCode(q.trim());
    }, []),
  );

  const matchedBooking: BookingQueueRecord | null = useMemo(() => {
    const clean = scannedCode.trim().toLowerCase();
    if (!clean) return null;
    return (
      bookings.find(
        (b) =>
          b.bookingCode.toLowerCase() === clean ||
          b.queueCode.toLowerCase() === clean ||
          b.id.toLowerCase() === clean,
      ) || null
    );
  }, [bookings, scannedCode]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const processScannedValue = useCallback(
    (rawValue: string) => {
      const clean = rawValue.trim();
      if (!clean) return;
      setCodeInput(clean);
      setScannedCode(clean);

      const found = bookings.find(
        (b) =>
          b.bookingCode.toLowerCase() === clean.toLowerCase() ||
          b.queueCode.toLowerCase() === clean.toLowerCase() ||
          b.id.toLowerCase() === clean.toLowerCase(),
      );

      if (!found) {
        setStatusNotice({
          type: 'error',
          text: `Kode "${clean}" tidak ditemukan di daftar booking aktif.`,
        });
        return;
      }

      if (found.bookingStatus === 'CANCELLED') {
        setStatusNotice({
          type: 'error',
          text: `Booking ${found.bookingCode} (${found.patientName}) sudah dibatalkan.`,
        });
        return;
      }

      if (found.bookingStatus === 'CONFIRMED') {
        setStatusNotice({
          type: 'info',
          text: `${found.queueCode} (${found.patientName}) sudah berstatus Check-In.`,
        });
        return;
      }

      if (autoCheckIn) {
        checkInBooking(found.id);
        setStatusNotice({
          type: 'success',
          text: `Check-In otomatis berhasil untuk ${found.queueCode} (${found.patientName}).`,
        });
        setRecentScans((prev) => [
          {
            code: found.queueCode,
            name: found.patientName,
            time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
          },
          ...prev.slice(0, 5),
        ]);
      } else {
        setStatusNotice({
          type: 'info',
          text: `Data ditemukan: ${found.queueCode} (${found.patientName}). Klik Konfirmasi Check-In.`,
        });
      }
    },
    [autoCheckIn, bookings, checkInBooking],
  );

  async function startCamera() {
    setCameraError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Browser tidak mendukung akses kamera. Gunakan scanner USB atau input kode manual.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch {
      setCameraError('Izin kamera ditolak atau kamera tidak ditemukan. Gunakan input kode di sebelah kanan.');
    }
  }

  useEffect(() => {
    if (!cameraActive) return;

    const DetectorCtor = (window as unknown as { BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike }).BarcodeDetector;
    if (!DetectorCtor) {
      setCameraError('Auto-deteksi QR kamera belum didukung di browser ini. Gunakan scanner USB atau input kode.');
      return;
    }

    const detector = new DetectorCtor({ formats: ['qr_code'] });
    const timer = window.setInterval(async () => {
      if (!videoRef.current || videoRef.current.readyState < 2) return;
      try {
        const results = await detector.detect(videoRef.current);
        const val = results[0]?.rawValue;
        if (val && val !== scannedCode) {
          processScannedValue(val);
        }
      } catch {
        // Ignore single-frame detection errors
      }
    }, 550);

    return () => window.clearInterval(timer);
  }, [cameraActive, processScannedValue, scannedCode]);

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    processScannedValue(codeInput);
  }

  function handleConfirmCheckIn() {
    if (!matchedBooking || matchedBooking.bookingStatus !== 'BOOKED') return;
    checkInBooking(matchedBooking.id);
    setStatusNotice({
      type: 'success',
      text: `Check-In berhasil untuk ${matchedBooking.queueCode} (${matchedBooking.patientName}).`,
    });
    setRecentScans((prev) => [
      {
        code: matchedBooking.queueCode,
        name: matchedBooking.patientName,
        time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      },
      ...prev.slice(0, 5),
    ]);
    setCodeInput('');
    inputRef.current?.focus();
  }

  const pendingBookings = useMemo(
    () => bookings.filter((b) => b.bookingStatus === 'BOOKED'),
    [bookings],
  );

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.05fr_1fr]">
      {/* Left: Camera & Scanner Input */}
      <Card className="border-[1.5px] border-slate-200 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="m-0 text-base font-extrabold text-slate-900">Scanner QR Check-In</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Arahkan QR tiket booking ke kamera atau gunakan scanner barcode USB.
            </p>
          </div>
          <Button
            type="button"
            variant={cameraActive ? 'danger' : 'primary'}
            size="sm"
            onClick={cameraActive ? stopCamera : startCamera}
          >
            {cameraActive ? 'Matikan Kamera' : 'Aktifkan Kamera QR'}
          </Button>
        </div>

        {/* Camera Viewport */}
        <div className="relative mt-4 flex h-[250px] items-center justify-center overflow-hidden rounded-2xl border-[1.5px] border-dashed border-slate-300 bg-slate-950">
          <video
            ref={videoRef}
            muted
            playsInline
            style={{ transform: 'scaleX(-1)' }}
            className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
          />
          {!cameraActive && (
            <div className="px-6 text-center text-slate-300">
              <svg
                width="42"
                height="42"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                className="mx-auto mb-2.5 text-teal-400"
                aria-hidden="true"
              >
                <rect x="3" y="3" width="7" height="7" rx="1" />
                <rect x="14" y="3" width="7" height="7" rx="1" />
                <rect x="3" y="14" width="7" height="7" rx="1" />
                <path d="M14 14h3v3h-3zM19 14h2v2h-2zM14 19h2v2h-2zM18 18h3v3h-3z" />
              </svg>
              <div className="text-sm font-bold text-white">Kamera QR Belum Aktif</div>
              <p className="mt-1 text-xs text-slate-400">
                Klik &ldquo;Aktifkan Kamera QR&rdquo; atau scan/ketik kode booking di bawah ini.
              </p>
            </div>
          )}
          {cameraActive && (
            <div
              className="pointer-events-none absolute inset-6 rounded-2xl border-2 border-teal-400/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.35)]"
              aria-hidden="true"
            />
          )}
        </div>

        {cameraError && (
          <div className="mt-3">
            <AlertBanner tone="error">{cameraError}</AlertBanner>
          </div>
        )}

        {/* Hardware USB Scanner / Manual Code Input */}
        <form onSubmit={handleManualSubmit} className="mt-4 flex flex-col gap-3">
          <div className="dash-field">
            <label htmlFor="qr-code-input">Kode Booking / Nomor Antrean (Scanner USB / Manual)</label>
            <div className="flex gap-2">
              <input
                ref={inputRef}
                id="qr-code-input"
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                placeholder="Contoh: BK-20261203-1024 atau DZ-01"
                className="dash-input flex-1"
                autoFocus
              />
              <Button type="submit" variant="primary" size="md">
                Cari
              </Button>
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={autoCheckIn}
              onChange={(e) => setAutoCheckIn(e.target.checked)}
              className="h-4 w-4 accent-teal-600"
            />
            <span>Otomatis Check-In saat QR berhasil terbaca</span>
          </label>
        </form>
      </Card>

      {/* Right: Verification Result & Pending Queue */}
      <div className="flex flex-col gap-4">
        <Card className="border-[1.5px] border-slate-200 p-5">
          <h2 className="m-0 text-base font-extrabold text-slate-900">Hasil Verifikasi Check-In</h2>

          {statusNotice && (
            <div className="mt-3">
              <AlertBanner
                tone={
                  statusNotice.type === 'error'
                    ? 'error'
                    : statusNotice.type === 'success'
                      ? 'success'
                      : 'info'
                }
              >
                {statusNotice.text}
              </AlertBanner>
            </div>
          )}

          {!matchedBooking ? (
            <div className="mt-4 rounded-xl border-[1.5px] border-dashed border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs font-medium text-slate-500">
              Belum ada kode booking yang dipindai. Scan QR atau pilih dari antrean menunggu di bawah.
            </div>
          ) : (
            <div className="mt-4 flex flex-col gap-3">
              <div className="flex items-center justify-between rounded-xl border-[1.5px] border-teal-600 bg-teal-50/40 px-4 py-3">
                <div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {matchedBooking.patientName}
                  </div>
                  <div className="text-xs font-semibold text-slate-500">
                    {matchedBooking.bookingCode} &bull; RM {matchedBooking.medicalRecordNo}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge tone={matchedBooking.patientType === 'VIP' ? 'amber' : 'teal'} size="sm">
                    {matchedBooking.patientType}
                  </StatusBadge>
                  <StatusBadge tone="teal" size="md">
                    {matchedBooking.queueCode}
                  </StatusBadge>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                <div>
                  <span className="text-slate-400">Poliklinik</span>
                  <div className="font-bold text-slate-800">{matchedBooking.polyclinicName}</div>
                </div>
                <div>
                  <span className="text-slate-400">Dokter</span>
                  <div className="font-bold text-slate-800">{matchedBooking.doctorName}</div>
                </div>
                <div>
                  <span className="text-slate-400">Jadwal</span>
                  <div className="font-bold text-slate-800">
                    {matchedBooking.visitDate} &bull; {matchedBooking.sessionName}
                  </div>
                </div>
                <div>
                  <span className="text-slate-400">Status</span>
                  <div className="font-bold text-teal-700">{matchedBooking.bookingStatus}</div>
                </div>
              </div>

              <Button
                type="button"
                variant="primary"
                size="md"
                fullWidth
                disabled={matchedBooking.bookingStatus !== 'BOOKED'}
                onClick={handleConfirmCheckIn}
              >
                {matchedBooking.bookingStatus === 'BOOKED'
                  ? `Konfirmasi Check-In (${matchedBooking.queueCode})`
                  : matchedBooking.bookingStatus === 'CONFIRMED'
                    ? 'Sudah Check-In'
                    : 'Booking Dibatalkan'}
              </Button>
            </div>
          )}
        </Card>

        {/* Quick Pick from BOOKED queue + Recent Scans */}
        <Card className="border-[1.5px] border-slate-200 p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="m-0 text-sm font-extrabold text-slate-900">
              Menunggu Check-In ({pendingBookings.length})
            </h3>
            {recentScans.length > 0 && (
              <span className="text-[11px] font-bold text-teal-700">
                {recentScans.length} baru discan
              </span>
            )}
          </div>

          {pendingBookings.length === 0 ? (
            <div className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-400">
              Tidak ada pasien berstatus BOOKED saat ini.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {pendingBookings.slice(0, 5).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => processScannedValue(b.bookingCode)}
                  className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition-colors hover:border-teal-400 hover:bg-teal-50/30"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-bold text-slate-900">{b.patientName}</div>
                    <div className="text-[11px] text-slate-500">
                      {b.bookingCode} &bull; {b.polyclinicName}
                    </div>
                  </div>
                  <StatusBadge tone="teal" size="sm">
                    {b.queueCode}
                  </StatusBadge>
                </button>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
