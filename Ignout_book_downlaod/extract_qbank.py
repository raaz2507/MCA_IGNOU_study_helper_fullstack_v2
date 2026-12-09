import argparse
import json
from pathlib import Path
from modules.qbank_extractor import SubjectQBankPipeline


def main():
    parser = argparse.ArgumentParser(description="Extract IGNOU PYQ PDFs into GyanPath V2 Q-Bank JSON + lossless media.")
    parser.add_argument("--program", default="MCA_NEW", help="Program code (e.g. MCA_NEW)")
    parser.add_argument("--subject", default="MCS-211", help="Subject code (e.g. MCS-211)")
    parser.add_argument("--title", default="DESIGN AND ANALYSIS OF ALGORITHMS", help="Subject title")
    parser.add_argument(
        "--input",
        default=r"D:\projects\MCA_IGNOU_study_helper_fullstack_v2\Ignout_book_downlaod\down_clean\MCA_new\Sem_1\MCS_211\exam_papers",
        help="Path to exam_papers folder containing PDFs",
    )
    parser.add_argument(
        "--output",
        default=r"D:\projects\MCA_IGNOU_study_helper_fullstack_v2\apps\api\content\qbank\MCA_NEW\MCS-211",
        help="Output qbank subject folder",
    )
    args = parser.parse_args()

    pipeline = SubjectQBankPipeline(
        program_code=args.program,
        subject_code=args.subject,
        subject_title=args.title,
    )
    summary = pipeline.run(Path(args.input), Path(args.output))
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
