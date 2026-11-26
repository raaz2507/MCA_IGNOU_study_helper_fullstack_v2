export function formatDate(value: string | Date | null | undefined): string {
	if (!value) return "—";
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) return "—";
	return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

export function formatRepeatBadge(repeatCount: number): string {
	if (repeatCount <= 1) return "Asked 1 time";
	return `Repeated ${repeatCount}x`;
}
