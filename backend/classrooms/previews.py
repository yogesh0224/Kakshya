import mimetypes
import math
import posixpath
import re
import zipfile
from pathlib import PurePosixPath
from urllib.parse import quote
from xml.etree import ElementTree as ET

from pypdf import PdfReader, apply_configuration, get_configuration
from pypdf.errors import PdfReadError, LimitReachedError
from django.conf import settings

from .file_safety import (ValidatedPptxReader, safe_pptx_member, parse_pptx_xml,
                          presentation_slide_paths)
from .private_storage import STORAGE_READ_ERRORS


A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main"
P_NS = "http://schemas.openxmlformats.org/presentationml/2006/main"
R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"

NS = {"a": A_NS, "p": P_NS, "r": R_NS, "rel": REL_NS}


def _xml(reader, path):
    try:
        return parse_pptx_xml(reader.read(path))
    except (KeyError, FileNotFoundError, ET.ParseError):
        # Optional slide relationship files are often absent.
        return None


def _rels(reader, path, base_dir):
    root = _xml(reader, path)
    if root is None:
        return {}

    result = {}
    for rel in root.findall(f"{{{REL_NS}}}Relationship"):
        rel_id = rel.attrib.get("Id", "")
        target = rel.attrib.get("Target", "")
        if not rel_id or not target or "://" in target or rel.get("TargetMode", "").lower() == "external":
            continue
        normalized = posixpath.normpath(posixpath.join(base_dir, target))
        result[rel_id] = normalized
    return result


def _int(value, default=0):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _shape_box(node):
    xfrm = node.find(".//a:xfrm", NS)
    if xfrm is None:
        return None
    off = xfrm.find("a:off", NS)
    ext = xfrm.find("a:ext", NS)
    if off is None or ext is None:
        return None
    return {
        "x": _int(off.attrib.get("x")),
        "y": _int(off.attrib.get("y")),
        "width": max(_int(ext.attrib.get("cx")), 1),
        "height": max(_int(ext.attrib.get("cy")), 1),
        "rotation": _int(xfrm.attrib.get("rot")) / 60000,
    }


def _hex_color(node, fallback=""):
    solid = node.find(".//a:solidFill", NS) if node is not None else None
    if solid is None:
        return fallback
    srgb = solid.find("a:srgbClr", NS)
    if srgb is not None:
        value = srgb.attrib.get("val", "")
        if re.fullmatch(r"[0-9A-Fa-f]{6}", value):
            return "#" + value.upper()
    scheme = solid.find("a:schemeClr", NS)
    if scheme is not None:
        scheme_value = scheme.attrib.get("val", "")
        scheme_defaults = {
            "dk1": "#111827",
            "lt1": "#FFFFFF",
            "accent1": "#4472C4",
            "accent2": "#ED7D31",
            "accent3": "#A5A5A5",
            "accent4": "#FFC000",
            "accent5": "#5B9BD5",
            "accent6": "#70AD47",
        }
        return scheme_defaults.get(scheme_value, fallback)
    return fallback


def _paragraph_text(paragraph):
    chunks = []
    for node in paragraph.iter():
        if node.tag == f"{{{A_NS}}}t" and node.text:
            chunks.append(node.text)
        elif node.tag == f"{{{A_NS}}}br":
            chunks.append("\n")
    return "".join(chunks)


def _pptx_text_paragraphs(shape):
    """Keep DrawingML paragraph boundaries and per-run presentation styles.

    The existing plain text field remains available for legacy clients.
    Missing style information is inherited by the client from the textbox.
    """
    result = []
    for paragraph in shape.findall(".//a:p", NS):
        runs = []
        for child in paragraph:
            if child.tag in (f"{{{A_NS}}}r", f"{{{A_NS}}}fld"):
                text_node = child.find("a:t", NS)
                if text_node is None or not text_node.text:
                    continue
                props = child.find("a:rPr", NS)
                if props is None:
                    props = child.find("a:pPr/a:defRPr", NS)
                item = {"text": text_node.text}
                if props is not None:
                    if "sz" in props.attrib:
                        item["fontSize"] = max(_int(props.attrib["sz"], 1800) / 100, 6)
                    if "b" in props.attrib:
                        item["bold"] = props.attrib["b"] == "1"
                    if "i" in props.attrib:
                        item["italic"] = props.attrib["i"] == "1"
                    color = _hex_color(props, "")
                    if color:
                        item["color"] = color
                runs.append(item)
            elif child.tag == f"{{{A_NS}}}br":
                runs.append({"text": "\n"})
        ppr = paragraph.find("a:pPr", NS)
        align = {"ctr": "center", "r": "right", "just": "justify"}.get(
            ppr.attrib.get("algn"), "left"
        ) if ppr is not None else "left"
        if runs:
            result.append({"align": align, "runs": runs})
    return result


