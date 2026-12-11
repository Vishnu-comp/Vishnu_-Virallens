import Link from "next/link";
import { Backdrop } from "@/components/Backdrop";
import { Wordmark } from "@/components/Wordmark";

const PILLARS = [
  {
    number: "01",
    title: "Answers you can check",
    body: "Every sentence is tied to a document, a version and a page. If the passages do not answer the question, the app says so instead of guessing.",
  },
  {
    number: "02",
    title: "Private by default",
    body: "Each account only ever retrieves its own documents. Deleting a document removes its passages, its vectors and the answers built from them.",
  },
  {
    number: "03",
    title: "The current version, always",
    body: "Upload a new revision of a document and it supersedes the old one. Answers stop citing the version you replaced.",
  },
];

export default function Home() {
  return (
    <main className="relative min-h-screen overflow-hidden">
      <Backdrop />

      <header className="relative z-10 flex items-center justify-between px-8 py-7">
        <Wordmark />
        <nav className="flex items-center gap-3">
          <Link href="/login" className="pill-ghost">
            Sign in
          </Link>
          <Link href="/signup" className="pill hidden sm:inline-flex">
            Start free
          </Link>
        </nav>
      </header>

      <section className="relative z-10 px-8 pb-24 pt-16 sm:pt-24">
        <div className="mx-auto grid max-w-[1180px] gap-10 lg:grid-cols-[1.15fr_1px_0.85fr] lg:items-center">
          <h1 className="display text-[52px] font-bold uppercase leading-[0.92] sm:text-[76px]">
            Ask your
            <br />
            documents
            <br />
            anything
          </h1>
          <div className="hidden h-full w-px bg-line lg:block" />
          <div>
            <p className="max-w-[420px] text-[15px] leading-relaxed text-[#cfcfd6]">
              Upload contracts, policies, manuals or reports. Ask a question in plain language. Get an
              answer that shows the document, the version and the page it came from, or an honest
              &ldquo;not in your documents&rdquo;.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="pill">
                Start free
              </Link>
              <Link href="/login" className="pill-ghost">
                I have an account
              </Link>
            </div>
            <p className="mt-6 text-[11px] uppercase tracking-[0.18em] text-muted">
              Next.js · Express · SQLite · Node 18
            </p>
          </div>
        </div>
      </section>

      <div className="relative z-10 mx-auto max-w-[1180px] px-8">
        <div className="hairline" />
      </div>

      <section className="relative z-10 mx-auto max-w-[1180px] px-8 py-20">
        <p className="eyebrow">What it does</p>
        <div className="mt-10 grid gap-8 md:grid-cols-3">
          {PILLARS.map((pillar) => (
            <article key={pillar.number} className="card p-7">
              <span className="eyebrow">{pillar.number}</span>
              <h2 className="display mt-4 text-[22px] font-semibold uppercase leading-tight">
                {pillar.title}
              </h2>
              <p className="mt-4 text-[13px] leading-relaxed text-muted">{pillar.body}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="relative z-10 mx-auto max-w-[1180px] px-8 pb-14">
        <div className="hairline mb-6" />
        <div className="flex flex-col gap-3 text-[11px] uppercase tracking-[0.18em] text-muted sm:flex-row sm:items-center sm:justify-between">
          <span>Take-home build for Virallens</span>
          <span>Runs on your machine · no document leaves it</span>
        </div>
      </footer>
    </main>
  );
}
