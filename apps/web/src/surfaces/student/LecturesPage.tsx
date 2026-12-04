import { useEffect, useState } from "react";
import { VideoLectureWorkspace } from "../../components/VideoLecturePlayer.js";
import { studyDataService, type LectureItem } from "../../core/study-data.service.js";

export function LecturesPage() {
	const [lectures, setLectures] = useState<LectureItem[]>([]);

	useEffect(() => {
		void studyDataService.getLectures().then(setLectures);
	}, []);

	return (
		<>
			<h2 style={{ margin: 0 }}>Video Lectures</h2>
			<VideoLectureWorkspace lectures={lectures} onLecturesChange={setLectures} />
		</>
	);
}
