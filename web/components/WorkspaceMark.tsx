/**
 * The three-bar mark, shared by the marketing header and the signed-in shell so the brand reads the
 * same on both surfaces. Crimson stays on the centre bar, where it has always been.
 */
const MARK_BARS = ["h-2.5", "h-1", "h-3"];

export default function WorkspaceMark() {
  return (
    <span aria-hidden="true" className="flex h-4 items-end gap-[2px]">
      {MARK_BARS.map((height, i) => (
        <span
          key={i}
          className={`w-[3px] rounded-[1px] ${height} ${i === 1 ? "bg-held" : "bg-foreground/35"}`}
        />
      ))}
    </span>
  );
}
