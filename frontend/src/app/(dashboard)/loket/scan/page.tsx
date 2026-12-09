'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertBanner, Button, Card, StatusBadge, useToast } from '@/components/ui';
import { useQueueStore } from '@/features/queue/store/QueueContext';
import jsQR from 'jsqr';
import type { BookingQueueRecord, CheckInPatientInput } from '@/features/queue/types/queue.types';
import { CheckInPatientModal } from '@/features/queue/components/CheckInPatientModal';
import { isCheckInExpired } from '@/features/queue/utils/patientValidation';
import { usePageSearchListener } from '@/lib/usePageSearch';
import { apiRequest } from '@/lib/apiClient';

export default function LoketScanQrPage() {
  const { bookings, operatorCounter, queueStatus, checkInBooking, refreshBookings } = useQueueStore();
  const { showToast } = useToast();

  const [codeInput, setCodeInput] = useState('');
  const [foundTicket, setFoundTicket] = useState<BookingQueueRecord | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [identityTarget, setIdentityTarget] = useState<BookingQueueRecord | null>(null);
  const checkInPending = useRef(false);
  const lookupPending = useRef(false);
  const lastCameraCode = useRef('');
  const lastCameraReadAt = useRef(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const [recentScans, setRecentScans] = useState<Array<{ code: string; name: string; time: string }>>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cameraRequest = useRef(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  usePageSearchListener(
    useCallback((q) => {
      setCodeInput(q);
    }, []),
  );

  const matchedBooking = foundTicket && (bookings.find((b) => b.id === foundTicket.id) ?? foundTicket);
  const wrongCounter = Boolean(operatorCounter && matchedBooking?.counterNumber && matchedBooking.counterNumber !== operatorCounter);

  const confirmCheckIn = useCallback(async (booking: BookingQueueRecord, options: { patient?: CheckInPatientInput; scannedCode?: string } = {}) => {
    if (checkInPending.current) return false;
    if (booking.identityPending && !options.patient && !options.scannedCode && !isCheckInExpired(booking)) {
      setIdentityTarget(booking);
      setStatusNotice(null);
      return false;
    }
    checkInPending.current = true;
    setCheckingIn(true);
    setStatusNotice({ type: 'info', text: 'Memproses check-in…' });
    const saved = await checkInBooking(booking.id, operatorCounter ?? booking.counterNumber, options);
    checkInPending.current = false;
    setCheckingIn(false);
    if (!saved) {
      setStatusNotice({ type: 'error', text: 'Check-in gagal. Periksa daftar antrean sebelum mencoba lagi.' });
      return false;
    }
    setStatusNotice(null);
    if (saved === 'checked-in') {
      setRecentScans((prev) => [{
        code: booking.queueCode,
        name: booking.patientName,
        time: new Date().toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }),
      }, ...prev.slice(0, 5)]);
    }
    setCodeInput('');
    inputRef.current?.focus();
    return true;
  }, [checkInBooking, operatorCounter]);

  const stopCamera = useCallback(() => {
    cameraRequest.current++;
    lastCameraCode.current = '';
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const processBookingCode = useCallback(
    async (rawValue: string, fromCamera = false) => {
      const clean = rawValue.trim();
      if (!clean || identityTarget || checkInPending.current || lookupPending.current) return;
      setCodeInput(clean);
      setFoundTicket(null);

      lookupPending.current = true;
      setStatusNotice({ type: 'info', text: 'Memeriksa tiket…' });
      let found: BookingQueueRecord | null = null;
      try {
        const result = await apiRequest<{ booking: BookingQueueRecord | null }>(`/queue/bookings/lookup?code=${encodeURIComponent(clean)}`);
        found = result.booking;
        if (fromCamera && found?.bookingCode !== clean) found = null;
        if (!found && !fromCamera) {
          const state = await refreshBookings();
          if (!state) throw new Error('Daftar antrean tidak tersedia');
          const matches = state.filter((b) => b.queueCode.toLowerCase() === clean.toLowerCase() && b.bookingStatus === 'BOOKED');
          if (matches.length === 1) found = matches[0];
        }
      } catch {
        setStatusNotice({ type: 'error', text: 'Tiket belum dapat diperiksa. Periksa koneksi lalu coba lagi.' });
        return;
      } finally {
        lookupPending.current = false;
      }

      if (!found) {
        setStatusNotice({
          type: 'error',
          text: fromCamera ? 'QR ini tidak cocok dengan tiket booking RS Prima.'
            : 'Kode tidak ditemukan atau cocok dengan beberapa antrean. Gunakan kode booking unik.',
        });
        return;
      }

      setFoundTicket(found);

      if (operatorCounter && found.counterNumber && found.counterNumber !== operatorCounter) {
        setStatusNotice({ type: 'info', text: `Arahkan antrean ${found.queueCode} ke ${found.counterNumber}.` });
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
        setStatusNotice(null);
        showToast(`Antrean ${found.queueCode} sudah check-in.`, { module: 'Check-In', tone: 'info' });
        return;
      }

      if (fromCamera) {
        void confirmCheckIn(found, { scannedCode: clean });
      } else {
        setStatusNotice({
          type: 'info',
          text: `Tiket ${found.queueCode} (${found.patientName}) ditemukan.`,
        });
      }
    },
    [confirmCheckIn, identityTarget, operatorCounter, refreshBookings, showToast],
  );

  async function startCamera() {
    setCameraError(null);
    if (!window.isSecureContext) {
      setCameraError('Kamera memerlukan alamat HTTPS. Buka gambar QR, pakai scanner USB, atau masukkan kode booking.');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraError('Browser tidak mendukung akses kamera. Gunakan scanner USB atau input kode manual.');
      return;
    }

    const request = ++cameraRequest.current;
    setCameraStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      if (request !== cameraRequest.current || !videoRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      if (request === cameraRequest.current) setCameraActive(true);
    } catch {
      if (request === cameraRequest.current) {
        stopCamera();
        setCameraError('Kamera tidak dapat diaktifkan. Periksa izin kamera atau gunakan input kode.');
      }
    } finally {
      if (request === cameraRequest.current) setCameraStarting(false);
    }
  }

  useEffect(() => {
    if (!cameraActive || identityTarget) return;

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return;

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || !video.videoWidth || video.readyState < 2 ||
          lookupPending.current || checkInPending.current) return;

      const scale = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
      const width = Math.round(video.videoWidth * scale);
      const height = Math.round(video.videoHeight * scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      context.drawImage(video, 0, 0, width, height);
      const frame = context.getImageData(0, 0, width, height);
      const value = jsQR(frame.data, width, height, { inversionAttempts: 'dontInvert' })?.data.trim();
      const now = performance.now();
      if (!value && now - lastCameraReadAt.current >= 1_050) lastCameraCode.current = '';
      if (value) lastCameraReadAt.current = now;
      if (value && value !== lastCameraCode.current) {
        lastCameraCode.current = value;
        void processBookingCode(value, true);
      }
    }, 350);

    return () => window.clearInterval(timer);
  }, [cameraActive, identityTarget, processBookingCode]);

  function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    void processBookingCode(codeInput);
  }

  async function scanQrImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) {
      setCameraError('Gambar QR maksimal 12 MB.');
      return;
    }
    setCameraError(null);
    const pageRequest = cameraRequest.current;
    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      context?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      if (pageRequest !== cameraRequest.current) return;
      const pixels = context?.getImageData(0, 0, canvas.width, canvas.height);
      const code = pixels && jsQR(pixels.data, pixels.width, pixels.height)?.data;
      if (!code) throw new Error('QR tidak terbaca');
      await processBookingCode(code, true);
    } catch {
      if (pageRequest === cameraRequest.current) setCameraError('QR tidak terbaca. Pilih gambar yang jelas dan memuat seluruh kotak QR.');
    }
  }

  function handleConfirmCheckIn() {
    if (!matchedBooking || matchedBooking.bookingStatus !== 'BOOKED' || wrongCounter) return;
    void confirmCheckIn(matchedBooking);
  }

  const pendingBookings = useMemo(
    () => bookings.filter((b) => b.bookingStatus === 'BOOKED' && b.id !== matchedBooking?.id &&
      (!operatorCounter || !b.counterNumber || b.counterNumber === operatorCounter)),
    [bookings, matchedBooking?.id, operatorCounter],
  );

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[1.05fr_1fr]">
      {queueStatus === 'error' && (
        <div className="lg:col-span-2"><AlertBanner tone="error">Daftar antrean gagal dimuat. Sistem akan mencoba lagi secara otomatis.</AlertBanner></div>
      )}
      {/* Left: Camera & Scanner Input */}
      <Card className="border-[1.5px] border-slate-200 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="m-0 text-base font-extrabold text-slate-900">Scanner QR Check-In</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Arahkan QR tiket booking ke kamera atau gunakan scanner barcode USB.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {operatorCounter && <StatusBadge tone="teal" size="md">{operatorCounter}</StatusBadge>}
            <label className="cursor-pointer rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 focus-within:ring-2 focus-within:ring-teal-600">
              Buka gambar QR
              <input type="file" accept="image/*" aria-label="Buka gambar QR" className="sr-only" onChange={scanQrImage} />
            </label>
            <Button
              type="button"
              variant={cameraActive || cameraStarting ? 'danger' : 'primary'}
              size="sm"
              onClick={cameraActive || cameraStarting ? stopCamera : startCamera}
            >
              {cameraActive ? 'Matikan Kamera' : cameraStarting ? 'Batalkan Aktivasi Kamera' : 'Aktifkan Kamera QR'}
            </Button>
          </div>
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

          <p className="text-xs font-medium text-slate-600">QR yang terbaca dari kamera langsung check-in.</p>
        </form>
      </Card>

      {/* Right: Verification Result & Pending Queue */}
      <div className="flex flex-col gap-4">
        <Card className="border-[1.5px] border-slate-200 p-5">
          <h2 className="m-0 text-base font-extrabold text-slate-900">Hasil Verifikasi Check-In</h2>

          {statusNotice?.type === 'error' && (
            <div className="mt-3">
              <AlertBanner tone="error">
                {statusNotice.text}
              </AlertBanner>
            </div>
          )}
          {statusNotice?.type === 'info' && (
            <p role="status" className="mt-3 text-sm text-slate-700">{statusNotice.text}</p>
          )}

          {wrongCounter ? null : !matchedBooking ? (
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
                    {matchedBooking.bookingCode}
                    {!matchedBooking.identityPending && matchedBooking.medicalRecordNo && ` • RM ${matchedBooking.medicalRecordNo}`}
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
                disabled={checkingIn || wrongCounter || matchedBooking.bookingStatus !== 'BOOKED'}
                onClick={handleConfirmCheckIn}
              >
                {matchedBooking.bookingStatus === 'BOOKED'
                  ? wrongCounter ? `Check-In di ${matchedBooking.counterNumber}`
                    : isCheckInExpired(matchedBooking) ? 'Pindah Jadwal'
                    : matchedBooking.identityPending ? 'Lengkapi Data & Check-In' : `Konfirmasi Check-In (${matchedBooking.queueCode})`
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
              Tidak ada tiket lain yang menunggu check-in.
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {pendingBookings.slice(0, 5).map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => processBookingCode(b.bookingCode)}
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
      {identityTarget && (
        <CheckInPatientModal
          key={identityTarget.id}
          booking={identityTarget}
          onConfirm={(patient) => confirmCheckIn(identityTarget, { patient })}
          onClose={() => setIdentityTarget(null)}
        />
      )}
    </div>
  );
}
