export function getInitials(name: string | null): string {
  if (!name) return "U";
  return name
    .split(" ")
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
}

export function formatProfileDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString("pt-BR");
}
