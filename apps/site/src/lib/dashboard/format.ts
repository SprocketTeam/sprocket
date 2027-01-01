const MB = 1024 * 1024;

export const size = (bytes: number) =>
  bytes < MB
    ? `${Math.ceil(bytes / 1024)} KB`
    : `${(bytes / MB).toFixed(1).replace(/\.0$/, "")} MB`;

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function edited(time: number): string {
  const minutes = Math.round((time - Date.now()) / 60000);
  if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, "hour");
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return relative.format(days, "day");
  return new Date(time).toLocaleDateString("en-US");
}