def _text_element(shape, box):
    paragraphs = shape.findall(".//a:p", NS)
    text = "\n".join(filter(None, (_paragraph_text(item) for item in paragraphs))).strip()
    if not text:
        return None

    run_props = shape.find(".//a:rPr", NS)
    if run_props is None:
        run_props = shape.find(".//a:defRPr", NS)
    paragraph_props = shape.find(".//a:pPr", NS)
    font_size = 18
    bold = False
    italic = False
    color = "#172033"

    if run_props is not None:
        font_size = max(_int(run_props.attrib.get("sz"), 1800) / 100, 6)
        bold = run_props.attrib.get("b") == "1"
        italic = run_props.attrib.get("i") == "1"
        color = _hex_color(run_props, color)

    alignment = "left"
    if paragraph_props is not None:
        alignment = {
            "ctr": "center",
            "r": "right",
            "just": "justify",
        }.get(paragraph_props.attrib.get("algn"), "left")

    return {
        "type": "text",
        **box,
        "text": text,
        "paragraphs": _pptx_text_paragraphs(shape),
        "fontSize": font_size,
        "bold": bold,
        "italic": italic,
        "color": color,
        "align": alignment,
    }


def _shape_element(shape, box):
    shape_props = shape.find("p:spPr", NS)
    if shape_props is None:
        return None

    preset = shape_props.find("a:prstGeom", NS)
    geometry = preset.attrib.get("prst", "rect") if preset is not None else "rect"
    fill = _hex_color(shape_props, "")
    line = shape_props.find("a:ln", NS)
    border = _hex_color(line, "") if line is not None else ""

    if not fill and not border:
        return None

    return {
        "type": "shape",
        **box,
        "geometry": geometry,
        "fill": fill or "transparent",
        "border": border or "transparent",
    }


def _picture_element(picture, box, relationships, resource_id):
    blip = picture.find(".//a:blip", NS)
    if blip is None:
        return None
    rel_id = blip.attrib.get(f"{{{R_NS}}}embed", "")
    media_path = relationships.get(rel_id, "")
    if not media_path.startswith("ppt/media/"):
        return None
    return {
        "type": "image",
        **box,
        "mediaPath": media_path,
        "src": f"/api/resources/{resource_id}/pptx-media/?path={quote(media_path, safe='/')}",
    }


def _graphic_text_element(frame, box):
    text = "\n".join(
        node.text.strip()
        for node in frame.iter()
        if node.tag == f"{{{A_NS}}}t" and node.text and node.text.strip()
    )
    if not text:
        return None
    return {
        "type": "text",
        **box,
        "text": text,
        "fontSize": 16,
        "bold": False,
        "italic": False,
        "color": "#172033",
        "align": "left",
    }


