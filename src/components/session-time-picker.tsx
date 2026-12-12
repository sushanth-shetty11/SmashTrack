"use client";

/** Compact native single-field time picker for Start / End session times. */
export default function SessionTimePicker({
  id,
  label,
  onChange,
  value,
}: {
  id: string;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  return (
    <input
      aria-label={`${label} time`}
      className="compact-time-input"
      id={id}
      onChange={(event) => {
        if (event.target.value) {
          onChange(event.target.value);
        }
      }}
      type="time"
      value={value}
    />
  );
}
