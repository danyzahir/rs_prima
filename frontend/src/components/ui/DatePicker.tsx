'use client';

import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { todayInJakarta, toDisplayDate } from '@/features/queue/utils/patientValidation';

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export interface DatePickerProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'multiple'> {
  value?: string;
  defaultValue?: string;
  min?: string;
  max?: string;
  excludeSunday?: boolean;
  multiple?: { dates: string[]; onChange: (dates: string[]) => void };
  onChange?: (value: string) => void;
}

function calendarDate(year: number, month: number, day: number): Date {
  const result = new Date(0);
  result.setUTCFullYear(year, month, day);
  return result;
}

function dateKey(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDate(text: string): string {
  const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  const iso = parts ? `${parts[3]}-${parts[2]}-${parts[1]}` : text;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [year, month, day] = iso.split('-').map(Number);
  const date = calendarDate(year, month - 1, day);
  return year >= 1 && year <= 9999 && date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? iso : '';
}

export function DatePicker({ value, defaultValue = '', onChange, min, max, excludeSunday = false, multiple, name, id, className = '', disabled, readOnly, required, placeholder = 'dd/mm/yyyy', onBlur, ...rest }: DatePickerProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const titleId = `${generatedId}-title`;
  const [draft, setDraft] = useState(() => toDisplayDate(value ?? defaultValue));
  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ year: 2000, month: 0 });
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const chosenDate = parseDate(draft);
  const minDate = min ? parseDate(min) : '';
  const maxDate = max ? parseDate(max) : '';
  const sundaySelected = excludeSunday && Boolean(chosenDate) && new Date(chosenDate).getUTCDay() === 0;
  const selectionText = multiple && (multiple.dates.length > 1
    ? `${multiple.dates.length} tanggal dipilih`
    : toDisplayDate(multiple.dates[0] ?? ''));
  const outsideRange = (date: string) => Boolean((minDate && date < minDate) || (maxDate && date > maxDate));

  useEffect(() => {
    if (value !== undefined) setDraft(toDisplayDate(value));
  }, [value]);

  useEffect(() => {
    let message = '';
    if (draft && !chosenDate) message = 'Masukkan tanggal yang valid dalam format dd/mm/yyyy.';
    else if (sundaySelected) message = 'Hari Minggu libur praktik. Pilih Senin sampai Sabtu.';
    else if (chosenDate && minDate && chosenDate < minDate) message = `Pilih tanggal mulai ${toDisplayDate(minDate)}.`;
    else if (chosenDate && maxDate && chosenDate > maxDate) message = `Pilih tanggal sampai ${toDisplayDate(maxDate)}.`;
    inputRef.current?.setCustomValidity(message);
  }, [draft, chosenDate, minDate, maxDate, sundaySelected]);

  useEffect(() => {
    if (open) dialogRef.current?.showModal();
  }, [open]);

  function close() {
    dialogRef.current?.close();
    setOpen(false);
    triggerRef.current?.focus();
  }

  function showCalendar() {
    const today = todayInJakarta();
    const date = multiple?.dates[0] || chosenDate || (minDate && today < minDate ? minDate : maxDate && today > maxDate ? maxDate : today);
    const [year, month] = date.split('-').map(Number);
    setView({ year, month: month - 1 });
    setOpen(true);
  }

  function choose(date: string) {
    if (multiple) {
      multiple.onChange(multiple.dates.includes(date)
        ? multiple.dates.filter((selected) => selected !== date)
        : [...multiple.dates, date].sort());
      return;
    }
    setDraft(toDisplayDate(date));
    onChange?.(date);
    close();
  }

  function changeMonth(offset: number) {
    const date = calendarDate(view.year, view.month + offset, 1);
    const year = date.getUTCFullYear();
    setView({ year, month: date.getUTCMonth() });
  }

  const firstWeekday = (calendarDate(view.year, view.month, 1).getUTCDay() + 6) % 7;
  const daysInMonth = calendarDate(view.year, view.month + 1, 0).getUTCDate();
  const monthStart = dateKey(view.year, view.month, 1);
  const monthEnd = dateKey(view.year, view.month, daysInMonth);
  const currentYear = Number(todayInJakarta().slice(0, 4));
  const firstYear = minDate ? Number(minDate.slice(0, 4)) : Math.min(1900, view.year);
  const lastYear = maxDate ? Number(maxDate.slice(0, 4)) : Math.max(currentYear + 20, view.year);
  const years = Array.from({ length: Math.max(0, lastYear - firstYear + 1) }, (_, index) => firstYear + index);

  return (
    <span className="date-picker">
      <input {...rest} id={inputId} ref={inputRef} type="text" inputMode="numeric"
        className={`date-picker-input ${className}`} placeholder={multiple ? 'Pilih tanggal praktik' : placeholder}
        value={selectionText ?? draft}
        required={required && !multiple} disabled={disabled} readOnly={readOnly || Boolean(multiple)} autoComplete={rest.autoComplete ?? 'off'}
        maxLength={10}
        onClick={(event) => {
          if (multiple && !disabled && !readOnly) showCalendar();
          rest.onClick?.(event);
        }}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          const date = parseDate(text);
          if (!text || date) onChange?.(date);
        }}
        onBlur={(event) => {
          if (chosenDate) setDraft(toDisplayDate(chosenDate));
          onBlur?.(event);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !disabled && !readOnly) {
            event.preventDefault();
            showCalendar();
          }
          rest.onKeyDown?.(event);
        }}
      />
      {name && <input type="hidden" name={name} value={chosenDate} disabled={disabled} />}
      <button ref={triggerRef} type="button" className="date-picker-trigger" disabled={disabled || readOnly}
        aria-label="Buka kalender" aria-haspopup="dialog" aria-expanded={open} aria-controls={`${generatedId}-dialog`}
        onClick={(event) => { event.preventDefault(); showCalendar(); }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="18" rx="2.5" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="9.5" x2="21" y2="9.5" />
          <path d="M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01M16 17.5h.01" strokeWidth="2.2" />
        </svg>
      </button>
      {open && createPortal(
        <dialog ref={dialogRef} id={`${generatedId}-dialog`} className="date-picker-dialog" aria-labelledby={titleId}
          onCancel={(event) => { event.preventDefault(); close(); }}
          onClick={(event) => {
            event.stopPropagation();
            if (event.target === event.currentTarget) close();
          }}
          onKeyDown={(event) => event.stopPropagation()}>
          <div className="date-picker-panel">
            <div className="date-picker-heading">
              <h2 id={titleId}>{multiple ? 'Pilih tanggal praktik' : 'Pilih tanggal'}</h2>
              <button type="button" aria-label="Tutup kalender" onClick={close}>×</button>
            </div>
            <div className="date-picker-controls">
              <div>
                <label htmlFor={`${generatedId}-month`}>Bulan</label>
                <select id={`${generatedId}-month`} value={view.month} onChange={(event) => setView({ ...view, month: Number(event.target.value) })}>
                  {MONTHS.map((month, index) => <option key={month} value={index}>{month}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor={`${generatedId}-year`}>Tahun</label>
                <select id={`${generatedId}-year`} value={view.year} onChange={(event) => setView({ ...view, year: Number(event.target.value) })}>
                  {years.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </div>
            </div>
            <div className="date-picker-month">
              <button type="button" aria-label="Bulan sebelumnya" disabled={view.year === 1 && view.month === 0 || Boolean(minDate && monthStart <= minDate)} onClick={() => changeMonth(-1)}>‹</button>
              <span aria-live="polite">{MONTHS[view.month]} {view.year}</span>
              <button type="button" aria-label="Bulan berikutnya" disabled={view.year === 9999 && view.month === 11 || Boolean(maxDate && monthEnd >= maxDate)} onClick={() => changeMonth(1)}>›</button>
            </div>
            <div className="date-picker-days" data-multiple={multiple ? 'true' : undefined}>
              {DAYS.map((day) => <span key={day} className="date-picker-weekday">{day}</span>)}
              {Array.from({ length: firstWeekday }, (_, index) => <span key={`blank-${index}`} />)}
              {Array.from({ length: daysInMonth }, (_, index) => {
                const day = index + 1;
                const date = dateKey(view.year, view.month, day);
                const closed = excludeSunday && (firstWeekday + index) % 7 === 6;
                return <button key={date} type="button" disabled={outsideRange(date) || closed} aria-label={`${day} ${MONTHS[view.month]} ${view.year}${closed ? ', libur praktik' : ''}`}
                  aria-pressed={multiple ? multiple.dates.includes(date) : date === chosenDate} aria-current={date === todayInJakarta() ? 'date' : undefined}
                  onClick={() => choose(date)}>{day}</button>;
              })}
            </div>
            {excludeSunday && <p className="mt-3 text-xs text-slate-500">Hari Minggu libur.</p>}
            {multiple && (
              <div className="date-picker-selection">
                <span aria-live="polite">{multiple.dates.length} tanggal dipilih</span>
                <button type="button" onClick={close}>Selesai</button>
              </div>
            )}
          </div>
        </dialog>, document.body,
      )}
    </span>
  );
}
