"""Server-side YAML config for the non-CLI entrypoints.

The ``omnigent server`` CLI already takes ``-c/--config`` and reads a
YAML file (see ``omnigent/cli.py``). The hosted entrypoints —
``deploy/docker/entrypoint.py`` and ``deploy/databricks/src/app.py`` —
don't go through that CLI; they build the app directly from env vars.
This module gives those entrypoints the *same* config-file experience a
laptop gets from ``-c``, so a deployment can keep most of its settings
(admins, allowed domains, policy modules, artifact location, host/port,
database URI) in one file on the persistent volume instead of a pile of
env vars.

**Secrets stay in the environment, not this file.** ``DATABASE_URL``,
the session cookie secret, and the OIDC client secret are injected by
compose / ``bootstrap.sh`` / the platform — keeping them out of a
mounted YAML is deliberate (12-factor; the file is operator-editable
and often world-readable on the box). This config holds non-secret
*settings* only.

Resolution order for the config path:

1. ``OMNIGENT_CONFIG`` env var, if set (explicit path).
2. ``<data_dir>/config.yaml`` if it exists — ``<data_dir>`` is the same
   directory the admin list / credentials use (``/data`` in the Docker
   stack, ``~/.omnigent`` on a laptop; see
   :func:`omnigent.server.admin_list.resolve_data_dir`).
3. Otherwise ``None`` — no file, pure env config (back-compat: existing
   env-only deploys keep working unchanged).
"""

from __future__ import annotations

import json
import logging
import math
import os
import re
import warnings
from collections.abc import Mapping
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path, PurePath
from types import MappingProxyType
from typing import TYPE_CHECKING, Any

import yaml

from omnigent.server.admin_list import resolve_data_dir

if TYPE_CHECKING:
    from omnigent.inner.native_attachments import FilesystemAttachmentPolicy

logger = logging.getLogger(__name__)

SESSION_TITLE_INSTRUCTIONS_KEY = "session_title_instructions"
#: Agent names the New Chat picker should offer, e.g. ``["polly"]``. Empty or
#: absent offers the full roster.
RESTRICT_TO_AGENT_NAMES_KEY = "restrict_to_agent_names"
#: Agent name a fresh New Chat starts on, e.g. ``"polly"``.
DEFAULT_AGENT_NAME_KEY = "default_agent_name"
SESSION_TITLE_INSTRUCTIONS_MAX_CHARS = 4_000


def resolve_config_path() -> Path | None:
    """Resolve the server config file path, or ``None`` if there is none.

    :returns: ``OMNIGENT_CONFIG`` if set; else ``<data_dir>/config.yaml``
        when that file exists; else ``None``.
    """
    explicit = os.environ.get("OMNIGENT_CONFIG", "").strip()
    if explicit:
        return Path(explicit)
    default = resolve_data_dir() / "config.yaml"
    return default if default.is_file() else None


def load_server_config() -> dict[str, Any]:
    """Load the resolved server config file into a dict.

    :returns: The parsed mapping, or an empty dict when no config file is
        resolved. A present-but-unreadable / malformed file logs a
        warning and returns ``{}`` rather than crashing startup — the
        entrypoint then falls back to env + defaults.
    """
    path = resolve_config_path()
    if path is None:
        return {}
    try:
        with open(path, encoding="utf-8") as handle:
            data = yaml.safe_load(handle)
    except (OSError, yaml.YAMLError) as exc:
        logger.warning("server config %s unreadable/invalid: %s — falling back to env", path, exc)
        return {}
    if not isinstance(data, dict):
        logger.warning("server config %s is not a mapping — ignoring", path)
        return {}
    logger.info("loaded server config from %s", path)
    return data


def config_str_list(value: Any) -> list[str]:
    """Coerce a config value into a list of non-empty strings.

    Accepts a YAML list (``["a", "b"]``) or a single scalar (``"a"``);
    anything else yields an empty list. Used for ``admins`` /
    ``allowed_domains`` so a one-entry value doesn't have to be a list.

    :param value: The raw config value, e.g. ``["alice@example.com"]``.
    :returns: A list of stripped, non-empty strings.
    """
    if value is None:
        return []
    items = value if isinstance(value, list) else [value]
    return [str(item).strip() for item in items if str(item).strip()]


def automation_trigger_poll_minutes(config: Mapping[str, Any]) -> int:
    """Read the polling interval for new trigger templates, in whole minutes."""
    value = config.get("automation_trigger_poll_minutes", 10)
    if isinstance(value, bool) or not isinstance(value, int) or not 10 <= value <= 240:
        raise ValueError("automation_trigger_poll_minutes must be an integer from 10 to 240")
    return value


def normalize_session_title_instructions(raw: object, *, source: str) -> str | None:
    """Validate custom title guidance from the server config or a user setting.

    Invalid values fail open to the default title prompt so a typo can never
    prevent a user turn from starting.

    :param raw: Candidate guidance, e.g. ``"Prefix titles with the date."``.
    :param source: Where the value came from, used in warnings, e.g.
        ``"server config session_title_instructions"``.
    :returns: Stripped instructions, or ``None`` when unset or invalid.
    """
    if raw is None:
        return None
    if not isinstance(raw, str):
        logger.warning("%s must be a string — using default title instructions", source)
        return None
    value = raw.strip()
    if not value:
        return None
    if len(value) > SESSION_TITLE_INSTRUCTIONS_MAX_CHARS:
        logger.warning(
            "%s exceeds %d characters — using default title instructions",
            source,
            SESSION_TITLE_INSTRUCTIONS_MAX_CHARS,
        )
        return None
    return value


def session_title_instructions(config: Mapping[str, Any]) -> str | None:
    """Return validated additional guidance for automatic session titles.

    The setting is server-owned metadata rather than part of an agent spec.

    :param config: Loaded server config containing the optional
        ``session_title_instructions`` top-level key.
    :returns: Stripped custom instructions, or ``None`` when unset or invalid.
    """
    return normalize_session_title_instructions(
        config.get(SESSION_TITLE_INSTRUCTIONS_KEY),
        source=f"server config {SESSION_TITLE_INSTRUCTIONS_KEY}",
    )


@dataclass(frozen=True)
class PickerCuration:
    """Which agents the New Chat picker offers, and which one it starts on.

    Display only: see "Curating the New Chat picker" in ``deploy/README.md``.

    :param restrict_to_agent_names: Names the picker may show. Empty means no
        restriction, which is the default.
    :param default_agent_name: Name a fresh New Chat pre-selects, or ``None``.
        A user's remembered pick still wins; this only decides where someone
        with no history starts.
    """

    restrict_to_agent_names: tuple[str, ...] = ()
    default_agent_name: str | None = None

    @property
    def restricted(self) -> bool:
        """Whether the picker is limited to a named set."""
        return bool(self.restrict_to_agent_names)

    def config(self) -> dict[str, Any]:
        """Return the public picker block surfaced by ``GET /v1/info``."""
        return {
            "restrict_to_agent_names": list(self.restrict_to_agent_names),
            "default_agent_name": self.default_agent_name,
        }


def load_picker_curation(config: Mapping[str, Any]) -> PickerCuration:
    """Read the New Chat picker's display curation from the server config.

    Both keys fail open: a malformed value logs and is ignored rather than
    emptying a deployment's picker over a typo. A default outside a non-empty
    allowlist is dropped, since it could never be selected.

    :param config: Loaded server config carrying the optional
        ``restrict_to_agent_names`` and ``default_agent_name`` keys.
    :returns: The curation, empty when neither key is set.
    """
    raw_names = config.get(RESTRICT_TO_AGENT_NAMES_KEY)
    # Each element has to be a string too: ``[42]`` would otherwise become an
    # active restriction on ``"42"`` that matches nothing.
    elements = raw_names if isinstance(raw_names, list) else [raw_names]
    if raw_names is not None and not all(isinstance(item, str) for item in elements):
        logger.warning(
            "server config %s must be a name or a list of names — ignoring it",
            RESTRICT_TO_AGENT_NAMES_KEY,
        )
        raw_names = None
    # Order is the operator's: the picker shows a restricted roster in the
    # order it was configured, so a deployment can put its own agent first.
    names: tuple[str, ...] = tuple(dict.fromkeys(config_str_list(raw_names)))

    raw_default = config.get(DEFAULT_AGENT_NAME_KEY)
    default: str | None = None
    if raw_default is not None:
        if not isinstance(raw_default, str):
            logger.warning(
                "server config %s must be a string — ignoring it", DEFAULT_AGENT_NAME_KEY
            )
        else:
            default = raw_default.strip() or None
    if default is not None and names and default not in names:
        logger.warning(
            "server config %s is %r, which %s does not offer — ignoring the default",
            DEFAULT_AGENT_NAME_KEY,
            default,
            RESTRICT_TO_AGENT_NAMES_KEY,
        )
        default = None
    return PickerCuration(restrict_to_agent_names=names, default_agent_name=default)


