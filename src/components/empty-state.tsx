import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** One empty-state layout for every screen: icon, what is missing, why, and the next step. */
export default function EmptyState({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  /** Call-to-action buttons. */
  children?: ReactNode;
}) {
  return (
    <div className="es" role="status">
      <span aria-hidden="true" className="es-icon"><Icon size={22} /></span>
      <strong>{title}</strong>
      <p>{description}</p>
      {children && <div className="es-actions">{children}</div>}
    </div>
  );
}
