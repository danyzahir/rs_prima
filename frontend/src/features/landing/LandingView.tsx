'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import indonesiaMap from '@svg-maps/indonesia';

gsap.registerPlugin(ScrollTrigger);

const NAV_ITEMS = [
  { id: 'beranda', label: 'Beranda' },
  { id: 'tentang', label: 'Tentang' },
  { id: 'layanan', label: 'Layanan' },
  { id: 'poliklinik', label: 'Poliklinik' },
  { id: 'kontak', label: 'Kontak' },
] as const;

const ACCORDION_ITEMS = [
  {
    id: 'acc-1',
    title: 'Mengapa Pasien Memilih RS Prima',
    bullets: [
      'Dokter spesialis berpengalaman & komunikatif',
      'Antrean digital cepat dengan estimasi waktu jelas',
    ],
  },
  {
    id: 'acc-2',
    title: 'Program Pemulihan Terpadu',
    bullets: [
      'Pendampingan medis berkelanjutan dari rawat jalan hingga kontrol ulang',
      'Koordinasi lintas poliklinik dan farmasi dalam satu sistem terintegrasi',
    ],
  },
  {
    id: 'acc-3',
    title: 'Fasilitas Diagnostik Modern',
    bullets: [
      'Laboratorium klinis dan radiologi berstandar rumah sakit modern',
      'Hasil pemeriksaan terhubung langsung ke rekam medis dokter',
    ],
  },
];

const SERVICES = [
  {
    title: 'Konsultasi Umum & Poli',
    desc: 'Pemeriksaan langsung oleh dokter spesialis di 9 poliklinik aktif RS Prima.',
    img: '/images/landing/hero-clinic.jpg',
  },
  {
    title: 'Rawat Inap & Pemulihan',
    desc: 'Kamar VIP & kelas perawatan nyaman dengan pemantauan medis 24 jam.',
    img: '/images/landing/about-room.jpg',
  },
  {
    title: 'Diagnostik & IGD 24 Jam',
    desc: 'Laboratorium klinis, radiologi MRI, dan penanganan gawat darurat cepat.',
    img: '/images/landing/service-diag.jpg',
  },
];

const POLYCLINICS = [
  {
    name: 'Poli Penyakit Dalam',
    doctor: 'dr. Budi Santoso, Sp.PD',
    schedule: 'Senin – Sabtu • 08:00 - 14:00',
    image: '/images/landing/doc-budi.jpg',
  },
  {
    name: 'Poli Kesehatan Anak',
    doctor: 'dr. Siti Aminah, Sp.A',
    schedule: 'Senin – Sabtu • 08:00 - 16:00',
    image: '/images/landing/doc-siti.jpg',
  },
  {
    name: 'Poli Kebidanan & Kandungan',
    doctor: 'dr. Hendra Wijaya, Sp.OG',
    schedule: 'Senin – Jumat • 09:00 - 15:00',
    image: '/images/landing/doc-aditya.jpg',
  },
  {
    name: 'Poli Jantung & Pembuluh',
    doctor: 'dr. Aditya Pratama, Sp.JP',
    schedule: 'Senin – Jumat • 09:00 - 14:00',
    image: '/images/landing/doc-aditya.jpg',
  },
  {
    name: 'Poli Gigi & Mulut',
    doctor: 'drg. Rina Kusuma',
    schedule: 'Senin – Sabtu • 08:00 - 17:00',
    image: '/images/landing/poli-icon.png',
  },
  {
    name: 'Poli Kesehatan Mata',
    doctor: 'dr. Maya Lestari, Sp.M',
    schedule: 'Senin – Jumat • 10:00 - 15:00',
    image: '/images/landing/doc-maya.png',
  },
];

const TESTIMONIALS = [
  {
    quote:
      'Proses check-in di loket cepat sekali, tidak perlu antre lama. Dokter spesialisnya sangat ramah dan menjelaskan hasil pemeriksaan dengan jelas.',
    author: 'Budi Hartono',
    role: 'Pasien Poli Penyakit Dalam',
  },
  {
    quote:
      'Layar monitor antrean dan panggilan suara sangat membantu. Ruang tunggu nyaman dan petugas loket sangat sigap melayani.',
    author: 'Siti Aminah',
    role: 'Pasien Poli Kesehatan Anak',
  },
  {
    quote:
      'Pendaftaran jalur VIP mudah dan jadwal dokter selalu tepat waktu. Rekam medis digitalnya membuat kontrol ulang jauh lebih praktis.',
    author: 'Hendra Kusuma',
    role: 'Pasien Poli Jantung',
  },
];

