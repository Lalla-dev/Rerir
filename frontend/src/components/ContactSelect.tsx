/**
 * ContactSelect
 *
 * Reusable contact autocomplete input. Fetches the contact list once and
 * provides a native <datalist> dropdown. Falls back gracefully if the fetch
 * fails — the input still works as a plain text field.
 *
 * Props:
 *   value       — controlled string value
 *   onChange    — called with the new string on every keystroke / selection
 *   placeholder — input placeholder text (default "Contact name…")
 *   id          — optional id for the <input>; label htmlFor wiring
 *   className   — passed to the <input>
 *   autoFocus   — focus on mount
 */

/* eslint-disable react-refresh/only-export-components */
import { useEffect, useId, useState } from "react";
import { getContacts } from "../services/contacts";

interface ContactSelectProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  id?: string;
  className?: string;
  autoFocus?: boolean;
}

// Module-level cache so every instance on the same page shares one fetch.
let _cached: string[] | null = null;
let _promise: Promise<string[]> | null = null;

function fetchOnce(): Promise<string[]> {
  if (_cached) return Promise.resolve(_cached);
  if (_promise) return _promise;
  _promise = getContacts().then(list => {
    const names = list.map(c => c.canonical_name);
    _cached = names;
    return names;
  });
  return _promise;
}

export function invalidateContactCache() {
  _cached = null;
  _promise = null;
}

export default function ContactSelect({
  value,
  onChange,
  placeholder = "Contact name…",
  id,
  className,
  autoFocus,
}: ContactSelectProps) {
  const uid = useId();
  const listId = `contact-select-list-${uid}`;
  const [contacts, setContacts] = useState<string[]>(_cached ?? []);

  useEffect(() => {
    fetchOnce().then(setContacts).catch(() => {/* silent — plain text fallback */});
  }, []);

  return (
    <>
      <input
        id={id}
        list={listId}
        className={className ?? "form-input"}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        autoFocus={autoFocus}
      />
      <datalist id={listId}>
        {contacts.map(c => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </>
  );
}