PRODUCT_KEY = "product"
_PRODUCT_THEME_MAPS = {"locked_tokens": 1000, "locked_options": 100, "locked_variants": 100}
_PRODUCT_THEME_FLAGS = ("hide_picker", "hide_customizations")
_PRODUCT_THEME_ID_LIMIT = 200
_PRODUCT_THEME_ALLOWED_LIMIT = 100
_PRODUCT_THEME_KEY_LIMIT = 128
_PRODUCT_THEME_VALUE_LIMIT = 256
# The most the theme block's content may take, as the web app counts it (UTF-16 code units
# of each string's JSON text, plus 2 per map entry and 1 per allowed id): the web's
# ``PRODUCT_THEME_MAX_CHARS`` in ``web/src/theme/productTheme.ts``. Over it, entries are
# dropped from the end, locked tokens first, so what is served always fits.
PRODUCT_THEME_MAX_CHARS = 131_072
# The camelCase spellings the web's own configs use, which the server config doesn't take.
_PRODUCT_THEME_CAMEL_KEYS = {
    "lockMode": "lock_mode",
    "lockedTokens": "locked_tokens",
    "lockedOptions": "locked_options",
    "lockedVariants": "locked_variants",
    "hidePicker": "hide_picker",
    "hideCustomizations": "hide_customizations",
}


def product_theme_cost(text: str) -> int:
    """Return what *text* takes of :data:`PRODUCT_THEME_MAX_CHARS`, as the web counts it.

    :param text: A default, an allowed id, or a locked map's key or value.
    :returns: The length of its JSON text in UTF-16 code units (JavaScript's ``length``).
    """
    return len(json.dumps(text, ensure_ascii=False).encode("utf-16-le")) // 2


def _utf16_length(text: str) -> int | None:
    """Return *text*'s length in UTF-16 code units (JavaScript's ``length``), as the web counts.

    :param text: A string from the server config.
    :returns: The length, or ``None`` when *text* has a lone surrogate (YAML's ``"\\ud800"``),
        which has no UTF-16 (nor UTF-8) form to serve.
    """
    try:
        return len(text.encode("utf-16-le")) // 2
    except UnicodeEncodeError:
        return None


def _product_theme_string(text: Any, low: int, high: int) -> bool:
    """Return whether *text* is a string of *low* to *high* UTF-16 code units."""
    if not isinstance(text, str):
        return False
    length = _utf16_length(text)
    return length is not None and low <= length <= high


def _cap_product_theme(out: dict[str, Any]) -> None:
    """Drop what is over :data:`PRODUCT_THEME_MAX_CHARS` from *out*, warning with the keys.

    Spends the budget in the order the web reads the fields (the default, the allowed ids,
    then the locked variants, options and tokens), so the web keeps all of it.
    """
    left = PRODUCT_THEME_MAX_CHARS
    default = out.get("default")
    if default is not None:
        left -= product_theme_cost(default)
    if "allowed" in out:
        kept: list[str] = []
        dropped: list[str] = []
        for name in out["allowed"]:
            cost = product_theme_cost(name) + 1
            if cost <= left:
                left -= cost
                kept.append(name)
            else:
                dropped.append(name)
        if dropped:
            _warn_over_limit("allowed", dropped)
        if kept:
            out["allowed"] = kept
        else:
            del out["allowed"]
    for key in ("locked_variants", "locked_options", "locked_tokens"):
        if key not in out:
            continue
        entries: dict[str, str] = {}
        over: list[str] = []
        for name, value in out[key].items():
            cost = product_theme_cost(name) + product_theme_cost(value) + 2
            if cost <= left:
                left -= cost
                entries[name] = value
            else:
                over.append(name)
        if over:
            _warn_over_limit(key, over)
        if entries:
            out[key] = entries
        else:
            del out[key]


def _warn_over_limit(key: str, names: list[str]) -> None:
    shown = ", ".join(name[:64] for name in names[:10])
    more = f" and {len(names) - 10} more" if len(names) > 10 else ""
    logger.warning(
        "server config product.theme.%s is over the %d-character limit; dropping %s%s",
        key,
        PRODUCT_THEME_MAX_CHARS,
        shown,
        more,
    )


def _product_theme_map(raw: Any, key: str, limit: int) -> dict[str, str] | None:
    """Return a ``product.theme`` string map, or ``None`` (with a warning) when malformed."""
    if not isinstance(raw, Mapping):
        logger.warning("server config product.theme.%s must be a mapping; ignoring it", key)
        return None
    entries: dict[str, str] = {}
    for name, value in raw.items():
        valid = _product_theme_string(name, 1, _PRODUCT_THEME_KEY_LIMIT) and _product_theme_string(
            value, 0, _PRODUCT_THEME_VALUE_LIMIT
        )
        if not valid:
            logger.warning(
                "server config product.theme.%s.%s is malformed; ignoring it",
                key,
                # A lone surrogate can't be logged as text: it is named by its escape.
                name[:80] if _product_theme_string(name, 0, 1_000_000) else ascii(name)[:80],
            )
            continue
        if len(entries) >= limit:
            logger.warning("server config product.theme.%s has over %d entries", key, limit)
            break
        entries[name] = value
    return entries


def load_product_theme(config: Mapping[str, Any]) -> dict[str, Any] | None:
    """Read the product's theme configuration (``product: theme:``) from the server config.

    The web app applies it below an embedding product's and a build's own (see
    ``docs/extending/theming_plan.md``, M10): the default theme, the themes offered, a
    locked mode, locked tokens, options and variants, and whether Settings shows the
    picker and the customizations. Only the shape is checked here; the web checks the
    values (token values against its registry, as a theme's). Each key fails open: a
    malformed one logs and is left out, as is an empty list or map, and an ``allowed``
    list with no well-formed entry restricts nothing. The content is capped to
    :data:`PRODUCT_THEME_MAX_CHARS` as the web counts it, so the web never drops it.

    :param config: Loaded server config carrying the optional ``product`` mapping.
    :returns: The theme block as ``GET /v1/info`` serves it (snake_case keys), or
        ``None`` when nothing is configured.
    """
    product = config.get(PRODUCT_KEY)
    if product is None:
        return None
    if not isinstance(product, Mapping):
        logger.warning("server config product must be a mapping; ignoring it")
        return None
    theme = product.get("theme")
    if theme is None:
        return None
    if not isinstance(theme, Mapping):
        logger.warning("server config product.theme must be a mapping; ignoring it")
        return None
    for camel, snake in _PRODUCT_THEME_CAMEL_KEYS.items():
        if camel in theme:
            logger.warning(
                "server config product.theme.%s is not a key; did you mean %s? ignoring it",
                camel,
                snake,
            )
    out: dict[str, Any] = {}
    default = theme.get("default")
    if default is not None:
        if isinstance(default, str) and _product_theme_string(
            default.strip(), 1, _PRODUCT_THEME_ID_LIMIT
        ):
            out["default"] = default.strip()
        else:
            logger.warning("server config product.theme.default must be a theme id; ignoring it")
    allowed = theme.get("allowed")
    if allowed is not None:
        items = allowed if isinstance(allowed, list) else [allowed]
        names = [
            item.strip()
            for item in items
            if isinstance(item, str)
            and _product_theme_string(item.strip(), 1, _PRODUCT_THEME_ID_LIMIT)
        ]
        if len(names) != len(items):
            logger.warning("server config product.theme.allowed has malformed entries")
        if names:
            out["allowed"] = list(dict.fromkeys(names))[:_PRODUCT_THEME_ALLOWED_LIMIT]
        else:
            # Fails open: no well-formed entry restricts nothing, rather than everything.
            logger.warning(
                "server config product.theme.allowed has no well-formed entry;"
                " allowing every theme"
            )
    lock_mode = theme.get("lock_mode")
    if lock_mode is not None:
        if lock_mode in ("light", "dark"):
            out["lock_mode"] = lock_mode
        else:
            logger.warning("server config product.theme.lock_mode must be light or dark")
    for key, limit in _PRODUCT_THEME_MAPS.items():
        if theme.get(key) is None:
            continue
        entries = _product_theme_map(theme[key], key, limit)
        # An empty map (or one of only malformed entries) is no opinion.
        if entries:
            out[key] = entries
    for key in _PRODUCT_THEME_FLAGS:
        value = theme.get(key)
        if value is None:
            continue
        if isinstance(value, bool):
            out[key] = value
        else:
            logger.warning("server config product.theme.%s must be true or false", key)
    _cap_product_theme(out)
    return out or None


