import Link from "next/link";

export function Wordmark({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="display text-[22px] font-semibold lowercase tracking-tight text-white">
      doclens
    </Link>
  );
}
