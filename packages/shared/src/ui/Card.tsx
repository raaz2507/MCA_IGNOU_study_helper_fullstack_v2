import type { ReactNode } from "react";

export interface CardProps {
	title?: string;
	children: ReactNode;
	className?: string;
}

export function Card({ title, children, className = "" }: CardProps) {
	return (
		<section className={`gp-card ${className}`.trim()}>
			{title && <h3 className="gp-card__title">{title}</h3>}
			{children}
		</section>
	);
}
