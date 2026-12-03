'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Card, Pagination, StatusBadge } from '@/components/ui';
import { getOperationalSession, SESSION_CHANGE_EVENT } from '@/features/auth/utils/sessionStorage';
import { useQueueStore } from '@/features/queue/store/QueueContext';

const PAGE_SIZE = 10;

export default function DisplayTvMonitorPage() {
  const { polyclinics, bookings, activeCalledId, activeCalledByPoli } = useQueueStore();
  const [clockText, setClockText] = useState('13:20:00 WIB');
  const [poliFilter, setPoliFilter] = useState<string>('ALL');
  const [lockedPoliId, setLockedPoliId] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    const syncPoli = () => {
      const sess = getOperationalSession();
      if (sess.role === 'PERAWAT' && sess.polyclinicId) {
        setLockedPoliId(sess.polyclinicId);
        setPoliFilter(String(sess.polyclinicId));
      } else {
        setLockedPoliId(null);
      }
    };
    syncPoli();
    window.addEventListener(SESSION_CHANGE_EVENT, syncPoli);
    return () => window.removeEventListener(SESSION_CHANGE_EVENT, syncPoli);
  }, []);

  useEffect(() => {
    const update = () => {
      const t = new Intl.DateTimeFormat('id-ID', {
        timeZone: 'Asia/Jakarta',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      })
        .format(new Date())
        .replaceAll('.', ':');
      setClockText(`${t} WIB`);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);

  const poliCards = useMemo(() => {
    const targetPolis =
      poliFilter === 'ALL'
        ? polyclinics
        : polyclinics.filter((p) => String(p.id) === poliFilter);

    return targetPolis.map((poli) => {
      const poliBookings = bookings.filter(
        (b) =>
          b.polyclinicId === poli.id &&
          b.bookingStatus !== 'CANCELLED' &&
          b.queueStatus !== 'DONE' &&
          b.queueStatus !== 'SKIPPED',
      );

      const poliActiveId = activeCalledByPoli[poli.id];
      const currentCalled =
        poliBookings.find((b) => b.id === poliActiveId) ||
        poliBookings.find((b) => b.queueStatus === 'CALLED') ||
        null;

      const rank = (status: string) =>
        status === 'CHECKED_IN' ? 0 : status === 'WAITING' ? 1 : 2;

      const waitingQueue = poliBookings
        .filter((b) => b.id !== currentCalled?.id)
        .sort((a, b) => rank(a.queueStatus) - rank(b.queueStatus));

      const isLatestCall =
        (currentCalled && currentCalled.id === activeCalledId) ||
        (!currentCalled && waitingQueue.length > 0 && poliFilter !== 'ALL');

      return {
        poli,
        currentCalled,
        waitingQueue,
        isLatestCall: Boolean(isLatestCall),
      };
    });
  }, [polyclinics, bookings, poliFilter, activeCalledId, activeCalledByPoli]);

  const selectedPoli =
    poliFilter === 'ALL' ? null : polyclinics.find((p) => String(p.id) === poliFilter) || null;

  const totalPages = Math.max(1, Math.ceil(poliCards.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginatedPoliCards = poliCards.slice(startIdx, startIdx + PAGE_SIZE);

  const singlePoliData = selectedPoli ? poliCards[0] : null;

  return (
    <div className="tv-page">
      <Card className="tv-header-card">
        <div>
          <h1 className="tv-title">
            {selectedPoli
              ? `Monitor Antrean — ${selectedPoli.name}`
              : 'RS PRIMA Monitor Antrean Poliklinik'}
          </h1>
          <p className="tv-subtitle">
            {selectedPoli
              ? `Antrean khusus ${selectedPoli.name} (${selectedPoli.roomNumber}) • Pembaruan real-time`
              : `Menampilkan seluruh ${polyclinics.length} poliklinik terdata secara bersamaan`}
          </p>
        </div>

        <div className="tv-header-right">
          {!lockedPoliId && (
            <select
              value={poliFilter}
              onChange={(e) => {
                setPoliFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="poli-filter-select tv-poli-select"
              aria-label="Filter Monitor Poliklinik"
            >
              <option value="ALL">Semua Poliklinik ({polyclinics.length} Poli)</option>
              {polyclinics.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name} ({p.roomNumber})
                </option>
              ))}
            </select>
          )}
          <div className="tv-clock">{clockText}</div>
        </div>
      </Card>

      {singlePoliData ? (
        /* Single-Poli TV Layout (Matching FigCraft 2-Column with Active Call Marker) */
        <div className="tv-main-grid">
          {/* Left: Big Active Call Stage */}
          <section className="tv-stage" aria-label="Antrean Sedang Dipanggil">
            <div className="tv-tri tv-tri-1" aria-hidden="true" />
            <div className="tv-tri tv-tri-2" aria-hidden="true" />
            <div className="tv-stage-content">
              <div className="tv-call-meta">
                {singlePoliData.currentCalled
                  ? `PANGGILAN KE-${Math.max(1, singlePoliData.currentCalled.callCount)} • ${
                      singlePoliData.currentCalled.lastCalledTime || '11:24'
                    } WIB`
                  : 'MENUNGGU PEMANGGILAN'}
              </div>
              <div className="tv-big-code">
                {singlePoliData.currentCalled ? singlePoliData.currentCalled.queueCode : '--'}
              </div>
              <div className="tv-patient-name">
                {singlePoliData.currentCalled
                  ? singlePoliData.currentCalled.patientName
                  : 'Belum Ada Antrean Dipanggil'}
              </div>
              <div className="tv-doctor-name">
                {singlePoliData.currentCalled
                  ? singlePoliData.currentCalled.doctorName
                  : singlePoliData.poli.name}
              </div>
              <div className="tv-room-pill">
                {singlePoliData.poli.name} ({singlePoliData.poli.roomNumber})
              </div>
            </div>
          </section>

          {/* Right: Queue Status Card (Current Called Marker + Waiting List + Hospital Info) */}
          <Card className="tv-right-card">
            <div className="tv-wait-head">
              <h3>Daftar Antrean Poliklinik</h3>
              <span className="tv-wait-pill">
                {(singlePoliData.currentCalled ? 1 : 0) + singlePoliData.waitingQueue.length} Antrean
              </span>
            </div>

            <div className="tv-wait-list tv-wait-scroll">
              {singlePoliData.currentCalled && (
                <div className="tv-wait-row is-current-call">
                  <div className="tv-wait-meta">
                    <span className="tv-current-tag">SAAT INI DIPANGGIL</span>
                    <strong className="tv-wait-name">
                      {singlePoliData.currentCalled.patientName}
                    </strong>
                    <span className="tv-wait-sub">
                      {singlePoliData.currentCalled.doctorName} • Panggilan ke-
                      {Math.max(1, singlePoliData.currentCalled.callCount)}
                    </span>
                  </div>
                  <StatusBadge tone="teal" size="md">
                    {singlePoliData.currentCalled.queueCode}
                  </StatusBadge>
                </div>
              )}

              {singlePoliData.waitingQueue.length > 0 ? (
                singlePoliData.waitingQueue.map((item, idx) => (
                  <div key={item.id} className="tv-wait-row">
                    <div className="tv-wait-meta">
                      <strong className="tv-wait-name">{item.patientName}</strong>
                      <span className="tv-wait-sub">
                        {idx === 0 ? 'Berikutnya • ' : 'Menunggu • '}
                        {item.doctorName}
                      </span>
                    </div>
                    <StatusBadge tone="outline" size="md">
                      {item.queueCode}
                    </StatusBadge>
                  </div>
                ))
              ) : (
                !singlePoliData.currentCalled && (
                  <div className="tv-wait-empty">
                    Belum ada antrean aktif pada {singlePoliData.poli.name}.
                  </div>
                )
              )}
            </div>

            <div className="tv-info-block">
              <h4>Informasi Layanan RS Prima</h4>
              <div className="tv-banner-wrap">
                <img
                  src="/images/tv-hospital-banner.jpg"
                  alt="Gedung Layanan RS Prima"
                  className="tv-banner-img"
                />
              </div>
              <div className="tv-banner-caption">
                <strong>Pendaftaran Online &amp; IGD 24 Jam</strong>
                <span>Scan QR Code di tiket antrean untuk Check-In cepat</span>
              </div>
            </div>
          </Card>
        </div>
      ) : (
        /* Multi-Poli Overview Grid — displays ALL registered Poliklinik */
        <>
          <div className="tv-cards-only-grid">
            {paginatedPoliCards.map(({ poli, currentCalled, waitingQueue, isLatestCall }) => (
              <Card
                key={poli.id}
                highlighted={isLatestCall || Boolean(currentCalled)}
                className="tv-poli-monitor-card"
              >
                <div className="tv-pm-head">
                  <div>
                    <span className="tv-pm-room">{poli.roomNumber}</span>
                    <h2 className="tv-pm-name">{poli.name}</h2>
                  </div>
                  <StatusBadge tone={currentCalled ? 'teal' : 'outline'} size="sm">
                    {currentCalled ? 'Dipanggil' : `${waitingQueue.length} Menunggu`}
                  </StatusBadge>
                </div>

                <div className={`tv-pm-stage ${currentCalled ? 'has-call' : 'is-idle'}`}>
                  <span className="tv-pm-stage-label">
                    {currentCalled
                      ? `PANGGILAN KE-${Math.max(1, currentCalled.callCount)} • ${
                          currentCalled.lastCalledTime || '11:24'
                        } WIB`
                      : 'BELUM ADA PANGGILAN'}
                  </span>
                  <div className="tv-pm-code">{currentCalled ? currentCalled.queueCode : '--'}</div>
                  <div className="tv-pm-patient">
                    {currentCalled ? currentCalled.patientName : 'Menunggu Pemanggilan Poli'}
                  </div>
                  {currentCalled && <div className="tv-pm-doctor">{currentCalled.doctorName}</div>}
                </div>

                <div className="tv-pm-next-section">
                  <div className="tv-pm-next-head">
                    <span>Antrean Berikutnya</span>
                    <span>{waitingQueue.length} Antrean</span>
                  </div>

                  {waitingQueue.length > 0 ? (
                    <div className="tv-pm-next-list">
                      {waitingQueue.slice(0, 2).map((q) => (
                        <div key={q.id} className="tv-pm-next-row">
                          <div className="tv-pm-next-patient">
                            <strong>{q.patientName}</strong>
                            <span>{q.doctorName}</span>
                          </div>
                          <StatusBadge tone="teal" size="sm">
                            {q.queueCode}
                          </StatusBadge>
                        </div>
                      ))}
                      {waitingQueue.length > 2 && (
                        <div className="tv-pm-more">
                          +{waitingQueue.length - 2} antrean menunggu lainnya
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="tv-pm-next-empty">Belum ada antrean menunggu di poli ini</div>
                  )}
                </div>
              </Card>
            ))}
          </div>

          {totalPages > 1 && (
            <Pagination
              summaryText={`Menampilkan ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, poliCards.length)} dari ${poliCards.length} poliklinik • Hal. ${safePage}/${totalPages}`}
              currentPage={safePage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
            />
          )}
        </>
      )}

      {/* Bottom Running Ticker */}
      <Card className="tv-ticker-bar">
        <StatusBadge tone="teal" size="sm">
          INFO TERKINI
        </StatusBadge>
        <p className="tv-ticker-text">
          Mohon menjaga ketenangan di ruang tunggu poliklinik &nbsp;•&nbsp; Gunakan QR Code untuk
          verifikasi di Loket Check-In &nbsp;•&nbsp; IGD Siaga 24 Jam (021) 555-0199
        </p>
      </Card>
    </div>
  );
}
