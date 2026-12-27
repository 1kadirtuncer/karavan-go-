"use client";

import type { ApiError } from "@karavan/shared";
import {
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useState,
} from "react";

export type FormError = ApiError["error"] | null;

export function Field({
  label,
  name,
  error,
  hint,
  ...props
}: { label: string; name: string; error?: FormError; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const message = error?.fields?.[name];
  const describedBy = message ? `${name}-hata` : hint ? `${name}-ipucu` : undefined;
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input id={name} name={name} aria-invalid={message ? true : undefined} aria-describedby={describedBy} {...props} />
      {message ? (
        <p className="field-error" id={`${name}-hata`}>
          {message}
        </p>
      ) : (
        hint && (
          <p className="hint" id={`${name}-ipucu`}>
            {hint}
          </p>
        )
      )}
    </div>
  );
}

function Wrapper({ label, name, error, children }: { label: string; name: string; error?: FormError; children: ReactNode }) {
  const message = error?.fields?.[name];
  return (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      {children}
      {message && <p className="field-error">{message}</p>}
    </div>
  );
}

export function Select({
  label,
  name,
  error,
  options,
  empty,
  ...props
}: {
  label: string;
  name: string;
  error?: FormError;
  options: (readonly [string, string])[];
  empty?: string;
} & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <Wrapper label={label} name={name} error={error}>
      <select id={name} name={name} aria-invalid={error?.fields?.[name] ? true : undefined} {...props}>
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </Wrapper>
  );
}

export function TextArea({
  label,
  name,
  error,
  ...props
}: { label: string; name: string; error?: FormError } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Wrapper label={label} name={name} error={error}>
      <textarea id={name} name={name} rows={4} aria-invalid={error?.fields?.[name] ? true : undefined} {...props} />
    </Wrapper>
  );
}

export function Check({
  name,
  error,
  children,
  defaultChecked,
}: {
  name: string;
  error?: FormError;
  children: ReactNode;
  defaultChecked?: boolean;
}) {
  const message = error?.fields?.[name];
  return (
    <div className="field">
      <label className="check">
        <input type="checkbox" name={name} defaultChecked={defaultChecked} aria-invalid={message ? true : undefined} />
        <span>{children}</span>
      </label>
      {message && <p className="field-error">{message}</p>}
    </div>
  );
}

/** Formu gönderir, düğmeyi kilitler ve API'den gelen hatayı gösterir. */
export function Form({
  submit,
  button,
  children,
}: {
  submit: (data: FormData, form: HTMLFormElement) => Promise<FormError>;
  button: string;
  children: (error: FormError) => ReactNode;
}) {
  const [error, setError] = useState<FormError>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const form = event.currentTarget;
    const result = await submit(new FormData(form), form);
    setError(result);
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} noValidate method="post">
      {error && (
        <p className="alert" role="alert">
          {error.message}
        </p>
      )}
      {children(error)}
      <button type="submit" className="button" disabled={busy}>
        {busy ? "Gönderiliyor…" : button}
      </button>
    </form>
  );
}
