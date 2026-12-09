'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Card, Pagination, StatusBadge } from '@/components/ui';
import { usePageSearchListener } from '@/lib/usePageSearch';
import { getOperationalSession, SESSION_CHANGE_EVENT } from '@/features/auth/utils/sessionStorage';
import {
  buildAnnouncementText,
  listIndonesianVoices,
  speakAnnouncement,
  stopTtsSpeech,
} from '@/features/queue/services/ttsService';
import type { BookingQueueRecord, QueueCallResult } from '@/features/queue/types/queue.types';
import { todayInJakarta } from '@/features/queue/utils/patientValidation';
import { useQueueStore } from '@/features/queue/store/QueueContext';

const PAGE_SIZE = 10;

function isPracticeStarted(booking: BookingQueueRecord, now: number) {
  return !booking.practiceStart || Date.parse(`${booking.visitDate}T${booking.practiceStart}:00+07:00`) <= now;
}

export default function PanelPanggilTtsPage() {
  const {
    polyclinics,
    bookings,
    activeCalledByPoli,
    callQueueItem,
    callNextInPoli,
    markQueueDone,
  } = useQueueStore();

  const [selectedPoliId, setSelectedPoliId] = useState<number | null>(null);
  const [lockedPoliId, setLockedPoliId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  usePageSearchListener(
    useCallback((q) => {
      setSearch(q);
      setCurrentPage(1);
    }, []),
  );

  useEffect(() => {
    const syncPoli = () => {
      const sess = getOperationalSession();
      if (sess?.role === 'PERAWAT' && sess.polyclinicId) {
        setLockedPoliId(sess.polyclinicId);
        setSelectedPoliId(sess.polyclinicId);
      } else {
        setLockedPoliId(null);
      }
    };
    syncPoli();
    window.addEventListener(SESSION_CHANGE_EVENT, syncPoli);
    return () => window.removeEventListener(SESSION_CHANGE_EVENT, syncPoli);
  }, []);
  const [voiceName, setVoiceName] = useState('AUTO_FEMALE');
  const [browserVoices, setBrowserVoices] = useState<string[]>([]);
  const [includePatientName, setIncludePatientName] = useState(true);

  useEffect(() => {
    listIndonesianVoices().then((list) => {
      setBrowserVoices(list.map((v) => v.name));
    });
  }, []);
  const [rate, setRate] = useState(0.9);
  const [playBell, setPlayBell] = useState(true);
  const [repeatTwice, setRepeatTwice] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [callPending, setCallPending] = useState(false);
  const callLock = useRef(false);
  const today = todayInJakarta();
  const now = Date.now();

  const poliCounts = useMemo(() => {
    const map: Record<number, number> = {};
    for (const p of polyclinics) {
      map[p.id] = 0;
    }
    for (const b of bookings) {
      if (
        b.visitDate === today && b.bookingStatus === 'CONFIRMED' &&
        (b.queueStatus === 'CHECKED_IN' || b.queueStatus === 'CALLED')
      ) {
        map[b.polyclinicId] = (map[b.polyclinicId] || 0) + 1;
      }
    }
    return map;
  }, [polyclinics, bookings, today]);

  const selectedPoli = useMemo(
    () => polyclinics.find((p) => p.id === selectedPoliId) || null,
    [polyclinics, selectedPoliId],
  );

  const readyListForPoli = useMemo(() => {
    if (selectedPoliId === null) return [];
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (b.polyclinicId !== selectedPoliId) return false;
      if (b.visitDate !== today || b.bookingStatus !== 'CONFIRMED') return false;
      if (b.queueStatus !== 'CHECKED_IN' && b.queueStatus !== 'CALLED') return false;
      if (q) {
        const hay = `${b.patientName} ${b.queueCode} ${b.doctorName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) =>
      (a.practiceStart ?? '').localeCompare(b.practiceStart ?? '') ||
      Number(b.patientType === 'VIP') - Number(a.patientType === 'VIP') ||
      a.queueNumber - b.queueNumber,
    );
  }, [bookings, selectedPoliId, search, today]);

  const canCallNext = bookings.some((b) => b.polyclinicId === selectedPoliId &&
    b.visitDate === today && b.bookingStatus === 'CONFIRMED' && b.queueStatus === 'CHECKED_IN' && isPracticeStarted(b, now));

  const totalPages = Math.max(1, Math.ceil(readyListForPoli.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginatedReadyList = readyListForPoli.slice(startIdx, startIdx + PAGE_SIZE);

  const activeItemForPoli = useMemo(() => {
    if (selectedPoliId === null) return null;
    const poliActiveId = activeCalledByPoli[selectedPoliId];
    return (
      bookings.find(
        (b) => b.id === poliActiveId && b.polyclinicId === selectedPoliId && b.visitDate === today && b.queueStatus === 'CALLED',
      ) ||
      null
    );
  }, [selectedPoliId, activeCalledByPoli, bookings, today]);

  const activeAnnouncement = activeItemForPoli
    ? buildAnnouncementText({
        queueCode: activeItemForPoli.queueCode,
        patientName: activeItemForPoli.patientName,
        polyclinicName: activeItemForPoli.polyclinicName,
        roomNumber: activeItemForPoli.roomNumber,
        includePatientName,
      })
    : '';

  async function triggerSpeak(text: string) {
    if (!text) return;
    setIsSpeaking(true);
    try {
      await speakAnnouncement(text, { rate, playBell, repeatTwice, voiceName });
    } finally {
      setIsSpeaking(false);
    }
  }

  async function announceCall(send: () => Promise<QueueCallResult | null>) {
    if (callLock.current) return;
    callLock.current = true;
    setCallPending(true);
    try {
      const called = await send();
      if (called) await triggerSpeak(buildAnnouncementText({ ...called, includePatientName }));
    } finally {
      callLock.current = false;
      setCallPending(false);
    }
  }

  return (
    <div className="tts-page">
      {/* Compact Poliklinik Dropdown Selector */}
      <Card className="tts-poli-bar-card">
        <div className="tts-poli-bar-info">
          <h2 className="tts-picker-title">Pilih Poliklinik Khusus Pemanggilan</h2>
          <p className="tts-picker-sub">
            Pilih poliklinik terlebih dahulu agar antrean dan suara panggilan TTS tidak tercampur antar poli.
          </p>
        </div>

        <div className="tts-poli-bar-control">
          {lockedPoliId ? (
            <StatusBadge tone="teal" size="md">
              Poli Tugas: {selectedPoli?.name} ({selectedPoli?.roomNumber})
            </StatusBadge>
          ) : (
            <select
              value={selectedPoliId === null ? '' : String(selectedPoliId)}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedPoliId(val ? Number(val) : null);
                setSearch('');
                setCurrentPage(1);
              }}
              className="poli-filter-select tts-poli-select"
              aria-label="Pilih Poliklinik Khusus Pemanggilan"
            >
              <option value="">-- Pilih Poliklinik --</option>
              {polyclinics.map((poli) => (
                <option key={poli.id} value={String(poli.id)}>
                  {poli.name} ({poli.roomNumber}) — {poliCounts[poli.id] || 0} Antrean
                </option>
              ))}
            </select>
          )}
        </div>
      </Card>

      <div className="tts-layout">
        {/* Left: Poli-Scoped Queue Cards */}
        <div>
          {!selectedPoli ? (
            <Card className="tts-select-prompt">
              <h3>Belum Ada Poliklinik yang Dipilih</h3>
              <p>
                Silakan pilih poliklinik pada dropdown di atas untuk menampilkan antrean khusus poli
                tersebut dan mengaktifkan pemanggilan suara TTS terpisah.
              </p>
            </Card>
          ) : (
            <>
              <div className="tts-scoped-bar">
                <div>
                  <h2 className="tts-heading">
                    Daftar Antrean Khusus: {selectedPoli.name} ({selectedPoli.roomNumber})
                  </h2>
                  <p className="tts-scoped-sub">
                    Hanya menampilkan pasien Check-In &amp; aktif milik {selectedPoli.name}
                  </p>
                </div>
              </div>

              <div className="tts-search-scoped">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder={`Cari pasien di ${selectedPoli.name} (Nama, Kode Antrean, Dokter)...`}
                  className="search-box-input"
                />
              </div>

              {paginatedReadyList.length > 0 ? (
                <div className="tts-cards-grid">
                  {paginatedReadyList.map((item) => {
                    const waitingForSession = item.queueStatus === 'CHECKED_IN' && !isPracticeStarted(item, now);
                    const isSelected = activeItemForPoli?.id === item.id;
                    return (
                      <Card key={item.id} highlighted={isSelected} className="checkin-card">
                        <div className="checkin-card-top">
                          <div className="checkin-title-left">
                            <StatusBadge tone="teal" size="md">
                              {item.queueCode}
                            </StatusBadge>
                            <strong className="checkin-patient">{item.patientName}</strong>
                          </div>
                          <StatusBadge
                            tone={item.queueStatus === 'CALLED' ? 'teal' : 'amber'}
                            size="sm"
                          >
                            {item.queueStatus === 'CALLED' ? 'Dipanggil' : 'Check-In'}
                          </StatusBadge>
                        </div>

                        <div className="checkin-poli">
                          {item.polyclinicName.replace('Poliklinik ', 'Poli ')} •{' '}
                          {item.roomNumber.replace('Ruang ', 'R.')}
                        </div>
                        <div className="checkin-submeta">
                          {item.doctorName} • {item.patientType} • Sesi {item.sessionName}
                        </div>

                        <div className="complaint-box">
                          <span className="complaint-label">RIWAYAT PANGGIL</span>
                          <p>
                            Riwayat Panggil: {item.callCount}x •{' '}
                            {item.lastCalledTime ? `Terakhir ${item.lastCalledTime} WIB` : 'Belum dipanggil'}
                          </p>
                        </div>

                        <div className="checkin-code-row">
                          <span>{waitingForSession ? `Praktik mulai ${item.practiceStart} WIB` : item.callCount > 0 ? 'Sudah dipanggil' : 'Siap dipanggil'}</span>
                          <span>{item.patientType === 'VIP' ? 'Antrean VIP' : 'Suara Wanita RS'}</span>
                        </div>

                        <div className="tts-card-actions">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={item.queueStatus !== 'CALLED'}
                            onClick={() => markQueueDone(item.id)}
                          >
                            Masuk Poli
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={callPending || waitingForSession}
                            onClick={() => announceCall(() => callQueueItem(item.id))}
                          >
                            Panggil (TTS)
                          </Button>
                        </div>
                      </Card>
                    );
                  })}
                </div>
              ) : (
                <Card className="tts-empty-poli">
                  Belum ada pasien berstatus Check-In di {selectedPoli.name}. Silakan lakukan Check-In di
                  menu Riwayat &amp; Check-In terlebih dahulu.
                </Card>
              )}

              <Pagination
                summaryText={
                  readyListForPoli.length === 0
                    ? `Menampilkan 0 dari 0 antrean • ${selectedPoli.name}`
                    : `Menampilkan ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, readyListForPoli.length)} dari ${readyListForPoli.length} antrean • Hal. ${safePage}/${totalPages}`
                }
                currentPage={safePage}
                totalPages={totalPages}
                onPageChange={setCurrentPage}
              />

              {canCallNext && (
                <div className="tts-bottom-next-action">
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    disabled={callPending}
                    onClick={() => announceCall(() => callNextInPoli(selectedPoli.id))}
                  >
                    Panggil Berikutnya
                  </Button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Right Audio & Poli-Specific Active Call Control */}
        <div className="tts-right-col">
          {selectedPoli && activeItemForPoli ? (
            <Card highlighted className="active-call-card">
              <div className="active-call-head">
                <span>PANGGILAN AKTIF ({selectedPoli.code})</span>
                <StatusBadge tone="teal" size="sm">
                  {isSpeaking ? 'Memanggil...' : 'Speaker Siap'}
                </StatusBadge>
              </div>
              <div className="active-call-code">{activeItemForPoli.queueCode}</div>
              <div className="active-call-name">
                {activeItemForPoli.patientName} (Panggilan ke-{Math.max(1, activeItemForPoli.callCount)})
              </div>
              <div className="active-call-poli">
                {activeItemForPoli.polyclinicName} • {activeItemForPoli.roomNumber}
              </div>
              <div className="active-call-script">{activeAnnouncement}</div>
              <div className="tts-card-actions">
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={callPending}
                  onClick={() => announceCall(() => callQueueItem(activeItemForPoli.id))}
                >
                  Panggil Ulang (TTS)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    stopTtsSpeech();
                    setIsSpeaking(false);
                  }}
                >
                  Hentikan Suara
                </Button>
              </div>
            </Card>
          ) : (
            <Card className="active-call-card">
              <div className="active-call-head">
                <span>PANGGILAN AKTIF POLI</span>
                <StatusBadge tone="outline" size="sm">
                  {selectedPoli ? selectedPoli.roomNumber : 'Menunggu Poli'}
                </StatusBadge>
              </div>
              <p className="tts-right-empty">
                {selectedPoli
                  ? `Belum ada pasien siap panggil di ${selectedPoli.name}.`
                  : 'Pilih poliklinik terlebih dahulu untuk mengaktifkan kontrol panggilan khusus poli.'}
              </p>
            </Card>
          )}

          <Card className="tts-settings-card">
            <h3 className="tts-settings-title">Pengaturan Audio Text-to-Speech</h3>

            <div className="dash-field">
              <label htmlFor="tts-voice">Suara Pembaca (Browser Speech)</label>
              <select
                id="tts-voice"
                value={voiceName}
                onChange={(e) => setVoiceName(e.target.value)}
                className="dash-input w-full max-w-full truncate"
              >
                <option value="AUTO_FEMALE">Suara Wanita RS (Otomatis)</option>
                {browserVoices.map((vName) => (
                  <option key={vName} value={vName}>
                    {vName.replace(' - Indonesian (Indonesia)', ' (ID)')}
                  </option>
                ))}
              </select>
            </div>

            <div className="dash-field">
              <label htmlFor="tts-format">Format Kalimat Pengumuman RS</label>
              <select
                id="tts-format"
                value={includePatientName ? 'WITH_NAME' : 'CODE_ONLY'}
                onChange={(e) => setIncludePatientName(e.target.value === 'WITH_NAME')}
                className="dash-input w-full max-w-full truncate"
              >
                <option value="WITH_NAME">Standar (Dengan Nama Pasien)</option>
                <option value="CODE_ONLY">Ringkas (Kode &amp; Poli Saja)</option>
              </select>
            </div>

            <div className="dash-field">
              <div className="rate-row">
                <label htmlFor="tts-rate">Kecepatan Bicara (Rate)</label>
                <strong>{rate.toFixed(2)}x</strong>
              </div>
              <input
                id="tts-rate"
                type="range"
                min={0.7}
                max={1.3}
                step={0.05}
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
                className="tts-range"
              />
            </div>

            <div className="tts-checks">
              <label className="tts-check-row">
                <input
                  type="checkbox"
                  checked={playBell}
                  onChange={(e) => setPlayBell(e.target.checked)}
                />
                <span>Bunyikan bel 4-nada khas RS sebelum TTS</span>
              </label>
              <label className="tts-check-row">
                <input
                  type="checkbox"
                  checked={repeatTwice}
                  onChange={(e) => setRepeatTwice(e.target.checked)}
                />
                <span>Ulangi pengumuman 2x otomatis</span>
              </label>
            </div>

            <div className="tts-setting-btns">
              <Button
                type="button"
                variant="outline"
                size="md"
                fullWidth
                onClick={() => triggerSpeak('Tes suara speaker antrean poliklinik RS Prima berhasil.')}
              >
                Uji Suara Speaker TTS
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                fullWidth
                disabled={!activeAnnouncement}
                onClick={() => triggerSpeak(activeAnnouncement)}
              >
                Bacakan Pengumuman Manual
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
