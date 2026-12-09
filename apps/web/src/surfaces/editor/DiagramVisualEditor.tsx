import { useState, type MouseEvent } from "react";
import { Button } from "@gyanpath/shared/ui";

interface GraphNode {
	id: string;
	label?: string;
	x: number;
	y: number;
}

interface GraphEdge {
	from: string;
	to: string;
	weight?: string | number;
}

interface DiagramVisualEditorProps {
	diagramId: string;
	spec: Record<string, unknown>;
	onChangeSpec: (next: Record<string, unknown>) => void;
}

export function DiagramVisualEditor({ diagramId, spec, onChangeSpec }: DiagramVisualEditorProps) {
	const [mode, setMode] = useState<"visual" | "json">("visual");
	const [selectedNodeIdx, setSelectedNodeIdx] = useState<number>(0);
	const [jsonDraft, setJsonDraft] = useState(() => JSON.stringify(spec, null, 2));
	const [jsonErr, setJsonErr] = useState<string | null>(null);

	const nodes: GraphNode[] = Array.isArray(spec.nodes) ? (spec.nodes as GraphNode[]) : [];
	const edges: GraphEdge[] = Array.isArray(spec.edges) ? (spec.edges as GraphEdge[]) : [];
	const directed = Boolean(spec.directed);
	const weighted = Boolean(spec.weighted);

	const updateSpec = (patch: Record<string, unknown>) => {
		const next = { kind: "graph", ...spec, ...patch };
		setJsonDraft(JSON.stringify(next, null, 2));
		onChangeSpec(next);
	};

	const handlePadClick = (e: MouseEvent<SVGSVGElement>) => {
		if (nodes.length === 0 || !nodes[selectedNodeIdx]) return;
		const rect = e.currentTarget.getBoundingClientRect();
		const x = Math.max(5, Math.min(95, Math.round(((e.clientX - rect.left) / rect.width) * 100)));
		const y = Math.max(8, Math.min(92, Math.round(((e.clientY - rect.top) / rect.height) * 100)));
		const nextNodes = nodes.map((n, i) => (i === selectedNodeIdx ? { ...n, x, y } : n));
		updateSpec({ nodes: nextNodes });
	};

	const addNode = () => {
		const id = `N${nodes.length + 1}`;
		const nextNodes = [...nodes, { id, label: id, x: 50, y: 50 }];
		setSelectedNodeIdx(nextNodes.length - 1);
		updateSpec({ nodes: nextNodes });
	};

	const addEdge = () => {
		if (nodes.length < 2) return;
		updateSpec({ edges: [...edges, { from: nodes[0]!.id, to: nodes[1]!.id, weight: weighted ? "1" : "" }] });
	};

	return (
		<div className="gp-ed-col">
			<div className="gp-row gp-ed-actions-bar">
				<span className="gp-ed-muted-sm"><strong>{diagramId}</strong></span>
				<div className="gp-row gp-ed-actions-group">
					<button
						type="button"
						className={`gp-ed-tab gp-ed-tab-sm ${mode === "visual" ? "active" : ""}`}
						onClick={() => setMode("visual")}
					>
						Visual Editor
					</button>
					<button
						type="button"
						className={`gp-ed-tab gp-ed-tab-sm ${mode === "json" ? "active" : ""}`}
						onClick={() => {
							setJsonDraft(JSON.stringify(spec, null, 2));
							setJsonErr(null);
							setMode("json");
						}}
					>
						JSON
					</button>
				</div>
			</div>

			{mode === "json" ? (
				<div className="gp-ed-col">
					<textarea
						className="gp-input gp-ed-code-input"
						rows={10}
						value={jsonDraft}
						onChange={(e) => {
							setJsonDraft(e.target.value);
							try {
								const parsed = JSON.parse(e.target.value) as Record<string, unknown>;
								setJsonErr(null);
								onChangeSpec(parsed);
							} catch (err) {
								setJsonErr(err instanceof Error ? err.message : "Invalid JSON");
							}
						}}
					/>
					{jsonErr && <span className="gp-ed-remove-btn">{jsonErr}</span>}
				</div>
			) : (
				<div className="gp-ed-col">
					<div className="gp-row gp-ed-actions-group">
						<label className="gp-row gp-ed-select-label">
							<input type="checkbox" checked={directed} onChange={(e) => updateSpec({ directed: e.target.checked })} />
							<span>Directed</span>
						</label>
						<label className="gp-row gp-ed-select-label">
							<input type="checkbox" checked={weighted} onChange={(e) => updateSpec({ weighted: e.target.checked })} />
							<span>Weighted</span>
						</label>
						<Button size="sm" variant="secondary" onClick={addNode}>+ Node</Button>
						<Button size="sm" variant="secondary" disabled={nodes.length < 2} onClick={addEdge}>+ Edge</Button>
					</div>

					{/* Interactive 0..100% Coordinate Pad */}
					<div className="gp-ed-diag-pad-wrap">
						<div className="gp-muted gp-ed-muted-sm">
							Select a node below, then click anywhere on the pad to move it:
						</div>
						<svg className="gp-ed-diag-pad" viewBox="0 0 100 60" onClick={handlePadClick}>
							{edges.map((ed, i) => {
								const a = nodes.find((n) => n.id === ed.from);
								const b = nodes.find((n) => n.id === ed.to);
								if (!a || !b) return null;
								return (
									<line
										key={i}
										x1={a.x}
										y1={a.y * 0.6}
										x2={b.x}
										y2={b.y * 0.6}
										stroke="#64748b"
										strokeWidth="0.8"
									/>
								);
							})}
							{nodes.map((n, i) => (
								<g
									key={n.id + i}
									className="gp-ed-diag-node"
									onClick={(ev) => {
										ev.stopPropagation();
										setSelectedNodeIdx(i);
									}}
								>
									<circle
										cx={n.x}
										cy={n.y * 0.6}
										r="4.2"
										fill={i === selectedNodeIdx ? "#dbeafe" : "#fffefb"}
										stroke={i === selectedNodeIdx ? "#1d4ed8" : "#1e3a8a"}
										strokeWidth={i === selectedNodeIdx ? "1.1" : "0.7"}
									/>
									<text x={n.x} y={n.y * 0.6 + 1.3} textAnchor="middle" fontSize="3.5" fill="#1e293b">
										{n.label ?? n.id}
									</text>
								</g>
							))}
						</svg>
					</div>

					{/* Nodes List */}
					<div className="gp-ed-col">
						<strong className="gp-ed-muted-sm">Nodes ({nodes.length})</strong>
						{nodes.map((n, idx) => (
							<div key={idx} className="gp-row gp-ed-actions-group">
								<button
									type="button"
									className={`gp-ed-tab gp-ed-tab-sm ${selectedNodeIdx === idx ? "active" : ""}`}
									onClick={() => setSelectedNodeIdx(idx)}
								>
									{n.id}
								</button>
								<input
									className="gp-input gp-ed-mini-input"
									placeholder="Label"
									value={n.label ?? n.id}
									onChange={(e) =>
										updateSpec({
											nodes: nodes.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
										})
									}
								/>
								<input
									type="number"
									className="gp-input gp-ed-num-input"
									value={n.x}
									onChange={(e) =>
										updateSpec({
											nodes: nodes.map((item, i) => (i === idx ? { ...item, x: Number(e.target.value) } : item))
										})
									}
								/>
								<input
									type="number"
									className="gp-input gp-ed-num-input"
									value={n.y}
									onChange={(e) =>
										updateSpec({
											nodes: nodes.map((item, i) => (i === idx ? { ...item, y: Number(e.target.value) } : item))
										})
									}
								/>
								<button
									type="button"
									className="gp-ed-remove-btn"
									onClick={() => updateSpec({ nodes: nodes.filter((_, i) => i !== idx) })}
								>
									Remove
								</button>
							</div>
						))}
					</div>

					{/* Edges List */}
					<div className="gp-ed-col">
						<strong className="gp-ed-muted-sm">Edges ({edges.length})</strong>
						{edges.map((ed, idx) => (
							<div key={idx} className="gp-row gp-ed-actions-group">
								<input
									className="gp-input gp-ed-num-input"
									value={ed.from}
									onChange={(e) =>
										updateSpec({
											edges: edges.map((item, i) => (i === idx ? { ...item, from: e.target.value } : item))
										})
									}
								/>
								<span>-&gt;</span>
								<input
									className="gp-input gp-ed-num-input"
									value={ed.to}
									onChange={(e) =>
										updateSpec({
											edges: edges.map((item, i) => (i === idx ? { ...item, to: e.target.value } : item))
										})
									}
								/>
								<input
									className="gp-input gp-ed-mini-input"
									placeholder="Weight"
									value={ed.weight ?? ""}
									onChange={(e) =>
										updateSpec({
											edges: edges.map((item, i) => (i === idx ? { ...item, weight: e.target.value } : item))
										})
									}
								/>
								<button
									type="button"
									className="gp-ed-remove-btn"
									onClick={() => updateSpec({ edges: edges.filter((_, i) => i !== idx) })}
								>
									Remove
								</button>
							</div>
						))}
					</div>
				</div>
			)}
		</div>
	);
}
