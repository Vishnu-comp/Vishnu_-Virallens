export function Backdrop({ dim = false }: { dim?: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
      <div
        className={`absolute -left-1/4 top-[-30%] h-[85vh] w-[85vw] rounded-full blur-[130px] animate-drift ${
          dim ? "opacity-25" : "opacity-80"
        }`}
        style={{
          background:
            "radial-gradient(closest-side, rgba(124,42,232,0.85), rgba(53,51,205,0.35) 55%, transparent 72%)",
        }}
      />
      <div
        className={`absolute -right-1/4 top-[8%] h-[70vh] w-[65vw] rounded-full blur-[130px] animate-drift ${
          dim ? "opacity-20" : "opacity-70"
        }`}
        style={{
          animationDelay: "-9s",
          background:
            "radial-gradient(closest-side, rgba(251,100,67,0.7), rgba(124,42,232,0.25) 60%, transparent 75%)",
        }}
      />
      <div
        className={`absolute bottom-[-25%] left-[15%] h-[60vh] w-[60vw] rounded-full blur-[120px] animate-drift ${
          dim ? "opacity-15" : "opacity-60"
        }`}
        style={{
          animationDelay: "-17s",
          background:
            "radial-gradient(closest-side, rgba(53,51,205,0.65), rgba(50,1,198,0.2) 60%, transparent 78%)",
        }}
      />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(5,5,6,0.55)_70%,#050506_100%)]" />
    </div>
  );
}