def pptx_manifest(file_handle, resource_id):
    file_handle.seek(0)
    with zipfile.ZipFile(file_handle) as archive:
        reader = ValidatedPptxReader(archive)
        presentation = _xml(reader, "ppt/presentation.xml")
        if presentation is None:
            raise ValueError("This PowerPoint file does not contain a readable presentation.")

        size = presentation.find("p:sldSz", NS)
        width = max(_int(size.attrib.get("cx") if size is not None else 12192000), 1)
        height = max(_int(size.attrib.get("cy") if size is not None else 6858000), 1)

        slide_paths = presentation_slide_paths(reader, presentation, archive.namelist())

        slides = []
        for index, slide_path in enumerate(slide_paths, start=1):
            slide = _xml(reader, slide_path)
            if slide is None:
                slides.append({"index": index, "elements": []})
                continue

            slide_name = PurePosixPath(slide_path).name
            relationships = _rels(
                reader,
                f"ppt/slides/_rels/{slide_name}.rels",
                "ppt/slides",
            )

            elements = []
            text_fallback_index = 0
            for shape in slide.findall(".//p:sp", NS):
                box = _shape_box(shape)
                if not box:
                    raw_text = "\n".join(
                        filter(
                            None,
                            (
                                _paragraph_text(item)
                                for item in shape.findall(".//a:p", NS)
                            ),
                        )
                    ).strip()
                    if not raw_text:
                        continue
                    if text_fallback_index == 0:
                        box = {
                            "x": int(width * 0.07),
                            "y": int(height * 0.07),
                            "width": int(width * 0.86),
                            "height": int(height * 0.16),
                            "rotation": 0,
                        }
                    else:
                        row = min(text_fallback_index - 1, 4)
                        box = {
                            "x": int(width * 0.08),
                            "y": int(height * (0.25 + row * 0.13)),
                            "width": int(width * 0.84),
                            "height": int(height * 0.12),
                            "rotation": 0,
                        }
                    text_fallback_index += 1

                shape_element = _shape_element(shape, box)
                if shape_element:
                    elements.append(shape_element)
                text_element = _text_element(shape, box)
                if text_element:
                    elements.append(text_element)

            for picture in slide.findall(".//p:pic", NS):
                box = _shape_box(picture)
                if not box:
                    continue
                picture_element = _picture_element(
                    picture,
                    box,
                    relationships,
                    resource_id,
                )
                if picture_element:
                    elements.append(picture_element)

            for frame in slide.findall(".//p:graphicFrame", NS):
                box = _shape_box(frame)
                if not box:
                    continue
                text_element = _graphic_text_element(frame, box)
                if text_element:
                    elements.append(text_element)

            background = "#FFFFFF"
            background_node = slide.find("p:cSld/p:bg/p:bgPr", NS)
            if background_node is not None:
                background = _hex_color(background_node, background)

            slides.append(
                {
                    "index": index,
                    "background": background,
                    "elements": elements,
                }
            )

        return {
            "kind": "pptx",
            "page_count": len(slides),
            "width": width,
            "height": height,
            "slides": slides,
        }


PDF_PREVIEW_MAX_STREAM_BYTES = 32 * 1024 * 1024
PDF_PREVIEW_MAX_DECODE_WORK_BYTES = 96 * 1024 * 1024
PDF_PREVIEW_MAX_PAGE_POINTS = 14400
PDF_PREVIEW_MAX_ASPECT_RATIO = 100


def _pdf_preview_geometry(page):
    """Bound both physical and cropped page geometry, including PDF UserUnit."""
    try:
        unit = float(page.user_unit)
        if not math.isfinite(unit) or unit <= 0:
            raise ValueError
        for box in (page.mediabox, page.cropbox):
            width, height = float(box.width), float(box.height)
            if not all(math.isfinite(v) and v > 0 for v in (width, height)):
                raise ValueError
            if (min(width, height) * unit < 1
                    or max(width, height) > PDF_PREVIEW_MAX_PAGE_POINTS
                    or max(width, height) * unit > PDF_PREVIEW_MAX_PAGE_POINTS
                    or max(width, height) / min(width, height) > PDF_PREVIEW_MAX_ASPECT_RATIO):
                raise ValueError
        # Preserve the existing MediaBox-based manifest contract.
        width, height = float(page.mediabox.width), float(page.mediabox.height)
        return width, height, width / height
    except (TypeError, ValueError, OverflowError, KeyError, IndexError, AttributeError) as exc:
        raise ValueError("PDF contains an invalid or excessive page size.") from exc


