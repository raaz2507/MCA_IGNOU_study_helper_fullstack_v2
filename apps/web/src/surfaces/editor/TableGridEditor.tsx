import { Button } from "@gyanpath/shared/ui";

export interface TableBlockData {
	id: string;
	type: "table";
	headersKeys: string[];
	rows: Array<Array<{ textKey?: string; raw?: string }>>;
	captionKey?: string;
}

interface TableGridEditorProps {
	block: TableBlockData;
	texts: Record<string, string>;
	onChangeBlock: (next: TableBlockData) => void;
	onChangeText: (key: string, val: string) => void;
}

export function TableGridEditor({ block, texts, onChangeBlock, onChangeText }: TableGridEditorProps) {
	const colCount = block.headersKeys.length;

	const handleCellChange = (rIdx: number, cIdx: number, value: string) => {
		const cell = block.rows[rIdx]?.[cIdx];
		if (!cell) return;
		if (cell.textKey) {
			onChangeText(cell.textKey, value);
			return;
		}
		const nextRows = block.rows.map((row, ri) =>
			ri === rIdx ? row.map((c, ci) => (ci === cIdx ? { raw: value } : c)) : row
		);
		onChangeBlock({ ...block, rows: nextRows });
	};

	const addRow = () => {
		const newRow = Array.from({ length: colCount }, () => ({ raw: "" }));
		onChangeBlock({ ...block, rows: [...block.rows, newRow] });
	};

	const removeLastRow = () => {
		if (block.rows.length <= 1) return;
		onChangeBlock({ ...block, rows: block.rows.slice(0, -1) });
	};

	const addCol = () => {
		const nextKey = `${block.id}.th_${colCount + 1}`;
		onChangeText(nextKey, `Col ${colCount + 1}`);
		onChangeBlock({
			...block,
			headersKeys: [...block.headersKeys, nextKey],
			rows: block.rows.map((row) => [...row, { raw: "" }])
		});
	};

	const removeLastCol = () => {
		if (colCount <= 1) return;
		onChangeBlock({
			...block,
			headersKeys: block.headersKeys.slice(0, -1),
			rows: block.rows.map((row) => row.slice(0, -1))
		});
	};

	return (
		<div className="gp-ed-col">
			<div className="gp-row gp-ed-actions-group">
				<Button size="sm" variant="secondary" onClick={addRow}>+ Row</Button>
				<Button size="sm" variant="secondary" disabled={block.rows.length <= 1} onClick={removeLastRow}>- Row</Button>
				<Button size="sm" variant="secondary" onClick={addCol}>+ Col</Button>
				<Button size="sm" variant="secondary" disabled={colCount <= 1} onClick={removeLastCol}>- Col</Button>
			</div>

			<div className="gp-ed-grid-scroll">
				<table className="gp-ed-grid-table">
					<thead>
						<tr>
							{block.headersKeys.map((hKey, cIdx) => (
								<th key={hKey}>
									<input
										className="gp-input gp-ed-grid-input"
										value={texts[hKey] ?? hKey}
										onChange={(e) => onChangeText(hKey, e.target.value)}
									/>
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{block.rows.map((row, rIdx) => (
							<tr key={rIdx}>
								{row.map((cell, cIdx) => {
									const val = cell.textKey ? texts[cell.textKey] ?? "" : cell.raw ?? "";
									return (
										<td key={cIdx}>
											<input
												className="gp-input gp-ed-grid-input"
												value={val}
												onChange={(e) => handleCellChange(rIdx, cIdx, e.target.value)}
											/>
										</td>
									);
								})}
							</tr>
						))}
					</tbody>
				</table>
			</div>
		</div>
	);
}
