export function BonusSelect({ name, points, disabled, onChange }: {
  name: string; points: number; disabled: boolean; onChange?: (points: number) => void;
}) {
  if (!onChange) return <>{points}</>;
  return <select aria-label={"คะแนนช่วย " + name} disabled={disabled}
    value={points} onChange={event => onChange(Number(event.target.value))}>
    <option value={0}>ไม่มี</option>
    {[0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map(value => <option key={value} value={value}>+{value}</option>)}
  </select>;
}
