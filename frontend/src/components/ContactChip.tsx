import { useDrawer } from "../context/DrawerContext";

interface ContactChipProps {
  name: string;
  /** If true renders as a standalone pill, otherwise inline text */
  pill?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Drop-in replacement for any place a contact name is displayed.
 * Clicking opens the global Context Drawer — no navigation required.
 */
export default function ContactChip({ name, pill, className, style }: ContactChipProps) {
  const { open } = useDrawer();

  if (pill) {
    return (
      <button
        onClick={e => { e.stopPropagation(); open(name); }}
        className={`contact-chip-pill${className ? " " + className : ""}`}
        style={style}
        title={`View ${name}`}
      >
        <span className="contact-chip-avatar">{name.charAt(0).toUpperCase()}</span>
        <span className="contact-chip-name">{name}</span>
      </button>
    );
  }

  return (
    <button
      onClick={e => { e.stopPropagation(); open(name); }}
      className={`contact-chip${className ? " " + className : ""}`}
      style={style}
      title={`View ${name}`}
    >
      {name}
    </button>
  );
}
