import type { ButtonHTMLAttributes, ReactNode } from "react";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: "default" | "primary" | "danger";
	children: ReactNode;
}

export function Button({ variant = "default", className = "", children, ...rest }: ButtonProps) {
	const variantClass = variant === "default" ? "" : `gp-btn--${variant}`;
	return (
		<button className={`gp-btn ${variantClass} ${className}`.trim()} {...rest}>
			{children}
		</button>
	);
}
