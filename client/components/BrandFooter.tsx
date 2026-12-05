// AGPL-3.0 notice: DineMitra is a modified version of NodeDR POS
// (https://github.com/Raktim94/nodedr-pos, via RajatSharma070904/ResturantQR).
// Keep this credit + source link to stay license-compliant.
export function BrandFooter({ className }: { className?: string }) {
  return (
    <p className={`text-center text-[11px] leading-tight text-foreground/40 ${className ?? ""}`}>
      <span className="font-semibold text-foreground/60">DineMitra</span> · Based on{" "}
      <a
        href="https://github.com/Raktim94/nodedr-pos"
        target="_blank"
        rel="noopener noreferrer"
        className="hover:text-brand hover:underline"
      >
        NodeDR POS
      </a>{" "}
      (AGPL-3.0) ·{" "}
      <a
        href="https://github.com/RajatSharma070904/ResturantQR"
        target="_blank"
        rel="noopener noreferrer"
        className="hover:text-brand hover:underline"
      >
        Source
      </a>
    </p>
  );
}
