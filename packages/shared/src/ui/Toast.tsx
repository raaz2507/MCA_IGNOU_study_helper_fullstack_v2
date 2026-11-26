export interface ToastProps {
	message: string | null;
	tone?: "success" | "error";
	onDismiss?: () => void;
}

export function Toast({ message, tone = "success", onDismiss }: ToastProps) {
	if (!message) return null;
	return (
		<div className={`gp-toast gp-toast--${tone}`} role="status" aria-live="polite" onClick={onDismiss}>
			{message}
		</div>
	);
}
