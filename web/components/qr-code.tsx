import { encode } from "uqr";

export function QrCode({ text, label }: { text: string; label: string }) {
  // Four squares of white all round is what the QR standard asks for, so that cameras find the edge.
  const { data, size } = encode(text, { border: 4 });
  const squares = data.flatMap((row, y) =>
    row.flatMap((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : [])),
  );
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="bg-surface text-text aspect-square w-full max-w-80"
    >
      <path d={squares.join("")} fill="currentColor" />
    </svg>
  );
}