# The product's settings and layout blocks (layout plan L8), each capped as the web counts it:
# ``PRODUCT_SETTINGS_MAX_CHARS`` and ``PRODUCT_LAYOUT_MAX_CHARS`` in
# ``web/src/product/productConfig.ts``, with the same per-value depth and node limits, so
# what is served always fits and the web keeps all of it.
PRODUCT_SETTINGS_MAX_CHARS = 131_072
PRODUCT_LAYOUT_MAX_CHARS = 131_072
PRODUCT_VALUE_MAX_DEPTH = 8
PRODUCT_VALUE_MAX_NODES = 2_000
PRODUCT_NUMBER_COST = 24
_PRODUCT_SETTINGS_MAP_LIMIT = 500
# The most keys served locked to their default: locks past the map limit, the budget or
# readability. The web keeps the same limit.
PRODUCT_LOCKED_INVALID_LIMIT = 5_000
_PRODUCT_SETTING_KEY_LIMIT = 128
_PRODUCT_LAYOUT_LIST_LIMIT = 200
_PRODUCT_LAYOUT_ID_LIMIT = 200
_PRODUCT_LAYOUT_LISTS = ("hidden_parts", "hidden_containers", "hidden_views", "container_order")
_PRODUCT_LAYOUT_CAMEL_KEYS = {
    "hiddenParts": "hidden_parts",
    "hiddenContainers": "hidden_containers",
    "hiddenViews": "hidden_views",
    "containerOrder": "container_order",
    "lockViewLocations": "lock_view_locations",
}
_PRODUCT_SETTINGS_CAMEL_KEYS = {"lockedInvalid": "locked_invalid"}
_ASCII_WHITESPACE = " \t\n\r\f\v"


def _is_setting_key(text: Any) -> bool:
    """Return whether *text* names a setting: dotted letters, digits, ``_`` and ``-``."""
    return (
        isinstance(text, str)
        and _product_theme_string(text, 1, _PRODUCT_SETTING_KEY_LIMIT)
        and all(char.isascii() and (char.isalnum() or char in "._-") for char in text)
    )


def product_value_cost(value: Any) -> int | None:
    """Return what a setting's *value* takes of :data:`PRODUCT_SETTINGS_MAX_CHARS`.

    Counted as the web counts it (``productValueCost``): a string its JSON text in UTF-16 code
    units, a number :data:`PRODUCT_NUMBER_COST`, ``true``/``null`` 4, ``false`` 5, a list or
    mapping its brackets, commas, colons and members.

    :param value: A plain value from the server config.
    :returns: The cost, or ``None`` when the value can't be served as the web reads it: a lone
        surrogate, a non-string key, a non-finite number, another type, or over
        :data:`PRODUCT_VALUE_MAX_DEPTH` levels or :data:`PRODUCT_VALUE_MAX_NODES` values.
    """
    nodes = 0

    def cost(item: Any, depth: int) -> int | None:
        nonlocal nodes
        nodes += 1
        if nodes > PRODUCT_VALUE_MAX_NODES or depth > PRODUCT_VALUE_MAX_DEPTH:
            return None
        if item is None or item is True:
            return 4
        if item is False:
            return 5
        if isinstance(item, (int, float)):
            # An int past a double's range is Infinity to the web, which drops it.
            try:
                finite = math.isfinite(float(item))
            except OverflowError:
                finite = False
            return PRODUCT_NUMBER_COST if finite else None
        if isinstance(item, str):
            return product_theme_cost(item) if _utf16_length(item) is not None else None
        if isinstance(item, list):
            total = 2 + max(0, len(item) - 1)
            for member in item:
                member_cost = cost(member, depth + 1)
                if member_cost is None:
                    return None
                total += member_cost
            return total
        if isinstance(item, Mapping):
            total = 2 + max(0, len(item) - 1)
            for key, member in item.items():
                if not isinstance(key, str) or _utf16_length(key) is None:
                    return None
                member_cost = cost(member, depth + 1)
                if member_cost is None:
                    return None
                total += product_theme_cost(key) + 1 + member_cost
            return total
        return None

    return cost(value, 1)


def _shown_key(name: Any) -> str:
    """*name* for a log line: its escape when it can't be logged as text."""
    if isinstance(name, str) and _utf16_length(name) is not None:
        return name[:80]
    return ascii(name)[:80]


def load_product_settings(config: Mapping[str, Any]) -> dict[str, Any] | None:
    """Read the product's settings (``product: settings:``) from the server config.

    ``defaults`` (what a first run and a reset get) and ``locked`` (applied last, refused on
    write) map setting keys to values; the web checks each value against the setting's schema.
    Each key fails open: a malformed key or a value of the wrong type is logged and left out.
    A locked value that can't be served (a lone surrogate, too deep) still locks its key: it is
    served in ``locked_invalid``, and the web applies the setting's default and refuses writes.
    Entries over :data:`PRODUCT_SETTINGS_MAX_CHARS` (counted as the web counts) are dropped,
    locks first spent, then the defaults; a lock that doesn't fit, or can't be served, is kept in
    ``locked_invalid`` (which spends nothing), so no lock fails open.

    :param config: Loaded server config carrying the optional ``product`` mapping.
    :returns: The block as ``GET /v1/info`` serves it, or ``None`` when nothing is configured.
    """
    product = config.get(PRODUCT_KEY)
    if not isinstance(product, Mapping):
        return None
    settings = product.get("settings")
    if settings is None:
        return None
    if not isinstance(settings, Mapping):
        logger.warning("server config product.settings must be a mapping; ignoring it")
        return None
    for camel, snake in _PRODUCT_SETTINGS_CAMEL_KEYS.items():
        if camel in settings:
            logger.warning(
                "server config product.settings.%s is not a key; did you mean %s? ignoring it",
                camel,
                snake,
            )
    left = PRODUCT_SETTINGS_MAX_CHARS
    out: dict[str, Any] = {}
    invalid: list[str] = []
    over: list[str] = []
    for kind in ("locked", "defaults"):
        raw = settings.get(kind)
        if raw is None:
            continue
        if not isinstance(raw, Mapping):
            logger.warning(
                "server config product.settings.%s must be a mapping; ignoring it", kind
            )
            continue
        entries: dict[str, Any] = {}
        for index, (key, value) in enumerate(raw.items()):
            if index >= _PRODUCT_SETTINGS_MAP_LIMIT:
                if index == _PRODUCT_SETTINGS_MAP_LIMIT:
                    logger.warning(
                        "server config product.settings.%s has over %d entries%s",
                        kind,
                        _PRODUCT_SETTINGS_MAP_LIMIT,
                        "; the rest stay locked to their defaults" if kind == "locked" else "",
                    )
                if kind != "locked":
                    break
                # A lock past the limit still locks its key, to its default.
                if _is_setting_key(key):
                    invalid.append(key)
                continue
            if not _is_setting_key(key):
                logger.warning(
                    "server config product.settings.%s.%s is not a setting key; ignoring it",
                    kind,
                    _shown_key(key),
                )
                continue
            cost = product_value_cost(value)
            if cost is None:
                logger.warning(
                    "server config product.settings.%s.%s has a value the web can't read%s",
                    kind,
                    key,
                    "; the key stays locked to its default"
                    if kind == "locked"
                    else "; ignoring it",
                )
                if kind == "locked":
                    invalid.append(key)
                continue
            cost += product_theme_cost(key) + 2
            if cost > left:
                # A lock that doesn't fit still locks its key, to its default.
                if kind == "locked":
                    invalid.append(key)
                else:
                    over.append(key)
                continue
            left -= cost
            entries[key] = value
        if entries:
            out[kind] = entries
        if kind == "locked" and invalid:
            # Invalid locks never spend the budget: a lock past it still locks its key.
            kept = list(dict.fromkeys(invalid))
            if len(kept) > PRODUCT_LOCKED_INVALID_LIMIT:
                logger.error(
                    "server config product.settings.locked has over %d keys locked to their "
                    "default; the rest aren't locked",
                    PRODUCT_LOCKED_INVALID_LIMIT,
                )
            out["locked_invalid"] = kept[:PRODUCT_LOCKED_INVALID_LIMIT]
    if over:
        shown = ", ".join(name[:64] for name in over[:10])
        more = f" and {len(over) - 10} more" if len(over) > 10 else ""
        logger.warning(
            "server config product.settings is over the %d-character limit; dropping %s%s",
            PRODUCT_SETTINGS_MAX_CHARS,
            shown,
            more,
        )
    # Defaults spend after the locks, which matter more: reorder for a stable response.
    return {
        key: out[key] for key in ("defaults", "locked", "locked_invalid") if key in out
    } or None


