interface AppLogoProps {
  size?: number;
  className?: string;
}

export function AppLogo({ size = 40, className = '' }: AppLogoProps) {
  return (
    /* eslint-disable-next-line @next/next/no-img-element */
    <img
      src="/icons/icon.svg"
      alt="Workout Tracker logo"
      width={size}
      height={size}
      className={`shrink-0 rounded-xl shadow-lg shadow-emerald-500/15 ${className}`}
    />
  );
}
