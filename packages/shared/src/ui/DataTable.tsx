import type { ReactNode } from "react";

export interface Column<T> {
	key: string;
	header: string;
	render: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
	columns: Column<T>[];
	rows: T[];
	getRowKey: (row: T) => string;
	emptyText?: string;
}

export function DataTable<T>({ columns, rows, getRowKey, emptyText = "No records found." }: DataTableProps<T>) {
	return (
		<div className="gp-table-wrap">
			<table>
				<thead>
					<tr>
						{columns.map((col) => (
							<th key={col.key}>{col.header}</th>
						))}
					</tr>
				</thead>
				<tbody>
					{rows.length === 0 ? (
						<tr>
							<td colSpan={columns.length}>{emptyText}</td>
						</tr>
					) : (
						rows.map((row) => (
							<tr key={getRowKey(row)}>
								{columns.map((col) => (
									<td key={col.key}>{col.render(row)}</td>
								))}
							</tr>
						))
					)}
				</tbody>
			</table>
		</div>
	);
}