def load_product_layout(config: Mapping[str, Any]) -> dict[str, Any] | None:
    """Read the product's layout (``product: layout:``) from the server config.

    ``hidden_parts`` (part ids such as ``workbench.parts.titlebar``), ``hidden_containers``
    and ``hidden_views`` (ids or ``*`` patterns), ``container_order`` (the activity bar's
    default order) and ``lock_view_locations`` (views stay where their extensions put them).
    Each key fails open: a malformed entry is logged and left out, as is an empty list. The
    content is capped to :data:`PRODUCT_LAYOUT_MAX_CHARS` as the web counts it.

    :param config: Loaded server config carrying the optional ``product`` mapping.
    :returns: The block as ``GET /v1/info`` serves it, or ``None`` when nothing is configured.
    """
    product = config.get(PRODUCT_KEY)
    if not isinstance(product, Mapping):
        return None
    layout = product.get("layout")
    if layout is None:
        return None
    if not isinstance(layout, Mapping):
        logger.warning("server config product.layout must be a mapping; ignoring it")
        return None
    for camel, snake in _PRODUCT_LAYOUT_CAMEL_KEYS.items():
        if camel in layout:
            logger.warning(
                "server config product.layout.%s is not a key; did you mean %s? ignoring it",
                camel,
                snake,
            )
    left = PRODUCT_LAYOUT_MAX_CHARS
    out: dict[str, Any] = {}
    for key in _PRODUCT_LAYOUT_LISTS:
        raw = layout.get(key)
        if raw is None:
            continue
        items = raw if isinstance(raw, list) else [raw]
        # ASCII whitespace only, as the web trims it.
        ids = [
            item.strip(_ASCII_WHITESPACE)
            for item in items
            if isinstance(item, str)
            and _product_theme_string(item.strip(_ASCII_WHITESPACE), 1, _PRODUCT_LAYOUT_ID_LIMIT)
            and all(
                char.isascii() and (char.isalnum() or char in "._*/-")
                for char in item.strip(_ASCII_WHITESPACE)
            )
        ]
        if len(ids) != len(items):
            logger.warning("server config product.layout.%s has malformed entries", key)
        kept: list[str] = []
        dropped: list[str] = []
        for name in list(dict.fromkeys(ids))[:_PRODUCT_LAYOUT_LIST_LIMIT]:
            cost = product_theme_cost(name) + 1
            if cost > left:
                dropped.append(name)
                continue
            left -= cost
            kept.append(name)
        if dropped:
            logger.warning(
                "server config product.layout.%s is over the %d-character limit; dropping %s",
                key,
                PRODUCT_LAYOUT_MAX_CHARS,
                ", ".join(name[:64] for name in dropped[:10]),
            )
        if kept:
            out[key] = kept
    lock = layout.get("lock_view_locations")
    if lock is not None:
        if isinstance(lock, bool):
            out["lock_view_locations"] = lock
        else:
            logger.warning(
                "server config product.layout.lock_view_locations must be true or false"
            )
    return out or None


# The product's menus (menus plan, "Product control"), budgeted as the web counts them
# (``PRODUCT_MENUS_MAX_CHARS`` in ``web/src/menus/productMenus.ts``).
PRODUCT_MENUS_MAX_CHARS = 131_072
#: The menu key that covers every menu: a closed contributions entry, or a rule every menu gets.
PRODUCT_MENUS_ALL = "*"
_PRODUCT_MENUS_LIST_LIMIT = 200
_PRODUCT_MENUS_MAP_LIMIT = 500
# ASCII only, as the web reads them: a lone surrogate can't match, so it is refused.
_PRODUCT_MENUS_ID = re.compile(r"[A-Za-z0-9._*/:-]{1,200}")
_PRODUCT_MENUS_MENU = re.compile(r"[A-Za-z0-9._*/-]{1,200}")
_PRODUCT_MENUS_EXTENSION = re.compile(r"[A-Za-z0-9._*-]{1,200}")
_PRODUCT_MENUS_RULE = re.compile(
    r"(?:[A-Za-z0-9_.:/-]{1,64}(?:@-?[0-9]{1,6}(?:\.[0-9]{1,6})?)?"
    r"|@-?[0-9]{1,6}(?:\.[0-9]{1,6})?)"
)
_PRODUCT_MENUS_CAMEL_KEYS = {"hidden_commands": "hiddenCommands"}
# The keys ``product: menus:`` takes; any other may be a lost hide, so every menu closes.
_PRODUCT_MENUS_KEYS = frozenset(
    {"hidden", "closed", "hiddenCommands", "replace", "order", "contributions", "lock"}
)


def _menus_text(text: Any, pattern: re.Pattern[str]) -> bool:
    """Return whether *text* is a string that fully matches *pattern*."""
    return isinstance(text, str) and pattern.fullmatch(text) is not None


def _menus_rule(text: Any) -> bool:
    """Return whether *text* is a well-formed ``group@order`` rule (the menus' customizations)."""
    return _menus_text(text, _PRODUCT_MENUS_RULE)


def _as_list(value: Any) -> list[Any]:
    """A menus list as a list: none is empty, a single scalar is a one-entry list."""
    if value is None:
        return []
    return value if isinstance(value, list) else [value]


class _MenusBudget:
    """What is left of :data:`PRODUCT_MENUS_MAX_CHARS`, spent in the order the entries are read."""

    def __init__(self) -> None:
        self.left = PRODUCT_MENUS_MAX_CHARS

    def take(self, cost: int) -> bool:
        """Spend *cost* if it fits; False (and nothing spent) when it doesn't."""
        if cost > self.left:
            return False
        self.left -= cost
        return True


