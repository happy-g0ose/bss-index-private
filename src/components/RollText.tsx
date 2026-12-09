/**
 * Renders beequip roll / group text.
 *
 * The data in items.json keeps stats as "{HB} 1.01x Bee Attack" (HB = Hive
 * Bonus). Printing that raw looks like a broken template, so the placeholder is
 * replaced with a small yellow HB mark. Everything else is rendered untouched.
 */
const HB = '{HB}';

export default function RollText({
  text,
  className,
}: {
  text?: string | null;
  className?: string;
}) {
  const value = text || '';
  if (!value.includes(HB)) return <>{value}</>;

  const parts = value.split(HB);

  return (
    <span className={className}>
      {parts.map((part, i) => (
        <span key={i}>
          {part}
          {i < parts.length - 1 && (
            <span className="ax-hb" title="Hive Bonus">
              HB
            </span>
          )}
        </span>
      ))}
    </span>
  );
}
