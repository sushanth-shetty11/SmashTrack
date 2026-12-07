"use client";

import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";

type PlayerSelectOption = {
  value: string;
  label: string;
};

type MenuPosition = {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
};

export default function PlayerSelect({
  ariaLabel,
  className = "",
  compact = false,
  id,
  onChange,
  options,
  value,
}: {
  ariaLabel: string;
  className?: string;
  compact?: boolean;
  id?: string;
  onChange: (value: string) => void;
  options: PlayerSelectOption[];
  value: string;
}) {
  const pickerId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLDivElement | null>>([]);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(Math.max(0, selectedIndex));
  const [menuPosition, setMenuPosition] = useState<MenuPosition | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    function closeOnPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setIsOpen(false);
    }

    function closeOnScroll(event: Event) {
      if (event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      setIsOpen(false);
    }

    function closeOnResize() {
      setIsOpen(false);
    }

    window.addEventListener("pointerdown", closeOnPointerDown);
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", closeOnResize);
    return () => {
      window.removeEventListener("pointerdown", closeOnPointerDown);
      window.removeEventListener("scroll", closeOnScroll, true);
      window.removeEventListener("resize", closeOnResize);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) optionRefs.current[activeIndex]?.focus();
  }, [activeIndex, isOpen]);

  function openMenu() {
    if (options.length === 0 || !triggerRef.current) return;
    const bounds = triggerRef.current.getBoundingClientRect();
    const width = Math.min(
      window.innerWidth - 16,
      Math.max(
        bounds.width,
        compact ? 72 : 180,
        ...options.map((option) => option.label.length * 8 + (compact ? 60 : 40)),
      ),
    );
    const left = Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8));
    const gap = 4;
    const desiredHeight = Math.min(240, options.length * 40);
    const actionRow = triggerRef.current.closest(".workflow-panel, .modal")
      ?.querySelector<HTMLElement>(".workflow-actions, .modal-actions");
    const actionRowTop = actionRow?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY;
    const spaceBeforeActions = actionRowTop > bounds.bottom
      ? actionRowTop - bounds.bottom - gap
      : Number.POSITIVE_INFINITY;
    const availableBelow = Math.min(window.innerHeight - bounds.bottom - gap - 8, spaceBeforeActions);
    const availableAbove = bounds.top - gap - 8;
    const opensAbove = availableBelow < desiredHeight && availableAbove > availableBelow;
    const availableHeight = Math.max(72, Math.min(240, opensAbove ? availableAbove : availableBelow));
    const height = Math.min(desiredHeight, availableHeight);

    setMenuPosition({
      left,
      top: opensAbove ? bounds.top - gap - height : bounds.bottom + gap,
      width,
      maxHeight: availableHeight,
    });
    setActiveIndex(selectedIndex < 0 ? 0 : selectedIndex);
    setIsOpen(true);
  }

  function closeMenu() {
    setIsOpen(false);
    triggerRef.current?.focus();
  }

  function chooseOption(option: PlayerSelectOption) {
    onChange(option.value);
    closeMenu();
  }

  function moveFocus(index: number) {
    const nextIndex = Math.max(0, Math.min(options.length - 1, index));
    setActiveIndex(nextIndex);
    optionRefs.current[nextIndex]?.focus();
  }

  function handleOptionKeyDown(event: KeyboardEvent<HTMLDivElement>, index: number) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveFocus((index + 1) % options.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      moveFocus((index - 1 + options.length) % options.length);
    } else if (event.key === "Home") {
      event.preventDefault();
      moveFocus(0);
    } else if (event.key === "End") {
      event.preventDefault();
      moveFocus(options.length - 1);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      chooseOption(options[index]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeMenu();
    }
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
      setIsOpen(false);
    }
  }

  const selectedOption = options.find((option) => option.value === value);

  return (
    <div className={`player-picker${className ? ` ${className}` : ""}`} onBlur={handleBlur} ref={rootRef}>
      <button
        aria-controls={isOpen ? `player-picker-list-${pickerId}` : undefined}
        aria-expanded={isOpen}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        className="player-picker-trigger"
        id={id}
        onClick={() => isOpen ? closeMenu() : openMenu()}
        onKeyDown={(event) => {
          if (!isOpen && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            openMenu();
          }
        }}
        ref={triggerRef}
        type="button"
      >
        <span>{selectedOption?.label ?? "Choose a player"}</span>
        <ChevronDown aria-hidden="true" size={14} />
      </button>
      {isOpen && menuPosition && (
        <div
          aria-label={ariaLabel}
          className="player-picker-menu"
          id={`player-picker-list-${pickerId}`}
          ref={menuRef}
          role="listbox"
          style={{
            left: menuPosition.left,
            maxHeight: menuPosition.maxHeight,
            top: menuPosition.top,
            width: menuPosition.width,
          }}
        >
          {options.map((option, index) => (
            <div
              aria-selected={option.value === value}
              className="player-picker-option"
              key={option.value}
              onClick={() => chooseOption(option)}
              onKeyDown={(event) => handleOptionKeyDown(event, index)}
              onMouseEnter={() => setActiveIndex(index)}
              ref={(element) => { optionRefs.current[index] = element; }}
              role="option"
              tabIndex={activeIndex === index ? 0 : -1}
            >
              <span>{option.label}</span>
              {option.value === value && <Check aria-hidden="true" size={14} />}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