def load_product_menus(config: Mapping[str, Any]) -> dict[str, Any] | None:
    """Read the product's menus (``product: menus:``) from the server config.

    The keys are the web's (camelCase): ``hidden`` (``<menuId>:<id>`` entries or patterns),
    ``hiddenCommands`` (ids or patterns: gone from every menu and refused), ``replace``
    (built-in command to product command), ``order`` (menu, then id, then ``group@order``),
    ``contributions`` (per menu ``allow`` and ``deny`` extension id patterns) and ``lock``
    (``true``, or menu ids). Served with snake_case keys, as ``GET /v1/info`` does.

    Fail closed where a hide or a lock could be lost: a ``lock`` that is neither a boolean
    nor a list of menu ids, or a list with a malformed entry, locks every menu; a menus block
    that isn't a mapping locks every menu; a malformed or over-budget ``hiddenCommands``
    entry closes every menu to third-party contributions; a contributions menu key that is
    malformed closes every menu, and a malformed or over-budget ``allow`` or ``deny`` entry
    (or an empty ``allow``) closes that menu. Past a list or map limit, the entries left out
    fail closed the same way: a ``hidden`` entry closes its menu, ``hiddenCommands`` closes
    every menu, a ``deny`` list closes its menu, and a ``replace`` or ``order`` entry past the
    limit (or over the budget) hides its built-in command or item. A closed menu is served as
    ``{"deny": ["*"]}`` under its id, ``"*"`` for every menu, and a menu whose entries are all
    hidden is served under ``closed``. Other malformed entries are
    logged and left out.

    :param config: Loaded server config carrying the optional ``product`` mapping.
    :returns: The block as ``GET /v1/info`` serves it, or ``None`` when nothing is configured.
    """
    product = config.get(PRODUCT_KEY)
    if not isinstance(product, Mapping):
        return None
    menus = product.get("menus")
    if menus is None:
        return None
    if not isinstance(menus, Mapping):
        logger.warning("server config product.menus must be a mapping; locking every menu")
        return {"lock": True}
    budget = _MenusBudget()
    out: dict[str, Any] = {}
    closed: set[str] = set()
    for key in menus:
        if key in _PRODUCT_MENUS_KEYS:
            continue
        if key in _PRODUCT_MENUS_CAMEL_KEYS:
            logger.warning(
                "server config product.menus.%s is not a key; did you mean %s?"
                " closing every menu to third-party contributions",
                key,
                _PRODUCT_MENUS_CAMEL_KEYS[key],
            )
        else:
            logger.warning(
                "server config product.menus.%s is not a key;"
                " closing every menu to third-party contributions",
                _shown_key(key),
            )
        closed.add(PRODUCT_MENUS_ALL)
    # The menus a malformed or over-budget ``hidden`` entry names (every menu when unreadable).
    closed_hidden: set[str] = set()
    # Built-ins and items a replacement or order rule couldn't keep: hidden (ordered sets).
    hidden_extra: dict[str, None] = {}
    hidden_commands_extra: dict[str, None] = {}

    def hidden_menu_of(entry: Any) -> str:
        if not isinstance(entry, str) or ":" not in entry:
            return PRODUCT_MENUS_ALL
        menu = entry.split(":", 1)[0]
        return menu if _menus_text(menu, _PRODUCT_MENUS_MENU) else PRODUCT_MENUS_ALL

    def hide_command(command: Any) -> None:
        if _menus_text(command, _PRODUCT_MENUS_ID):
            hidden_commands_extra[command] = None
        else:
            closed_hidden.add(PRODUCT_MENUS_ALL)

    def hide_item(menu: Any, item: Any) -> None:
        if _menus_text(menu, _PRODUCT_MENUS_MENU) and _menus_text(item, _PRODUCT_MENUS_ID):
            hidden_extra[f"{menu}:{item}"] = None
        else:
            closed_hidden.add(PRODUCT_MENUS_ALL)

    lock = menus.get("lock")
    lock_all = False
    locks: list[str] = []
    if isinstance(lock, bool):
        lock_all = lock
    elif isinstance(lock, list):
        for entry in lock:
            if not _menus_text(entry, _PRODUCT_MENUS_ID):
                logger.warning("server config product.menus.lock is malformed; locking every menu")
                lock_all = True
            elif not budget.take(product_theme_cost(entry) + 1):
                logger.warning(
                    "server config product.menus.lock is over the budget; locking every menu"
                )
                lock_all = True
            else:
                locks.append(entry)
    elif lock is not None:
        logger.warning("server config product.menus.lock is malformed; locking every menu")
        lock_all = True
    if lock_all:
        out["lock"] = True
    elif locks:
        out["lock"] = list(dict.fromkeys(locks))

    hidden: list[str] = []
    hidden_entries = _as_list(menus.get("hidden"))
    if len(hidden_entries) > _PRODUCT_MENUS_LIST_LIMIT:
        logger.warning(
            "server config product.menus.hidden has more than %d entries;"
            " the menus of the rest hide all their entries",
            _PRODUCT_MENUS_LIST_LIMIT,
        )
        for entry in hidden_entries[_PRODUCT_MENUS_LIST_LIMIT:]:
            closed_hidden.add(hidden_menu_of(entry))
    for entry in hidden_entries[:_PRODUCT_MENUS_LIST_LIMIT]:
        # A ``hidden`` entry names its menu (``<menuId>:<id>``): one without a colon is malformed.
        if not _menus_text(entry, _PRODUCT_MENUS_ID) or ":" not in entry:
            logger.warning(
                "server config product.menus.hidden has a malformed entry;"
                " its menu hides all its entries"
            )
            closed_hidden.add(hidden_menu_of(entry))
        elif budget.take(product_theme_cost(entry) + 1):
            hidden.append(entry)
        else:
            logger.warning(
                "server config product.menus.hidden is over the budget;"
                " its menu hides all its entries"
            )
            closed_hidden.add(hidden_menu_of(entry))
    if hidden:
        out["hidden"] = list(dict.fromkeys(hidden))
    for menu in _as_list(menus.get("closed")):
        if not _menus_text(menu, _PRODUCT_MENUS_MENU):
            logger.warning(
                "server config product.menus.closed has a malformed entry; closing every menu"
            )
            closed_hidden.add(PRODUCT_MENUS_ALL)
        elif budget.take(product_theme_cost(menu) + 1):
            closed_hidden.add(menu)
        else:
            logger.warning(
                "server config product.menus.closed is over the budget; closing every menu"
            )
            closed_hidden.add(PRODUCT_MENUS_ALL)

    hidden_commands: list[str] = []
    hidden_command_entries = _as_list(menus.get("hiddenCommands"))
    if len(hidden_command_entries) > _PRODUCT_MENUS_LIST_LIMIT:
        logger.warning(
            "server config product.menus.hiddenCommands has more than %d entries;"
            " closing every menu to third-party contributions",
            _PRODUCT_MENUS_LIST_LIMIT,
        )
        closed.add(PRODUCT_MENUS_ALL)
    for entry in hidden_command_entries[:_PRODUCT_MENUS_LIST_LIMIT]:
        if not _menus_text(entry, _PRODUCT_MENUS_ID):
            logger.warning(
                "server config product.menus.hiddenCommands has a malformed entry;"
                " closing every menu to third-party contributions"
            )
            closed.add(PRODUCT_MENUS_ALL)
        elif budget.take(product_theme_cost(entry) + 1):
            hidden_commands.append(entry)
        else:
            logger.warning(
                "server config product.menus.hiddenCommands is over the budget;"
                " closing every menu to third-party contributions"
            )
            closed.add(PRODUCT_MENUS_ALL)
    if hidden_commands:
        out["hidden_commands"] = list(dict.fromkeys(hidden_commands))

    replace = menus.get("replace")
    if replace is not None and not isinstance(replace, Mapping):
        logger.warning("server config product.menus.replace must be a mapping; ignoring it")
    elif replace:
        pairs: dict[str, str] = {}
        replace_entries = list(replace.items())
        if len(replace_entries) > _PRODUCT_MENUS_MAP_LIMIT:
            logger.warning(
                "server config product.menus.replace has more than %d entries;"
                " the built-ins past them are hidden",
                _PRODUCT_MENUS_MAP_LIMIT,
            )
        for index, (command, product_command) in enumerate(replace_entries):
            if index >= _PRODUCT_MENUS_MAP_LIMIT:
                hide_command(command)
            elif not (
                _menus_text(command, _PRODUCT_MENUS_ID)
                and _menus_text(product_command, _PRODUCT_MENUS_ID)
            ):
                logger.warning(
                    "server config product.menus.replace has a malformed entry; left out"
                )
            elif budget.take(
                product_theme_cost(command) + product_theme_cost(product_command) + 2
            ):
                pairs[command] = product_command
            else:
                logger.warning(
                    "server config product.menus.replace is over the budget;"
                    " the built-in is hidden"
                )
                hide_command(command)
        if pairs:
            out["replace"] = pairs

    order = menus.get("order")
    if order is not None and not isinstance(order, Mapping):
        logger.warning("server config product.menus.order must be a mapping; ignoring it")
    elif order:
        rules: dict[str, dict[str, str]] = {}
        order_menus = list(order.items())
        if len(order_menus) > _PRODUCT_MENUS_MAP_LIMIT:
            logger.warning(
                "server config product.menus.order has more than %d menus;"
                " every menu hides all its entries",
                _PRODUCT_MENUS_MAP_LIMIT,
            )
            closed_hidden.add(PRODUCT_MENUS_ALL)
        for menu, ids in order_menus[:_PRODUCT_MENUS_MAP_LIMIT]:
            if not (_menus_text(menu, _PRODUCT_MENUS_ID) and isinstance(ids, Mapping)):
                logger.warning("server config product.menus.order has a malformed menu; left out")
                continue
            for index, (item, rule) in enumerate(list(ids.items())):
                if index >= _PRODUCT_MENUS_MAP_LIMIT:
                    hide_item(menu, item)
                elif not (_menus_text(item, _PRODUCT_MENUS_ID) and _menus_rule(rule)):
                    logger.warning(
                        "server config product.menus.order has a malformed rule; left out"
                    )
                elif budget.take(
                    product_theme_cost(menu)
                    + product_theme_cost(item)
                    + product_theme_cost(rule)
                    + 3
                ):
                    rules.setdefault(menu, {})[item] = rule
                else:
                    logger.warning(
                        "server config product.menus.order is over the budget; the item is hidden"
                    )
                    hide_item(menu, item)
        if rules:
            out["order"] = rules

    contributions = menus.get("contributions")
    allowed: dict[str, list[str]] = {}
    denied: dict[str, list[str]] = {}
    if contributions is not None and not isinstance(contributions, Mapping):
        logger.warning(
            "server config product.menus.contributions must be a mapping; closing every menu"
        )
        closed.add(PRODUCT_MENUS_ALL)
    elif contributions:
        contribution_menus = list(contributions.items())
        if len(contribution_menus) > _PRODUCT_MENUS_MAP_LIMIT:
            logger.warning(
                "server config product.menus.contributions has more than %d menus;"
                " closing every menu",
                _PRODUCT_MENUS_MAP_LIMIT,
            )
            closed.add(PRODUCT_MENUS_ALL)
        for menu, rule in contribution_menus[:_PRODUCT_MENUS_MAP_LIMIT]:
            if not _menus_text(menu, _PRODUCT_MENUS_ID):
                logger.warning(
                    "server config product.menus.contributions has a malformed menu;"
                    " closing every menu"
                )
                closed.add(PRODUCT_MENUS_ALL)
                continue
            if not isinstance(rule, Mapping):
                logger.warning(
                    "server config product.menus.contributions.%s is malformed; closing it",
                    _shown_key(menu),
                )
                closed.add(menu)
                continue
            for field in ("allow", "deny"):
                raw = rule.get(field)
                if raw is None:
                    continue
                patterns = _as_list(raw)
                if len(patterns) > _PRODUCT_MENUS_LIST_LIMIT:
                    logger.warning(
                        "server config product.menus.contributions.%s.%s has more than %d entries;"
                        " closing the menu to third-party contributions",
                        _shown_key(menu),
                        field,
                        _PRODUCT_MENUS_LIST_LIMIT,
                    )
                    closed.add(menu)
                kept: list[str] = []
                for pattern in patterns[:_PRODUCT_MENUS_LIST_LIMIT]:
                    if not _menus_text(pattern, _PRODUCT_MENUS_EXTENSION):
                        logger.warning(
                            "server config product.menus.contributions.%s.%s has a malformed"
                            " entry;"
                            " closing the menu to third-party contributions",
                            _shown_key(menu),
                            field,
                        )
                        closed.add(menu)
                    elif budget.take(product_theme_cost(pattern) + 1):
                        kept.append(pattern)
                    elif menu not in closed:
                        logger.warning(
                            "server config product.menus.contributions is over the budget;"
                            " closing %s to third-party contributions",
                            _shown_key(menu),
                        )
                        closed.add(menu)
                if field == "allow" and not kept:
                    # An allowlist with nothing in it allows nothing.
                    closed.add(menu)
                if kept:
                    (allowed if field == "allow" else denied)[menu] = list(dict.fromkeys(kept))
            for unknown in sorted(set(rule) - {"allow", "deny"}):
                logger.warning(
                    "server config product.menus.contributions.%s.%s is not a key; left out",
                    _shown_key(menu),
                    _shown_key(unknown),
                )
    contributions_out: dict[str, dict[str, list[str]]] = {
        menu: {"deny": [PRODUCT_MENUS_ALL]} for menu in sorted(closed)
    }
    for menu in sorted((set(allowed) | set(denied)) - closed):
        menu_filter: dict[str, list[str]] = {}
        if menu in allowed:
            menu_filter["allow"] = allowed[menu]
        if menu in denied:
            menu_filter["deny"] = denied[menu]
        contributions_out[menu] = menu_filter
    if contributions_out:
        out["contributions"] = contributions_out
    # The built-ins and items the replacement and order rules couldn't keep are hidden too.
    if hidden_extra:
        out["hidden"] = list(dict.fromkeys([*out.get("hidden", []), *hidden_extra]))
    if hidden_commands_extra:
        out["hidden_commands"] = list(
            dict.fromkeys([*out.get("hidden_commands", []), *hidden_commands_extra])
        )
    if closed_hidden:
        out["closed"] = sorted(closed_hidden)
    return out or None