export const LandingView: React.FC = () => {
  const [openAcc, setOpenAcc] = useState<string>('acc-1');
  const [activeNav, setActiveNav] = useState<string>('beranda');
  const rootRef = useRef<HTMLDivElement>(null);
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    const lenis = new Lenis({
      lerp: 0.16,
      wheelMultiplier: 1.15,
      touchMultiplier: 1.4,
      smoothWheel: true,
      autoRaf: false,
    });
    lenisRef.current = lenis;

    lenis.on('scroll', ScrollTrigger.update);

    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    const mm = gsap.matchMedia();
    const ctx = gsap.context(() => {
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        gsap.fromTo(
          '.lp-anim-hero-img',
          { scale: 1.08 },
          { scale: 1, duration: 1.25, ease: 'power3.out' },
        );

        gsap.fromTo(
          '.lp-anim-hero-item',
          { y: 22, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.75, stagger: 0.1, ease: 'power3.out' },
        );

        gsap.fromTo(
          '.lp-anim-stat',
          { y: 24, opacity: 0 },
          {
            y: 0,
            opacity: 1,
            duration: 0.65,
            stagger: 0.08,
            ease: 'power3.out',
            scrollTrigger: {
              trigger: '.lp-anim-stats-wrap',
              start: 'top 86%',
              once: true,
            },
          },
        );

        gsap.utils.toArray<HTMLElement>('.lp-anim-clip').forEach((el) => {
          gsap.fromTo(
            el,
            { clipPath: 'inset(10% 0% 0% 0%)', y: 24, opacity: 0 },
            {
              clipPath: 'inset(0% 0% 0% 0%)',
              y: 0,
              opacity: 1,
              duration: 0.9,
              ease: 'power4.out',
              scrollTrigger: {
                trigger: el,
                start: 'top 86%',
                once: true,
              },
            },
          );
        });

        ScrollTrigger.batch('.lp-anim-card', {
          start: 'top 88%',
          once: true,
          onEnter: (batch) =>
            gsap.fromTo(
              batch,
              { y: 26, opacity: 0 },
              {
                y: 0,
                opacity: 1,
                duration: 0.65,
                stagger: 0.09,
                ease: 'power3.out',
                overwrite: true,
              },
            ),
        });

        gsap.to('.lp-anim-float', {
          y: -6,
          rotation: 2,
          duration: 3.2,
          repeat: -1,
          yoyo: true,
          ease: 'sine.inOut',
        });
      });

      NAV_ITEMS.forEach(({ id }) => {
        const sectionEl = document.getElementById(id);
        if (!sectionEl) return;
        ScrollTrigger.create({
          trigger: sectionEl,
          start: 'top 42%',
          end: 'bottom 42%',
          onEnter: () => setActiveNav(id),
          onEnterBack: () => setActiveNav(id),
        });
      });
    }, rootRef);

    const refreshTimer = window.setTimeout(() => ScrollTrigger.refresh(), 350);

    return () => {
      window.clearTimeout(refreshTimer);
      ctx.revert();
      mm.revert();
      gsap.ticker.remove(tick);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  function handleNavClick(e: React.MouseEvent<HTMLAnchorElement>, id: string) {
    e.preventDefault();
    setActiveNav(id);
    const target = document.getElementById(id);
    if (!target) return;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target, { offset: -90 });
    } else {
      target.scrollIntoView({ behavior: 'smooth' });
    }
  }

  return (
    <div ref={rootRef} className="min-h-screen bg-white text-slate-800">
      {/* 1. Floating Curved Pill Navbar */}
      <header className="fixed left-0 right-0 top-3.5 z-40 mx-auto w-[min(1280px,calc(100%-32px))] rounded-full border border-slate-200/80 bg-white/95 px-5 py-2.5 shadow-[0_10px_30px_-12px_rgba(15,23,42,0.14)] backdrop-blur-md sm:px-7">
        <div className="flex items-center justify-between gap-6">
          <Link href="/" className="inline-flex items-center gap-2.5 no-underline">
            <img
              src="/images/logo-prima.png"
              alt="Logo RS Prima"
              className="h-10 w-10 shrink-0 rounded-[10px] object-contain"
            />
            <span className="flex flex-col leading-[1.15]">
              <strong className="text-[16px] font-extrabold text-[#0d5c63]">RS Prima</strong>
              <small className="text-[11px] font-medium text-slate-500">Rumah Sakit Umum</small>
            </span>
          </Link>

          <nav className="hidden items-center gap-8 lg:flex" aria-label="Navigasi Beranda">
            {NAV_ITEMS.map((item) => {
              const isActive = activeNav === item.id;
              return (
                <a
                  key={item.id}
                  href={`#${item.id}`}
                  onClick={(e) => handleNavClick(e, item.id)}
                  className={`relative py-1.5 text-sm font-semibold no-underline transition-colors after:absolute after:bottom-0 after:left-0 after:h-[2px] after:w-full after:origin-left after:rounded-full after:bg-[#0d5c63] after:transition-transform after:duration-200 hover:text-[#0d5c63] hover:after:scale-x-100 ${
                    isActive
                      ? 'text-[#0d5c63] after:scale-x-100'
                      : 'text-slate-600 after:scale-x-0'
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <Link
            href="/login"
            className="inline-flex items-center gap-3 rounded-full bg-slate-900 py-[5px] pl-[18px] pr-[5px] text-[13.5px] font-bold text-white no-underline transition-all hover:-translate-y-px hover:opacity-95"
          >
            <span>Login</span>
            <span
              className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-full bg-white text-slate-900"
              aria-hidden="true"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
            </span>
          </Link>
        </div>
      </header>

      {/* 2. Hero */}
      <section id="beranda" className="mx-auto w-[min(1344px,calc(100%-48px))] scroll-mt-24 pt-[92px]">
        <div className="relative min-h-[480px] overflow-hidden rounded-[24px] bg-[#0d5c63] sm:h-[564px]">
          <img
            src="/images/landing/hero-hospital.jpg"
            alt="Gedung Rumah Sakit RS Prima"
            className="lp-anim-hero-img absolute inset-0 h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-900/50 via-slate-900/22 to-transparent" />

          <div className="relative z-10 flex h-full flex-col justify-end px-[22px] py-7 sm:px-12 sm:py-11">
            <div className="flex flex-wrap items-end justify-end gap-5">
              <div className="lp-anim-hero-item w-[244px] rounded-[18px] bg-white px-[18px] py-3.5 shadow-[0_14px_30px_-12px_rgba(15,23,42,0.28)]">
                <strong className="mb-2.5 block text-[13.5px] font-bold text-slate-800">
                  Layanan IGD 24/7
                </strong>
                <div className="flex items-center gap-3">
                  <div className="inline-flex items-center">
                    <img
                      src="/images/avatar-1.jpg"
                      alt=""
                      className="h-[34px] w-[34px] rounded-full border-2 border-white object-cover"
                    />
                    <img
                      src="/images/avatar-2.jpg"
                      alt=""
                      className="-ml-2 h-[34px] w-[34px] rounded-full border-2 border-white object-cover"
                    />
                    <span className="-ml-2 inline-flex h-[34px] w-[34px] items-center justify-center rounded-full border-2 border-white bg-[#62b6b8] text-[11px] font-bold text-white">
                      50+
                    </span>
                  </div>
                  <span className="text-xs font-semibold leading-[1.3] text-slate-800">
                    50+ Dokter
                    <br />
                    Spesialis
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Stats Banner */}
      <section className="lp-anim-stats-wrap mx-auto mt-6 w-[min(1344px,calc(100%-48px))]">
        <div
          className="relative overflow-hidden rounded-[24px] px-5 py-7 text-center text-white sm:px-12 sm:pb-8 sm:pt-10"
          style={{ background: 'linear-gradient(135deg, #0d5c63 0%, #0a7a80 100%)' }}
        >
          <svg className="lp-anim-float pointer-events-none absolute -bottom-4 left-2 opacity-25" width="120" height="110" viewBox="0 0 120 110" fill="none" aria-hidden="true">
            <polygon points="60,6 114,104 6,104" fill="#149195" />
          </svg>
          <svg className="lp-anim-float pointer-events-none absolute -bottom-5 right-3 opacity-20" width="150" height="138" viewBox="0 0 150 138" fill="none" aria-hidden="true">
            <polygon points="75,6 144,132 6,132" fill="#149195" />
          </svg>
          <svg className="lp-anim-float pointer-events-none absolute right-44 top-4 opacity-15" width="90" height="84" viewBox="0 0 90 84" fill="none" aria-hidden="true">
            <polygon points="45,4 86,80 4,80" fill="#5eead4" />
          </svg>
          <span className="lp-anim-float pointer-events-none absolute left-[24%] top-6 h-[30px] w-[30px] rotate-45 rounded-[4px] bg-[#5eead4] opacity-15" aria-hidden="true" />
          <div className="relative z-10 grid grid-cols-2 gap-6 sm:grid-cols-4">
            <div className="lp-anim-stat flex flex-col items-center gap-1.5">
              <strong className="text-[clamp(2.1rem,3.5vw,3rem)] font-extrabold leading-none text-white">
                10k+
              </strong>
              <span className="text-sm font-medium text-[#9bd3d4]">Pasien Terlayani</span>
            </div>
            <div className="lp-anim-stat flex flex-col items-center gap-1.5">
              <strong className="text-[clamp(2.1rem,3.5vw,3rem)] font-extrabold leading-none text-white">
                95%
              </strong>
              <span className="text-sm font-medium text-[#9bd3d4]">Tingkat Kepuasan</span>
            </div>
            <div className="lp-anim-stat flex flex-col items-center gap-1.5">
              <strong className="text-[clamp(2.1rem,3.5vw,3rem)] font-extrabold leading-none text-white">
                50+
              </strong>
              <span className="text-sm font-medium text-[#9bd3d4]">Dokter Spesialis</span>
            </div>
            <div className="lp-anim-stat flex flex-col items-center gap-1.5">
              <strong className="text-[clamp(2.1rem,3.5vw,3rem)] font-extrabold leading-none text-white">
                9+
              </strong>
              <span className="text-sm font-medium text-[#9bd3d4]">Poliklinik Aktif</span>
            </div>
          </div>
          <p className="relative z-10 mt-[26px] text-[13px] text-slate-300">
            Berdasarkan data layanan rawat jalan, IGD 24 jam, dan rawat inap RS Prima secara
            realtime.
          </p>
        </div>
      </section>

      {/* 4. Tentang Kami */}
      <section
        id="tentang"
        className="mx-auto w-[min(1344px,calc(100%-48px))] scroll-mt-24 pb-3 pt-16"
      >
        <div className="mb-9 grid grid-cols-1 items-start gap-8 lg:grid-cols-[280px_1fr]">
          <div className="flex flex-col gap-3">
            <span className="text-sm font-bold text-slate-800">&#9733; 5.0 Ulasan Pasien</span>
            <div className="inline-flex items-center">
              <img
                src="/images/avatar-1.jpg"
                alt=""
                className="h-10 w-10 rounded-full border-2 border-white object-cover"
              />
              <img
                src="/images/avatar-2.jpg"
                alt=""
                className="-ml-2 h-10 w-10 rounded-full border-2 border-white object-cover"
              />
              <img
                src="/images/avatar-3.jpg"
                alt=""
                className="-ml-2 h-10 w-10 rounded-full border-2 border-white object-cover"
              />
              <span className="-ml-2 inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-white bg-slate-800 text-[11px] font-bold text-white">
                +560
              </span>
            </div>
          </div>
          <h2 className="m-0 text-[clamp(1.5rem,2.3vw,2.05rem)] font-extrabold leading-[1.28] tracking-[-0.02em] text-[#0d4a4f]">
            Kami adalah rumah sakit terpercaya yang berkomitmen memberikan layanan medis{' '}
            <span className="text-[#16a34a]">aman, cepat, dan berkualitas.</span>
          </h2>
        </div>

        <div className="grid grid-cols-1 items-center gap-9 lg:grid-cols-[1.35fr_1fr]">
          <div className="grid grid-cols-1 items-start gap-6 sm:grid-cols-[260px_1fr]">
            <img
              src="/images/landing/about-lobby.jpg"
              alt="Lobby RS Prima"
              className="lp-anim-clip h-[260px] w-full rounded-[20px] object-cover"
            />
            <img
              src="/images/landing/about-room.jpg"
              alt="Ruang Perawatan RS Prima"
              className="lp-anim-clip h-[300px] w-full rounded-[20px] object-cover"
            />
          </div>

          <div>
            <p className="mb-5 text-[14.5px] leading-[1.65] text-slate-600">
              Tim dokter spesialis, perawat, dan tenaga medis kami bekerja terpadu agar setiap
              pasien mendapat penanganan yang tepat dan nyaman.
            </p>
            <ul className="flex list-none flex-col gap-3 p-0">
              <li className="flex items-center gap-2.5 text-[14.5px] font-semibold text-slate-800">
                <span className="font-extrabold text-[#0b878a]" aria-hidden="true">
                  &#10003;
                </span>
                <span>Dokter Spesialis Tersertifikasi</span>
              </li>
              <li className="flex items-center gap-2.5 text-[14.5px] font-semibold text-slate-800">
                <span className="font-extrabold text-[#0b878a]" aria-hidden="true">
                  &#10003;
                </span>
                <span>Rekam Medis &amp; Antrean Digital</span>
              </li>
              <li className="flex items-center gap-2.5 text-[14.5px] font-semibold text-slate-800">
                <span className="font-extrabold text-[#0b878a]" aria-hidden="true">
                  &#10003;
                </span>
                <span>Jalur Layanan UMUM &amp; VIP</span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 5. Layanan & Poliklinik Kami */}
      <section
        id="layanan"
        className="mx-auto w-[min(1344px,calc(100%-48px))] scroll-mt-24 pb-3 pt-16"
      >
        <div className="mb-9 text-center">
          <h2 className="m-0 text-[clamp(1.7rem,2.5vw,2.25rem)] font-extrabold tracking-[-0.02em] text-[#0d4a4f]">
            Layanan &amp; <span className="text-[#16a34a]">Poliklinik</span> Kami
          </h2>
          <p className="mt-2 text-[14.5px] text-slate-500">
            Layanan medis terpadu dengan fasilitas rawat jalan &amp; rawat inap modern
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {SERVICES.map((srv) => (
            <article
              key={srv.title}
              className="lp-anim-card flex flex-col gap-3 rounded-[20px] border border-slate-200 bg-white p-3 pb-[22px] transition-transform duration-200 hover:-translate-y-1"
            >
              <div className="relative h-[250px] overflow-hidden rounded-[14px]">
                <img src={srv.img} alt={srv.title} className="h-full w-full object-cover transition-transform duration-500 hover:scale-105" />
              </div>
              <h3 className="mx-2 mt-1 text-[18px] font-bold text-slate-800">{srv.title}</h3>
              <p className="mx-2 text-[13.5px] leading-[1.55] text-slate-500">{srv.desc}</p>
            </article>
          ))}
        </div>
      </section>

      {/* 6. Tenaga Medis Berpengalaman & Accordion */}
      <section className="mx-auto w-[min(1344px,calc(100%-48px))] pb-3 pt-16">
        <div className="grid grid-cols-1 items-center gap-9 rounded-[24px] bg-[#f1fafa] p-5 sm:p-10 lg:grid-cols-2">
          <div>
            <h2 className="m-0 text-[clamp(1.6rem,2.4vw,2.15rem)] font-extrabold leading-[1.2] tracking-[-0.02em] text-[#0d4a4f]">
              Tenaga Medis <span className="text-[#16a34a]">Berpengalaman</span>
              <br />
              &amp; Tersertifikasi
            </h2>
            <p className="mb-6 mt-2.5 text-[14.5px] text-slate-600">
              Jadwalkan kunjungan Anda hari ini dan dapatkan pelayanan medis terpercaya.
            </p>

            <div className="flex flex-col gap-2.5">
              {ACCORDION_ITEMS.map((item) => {
                const isOpen = openAcc === item.id;
                return (
                  <div
                    key={item.id}
                    className={`overflow-hidden rounded-[14px] border transition-colors ${
                      isOpen
                        ? 'border-[#0d5c63] bg-[#0d5c63] text-white'
                        : 'border-slate-200 bg-white text-slate-800'
                    }`}
                  >
                    <button
                      type="button"
                      className="flex w-full cursor-pointer items-center justify-between gap-3 border-none bg-transparent px-5 py-4 text-left text-[14.5px] font-bold text-inherit"
                      aria-expanded={isOpen}
                      onClick={() => setOpenAcc(isOpen ? '' : item.id)}
                    >
                      <span>{item.title}</span>
                      <span className="text-[18px] font-semibold leading-none" aria-hidden="true">
                        {isOpen ? '−' : '+'}
                      </span>
                    </button>
                    {isOpen && (
                      <ul className="m-0 flex list-none flex-col gap-1.5 px-5 pb-4 text-[13.5px] text-slate-200">
                        {item.bullets.map((b) => (
                          <li key={b}>&bull; {b}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="relative">
            <img
              src="/images/landing/pros-doctor.jpg"
              alt="Dokter Spesialis RS Prima"
              className="lp-anim-clip block h-[460px] w-full rounded-[20px] object-cover"
            />
            <div className="lp-anim-card absolute bottom-5 left-5 w-[240px] rounded-[16px] bg-white px-[18px] py-3.5 shadow-[0_14px_30px_-12px_rgba(15,23,42,0.25)]">
              <strong className="mb-2.5 block text-[13px] font-bold text-slate-800">
                Aktivitas Layanan Poli
              </strong>
              <div className="flex h-[54px] items-end gap-2.5" aria-hidden="true">
                <span className="flex-1 rounded-[6px] bg-[#62b6b8]" style={{ height: '36px' }} />
                <span className="flex-1 rounded-[6px] bg-[#62b6b8]" style={{ height: '48px' }} />
                <span className="flex-1 rounded-[6px] bg-[#62b6b8]" style={{ height: '30px' }} />
                <span className="flex-1 rounded-[6px] bg-[#0d5c63]" style={{ height: '52px' }} />
                <span className="flex-1 rounded-[6px] bg-[#62b6b8]" style={{ height: '42px' }} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Kata Pasien Kami */}
      <section className="mx-auto w-[min(1344px,calc(100%-48px))] pb-3 pt-16">
        <div className="mb-9 text-center">
          <h2 className="m-0 text-[clamp(1.7rem,2.5vw,2.25rem)] font-extrabold tracking-[-0.02em] text-[#0d4a4f]">
            Kata <span className="text-[#16a34a]">Pasien</span> Kami
          </h2>
          <p className="mt-2 text-[14.5px] text-slate-500">
            Pengalaman nyata pasien yang berobat di RS Prima
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {TESTIMONIALS.map((t) => (
            <article
              key={t.author}
              className="lp-anim-card relative flex flex-col gap-3 overflow-hidden rounded-[20px] p-[26px] text-white"
              style={{ background: 'linear-gradient(145deg, #0d5c63 0%, #09767c 100%)' }}
            >
              <svg className="lp-anim-float pointer-events-none absolute -bottom-3 -right-2 opacity-20" width="108" height="100" viewBox="0 0 108 100" fill="none" aria-hidden="true">
                <polygon points="54,6 102,94 6,94" fill="#149195" />
              </svg>
              <span className="lp-anim-float pointer-events-none absolute bottom-5 left-5 h-[26px] w-[26px] rotate-45 rounded-[4px] bg-[#5eead4] opacity-15" aria-hidden="true" />
              <span
                className="relative z-10 text-[40px] font-extrabold leading-[0.8] text-[#d6e9ea]"
                aria-hidden="true"
              >
                &ldquo;
              </span>
              <p className="relative z-10 flex-1 text-sm leading-[1.65] text-white">{t.quote}</p>
              <div className="relative z-10 flex flex-col gap-0.5 pt-2">
                <strong className="text-sm font-bold">{t.author}</strong>
                <span className="text-[12.5px] text-slate-300">{t.role}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 8. Poliklinik & Dokter Spesialis */}
      <section
        id="poliklinik"
        className="mx-auto w-[min(1344px,calc(100%-48px))] scroll-mt-24 pb-3 pt-16"
      >
        <div className="mb-9 text-center">
          <h2 className="m-0 text-[clamp(1.7rem,2.5vw,2.25rem)] font-extrabold tracking-[-0.02em] text-[#0d4a4f]">
            Poliklinik &amp; <span className="text-[#16a34a]">Dokter Spesialis</span>
          </h2>
          <p className="mt-2 text-[14.5px] text-slate-500">
            Jadwal praktik dokter spesialis terpadu untuk layanan rawat jalan setiap hari
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {POLYCLINICS.map((p) => (
            <article
              key={p.name}
              className="lp-anim-card flex items-center justify-between gap-3 rounded-[18px] border border-slate-200 bg-slate-50 px-5 py-[22px] transition-colors hover:border-[#0d5c63]/40"
            >
              <div className="flex flex-col gap-1.5">
                <h3 className="m-0 text-[17px] font-bold text-slate-800">{p.name}</h3>
                <p className="m-0 text-[13.5px] font-semibold text-[#0b878a]">{p.doctor}</p>
                <span className="text-[12.5px] text-slate-500">{p.schedule}</span>
              </div>
              <img
                src={p.image}
                alt={p.doctor}
                className="h-[82px] w-[82px] shrink-0 rounded-2xl object-cover object-top mix-blend-multiply"
              />
            </article>
          ))}
        </div>
      </section>

      {/* 8C. Jaringan & Transformasi Digital RS Prima (Posisi ke-2 dari bawah) */}
      <section className="mx-auto w-[min(1344px,calc(100%-48px))] pt-16">
        <div className="mb-8 text-center">
          <h2 className="mx-auto max-w-[840px] text-[clamp(1.65rem,2.6vw,2.35rem)] font-extrabold leading-[1.22] tracking-[-0.025em] text-[#0d4a4f]">
            Wujudkan Layanan Rumah Sakit yang
            <br className="hidden md:inline" />{' '}
            <span className="text-[#16a34a]">Terintegrasi, Efisien,</span> dan Siap Menghadapi
            <br className="hidden md:inline" /> Transformasi Digital Bersama RS Prima
          </h2>
          <div className="mt-6">
            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-full bg-[#16a34a] px-7 py-3 text-sm font-bold text-white no-underline shadow-[0_8px_20px_-6px_rgba(22,163,74,0.45)] transition-all hover:-translate-y-0.5 hover:bg-[#15803d]"
            >
              <span>Mulai Sekarang</span>
            </Link>
          </div>
        </div>

        <div className="overflow-hidden rounded-[24px] border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
          <div className="relative mx-auto w-full max-w-[1040px]">
            <svg
              viewBox={indonesiaMap.viewBox}
              className="block h-auto min-h-[220px] w-full"
              role="img"
              aria-label="Peta Jaringan Layanan & Rujukan RS Prima di Indonesia"
            >
              {(indonesiaMap.locations as Array<{ id: string; name: string; path: string }>).map(
                (loc) => (
                  <path
                    key={loc.id}
                    d={loc.path}
                    fill="#0d5c63"
                    stroke="#ffffff"
                    strokeWidth="0.7"
                  />
                ),
              )}

              {/* Location Pins */}
              {[
                { x: 72, y: 118, label: 'Medan' },
                { x: 148, y: 200, label: 'Palembang' },
                { x: 182, y: 238, label: 'Jakarta (Pusat)' },
                { x: 310, y: 265, label: 'Surabaya' },
                { x: 378, y: 125, label: 'Balikpapan' },
                { x: 444, y: 210, label: 'Makassar' },
                { x: 730, y: 215, label: 'Jayapura' },
              ].map((pin) => (
                <g key={pin.label} transform={`translate(${pin.x}, ${pin.y})`}>
                  <circle r="8" fill="#e11d48" opacity="0.24" />
                  <path
                    d="M0 -15 C-5 -15 -9 -11 -9 -6 C-9 1 0 9 0 9 C0 9 9 1 9 -6 C9 -11 5 -15 0 -15 Z"
                    fill="#e11d48"
                  />
                  <circle cy="-6" r="3.2" fill="#ffffff" />
                </g>
              ))}
            </svg>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 text-xs text-slate-500">
              <span>Jaringan rujukan &amp; integrasi SATUSEHAT aktif di 7 kota besar Indonesia</span>
              <span className="font-semibold text-[#0d5c63]">
                Pusat Operasional: RS Prima Jakarta Selatan
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* 9. CTA Banner */}
      <section className="mx-auto my-16 w-[min(1344px,calc(100%-48px))]">
        <div
          className="lp-anim-card relative flex flex-wrap items-center justify-between gap-7 overflow-hidden rounded-[24px] px-5 py-7 text-white sm:px-12 sm:py-11"
          style={{ background: 'linear-gradient(135deg, #0d5c63 0%, #0a7a80 100%)' }}
        >
          <svg className="lp-anim-float pointer-events-none absolute -top-4 left-8 opacity-20" width="110" height="100" viewBox="0 0 110 100" fill="none" aria-hidden="true">
            <polygon points="55,6 104,94 6,94" fill="#149195" />
          </svg>
          <svg className="lp-anim-float pointer-events-none absolute -bottom-6 left-[54%] opacity-20" width="140" height="130" viewBox="0 0 140 130" fill="none" aria-hidden="true">
            <polygon points="70,6 134,124 6,124" fill="#149195" />
          </svg>
          <svg className="lp-anim-float pointer-events-none absolute -bottom-4 right-4 opacity-12" width="96" height="88" viewBox="0 0 96 88" fill="none" aria-hidden="true">
            <polygon points="48,4 92,84 4,84" fill="#5eead4" />
          </svg>
          <div className="relative z-10">
            <h2 className="m-0 text-[clamp(1.6rem,2.5vw,2.2rem)] font-extrabold">
              Siap Konsultasi Dengan Dokter Kami?
            </h2>
            <p className="mt-2 max-w-[56ch] text-[14.5px] text-slate-300">
              Daftar antrean rawat jalan dari rumah atau datang langsung ke loket pendaftaran RS
              Medika.
            </p>
          </div>
          <div className="relative z-10 flex flex-wrap items-center gap-3">
            <a
              href="https://wa.me/6281234567890?text=Halo%20RS%20Medika%2C%20saya%20ingin%20melakukan%20booking%20rawat%20jalan."
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-3 rounded-full bg-white py-[5px] pl-[18px] pr-[5px] text-[13.5px] font-bold text-slate-900 no-underline transition-all hover:-translate-y-px hover:opacity-95"
            >
              <span>WhatsApp Booking: 0812-3456-7890</span>
              <span
                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-full bg-[#0d5c63] text-[15px] font-bold text-white"
                aria-hidden="true"
              >
                &#8599;
              </span>
            </a>
            <a
              href="tel:+62215550188"
              className="inline-flex h-[46px] items-center justify-center rounded-full border-[1.5px] border-white/55 px-[22px] text-[13.5px] font-bold text-white no-underline transition-colors hover:bg-white/10"
            >
              Telp: (021) 555-0188
            </a>
          </div>
        </div>
      </section>

      {/* 10. Footer */}
      <footer id="kontak" className="relative overflow-hidden bg-[#0a4d54] pb-7 pt-14 text-slate-200">
        <svg className="lp-anim-float pointer-events-none absolute -bottom-6 left-2 opacity-55" width="190" height="175" viewBox="0 0 190 175" fill="none" aria-hidden="true">
          <polygon points="95,8 182,167 8,167" fill="#0d5c63" />
        </svg>
        <svg className="lp-anim-float pointer-events-none absolute -bottom-6 right-4 opacity-55" width="180" height="165" viewBox="0 0 180 165" fill="none" aria-hidden="true">
          <polygon points="90,8 172,157 8,157" fill="#0d5c63" />
        </svg>
        <span className="lp-anim-float pointer-events-none absolute left-[28%] top-12 h-[34px] w-[34px] rotate-45 rounded-[5px] bg-[#5eead4] opacity-[0.18]" aria-hidden="true" />
        <span className="lp-anim-float pointer-events-none absolute right-[28%] top-10 h-3.5 w-3.5 rounded-full bg-[#5eead4] opacity-[0.22]" aria-hidden="true" />
        <div className="relative z-10 mx-auto w-[min(1344px,calc(100%-48px))]">
          <div className="grid grid-cols-1 gap-9 border-b border-[#1e828b] pb-9 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
            <div>
              <div className="inline-flex items-center gap-2.5">
                <img
                  src="/images/logo-prima.png"
                  alt="Logo RS Prima"
                  className="h-11 w-11 shrink-0 rounded-[10px] bg-white object-contain p-0.5"
                />
                <span className="flex flex-col leading-[1.15]">
                  <strong className="text-[18px] font-extrabold text-white">RS Prima</strong>
                  <small className="text-[11px] font-medium text-[#9bd3d4]">Rumah Sakit Umum</small>
                </span>
              </div>
              <p className="mt-4 max-w-[34ch] text-[13.5px] leading-[1.65] text-slate-300">
                Memberikan pelayanan kesehatan terpadu, aman, dan humanis dengan dukungan teknologi
                antrean &amp; rekam medis digital.
              </p>
            </div>

            <div>
              <h4 className="mb-3.5 text-xs font-bold tracking-[0.06em] text-teal-300">
                LAYANAN KAMI
              </h4>
              <ul className="m-0 flex list-none flex-col gap-[9px] p-0 text-[13.5px] text-slate-200">
                <li>Pendaftaran Rawat Jalan</li>
                <li>Instalasi Gawat Darurat</li>
                <li>Rawat Inap &amp; VIP</li>
                <li>Laboratorium &amp; MRI</li>
                <li>Farmasi 24 Jam</li>
              </ul>
            </div>

            <div>
              <h4 className="mb-3.5 text-xs font-bold tracking-[0.06em] text-teal-300">
                POLIKLINIK
              </h4>
              <ul className="m-0 flex list-none flex-col gap-[9px] p-0 text-[13.5px] text-slate-200">
                <li>Poli Penyakit Dalam</li>
                <li>Poli Kesehatan Anak</li>
                <li>Poli Kebidanan &amp; Kandungan</li>
                <li>Poli Jantung</li>
                <li>Poli Gigi &amp; Mata</li>
              </ul>
            </div>

            <div>
              <h4 className="mb-3.5 text-xs font-bold tracking-[0.06em] text-teal-300">
                KONTAK &amp; LOKASI
              </h4>
              <ul className="m-0 flex list-none flex-col gap-[9px] p-0 text-[13.5px] text-slate-200">
                <li>Jl. Kesehatan Raya No. 88</li>
                <li>Jakarta Selatan 12430</li>
                <li>info@rsprima.id</li>
                <li>Jam Besuk: 11:00 - 13:00</li>
                <li>Sesi Sore: 17:00 - 19:00</li>
              </ul>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-[22px] text-[12.5px] text-[#9bd3d4]">
            <span>&copy; 2026 RS Prima &bull; Sistem Informasi Manajemen Rumah Sakit</span>
            <span>Kebijakan Privasi &bull; Syarat &amp; Ketentuan</span>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Contact Pill */}
      <a
        href="https://wa.me/6281234567890?text=Halo%20RS%20Prima%2C%20saya%20ingin%20menghubungi%20layanan%20informasi%20%26%20booking."
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Hubungi Kami via WhatsApp Senin sampai Minggu 24 Jam"
        className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-3 rounded-full bg-[#0b7a53] py-2 pl-2 pr-6 text-white no-underline shadow-[0_12px_28px_-6px_rgba(6,78,59,0.5)] transition-transform duration-150 hover:-translate-y-0.5 hover:bg-[#096846]"
      >
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#22c55e]">
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
            <path d="M9.5 9.5c.3 1.8 2.2 3.7 4 4 .5.1 1-.2 1.3-.5l.6-.6c.3-.3.8-.3 1.1 0l1.2 1.2c.3.3.3.8 0 1.1-.6.7-1.6 1.1-2.6.9-2.8-.5-5.6-3.3-6.1-6.1-.2-1 .2-2 .9-2.6.3-.3.8-.3 1.1 0l1.2 1.2c.3.3.3.8 0 1.1l-.6.6c-.3.3-.6.8-.5 1.3z" />
          </svg>
        </span>
        <span className="flex flex-col leading-[1.2]">
          <span className="text-[11px] font-bold tracking-[0.06em] text-emerald-100 uppercase">
            HUBUNGI KAMI
          </span>
          <strong className="text-[13.5px] font-bold text-white">
            Senin &ndash; Minggu 24 Jam
          </strong>
        </span>
      </a>
    </div>
  );
};
