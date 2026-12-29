/** What someone is about to agree to, in the figures that matter. Shown before anything permanent. */
export function Summary({ rows }: { rows: [name: string, value: string][] }) {
  return (
    <dl className="bg-surface grid w-full max-w-[34rem] gap-2 p-4">
      {rows.map(([name, value]) => (
        <div key={name} className="flex items-baseline justify-between gap-4">
          <dt>{name}</dt>
          <dd className="shrink-0 font-bold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