def _config_positive_int(key: str, default: int) -> int:
    """Read a positive-int setting from the server config, else *default*.

    A missing, non-numeric, or non-positive value falls back to *default*
    rather than crashing — the config file is operator-editable and a typo
    should degrade to the safe built-in limit, not take the server down.

    :param key: Top-level config key, e.g. ``"copy_max_files"``.
    :param default: Value used when the key is absent or invalid.
    :returns: The configured positive int, or *default*.
    """
    raw = load_server_config().get(key)
    if raw is None:
        return default
    try:
        value = int(raw)
    except (TypeError, ValueError):
        logger.warning("server config %s=%r is not an int — using default %d", key, raw, default)
        return default
    if value <= 0:
        logger.warning(
            "server config %s=%d is not positive — using default %d", key, value, default
        )
        return default
    return value


def copy_file_count_limit() -> int:
    """Max number of files a single copy-at-spawn request may copy.

    Config key ``copy_max_files``; defaults to
    :data:`omnigent.runtime.content_resolver.MAX_COPY_FILES`.
    """
    from omnigent.runtime.content_resolver import MAX_COPY_FILES

    return _config_positive_int("copy_max_files", MAX_COPY_FILES)


def copy_total_bytes_limit() -> int:
    """Max summed byte size a single copy-at-spawn request may copy.

    Config key ``copy_max_total_bytes``; defaults to
    :data:`omnigent.runtime.content_resolver.MAX_COPY_TOTAL_BYTES`.
    """
    from omnigent.runtime.content_resolver import MAX_COPY_TOTAL_BYTES

    return _config_positive_int("copy_max_total_bytes", MAX_COPY_TOTAL_BYTES)


def image_compression_concurrency() -> int:
    """Max concurrent image uploads that materialize + decode in memory.

    Bounds server peak upload memory (each holds up to the image cap in raw
    bytes plus a decoded bitmap). Config key ``image_compression_concurrency``;
    defaults to
    :data:`omnigent.runtime.content_resolver.MAX_IMAGE_COMPRESSION_CONCURRENCY`.
    Raise it on instances with more memory headroom.
    """
    from omnigent.runtime.content_resolver import MAX_IMAGE_COMPRESSION_CONCURRENCY

    return _config_positive_int("image_compression_concurrency", MAX_IMAGE_COMPRESSION_CONCURRENCY)


def terminal_file_upload_concurrency() -> int:
    """Max files sent to terminals that one server process holds in memory at once.

    At the 10 MB per-file cap each holds about 61 MB at its peak: the file, its
    base64 body, and the tunnel frame's JSON. At the default of 2 that is about
    120 MB per process; multiply by workers and replicas. A session and a user
    each hold at most one. Config key
    ``terminal_file_upload_concurrency``; defaults to 2.
    """
    return _config_positive_int("terminal_file_upload_concurrency", 2)


def filesystem_attachment_upload_limit() -> int:
    """Max byte size of a single filesystem attachment.

    Config key ``filesystem_attachment_max_bytes``; defaults to
    :data:`omnigent.inner.native_attachments.MAX_FILESYSTEM_ATTACHMENT_UPLOAD_BYTES`.
    """
    from omnigent.inner.native_attachments import MAX_FILESYSTEM_ATTACHMENT_UPLOAD_BYTES

    return _config_positive_int(
        "filesystem_attachment_max_bytes", MAX_FILESYSTEM_ATTACHMENT_UPLOAD_BYTES
    )


def filesystem_attachment_file_limit() -> int:
    """Max number of filesystem attachments one session may hold.

    Config key ``filesystem_attachment_max_files``; defaults to
    :data:`omnigent.inner.native_attachments.MAX_SESSION_FILESYSTEM_ATTACHMENTS`.
    """
    from omnigent.inner.native_attachments import MAX_SESSION_FILESYSTEM_ATTACHMENTS

    return _config_positive_int(
        "filesystem_attachment_max_files", MAX_SESSION_FILESYSTEM_ATTACHMENTS
    )


def filesystem_attachment_total_bytes_limit() -> int:
    """Max summed bytes of filesystem attachments per session.

    Config key ``filesystem_attachment_max_total_bytes``; defaults to
    :data:`omnigent.inner.native_attachments.MAX_SESSION_FILESYSTEM_ATTACHMENT_BYTES`.
    """
    from omnigent.inner.native_attachments import MAX_SESSION_FILESYSTEM_ATTACHMENT_BYTES

    return _config_positive_int(
        "filesystem_attachment_max_total_bytes", MAX_SESSION_FILESYSTEM_ATTACHMENT_BYTES
    )


def filesystem_attachment_denied_extensions() -> frozenset[str]:
    """Extensions a deployment refuses to materialize, beyond the allowlist.

    Config key ``filesystem_attachment_denied_extensions``, a list of
    extensions with or without the leading dot (``[".zip", "docx"]``).
    Lets an operator narrow the built-in allowlist (e.g. deny archives
    while still accepting office documents) without a code change.
    Unparseable entries are skipped rather than failing the upload path.
    """
    raw = load_server_config().get("filesystem_attachment_denied_extensions")
    if raw is None:
        return frozenset()
    if not isinstance(raw, list):
        logger.warning(
            "server config filesystem_attachment_denied_extensions=%r is not a list, ignoring",
            raw,
        )
        return frozenset()
    denied: set[str] = set()
    for entry in raw:
        if not isinstance(entry, str) or not entry.strip():
            logger.warning(
                "server config filesystem_attachment_denied_extensions entry %r is not a "
                "non-empty string, skipping",
                entry,
            )
            continue
        value = entry.strip().lower()
        denied.add(value if value.startswith(".") else f".{value}")
    return frozenset(denied)


