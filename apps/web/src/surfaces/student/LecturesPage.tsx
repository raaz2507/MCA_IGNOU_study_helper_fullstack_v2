import { useEffect, useState } from "react";
import { Badge, Card } from "@gyanpath/shared/ui";
import { studyDataService, type LectureItem } from "../../core/study-data.service.js";

export function LecturesPage() {
	const [lectures, setLectures] = useState<LectureItem[]>([]);

	useEffect(() => {
		void studyDataService.getLectures().then(setLectures);
	}, []);

	return (
		<>
			<h2 style={{ margin: 0 }}>Video Lectures</h2>
			<div className="gp-grid-cards">
				{lectures.map((lec) => (
					<Card key={lec.id} title={lec.title}>
						<div className="gp-stack">
							<div className="gp-row">
								{lec.unit && <Badge>{lec.unit}</Badge>}
								<Badge tone="primary">{lec.language.toUpperCase()}</Badge>
							</div>
							{lec.teacher && <p className="gp-muted">{lec.teacher}</p>}
							<div>
								<a href={lec.url} target="_blank" rel="noreferrer" className="gp-btn gp-btn--primary">
									Watch Video
								</a>
							</div>
						</div>
					</Card>
				))}
			</div>
		</>
	);
}
