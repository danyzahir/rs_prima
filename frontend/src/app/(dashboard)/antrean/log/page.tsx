'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button, Card, Pagination, StatCard, StatusBadge } from '@/components/ui';
import { usePageSearchListener } from '@/lib/usePageSearch';
import { getOperationalSession, SESSION_CHANGE_EVENT } from '@/features/auth/utils/sessionStorage';
import {
  buildAnnouncementText,
  speakAnnouncement,
} from '@/features/queue/services/ttsService';
import { useQueueStore } from '@/features/queue/store/QueueContext';

const PAGE_SIZE = 10;

export default function LogPanggilanPage() {
  const { polyclinics, callLogs, reCallFromLog } = useQueueStore();

  const [search, setSearch] = useState('');
  const [roomFilter, setRoomFilter] = useState('ALL');
  const [lockedRoom, setLockedRoom] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  usePageSearchListener(
    useCallback((q) => {
      setSearch(q);
      setCurrentPage(1);
    }, []),
  );

  useEffect(() => {
    const syncRoom = () => {
      const sess = getOperationalSession();
      if (sess.role === 'PERAWAT' && sess.polyclinicId) {
        const matched = polyclinics.find((p) => p.id === sess.polyclinicId);
        const shortRoom = matched ? matched.roomNumber.replace('Ruang ', 'R.') : null;
        setLockedRoom(shortRoom);
        if (shortRoom) setRoomFilter(shortRoom);
      } else {
        setLockedRoom(null);
      }
    };
    syncRoom();
    window.addEventListener(SESSION_CHANGE_EVENT, syncRoom);
    return () => window.removeEventListener(SESSION_CHANGE_EVENT, syncRoom);
  }, [polyclinics]);

  const rooms = useMemo(() => {
    return Array.from(new Set(callLogs.map((l) => l.roomNumber))).sort();
  }, [callLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return callLogs.filter((l) => {
      if (roomFilter !== 'ALL' && l.roomNumber !== roomFilter) return false;
      if (statusFilter !== 'ALL' && l.statusLabel !== statusFilter) return false;
      if (q) {
        const hay = `${l.queueCode} ${l.patientName} ${l.polyclinicName} ${l.roomNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [callLogs, search, roomFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginatedLogs = filtered.slice(startIdx, startIdx + PAGE_SIZE);

  const totalCalls = 122 + callLogs.length;
  const enteredCount = 110 + callLogs.filter((l) => l.statusLabel === 'Masuk Poli').length;
  const skippedCount = 13 + callLogs.filter((l) => l.statusLabel === 'Terlewati').length;

  async function handleRecall(logId: string) {
    const entry = reCallFromLog(logId);
    if (!entry) return;
    const script = buildAnnouncementText({
      queueCode: entry.queueCode,
      patientName: entry.patientName,
      polyclinicName: entry.polyclinicName,
      roomNumber: entry.roomNumber,
      includePatientName: true,
    });
    await speakAnnouncement(script, {
      rate: 0.9,
      playBell: true,
      repeatTwice: false,
    });
  }

  return (
    <div className="log-page">
      <div className="log-kpi-grid">
        <StatCard label="Total Panggilan Hari Ini" value={`${totalCalls} Kali`} />
        <StatCard label="Pasien Hadir / Masuk" value={`${enteredCount} Pasien`} />
        <StatCard label="Panggil Ulang / Terlewati" value={`${skippedCount} Kali`} />
      </div>

      <Card className="log-filter-card">
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setCurrentPage(1);
          }}
          placeholder="Cari kode antrean, nama pasien, atau ruangan..."
          className="search-box-input"
        />
        <select
          value={roomFilter}
          disabled={Boolean(lockedRoom)}
          onChange={(e) => {
            setRoomFilter(e.target.value);
            setCurrentPage(1);
          }}
          className="dash-input log-select"
          aria-label="Filter Ruangan"
        >
          <option value="ALL">Semua Ruangan</option>
          {rooms.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setCurrentPage(1);
          }}
          className="dash-input log-select"
          aria-label="Filter Status"
        >
          <option value="ALL">Semua Status</option>
          <option value="Dipanggil">Dipanggil</option>
          <option value="Masuk Poli">Masuk Poli</option>
          <option value="Terlewati">Terlewati</option>
        </select>
      </Card>

      <Card className="log-table-card">
        <div className="log-table-scroll">
          <table className="log-table">
            <thead>
              <tr>
                <th>KODE</th>
                <th>NAMA PASIEN</th>
                <th>POLIKLINIK &amp; RUANGAN</th>
                <th>PANGGILAN</th>
                <th>STATUS</th>
                <th>PETUGAS &amp; JAM</th>
                <th>AKSI</th>
              </tr>
            </thead>
            <tbody>
              {paginatedLogs.map((row) => (
                <tr key={row.id}>
                  <td>
                    <StatusBadge tone="teal" size="md">{row.queueCode}</StatusBadge>
                  </td>
                  <td className="td-strong">{row.patientName}</td>
                  <td>
                    {row.polyclinicName} • {row.roomNumber}
                  </td>
                  <td>Ke-{row.callNumber}</td>
                  <td>
                    <StatusBadge
                      tone={row.statusLabel === 'Terlewati' ? 'amber' : 'teal'}
                      size="sm"
                    >
                      {row.statusLabel}
                    </StatusBadge>
                  </td>
                  <td>
                    {row.officerName} • {row.timeLabel}
                  </td>
                  <td>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleRecall(row.id)}
                    >
                      Panggil Ulang
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Pagination
        summaryText={
          filtered.length === 0
            ? 'Menampilkan 0 dari 0 log • Hal. 1/1'
            : `Menampilkan ${startIdx + 1}–${Math.min(startIdx + PAGE_SIZE, filtered.length)} dari ${filtered.length} log • Hal. ${safePage}/${totalPages}`
        }
        currentPage={safePage}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
      />
    </div>
  );
}
