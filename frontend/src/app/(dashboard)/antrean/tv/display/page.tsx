import { QueueTvBoard } from '@/features/queue/components/QueueTvBoard';

export default function StandaloneTvPage() {
  return (
    <main className="flex min-h-dvh flex-col gap-6 bg-[#f0f7f6] p-5 md:p-8 lg:p-10">
      <h1 className="text-[clamp(1.85rem,3.1vw,3.5rem)] font-extrabold leading-tight text-[#0d5c63]">Antrean RS Prima</h1>
      <QueueTvBoard presentation />
    </main>
  );
}
