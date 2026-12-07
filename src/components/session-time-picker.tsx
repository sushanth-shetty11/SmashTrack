"use client";

import PlayerSelect from "@/components/player-select";

const hourOptions = Array.from({ length: 12 }, (_, index) => {
  const hour = String(index + 1);
  return { value: hour, label: hour };
});

const minuteOptions = Array.from({ length: 60 }, (_, minute) => {
  const value = String(minute).padStart(2, "0");
  return { value, label: value };
});

const periodOptions = [
  { value: "AM", label: "AM" },
  { value: "PM", label: "PM" },
];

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
  const [hours24, minutes] = value.split(":").map(Number);
  const hour12 = String(hours24 % 12 || 12);
  const period = hours24 >= 12 ? "PM" : "AM";

  function toTimeValue(hour: string, minute: string, nextPeriod: string) {
    const hour24 = (Number(hour) % 12) + (nextPeriod === "PM" ? 12 : 0);
    return `${String(hour24).padStart(2, "0")}:${minute}`;
  }

  return (
    <div aria-label={`${label} time`} className="session-time-picker" role="group">
      <PlayerSelect
        ariaLabel={`${label} hour`}
        className="time-picker-hour"
        compact
        id={id}
        onChange={(hour) => onChange(toTimeValue(hour, String(minutes).padStart(2, "0"), period))}
        options={hourOptions}
        value={hour12}
      />
      <span aria-hidden="true" className="session-time-separator">:</span>
      <PlayerSelect
        ariaLabel={`${label} minute`}
        className="time-picker-minute"
        compact
        onChange={(minute) => onChange(toTimeValue(hour12, minute, period))}
        options={minuteOptions}
        value={String(minutes).padStart(2, "0")}
      />
      <PlayerSelect
        ariaLabel={`${label} AM or PM`}
        className="time-picker-period"
        compact
        onChange={(nextPeriod) => onChange(toTimeValue(hour12, String(minutes).padStart(2, "0"), nextPeriod))}
        options={periodOptions}
        value={period}
      />
    </div>
  );
}
