import { useLayoutEffect, useRef, useState } from 'react';

import { patientGuideSteps } from '../patientGuideSteps';

type Spotlight = { top: number; left: number; width: number; height: number; below: boolean; available: number };

export function MobilePatientGuide({ index, onClose, onContinue, onPrevious }: {
  index: number;
  onClose: () => void;
  onContinue: () => void;
  onPrevious: () => void;
}) {
  const overlay = useRef<HTMLDivElement>(null);
  const [spotlight, setSpotlight] = useState<Spotlight | null>(null);
  const step = patientGuideSteps[index];

  useLayoutEffect(() => {
    const frame = overlay.current?.parentElement;
    if (!frame) return;
    const findTarget = (name: string) => frame.querySelector<HTMLElement>(`[data-guide-target="${name}"]`);
    const target = findTarget(step.target) ?? (step.fallbackTarget ? findTarget(step.fallbackTarget) : null);
    if (!target) {
      setSpotlight(null);
      return;
    }

    const measure = () => {
      const bounds = frame.getBoundingClientRect();
      const button = target.getBoundingClientRect();
      const top = button.top - bounds.top - frame.clientTop - 4;
      const left = button.left - bounds.left - frame.clientLeft - 4;
      const height = button.height + 8;
      const width = button.width + 8;
      const below = top + height / 2 < frame.clientHeight / 2;
      const available = below ? frame.clientHeight - top - height : top;
      setSpotlight({ top, left, height, width, below, available });
    };

    measure();
    const reveal = requestAnimationFrame(() => {
      const bounds = target.closest('[data-patient-content]')?.getBoundingClientRect();
      const button = target.getBoundingClientRect();
      if (bounds && (button.top < bounds.top || button.bottom > bounds.bottom)) {
        target.scrollIntoView({ block: 'center', inline: 'nearest' });
      }
      measure();
    });
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(target);
    frame.addEventListener('scroll', measure, true);
    return () => {
      cancelAnimationFrame(reveal);
      observer.disconnect();
      frame.removeEventListener('scroll', measure, true);
    };
  }, [step]);

  return (
    <div ref={overlay} className="pointer-events-none absolute inset-0 z-40" onKeyDown={(event) => {
      if (event.key === 'Escape') onClose();
    }}>
      {spotlight && (
        <div
          aria-hidden="true"
          className="absolute rounded-xl border-2 border-teal-300 shadow-[0_0_0_200vmax_rgba(15,23,42,0.62)]"
          style={{ top: spotlight.top, left: spotlight.left, width: spotlight.width, height: spotlight.height }}
        />
      )}
      <section
        aria-label="Panduan Pasien"
        className="pointer-events-auto absolute inset-x-3 rounded-2xl border border-teal-200 bg-white p-4 text-slate-900 shadow-xl"
        style={spotlight ? {
          top: spotlight.below ? spotlight.top + spotlight.height + 12 : undefined,
          bottom: spotlight.below ? undefined : `calc(100% - ${spotlight.top - 12}px)`,
          maxHeight: Math.max(0, spotlight.available - 24),
          overflowY: 'auto',
        } : { bottom: 96 }}
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold text-emerald-800">Panduan Pasien · {index + 1}/{patientGuideSteps.length}</p>
          <button type="button" onClick={onClose} className="min-h-11 rounded-lg px-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
            Lewati
          </button>
        </div>
        <div aria-live="polite">
          <h2 className="text-base font-extrabold">{step.title}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{step.text}</p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {index > 0 && (
            <button type="button" onClick={onPrevious} className="min-h-11 rounded-xl border border-slate-300 px-3 text-sm font-bold hover:bg-slate-50">
              Sebelumnya
            </button>
          )}
          <button type="button" onClick={onContinue} className="min-h-11 flex-1 rounded-xl bg-emerald-800 px-3 text-sm font-bold text-white hover:bg-emerald-900">
            {step.action ?? 'Selesai'}
          </button>
        </div>
      </section>
    </div>
  );
}
