import { useId, useState } from "react";

type Props = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: string;
};

export default function PasswordInput({
  label,
  value,
  onChange,
  autoComplete,
}: Props) {
  const [visible, setVisible] = useState(false);

  const inputId = useId();

  return (
    <div className="field">
      <label htmlFor={inputId}>
        {label}
      </label>

      <div className="password-input-wrap">
        <input
          id={inputId}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          minLength={8}
          maxLength={128}
          required
          value={value}
          onChange={(event) =>
            onChange(event.target.value)
          }
        />

        <button
          type="button"
          className="password-toggle"
          aria-label={
            visible
              ? "Sakrij lozinku"
              : "Prikaži lozinku"
          }
          aria-pressed={visible}
          title={
            visible
              ? "Sakrij lozinku"
              : "Prikaži lozinku"
          }
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? (
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          ) : (
            <svg
              viewBox="0 0 24 24"
              width="20"
              height="20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M3 3l18 18" />
              <path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c7 0 10 6 10 6a17 17 0 0 1-3.1 3.8" />
              <path d="M6.7 6.7C3.6 8.5 2 12 2 12s3 6 10 6c1.3 0 2.5-.2 3.6-.6" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}