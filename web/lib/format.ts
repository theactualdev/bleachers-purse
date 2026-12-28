export const shortAddress = (address: string) => `${address.slice(0, 4)}…${address.slice(-4)}`;

/** A length of time in its largest whole unit, such as "24 hours". */
export function describeDuration(seconds: number): string {
  const units = [
    [86_400, "day"],
    [3_600, "hour"],
    [60, "minute"],
    [1, "second"],
  ] as const;
  // One day reads better as "24 hours" here, because that's how the wait is described everywhere.
  const [size, name] =
    units.find(([unit]) => seconds % unit === 0 && seconds >= unit && !(unit === 86_400 && seconds === unit)) ??
    units[3];
  const count = Math.floor(seconds / size);
  return `${count} ${name}${count === 1 ? "" : "s"}`;
}

/** Time left, to the minute while it's long and to the second at the end. */
export function timeLeft(seconds: number): string {
  if (seconds <= 0) return "no time";
  if (seconds < 120) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 120) return `${minutes} minutes`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} hours`;
  return `${Math.floor(hours / 24)} days`;
}
