"""Pure material identity policy for partial Resource updates.

Names and visibility are not material identity. An explicit change to
asset, source URL or kind must be checked before saving. Do not silently
normalize a legacy kind on a name/visibility-only edit.
"""


def material_identity_changes(instance, attrs):
    changes = []
    if "asset" in attrs:
        proposed_id = attrs["asset"].pk if attrs["asset"] is not None else None
        if proposed_id != instance.asset_id:
            changes.append("asset_id")
    if "source_url" in attrs and attrs["source_url"] != instance.source_url:
        changes.append("source_url")
    if "kind" in attrs and attrs["kind"] != instance.kind:
        changes.append("kind")
    # If an explicit asset/kind update normalizes to an asset's kind,
    # include that effective change too, even for a same-asset update.
    if "asset" in attrs or "kind" in attrs:
        asset = attrs["asset"] if "asset" in attrs else instance.asset
        if asset and asset.kind != instance.kind and "kind" not in changes:
            changes.append("kind")
    return tuple(changes)
