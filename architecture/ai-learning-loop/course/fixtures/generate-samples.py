"""
可复现的最小格式样本生成脚本。

产物（与本脚本同目录）：
- sample.pdf   ：手写最小 PDF（Helvetica，英文文本，避免嵌入 CJK 字体）
- sample.docx  ：python-docx 生成
- sample.pptx  ：标准库 zipfile 手写 OOXML 包（仅含 slide1.xml 文本节点）

运行：python generate-samples.py
不依赖 python-pptx；pptx 结构按 Agent A 的 zipfile+XML 抽取路径设计。
"""

from pathlib import Path
import zipfile

HERE = Path(__file__).resolve().parent

LINES = [
    "Sample Course: Basic Mechanics",
    "Chapter 1: Motion and Velocity",
    "Velocity is the rate of change of position with respect to time.",
    "Acceleration is the rate of change of velocity with respect to time.",
    "Exercise: compute the final velocity from the initial velocity and acceleration.",
]


def build_pdf(path: Path) -> None:
    content_lines = ["BT", "/F1 14 Tf", "72 760 Td"]
    for line in LINES:
        escaped = line.replace("\\", r"\\").replace("(", r"\(").replace(")", r"\)")
        content_lines.append(f"({escaped}) Tj")
        content_lines.append("0 -22 Td")
    content_lines.append("ET")
    stream = "\n".join(content_lines).encode("latin-1")

    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length " + str(len(stream)).encode() + b" >>\nstream\n" + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]

    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for index, obj in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{index} 0 obj\n".encode() + obj + b"\nendobj\n"

    xref = len(out)
    size = len(objects) + 1
    out += f"xref\n0 {size}\n".encode()
    out += b"0000000000 65535 f \n"
    for off in offsets[1:]:
        out += f"{off:010d} 00000 n \n".encode()
    out += (
        f"trailer\n<< /Size {size} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    )
    path.write_bytes(out)


def build_docx(path: Path) -> None:
    import docx

    document = docx.Document()
    for line in LINES:
        document.add_paragraph(line)
    document.save(path)


def build_pptx(path: Path) -> None:
    ns_a = "http://schemas.openxmlformats.org/drawingml/2006/main"
    ns_p = "http://schemas.openxmlformats.org/presentationml/2006/main"
    ns_r = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    ns_ct = "http://schemas.openxmlformats.org/package/2006/content-types"
    ns_rel = "http://schemas.openxmlformats.org/package/2006/relationships"

    def esc(text: str) -> str:
        return (
            text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
        )

    shapes = []
    for line in LINES:
        shapes.append(
            "<p:sp><p:txBody><a:p><a:r><a:t>"
            + esc(line)
            + "</a:t></a:r></a:p></p:txBody></p:sp>"
        )

    slide_xml = (
        f'<p:sld xmlns:a="{ns_a}" xmlns:p="{ns_p}">'
        f"<p:cSld><p:spTree>{''.join(shapes)}</p:spTree></p:cSld></p:sld>"
    )
    content_types = (
        f'<?xml version="1.0" encoding="UTF-8"?>'
        f'<Types xmlns="{ns_ct}">'
        f'<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        f'<Default Extension="xml" ContentType="application/xml"/>'
        f'<Override PartName="/ppt/presentation.xml" '
        f'ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation+xml"/>'
        f'<Override PartName="/ppt/slides/slide1.xml" '
        f'ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>'
        f"</Types>"
    )
    root_rels = (
        f'<?xml version="1.0" encoding="UTF-8"?>'
        f'<Relationships xmlns="{ns_rel}">'
        f'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" '
        f'Target="ppt/presentation.xml"/></Relationships>'
    )
    presentation_xml = (
        f'<?xml version="1.0" encoding="UTF-8"?>'
        f'<p:presentation xmlns:p="{ns_p}" xmlns:r="{ns_r}">'
        f"<p:sldIdLst><p:sldId id=\"1\" r:id=\"rId1\"/></p:sldIdLst></p:presentation>"
    )
    presentation_rels = (
        f'<?xml version="1.0" encoding="UTF-8"?>'
        f'<Relationships xmlns="{ns_rel}">'
        f'<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" '
        f'Target="slides/slide1.xml"/></Relationships>'
    )
    slide_rels = (
        f'<?xml version="1.0" encoding="UTF-8"?>'
        f'<Relationships xmlns="{ns_rel}"></Relationships>'
    )

    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("[Content_Types].xml", content_types)
        archive.writestr("_rels/.rels", root_rels)
        archive.writestr("ppt/presentation.xml", presentation_xml)
        archive.writestr("ppt/_rels/presentation.xml.rels", presentation_rels)
        archive.writestr("ppt/slides/slide1.xml", slide_xml)
        archive.writestr("ppt/slides/_rels/slide1.xml.rels", slide_rels)


def main() -> None:
    build_pdf(HERE / "sample.pdf")
    build_docx(HERE / "sample.docx")
    build_pptx(HERE / "sample.pptx")
    print("samples written:", HERE)


if __name__ == "__main__":
    main()
