import type { ReactNode } from "react";
import { Button } from "./Button.js";

export interface ModalProps {
	open: boolean;
	title: string;
	onClose: () => void;
	children: ReactNode;
}

export function Modal({ open, title, onClose, children }: ModalProps) {
	if (!open) return null;
	return (
		<div className="gp-modal-backdrop" role="dialog" aria-modal="true" aria-label={title}>
			<div className="gp-modal">
				<div className="gp-modal__header">
					<h3 style={{ margin: 0 }}>{title}</h3>
					<Button type="button" onClick={onClose} aria-label="Close modal">
						✕
					</Button>
				</div>
				{children}
			</div>
		</div>
	);
}
