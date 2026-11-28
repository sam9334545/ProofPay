import type { CSSProperties, ElementType } from "react";

/**
 * Stagger for an element inside a room. `--s` places it on the scroll scrub
 * (later = resolves later as you approach); `--d` is the same moment in ms for
 * the stacked layout, which plays on a timer instead of scrubbing.
 */
export const d = (ms: number) => ({ "--d": `${ms}ms`, "--s": (ms / 2600).toFixed(3) }) as CSSProperties;

/** A heading whose lines rise out of a mask as its room arrives. Break lines by hand so they never rewrap mid-mask. */
export function Lines({
  lines,
  className = "",
  delay = 0,
  as: Tag = "h2",
}: {
  lines: string[];
  className?: string;
  delay?: number;
  as?: ElementType;
}) {
  return (
    <Tag className={`lines ${className}`}>
      {lines.map((line, i) => (
        <span key={i} className="ln">
          <span style={d(delay + i * 90)}>{line}</span>
        </span>
      ))}
    </Tag>
  );
}
