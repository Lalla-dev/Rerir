"""
Shared prompt builder for Rerir's Capture Engine.

This module is the SINGLE SOURCE OF TRUTH for prompt construction.
Both production (capture.py) and evaluation (run_ai_evals.py) MUST use this module.

If you change how prompts are built, change it HERE and it applies everywhere.
"""
import json
import os
from datetime import datetime
from typing import List, Dict, Any, Optional


DEFAULT_PRODUCTION_PROMPT_VERSION = "v1"
SUPPORTED_PROMPT_VERSIONS = ["v1", "v2", "v3", "v3.1", "v3.2"]


def get_configured_prompt_version(enforce_production: bool = False) -> str:
    """
    Return the active prompt version configured for production.
    Defaults to 'v1' (DEFAULT_PRODUCTION_PROMPT_VERSION) unless overridden
    via RERIR_CAPTURE_PROMPT_VERSION environment variable.
    
    If running in Private Alpha or production mode (RERIR_ENV='private_alpha' or 'production',
    or enforce_production=True), RERIR_CAPTURE_PROMPT_VERSION must be explicitly configured
    (expected 'v3.2'); silent fallback to legacy v1 is rejected.
    """
    version = os.getenv("RERIR_CAPTURE_PROMPT_VERSION")
    if version:
        return version

    env = os.getenv("RERIR_ENV", "").lower()
    if enforce_production or env in ("production", "private_alpha", "alpha"):
        raise RuntimeError(
            "RERIR_CAPTURE_PROMPT_VERSION must be explicitly configured (expected 'v3.2'). "
            "Silent fallback to legacy prompt versions is prohibited in Private Alpha / production."
        )
    return DEFAULT_PRODUCTION_PROMPT_VERSION


def load_prompt_template(version: Optional[str] = None) -> dict:
    """
    Load a versioned prompt template from the prompts directory.
    If version is not specified (None), loads the active production prompt version.
    """
    if version is None:
        version = get_configured_prompt_version()
    prompt_dir = os.path.join(os.path.dirname(__file__), "prompts")
    prompt_path = os.path.join(prompt_dir, f"capture_{version}.json")
    if not os.path.exists(prompt_path):
        raise FileNotFoundError(f"Prompt template file not found: {prompt_path}")
    with open(prompt_path, "r", encoding="utf-8") as f:
        return json.load(f)


def build_extraction_prompt(
    input_type: str,
    source: str,
    content: str,
    existing_contacts: List[Dict[str, Any]],
    hint_contact: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
    template: Optional[dict] = None,
    template_version: Optional[str] = None,
) -> str:
    """
    Build the full extraction prompt string from input fields and a prompt template.
    
    This is the canonical prompt builder. Both production and evaluation use this
    function to guarantee identical prompt construction.
    
    Args:
        input_type: The type of input (e.g., "email", "typed_note").
        source: The source of the input (e.g., "gmail", "webapp").
        content: The raw text content to extract from.
        existing_contacts: List of contact dicts with at minimum 'id', 'canonical_name', 'company_id'.
        hint_contact: Optional pre-resolved contact name hint.
        metadata: Optional additional metadata dict.
        template: Pre-loaded prompt template dict. If None, loads from template_version (or configured production default).
        template_version: Version string to load template (e.g., "v1", "v2"). If None, uses configured production default. Ignored if template is provided.
    
    Returns:
        The fully formatted prompt string ready for the LLM.
    """
    if template is None:
        template = load_prompt_template(template_version)

    # Normalize contact serialization — always use same format
    contacts_str = json.dumps([
        {
            "id": c.get("id", ""),
            "name": c.get("canonical_name", c.get("name", "")),
            "company": c.get("company_id", c.get("company", ""))
        }
        for c in existing_contacts
    ])

    instructions = template["instructions"]
    return instructions.format(
        input_type=input_type,
        source=source,
        content=content,
        metadata=json.dumps(metadata or {}, indent=2),
        contacts_str=contacts_str,
        hint_contact=hint_contact or "None",
        today_date=datetime.now().strftime("%Y-%m-%d"),
        today_day=datetime.now().strftime("%A"),
    )


def get_schema(template: Optional[dict] = None, template_version: Optional[str] = None) -> dict:
    """Return the JSON schema from a prompt template."""
    if template is None:
        template = load_prompt_template(template_version)
    return template["schema"]
