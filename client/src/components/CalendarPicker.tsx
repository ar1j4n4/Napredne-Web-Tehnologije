type CalendarPickerProps = {
  type: "date" | "datetime-local";
  value: string;
  onChange: (value: string) => void;
  label: string;
  disabled?: boolean;
};

export default function CalendarPicker({
  type,
  value,
  onChange,
  label,
  disabled = false,
}: CalendarPickerProps) {
  const valid =
    type === "date"
      ? /^\d{4}-\d{2}-\d{2}$/.test(value)
      : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value);

  return (
    <span className="calendar-picker">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M7 3v4M17 3v4M3 10h18" />
        <path d="M8 14h2M14 14h2M8 18h2M14 18h2" />
      </svg>

      <input
        type={type}
        lang="hr"
        aria-label={label}
        title={label}
        value={valid ? value : ""}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        onClick={(event) => {
          try {
            event.currentTarget.showPicker();
          } catch {
            // Preglednik može koristiti vlastiti način otvaranja.
          }
        }}
      />
    </span>
  );
}