def parse_filesystem_attachment_policy(raw: object) -> FilesystemAttachmentPolicy:
    """Build the filesystem attachment policy from a configured value.

    ``None`` keeps the default extensions. A list replaces them, with or
    without leading dots (``[".gz", "har"]``), and ``[]`` delivers nothing as
    a file. ``"*"``, alone or as a list entry, adds the default extensions and
    every other file that can't be inlined. An unusable value keeps the
    defaults, so a typo cannot turn off attachments that worked before.

    :param raw: The configured value, e.g. ``"*"`` or ``[".zip", ".gz"]``.
    :returns: The policy the upload route applies.
    """
    from omnigent.inner.native_attachments import (
        DEFAULT_FILESYSTEM_ATTACHMENT_EXTENSIONS,
        DEFAULT_FILESYSTEM_ATTACHMENT_POLICY,
        FilesystemAttachmentPolicy,
    )

    if raw is None:
        return DEFAULT_FILESYSTEM_ATTACHMENT_POLICY
    entries = [raw] if isinstance(raw, str) else raw
    if not isinstance(entries, list):
        logger.warning(
            "filesystem_attachment_allowed_extensions=%r is not a list, using the defaults",
            raw,
        )
        return DEFAULT_FILESYSTEM_ATTACHMENT_POLICY
    extensions: set[str] = set()
    all_types = False
    for entry in entries:
        if not isinstance(entry, str) or not entry.strip():
            logger.warning(
                "filesystem_attachment_allowed_extensions entry %r is not a "
                "non-empty string, skipping",
                entry,
            )
            continue
        value = entry.strip().lower()
        if value == "*":
            all_types = True
            continue
        extension = value if value.startswith(".") else f".{value}"
        if PurePath(f"file{extension}").suffix != extension:
            # Files match on their last extension only, so ".tar.gz" would match nothing.
            logger.warning(
                "filesystem_attachment_allowed_extensions entry %r is not a single "
                "extension such as '.gz', skipping",
                entry,
            )
            continue
        extensions.add(extension)
    if entries and not extensions and not all_types:
        logger.warning(
            "filesystem_attachment_allowed_extensions=%r has no usable entry, using the defaults",
            raw,
        )
        return DEFAULT_FILESYSTEM_ATTACHMENT_POLICY
    if all_types:
        extensions |= DEFAULT_FILESYSTEM_ATTACHMENT_EXTENSIONS
    return FilesystemAttachmentPolicy(extensions=frozenset(extensions), all_types=all_types)


def filesystem_attachment_policy() -> FilesystemAttachmentPolicy:
    """Which uploads this deployment delivers through native filesystem tools.

    Config key ``filesystem_attachment_allowed_extensions``; see
    :func:`parse_filesystem_attachment_policy` for the accepted values.
    """
    return parse_filesystem_attachment_policy(
        load_server_config().get("filesystem_attachment_allowed_extensions")
    )


def _branding_section(config: Mapping[str, Any]) -> Mapping[str, Any]:
    """Return the ``branding:`` mapping, or ``{}`` when absent/not a map."""
    section = config.get("branding")
    return section if isinstance(section, dict) else {}


def _branding_str(section: Mapping[str, Any], key: str) -> str | None:
    """Return a stripped non-empty branding string for *key*, else None."""
    raw = section.get(key)
    if raw is None:
        return None
    text = str(raw).strip()
    return text or None


def _branding_heading(section: Mapping[str, Any]) -> str | None:
    """Return the heading, preserving an explicit ``""``; None only when unset."""
    if section.get("heading") is None:
        return None
    return str(section["heading"]).strip()


def _branding_powered_by(section: Mapping[str, Any]) -> bool:
    """Whether to show the "Powered by Omnigent" attribution (default True)."""
    value = section.get("powered_by")
    return True if value is None else bool(value)


LOGO_VARIANTS: tuple[str, ...] = ("main", "loading", "favicon")
BRANDING_ASSETS_DIRNAME = "branding-assets"
BRANDING_ASSET_MAX_BYTES = 5 * 1024 * 1024
BRANDING_ASSET_MAX_DIMENSION = 4096
BRANDING_ASSET_MAX_FRAMES = 128
BRANDING_ASSET_MAX_PIXELS = 16 * 1024 * 1024
BRANDING_ASSET_MAX_DECODED_PIXELS = 64 * 1024 * 1024


@dataclass(frozen=True)
class BrandingAsset:
    path: Path
    media_type: str
    content: bytes


@dataclass(frozen=True)
class BrandingSnapshot:
    """Immutable branding metadata and validated assets for one app instance.

    ``server_name`` names this deployment for clients that list several
    servers (the desktop's server list). It is published in the
    ``/.well-known/omnigent.json`` manifest, not in the ``/v1/info``
    branding block, and has no fallback to ``app_name``.
    """

    app_name: str | None
    heading: str | None
    logo_assets: Mapping[str, BrandingAsset]
    powered_by: bool
    server_name: str | None = None

    def config(self) -> dict[str, Any]:
        """Return the public branding block surfaced by ``GET /v1/info``."""
        return {
            "app_name": self.app_name,
            "heading": self.heading,
            "logos": {
                variant: (f"/v1/branding/logo/{variant}" if variant in self.logo_assets else None)
                for variant in LOGO_VARIANTS
            },
            "powered_by": self.powered_by,
        }

    def logo_asset(self, variant: str = "main") -> BrandingAsset | None:
        """Return the already validated asset for *variant*, if configured."""
        return self.logo_assets.get(variant)


_RASTER_FORMATS = {
    ".gif": ("GIF", "image/gif"),
    ".ico": ("ICO", "image/x-icon"),
    ".jpeg": ("JPEG", "image/jpeg"),
    ".jpg": ("JPEG", "image/jpeg"),
    ".png": ("PNG", "image/png"),
    ".webp": ("WEBP", "image/webp"),
}


def _jpeg_ends_at_eof(content: bytes) -> bool:
    if not content.startswith(b"\xff\xd8"):
        return False
    offset = 2
    in_scan = False
    while offset < len(content):
        if in_scan:
            marker_start = content.find(b"\xff", offset)
            if marker_start < 0 or marker_start + 1 >= len(content):
                return False
            offset = marker_start + 1
            while offset < len(content) and content[offset] == 0xFF:
                offset += 1
            if offset >= len(content):
                return False
            marker = content[offset]
            offset += 1
            if marker == 0x00 or 0xD0 <= marker <= 0xD7:
                continue
            in_scan = False
        else:
            if content[offset] != 0xFF:
                return False
            while offset < len(content) and content[offset] == 0xFF:
                offset += 1
            if offset >= len(content):
                return False
            marker = content[offset]
            offset += 1

        if marker == 0xD9:
            return offset == len(content)
        if marker in {0x00, 0x01, 0xD8} or 0xD0 <= marker <= 0xD7:
            return False
        if offset + 2 > len(content):
            return False
        segment_length = int.from_bytes(content[offset : offset + 2], "big")
        if segment_length < 2 or offset + segment_length > len(content):
            return False
        offset += segment_length
        in_scan = marker == 0xDA
    return False


def _gif_ends_at_eof(content: bytes) -> bool:
    if len(content) < 13 or content[:6] not in {b"GIF87a", b"GIF89a"}:
        return False
    offset = 13
    packed = content[10]
    if packed & 0x80:
        offset += 3 * (1 << ((packed & 0x07) + 1))

    def skip_sub_blocks(start: int) -> int | None:
        while start < len(content):
            block_size = content[start]
            start += 1
            if block_size == 0:
                return start
            start += block_size
            if start > len(content):
                return None
        return None

    while offset < len(content):
        block_type = content[offset]
        offset += 1
        if block_type == 0x3B:
            return offset == len(content)
        if block_type == 0x21:
            if offset >= len(content):
                return False
            next_offset = skip_sub_blocks(offset + 1)
        elif block_type == 0x2C:
            if offset + 9 > len(content):
                return False
            descriptor_packed = content[offset + 8]
            offset += 9
            if descriptor_packed & 0x80:
                offset += 3 * (1 << ((descriptor_packed & 0x07) + 1))
            if offset >= len(content):
                return False
            next_offset = skip_sub_blocks(offset + 1)
        else:
            return False
        if next_offset is None:
            return False
        offset = next_offset
    return False


def _container_ends_at_eof(image_format: str, content: bytes) -> bool:
    """Reject bytes a decoder would silently ignore after the image container."""
    if image_format == "PNG":
        offset = 8
        while offset + 12 <= len(content):
            length = int.from_bytes(content[offset : offset + 4], "big")
            chunk_type = content[offset + 4 : offset + 8]
            chunk_end = offset + 12 + length
            if chunk_end > len(content):
                return False
            if chunk_type == b"IEND":
                return length == 0 and chunk_end == len(content)
            offset = chunk_end
        return False
    if image_format == "JPEG":
        return _jpeg_ends_at_eof(content)
    if image_format == "GIF":
        return _gif_ends_at_eof(content)
    if image_format == "WEBP":
        return (
            len(content) >= 12
            and content[:4] == b"RIFF"
            and content[8:12] == b"WEBP"
            and int.from_bytes(content[4:8], "little") + 8 == len(content)
        )
    return False


def _valid_frame_shape(width: int, height: int) -> bool:
    return (
        0 < width <= BRANDING_ASSET_MAX_DIMENSION
        and 0 < height <= BRANDING_ASSET_MAX_DIMENSION
        and width * height <= BRANDING_ASSET_MAX_PIXELS
    )


