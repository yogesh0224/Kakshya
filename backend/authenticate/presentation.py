"""Identity projections for classroom-facing surfaces, never sign-in identifiers."""

def teacher_label(display_name, *, board_id=None):
    name = (display_name or "").strip()
    if name:
        return name
    # A board may need to distinguish multiple unnamed legacy teachers. Its
    # roster already contains their opaque IDs; do not substitute a login.
    return f"Teacher · {str(board_id)[-6:]}" if board_id is not None else "Teacher"
