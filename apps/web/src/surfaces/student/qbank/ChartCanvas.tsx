import { useEffect, useRef } from "react";
import {
	ArcElement,
	BarController,
	BarElement,
	CategoryScale,
	Chart,
	DoughnutController,
	Legend,
	LinearScale,
	Tooltip,
	type ChartConfiguration
} from "chart.js";

Chart.register(BarController, BarElement, DoughnutController, ArcElement, CategoryScale, LinearScale, Tooltip, Legend);

export function ChartCanvas({ config }: { config: ChartConfiguration }) {
	const canvasRef = useRef<HTMLCanvasElement | null>(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const chart = new Chart(canvas, config);
		return () => chart.destroy();
	}, [config]);

	return <canvas ref={canvasRef} />;
}