@dataclass(frozen=True)
class _IcoEntry:
    width: int
    height: int
    payload_start: int
    payload_end: int


def _valid_ico(content: bytes) -> bool:
    from PIL import Image

    if len(content) < 6 or content[:4] != b"\x00\x00\x01\x00":
        return False
    image_count = int.from_bytes(content[4:6], "little")
    directory_end = 6 + image_count * 16
    if image_count <= 0 or image_count > BRANDING_ASSET_MAX_FRAMES or directory_end > len(content):
        return False

    entries: list[_IcoEntry] = []
    for index in range(image_count):
        entry = 6 + index * 16
        width = content[entry] or 256
        height = content[entry + 1] or 256
        color_count = content[entry + 2]
        reserved = content[entry + 3]
        planes = int.from_bytes(content[entry + 4 : entry + 6], "little")
        bit_count = int.from_bytes(content[entry + 6 : entry + 8], "little")
        payload_size = int.from_bytes(content[entry + 8 : entry + 12], "little")
        payload_start = int.from_bytes(content[entry + 12 : entry + 16], "little")
        payload_end = payload_start + payload_size
        if (
            color_count != 0
            or reserved != 0
            or planes not in {0, 1}
            or bit_count not in {0, 32}
            or not _valid_frame_shape(width, height)
            or payload_size <= 0
            or payload_start < directory_end
            or payload_end > len(content)
        ):
            return False
        entries.append(_IcoEntry(width, height, payload_start, payload_end))

    cursor = directory_end
    for entry in sorted(entries, key=lambda item: item.payload_start):
        if entry.payload_start != cursor:
            return False
        cursor = entry.payload_end
    if cursor != len(content):
        return False

    decoded_pixels = 0
    for entry in entries:
        payload = content[entry.payload_start : entry.payload_end]
        if not payload.startswith(b"\x89PNG\r\n\x1a\n") or not _container_ends_at_eof(
            "PNG", payload
        ):
            return False
        with Image.open(BytesIO(payload)) as image:
            if (
                image.format != "PNG"
                or image.size != (entry.width, entry.height)
                or int(getattr(image, "n_frames", 1)) != 1
            ):
                return False
            image.verify()
        with Image.open(BytesIO(payload)) as image:
            image.load()
        decoded_pixels += entry.width * entry.height
        if decoded_pixels > BRANDING_ASSET_MAX_DECODED_PIXELS:
            return False
    return True


def _raster_media_type(path: Path, content: bytes) -> str | None:
    from PIL import Image, ImageSequence, UnidentifiedImageError

    expected = _RASTER_FORMATS.get(path.suffix.lower())
    if expected is None:
        return None
    expected_format, media_type = expected
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            if expected_format == "ICO":
                return media_type if _valid_ico(content) else None
            with Image.open(BytesIO(content)) as image:
                if image.format != expected_format or not _valid_frame_shape(*image.size):
                    return None
                frame_count = int(getattr(image, "n_frames", 1))
                if (
                    frame_count <= 0
                    or frame_count > BRANDING_ASSET_MAX_FRAMES
                    or image.width * image.height * frame_count > BRANDING_ASSET_MAX_DECODED_PIXELS
                ):
                    return None
                image.verify()
            with Image.open(BytesIO(content)) as image:
                decoded_pixels = 0
                for decoded_frames, frame in enumerate(ImageSequence.Iterator(image), start=1):
                    if not _valid_frame_shape(*frame.size):
                        return None
                    decoded_pixels += frame.width * frame.height
                    if (
                        decoded_frames > BRANDING_ASSET_MAX_FRAMES
                        or decoded_pixels > BRANDING_ASSET_MAX_DECODED_PIXELS
                    ):
                        return None
                    frame.load()
    except (
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
        OSError,
        SyntaxError,
        UnidentifiedImageError,
        ValueError,
    ):
        return None
    return media_type if _container_ends_at_eof(expected_format, content) else None


def _validated_image(path: Path) -> BrandingAsset | None:
    try:
        size = path.stat().st_size
        if size <= 0 or size > BRANDING_ASSET_MAX_BYTES:
            return None
        content = path.read_bytes()
    except OSError:
        return None
    if len(content) != size:
        return None
    media_type = _raster_media_type(path, content)
    if media_type is None:
        return None
    return BrandingAsset(path=path, media_type=media_type, content=content)


def _branding_assets_dir() -> Path:
    """Return the dedicated branding-assets directory for the resolved config."""
    config_path = resolve_config_path()
    config_dir = config_path.parent if config_path is not None else resolve_data_dir()
    return config_dir / BRANDING_ASSETS_DIRNAME


def _resolve_branding_asset(
    name: str,
    *,
    assets_dir: Path,
    validated_assets: dict[Path, BrandingAsset | None],
) -> BrandingAsset | None:
    """Resolve a validated image below the dedicated branding-assets directory."""
    relative = Path(name)
    if relative.is_absolute() or ".." in relative.parts:
        logger.warning("branding.logo %r escapes %s — ignoring", name, assets_dir)
        return None
    if assets_dir.is_symlink():
        logger.warning("branding assets directory %s is a symlink — ignoring", assets_dir)
        return None
    try:
        assets_root = assets_dir.resolve(strict=True)
        path = assets_root.joinpath(relative)
        for parent in (path, *path.parents):
            if parent == assets_root.parent:
                break
            if parent.is_symlink():
                logger.warning("branding.logo %r traverses a symlink — ignoring", name)
                return None
        resolved = path.resolve(strict=True)
        resolved.relative_to(assets_root)
    except (FileNotFoundError, OSError, ValueError):
        logger.warning(
            "branding.logo %r is outside or missing from %s — ignoring", name, assets_dir
        )
        return None
    if not resolved.is_file():
        return None
    if resolved in validated_assets:
        return validated_assets[resolved]
    asset = validated_assets[resolved] = _validated_image(resolved)
    if asset is None:
        logger.warning("branding.logo %r is not a supported image — ignoring", name)
        return None
    return asset


def _branding_logo_names(section: Mapping[str, Any]) -> dict[str, str]:
    """Map logo variant to filename from ``branding.logo`` (a bare string sets ``main``)."""
    raw = section.get("logo")
    if isinstance(raw, str):
        name = raw.strip()
        return {"main": name} if name else {}
    if isinstance(raw, dict):
        names: dict[str, str] = {}
        for variant in LOGO_VARIANTS:
            value = raw.get(variant)
            if isinstance(value, str) and value.strip():
                names[variant] = value.strip()
        return names
    return {}


def load_branding_snapshot(config: Mapping[str, Any] | None = None) -> BrandingSnapshot:
    """Load and validate branding once for a single application instance."""
    loaded_config = load_server_config() if config is None else config
    section = _branding_section(loaded_config)
    assets_dir = _branding_assets_dir()
    validated_assets: dict[Path, BrandingAsset | None] = {}
    logo_assets: dict[str, BrandingAsset] = {}
    for variant, name in _branding_logo_names(section).items():
        asset = _resolve_branding_asset(
            name,
            assets_dir=assets_dir,
            validated_assets=validated_assets,
        )
        if asset is not None:
            logo_assets[variant] = asset
    return BrandingSnapshot(
        app_name=_branding_str(section, "app_name"),
        heading=_branding_heading(section),
        logo_assets=MappingProxyType(logo_assets),
        powered_by=_branding_powered_by(section),
        server_name=_branding_str(section, "server_name"),
    )


def branding_logo_asset(variant: str = "main") -> BrandingAsset | None:
    """Resolve the configured, validated image asset for *variant*."""
    return load_branding_snapshot().logo_asset(variant)


def branding_config() -> dict[str, Any]:
    """Branding block surfaced by ``GET /v1/info`` for the web UI."""
    return load_branding_snapshot().config()


def read_only_code_hosts(config: Mapping[str, Any]) -> tuple[str, ...]:
    """Host patterns whose pull requests this server serves read-only.

    :param config: Loaded server config with the optional ``read_only_code_hosts`` key, a
        list of host names where ``*`` matches any run of characters, such as
        ``["*.code.example.com"]``. Their pull requests can be read, but they offer no write
        capabilities and the server refuses their writes. A URL or a path isn't a host name
        and is ignored.
    """
    from omnigent.server.read_only_code_hosts import is_host_pattern, parse_patterns

    raw = config.get("read_only_code_hosts")
    if "read_only_code_hosts" in config and not isinstance(raw, list):
        logger.warning("server config read_only_code_hosts=%r is not a list, ignoring", raw)
        return ()
    for entry in raw or ():
        if not is_host_pattern(entry):
            logger.warning(
                "server config read_only_code_hosts entry %r is not a host name, such as "
                "code.example.com, ignoring",
                entry,
            )
    return parse_patterns(raw)
