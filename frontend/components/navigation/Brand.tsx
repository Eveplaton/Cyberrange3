export function Brand() {
  return (
    <a className="brand" href="#/">
      <svg viewBox="0 0 40 40" width="30" height="30" aria-hidden="true">
        <path
          fill="currentColor"
          d="M20 0 37 10 29 15 20 10 11 15V25L20 30 29 25 37 30 20 40 3 30V10Z"
        />
        <path
          fill="var(--spark)"
          d="M20 13 32 20 20 27 14 23.5 20 20 14 16.5Z"
        />
      </svg>
      <span>Cyberrange</span>
    </a>
  );
}
