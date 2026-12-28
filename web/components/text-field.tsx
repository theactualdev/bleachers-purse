import type { ComponentProps, ReactNode } from "react";

interface Props extends ComponentProps<"input"> {
  name: string;
  label: string;
  help?: ReactNode;
  error?: string;
}

/** A labelled input with its help and error next to it. */
export function TextField({ name, label, help, error, ...input }: Props) {
  const describedBy = [help && `${name}-help`, error && `${name}-error`].filter(Boolean).join(" ");
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        aria-invalid={error !== undefined}
        aria-describedby={describedBy || undefined}
        {...input}
      />
      {help && (
        <p id={`${name}-help`} className="field-help">
          {help}
        </p>
      )}
      {error && (
        <p id={`${name}-error`} role="alert" className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
