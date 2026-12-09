import { memo } from "react";
import { parseQuestionPromptParts, renderInlineMathHtml } from "./qbank-format.js";
import { RoughDiagram } from "./RoughDiagram.js";
import type { QBankDiagramSpec } from "./qbank.types.js";

interface QBankQuestionPromptProps {
	questionText: string;
	media?: Array<{ id: string; spec: QBankDiagramSpec }>;
	showMedia?: boolean;
	className?: string;
}

const NESTED_LINE_RE = /^(?:\((?:i|ii|iii|iv|v|vi|vii|viii|ix|x)\)|\([a-z]\)|[•▪❖])\s+/i;
const LEAD_MARKER_HTML_RE = /^(\([ivxlcdm]+\)|\([a-z]\))\s+/i;

export const QBankQuestionPrompt = memo(function QBankQuestionPrompt({
	questionText,
	media = [],
	showMedia = false,
	className = "gp-paper-qtext"
}: QBankQuestionPromptProps) {
	const { textLines, mediaSpecs } = parseQuestionPromptParts(questionText, media);

	return (
		<>
			<div className={className}>
				{textLines.map((line, i) => {
					const isNested = NESTED_LINE_RE.test(line);
					const html = renderInlineMathHtml(line).replace(LEAD_MARKER_HTML_RE, "<strong>$1</strong> ");
					return (
						<p
							key={i}
							className={isNested ? "gp-qtext-nested" : undefined}
							dangerouslySetInnerHTML={{ __html: html }}
						/>
					);
				})}
			</div>
			{showMedia && mediaSpecs.length > 0 && (
				<div className="gp-paper-qmedia">
					{mediaSpecs.map((ms) => (
						<RoughDiagram key={ms.key} spec={ms.spec} styleMode="clean" />
					))}
				</div>
			)}
		</>
	);
});
