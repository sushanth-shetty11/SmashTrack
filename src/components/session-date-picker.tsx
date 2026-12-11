"use client";

import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

type PopoverPosition = {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
};

const weekdays = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const triggerDateFormatter = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" });
const monthTitleFormatter = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" });
const fullDayLabelFormatter = new Intl.DateTimeFormat("en", {
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});

function parseDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatDateValue(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function SessionDatePicker({
  id,
  onChange,
  value,
}: {
  id: string;
  onChange: (value: string) => void;
  value: string;
}) {
  const pickerId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const selectedDate = parseDate(value);
    return new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
  });
  const [popoverPosition, setPopoverPosition] = useState<PopoverPosition | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    function closeOnPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setIsOpen(false);
    }

    function closeOnScroll(event: Event) {
      if (event.target instanceof Node && popoverRef.current?.contains(event.target)) return;
      setIsOpen(false);
    }

    function closeOnResize() {
      setIsOpen(false);
    }

    window.addEventListener("pointerdown", closeOnPointerDown);
    window.addEventListener("resize", closeOnResize);
    let scrollAttached = false;
    const rafId = window.requestAnimationFrame(() => {
      scrollAttached = true;
      window.addEventListener("scroll", closeOnScroll, true);
    });
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointerdown", closeOnPointerDown);
      if (scrollAttached) window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", closeOnResize);
    };
  }, [isOpen]);

  const selectedDate = parseDate(value);
  const today = new Date();
  const monthStart = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), 1);
  const daysInMonth = new Date(visibleMonth.getFullYear(), visibleMonth.getMonth() + 1, 0).getDate();
  const days = Array.from(
    { length: Math.ceil((monthStart.getDay() + daysInMonth) / 7) * 7 },
    (_, index) => new Date(visibleMonth.getFullYear(), visibleMonth.getMonth(), index - monthStart.getDay() + 1),
  );

  function openPopover() {
    if (!triggerRef.current) return;
    const bounds = triggerRef.current.getBoundingClientRect();
    const width = Math.min(340, window.innerWidth - 24);
    const left = Math.max(12, Math.min(bounds.left, window.innerWidth - width - 12));
    const gap = 6;
    const desiredHeight = Math.min(360, window.innerHeight - 24);
    const actionRow = triggerRef.current.closest(".modal")?.querySelector<HTMLElement>(".modal-actions");
    const actionRowTop = actionRow?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY;
    const spaceBeforeActions = actionRowTop > bounds.bottom
      ? actionRowTop - bounds.bottom - gap
      : Number.POSITIVE_INFINITY;
    const availableBelow = Math.min(window.innerHeight - bounds.bottom - gap - 12, spaceBeforeActions);
    const availableAbove = bounds.top - gap - 12;
    const opensAbove = availableBelow < desiredHeight && availableAbove > availableBelow;
    const availableHeight = Math.min(360, Math.max(120, opensAbove ? availableAbove : availableBelow));

    setPopoverPosition({
      left,
      top: opensAbove ? bounds.top - gap - Math.min(desiredHeight, availableHeight) : bounds.bottom + gap,
      width,
      maxHeight: availableHeight,
    });
    setVisibleMonth(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1));
    setIsOpen(true);
  }

  function closePopover(restoreFocus = false) {
    setIsOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus({ preventScroll: true });
    }
  }

  function selectDate(date: Date) {
    onChange(formatDateValue(date));
    closePopover();
  }

  return (
    <div
      className="session-date-picker"
      onBlur={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
          setIsOpen(false);
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && isOpen) closePopover(true);
      }}
      ref={rootRef}
    >
      <button
        aria-controls={isOpen ? `session-date-calendar-${pickerId}` : undefined}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label="Choose session date"
        className="session-date-trigger"
        id={id}
        onClick={() => isOpen ? closePopover() : openPopover()}
        ref={triggerRef}
        type="button"
      >
        <CalendarDays aria-hidden="true" size={16} />
        <span>{triggerDateFormatter.format(selectedDate)}</span>
        <ChevronDown aria-hidden="true" size={14} />
      </button>
      {isOpen && popoverPosition && (
        <div
          aria-label="Choose session date"
          className="session-date-popover"
          id={`session-date-calendar-${pickerId}`}
          ref={popoverRef}
          role="dialog"
          style={{
            left: popoverPosition.left,
            maxHeight: popoverPosition.maxHeight,
            top: popoverPosition.top,
            width: popoverPosition.width,
          }}
        >
          <div className="session-date-heading">
            <button
              aria-label="Previous month"
              className="session-date-nav"
              onClick={() => setVisibleMonth((month) => new Date(month.getFullYear(), month.getMonth() - 1, 1))}
              type="button"
            >
              <ChevronLeft aria-hidden="true" size={17} />
            </button>
            <h3>{monthTitleFormatter.format(visibleMonth)}</h3>
            <button
              aria-label="Next month"
              className="session-date-nav"
              onClick={() => setVisibleMonth((month) => new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              type="button"
            >
              <ChevronRight aria-hidden="true" size={17} />
            </button>
          </div>
          <div aria-hidden="true" className="session-date-weekdays">
            {weekdays.map((weekday) => <span key={weekday}>{weekday}</span>)}
          </div>
          <div className="session-date-grid">
            {days.map((date) => {
              const dateValue = formatDateValue(date);
              const isSelected = dateValue === value;
              const isToday = dateValue === formatDateValue(today);
              const isInVisibleMonth = date.getMonth() === visibleMonth.getMonth();
              return (
                <button
                  aria-current={isToday ? "date" : undefined}
                  aria-label={fullDayLabelFormatter.format(date)}
                  aria-pressed={isSelected}
                  className={`session-date-day${isInVisibleMonth ? "" : " outside-month"}${isSelected ? " selected" : ""}`}
                  key={dateValue}
                  onClick={() => selectDate(date)}
                  type="button"
                >
                  {date.getDate()}
                </button>
              );
            })}
          </div>
          <div className="session-date-footer">
            <button className="session-date-today" onClick={() => selectDate(today)} type="button">Today</button>
            <button className="session-date-done" onClick={() => closePopover(true)} type="button">Done</button>
          </div>
        </div>
      )}
    </div>
  );
}