def pdf_manifest(file_handle):
    file_handle.seek(0)
    max_pages = getattr(settings, "KAKSHYA_PDF_MAX_PREVIEW_PAGES", 400)
    config = get_configuration()
    pages = []
    # pypdf flattens the page tree before reporting its length. Bound that
    # traversal too; the context is restored after this request.
    try:
        with apply_configuration(
            page_tree_maximum_entries=min(config.page_tree_maximum_entries, max_pages * 4 + 100),
            page_tree_maximum_page_entries=min(config.page_tree_maximum_page_entries, 250000),
            page_tree_maximum_depth=min(config.page_tree_maximum_depth, 64),
            maximum_declared_stream_length=min(config.maximum_declared_stream_length, PDF_PREVIEW_MAX_STREAM_BYTES),
            array_based_stream_maximum_output_length=min(config.array_based_stream_maximum_output_length, PDF_PREVIEW_MAX_STREAM_BYTES),
            zlib_maximum_output_length=min(config.zlib_maximum_output_length, PDF_PREVIEW_MAX_STREAM_BYTES),
            lzw_maximum_output_length=min(config.lzw_maximum_output_length, PDF_PREVIEW_MAX_STREAM_BYTES),
            run_length_maximum_output_length=min(config.run_length_maximum_output_length, PDF_PREVIEW_MAX_STREAM_BYTES),
            brotli_maximum_output_length=min(config.brotli_maximum_output_length, PDF_PREVIEW_MAX_STREAM_BYTES),
            stream_decoding_work_maximum_length=min(config.stream_decoding_work_maximum_length, PDF_PREVIEW_MAX_DECODE_WORK_BYTES),
        ):
            reader = PdfReader(file_handle)
            if len(reader.pages) > max_pages:
                raise ValueError("PDF exceeds the preview page limit.")
            for index, page in enumerate(reader.pages, start=1):
                width, height, ratio = _pdf_preview_geometry(page)
                pages.append({"index": index, "width": width, "height": height, "aspect_ratio": ratio})
    except LimitReachedError as exc:
        raise ValueError("PDF exceeds the preview complexity limit.") from exc
    return {
        "kind": "pdf",
        "page_count": len(pages),
        "pages": pages,
    }


def resource_preview_manifest(resource):
    if not resource.asset_id or not resource.asset.file:
        raise FileNotFoundError

    # A separately generated PDF is displayed through the existing PDF.js
    # viewer. Never run a document converter inside an API request.
    if (resource.kind == resource.Kind.PPTX
            and resource.asset.rendered_pdf
            and resource.asset.rendered_pdf_source_sha256):
        try:
            with resource.asset.rendered_pdf.open("rb") as converted:
                result = pdf_manifest(converted)
            result.update({
                "resource_id": str(resource.id),
                "name": resource.name,
                "source_kind": "pptx",
                "rendered": True,
                "file_url": f"/api/resources/{resource.id}/rendered/",
            })
            return result
        except (*STORAGE_READ_ERRORS, ValueError, PdfReadError):
            # A missing derived artifact must not disable original previews.
            pass

    handle = resource.asset.file.open("rb")
    try:
        if resource.kind == resource.Kind.PDF:
            result = pdf_manifest(handle)
        elif resource.kind == resource.Kind.PPTX:
            result = pptx_manifest(handle, str(resource.id))
        elif resource.kind == resource.Kind.IMAGE:
            result = {"kind": "image", "page_count": 1}
        else:
            result = {"kind": resource.kind, "page_count": 1}
    finally:
        handle.close()

    result.update(
        {
            "resource_id": str(resource.id),
            "name": resource.name,
            "file_url": f"/api/resources/{resource.id}/file/",
        }
    )
    return result


def pptx_media_bytes(resource, media_path):
    path = posixpath.normpath(str(media_path or "")).lstrip("/")
    if not path.startswith("ppt/media/") or ".." in PurePosixPath(path).parts:
        raise FileNotFoundError

    if not resource.asset_id or not resource.asset.file:
        raise FileNotFoundError

    handle = resource.asset.file.open("rb")
    try:
        with zipfile.ZipFile(handle) as archive:
            payload = safe_pptx_member(archive, path, media_only=True)
    finally:
        handle.close()

    content_type, _ = mimetypes.guess_type(path)
    return payload, content_type or "application/octet-stream"
