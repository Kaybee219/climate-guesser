import Link from "next/link";
import { LogoMark } from "@/components/LogoMark";
import { StartPanel } from "@/components/StartPanel";

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col">
      <main id="main" className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-10 sm:py-16">
        <section className="flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <LogoMark />
            <span className="eyebrow">A weather atlas game</span>
          </div>
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Climate Guesser</h1>
          <p className="max-w-xl text-lg text-ink-soft">
            Read a city&apos;s year of temperature, wind and daylight, then pin where on Earth you think it is.
          </p>
          <StartPanel />
        </section>

        <section aria-labelledby="how-h" className="panel p-5 sm:p-6">
          <h2 id="how-h" className="text-lg font-bold">
            How to play
          </h2>
          <ol className="mt-4 grid gap-5 sm:grid-cols-3">
            <HowStep
              n={1}
              title="Read the temperature curve"
              body="A peak in July points north of the equator; a peak in January points south. A flat line suggests the tropics."
              icon={
                <svg viewBox="0 0 64 32" className="h-8 w-16" aria-hidden="true">
                  <line x1="0" y1="22" x2="64" y2="22" stroke="#14274e" strokeDasharray="3 3" strokeWidth="1" />
                  <path
                    d="M2 26 C16 24, 22 4, 32 4 S 48 22, 62 26"
                    fill="none"
                    stroke="#d9583c"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />
                </svg>
              }
            />
            <HowStep
              n={2}
              title="Check wind and daylight"
              body="Pick any month. Long summer days and short winter days mean high latitude; steady 12-hour days mean near the equator."
              icon={
                <svg viewBox="0 0 64 32" className="h-8 w-16" aria-hidden="true">
                  <circle cx="16" cy="16" r="7" fill="#c4830f" />
                  <path
                    d="M34 11 h20 a4 4 0 1 0 -4 -4 M34 17 h26 M34 23 h16 a4 4 0 1 1 -4 4"
                    fill="none"
                    stroke="#2c6b64"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>
              }
            />
            <HowStep
              n={3}
              title="Pin it and learn"
              body="Drop a pin or search a city, then lock it in. Closer guesses score more, up to 5,000 a round. The reveal shows what you could have spotted."
              icon={
                <svg viewBox="0 0 64 32" className="h-8 w-16" aria-hidden="true">
                  <path d="M20,30 C18,24 12,21 12,14 A8,8 0 1 1 28,14 C28,21 22,24 20,30 Z" fill="#14274e" />
                  <path d="M24 22 Q 38 6 48 18" fill="none" stroke="#14274e" strokeDasharray="3 3" strokeWidth="1.5" />
                  <rect x="44" y="14" width="9" height="9" transform="rotate(45 48.5 18.5)" fill="#d9583c" />
                </svg>
              }
            />
          </ol>
        </section>
      </main>
      <footer className="border-t border-line px-4 py-5 text-center text-xs text-ink-soft">
        Climate data: Open-Meteo / Copernicus ERA5 (CC BY 4.0), 1991–2020 reanalysis averages. Map and places: Natural
        Earth (public domain).{" "}
        <Link href="/about" className="underline">
          Sources and method
        </Link>
      </footer>
    </div>
  );
}

function HowStep({ n, title, body, icon }: { n: number; title: string; body: string; icon: React.ReactNode }) {
  return (
    <li className="flex flex-col gap-2">
      {icon}
      <h3 className="font-semibold">
        <span className="sr-only">Step {n}: </span>
        {title}
      </h3>
      <p className="text-sm leading-relaxed text-ink-soft">{body}</p>
    </li>
  );
}
