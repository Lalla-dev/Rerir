/* eslint-disable react-refresh/only-export-components */
import { createContext, useContext, useState, useCallback, type ReactNode } from "react";

interface DrawerContextValue {
  contactName: string | null;
  open: (name: string) => void;
  close: () => void;
}

const DrawerContext = createContext<DrawerContextValue>({
  contactName: null,
  open: () => {},
  close: () => {},
});

export function DrawerProvider({ children }: { children: ReactNode }) {
  const [contactName, setContactName] = useState<string | null>(null);

  // Cache prevents re-fetching the same contact opened consecutively
  const open  = useCallback((name: string) => setContactName(name), []);
  const close = useCallback(() => setContactName(null), []);

  return (
    <DrawerContext.Provider value={{ contactName, open, close }}>
      {children}
    </DrawerContext.Provider>
  );
}

export function useDrawer() {
  return useContext(DrawerContext);
}

/**
 * ContactTrigger — wraps any contact name in a clickable span that opens the drawer.
 * Drop-in replacement wherever a contact name is rendered.
 */
export function ContactTrigger({
  name,
  children,
  className,
  style,
}: {
  name: string;
  children?: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  const { open } = useDrawer();

  return (
    <button
      type="button"
      className={`contact-trigger${className ? " " + className : ""}`}
      style={style}
      onClick={e => { e.stopPropagation(); open(name); }}
    >
      {children ?? name}
    </button>
  );
}
