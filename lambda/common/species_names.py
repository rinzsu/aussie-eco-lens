"""
Canonical species tags from AussieEcoLense/labels.txt (common names).

ML outputs scientific class names (Genus_species); Firestore stores labels.txt
common names. Homo_sapiens / human are excluded.
"""

from __future__ import annotations

# Scientific class name -> common name (last column of labels.txt)
SCIENTIFIC_TO_COMMON: dict[str, str] = {
    'Alectura_lathami': 'australian brushturkey',
    'Antechinus_agilis': 'agile antechinus',
    'Bos_taurus': 'cattle',
    'Burhinus_grallarius': 'bush thick-knee',
    'Canis_familiaris': 'dingo',
    'Canis_dingo': 'dingo',
    'Chalcophaps_longirostris': 'pacific emerald dove',
    'Colluricincla_harmonica': 'grey shrikethrush',
    'Corcorax_melanorhamphos': 'white-winged chough',
    'Dacelo_novaeguineae': 'laughing kookaburra',
    'Dama_dama': 'fallow deer',
    'Eopsaltria_australis': 'eastern yellow robin',
    'Felis_catus': 'domestic cat',
    'Geopelia_humeralis': 'bar-shouldered dove',
    'Gymnorhina_tibicen': 'australian magpie',
    'Isoodon_macrourus': 'northern brown bandicoot',
    'Lepus_europaeus': 'european hare',
    'Macropus_giganteus': 'eastern gray kangaroo',
    'Menura_novaehollandiae': 'superb lyrebird',
    'Mus_musculus': 'house mouse',
    'Oryctolagus_cuniculus': 'european rabbit',
    'Perameles_nasuta': 'long-nosed bandicoot',
    'Pitta_versicolor': 'noisy pitta',
    'Rattus': 'rattus',
    'Rattus_fuscipes': 'australian bush rat',
    'Rattus_rattus': 'black rat',
    'Strepera_graculina': 'pied currawong',
    'Sus_scrofa': 'wild boar',
    'Tachyglossus_aculeatus': 'australian echidna',
    'Thylogale_stigmatica': 'red-legged pademelon',
    'Trichosurus_caninus': 'short-eared possum',
    'Trichosurus_cunninghami': 'mountain brushtail opossum',
    'Trichosurus_vulpecula': 'common brushtail',
    'Varanus_varius': 'lace monitor',
    'Vombatus_ursinus': 'common wombat',
    'Vulpes_vulpes': 'red fox',
    'Wallabia_bicolor': 'swamp wallaby',
    'Capra_hircus': 'domestic goat',
    'Casuarius_casuarius': 'southern cassowary',
    'Heteromyias_cinereifrons': 'grey-headed robin',
    'Hypsiprymnodon_moschatus': 'musky rat kangaroo',
    'Megapodius_reinwardt': 'orange-footed scrubfowl',
    'Notamacropus_rufogriseus': 'red-necked wallaby',
    'Orthonyx_spaldingii': 'northern chowchilla',
    'Uromys_caudimaculatus': 'giant white-tailed rat',
}

EXCLUDED_SCIENTIFIC = frozenset({'Homo_sapiens'})
EXCLUDED_COMMON = frozenset({'human'})

CANONICAL_COMMON_NAMES = frozenset(SCIENTIFIC_TO_COMMON.values())

# Optional short names for search/subscribe (canonical storage unchanged).
SHORT_ALIASES: dict[str, str] = {
    'cat': 'domestic cat',
    'magpie': 'australian magpie',
    'wombat': 'common wombat',
    'kangaroo': 'eastern gray kangaroo',
    'dingo': 'dingo',
    'fox': 'red fox',
    'echidna': 'australian echidna',
    'boar': 'wild boar',
    'rat': 'black rat',
}


def _norm_key(name: str) -> str:
    return name.strip().lower().replace('_', ' ')


def _build_alias_index() -> dict[str, str]:
    aliases: dict[str, str] = {}
    for scientific, common in SCIENTIFIC_TO_COMMON.items():
        aliases[_norm_key(scientific)] = common
        aliases[_norm_key(common)] = common
    for short, common in SHORT_ALIASES.items():
        aliases[_norm_key(short)] = common
    for excluded in EXCLUDED_SCIENTIFIC | EXCLUDED_COMMON:
        aliases[_norm_key(excluded)] = ''
    return aliases


ALIAS_TO_CANONICAL = _build_alias_index()


def scientific_to_common(scientific: str) -> str | None:
    """Map ML class name to labels.txt common name. None if excluded or unknown."""
    key = (scientific or '').strip()
    if not key or key in EXCLUDED_SCIENTIFIC:
        return None
    common = SCIENTIFIC_TO_COMMON.get(key)
    if common and common.lower() not in EXCLUDED_COMMON:
        return common
    return None


def resolve_tag(name: str) -> str | None:
    """Resolve user or stored tag input to canonical common name."""
    raw = (name or '').strip()
    if not raw:
        return None
    norm = _norm_key(raw)
    if norm in EXCLUDED_COMMON or norm == 'homo sapiens':
        return None
    if norm in ALIAS_TO_CANONICAL:
        resolved = ALIAS_TO_CANONICAL[norm]
        return resolved or None
    for common in CANONICAL_COMMON_NAMES:
        if common.lower() == norm:
            return common
    return raw


def normalize_ml_tags(raw: dict) -> dict[str, int]:
    """Convert ecolens-ml scientific tags to canonical common names (merge counts)."""
    out: dict[str, int] = {}
    for key, value in (raw or {}).items():
        count = int(value)
        if count < 1:
            continue
        common = scientific_to_common(str(key))
        if not common:
            continue
        out[common] = out.get(common, 0) + count
    return out


def normalize_query_tags(tag_counts: dict) -> dict[str, int]:
    """Normalize search/bulk tag keys to canonical common names."""
    out: dict[str, int] = {}
    for key, value in (tag_counts or {}).items():
        count = max(1, int(value))
        canonical = resolve_tag(str(key))
        if not canonical:
            continue
        out[canonical] = max(out.get(canonical, 0), count)
    return out


def normalize_tag_list(tags: list) -> list[str]:
    """Normalize a list of tag strings (bulk-tags, notify subscribe)."""
    out: list[str] = []
    seen: set[str] = set()
    for tag in tags or []:
        canonical = resolve_tag(str(tag))
        if canonical and canonical not in seen:
            seen.add(canonical)
            out.append(canonical)
    return out


def tag_count(doc_tags: dict, canonical: str) -> int:
    """Count for a canonical tag, matching legacy scientific keys in Firestore."""
    total = 0
    target = resolve_tag(canonical) or canonical
    for key, value in (doc_tags or {}).items():
        resolved = resolve_tag(str(key))
        if resolved == target or str(key) == target:
            total += int(value)
    return total


def matches_tag_query(doc_tags: dict, required: dict) -> bool:
    """AND: each required canonical tag must meet minimum count."""
    if not required:
        return False
    for species, min_count in required.items():
        if tag_count(doc_tags, species) < int(min_count):
            return False
    return True
