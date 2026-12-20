from __future__ import annotations

import re
from datetime import date
from typing import Any, Literal
from uuid import uuid4

from pydantic import BaseModel, Field, field_validator, model_validator


HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
BUILTIN_KEY_NAMES = {
    "power",
    "p",
    "voltage",
    "v",
    "temperature",
    "t",
    "scenario",
    "pvt",
    "date",
    "comment",
    "domain",
}


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid4().hex[:12]}"


def normalize_color(value: str, fallback: str = "#4f7cff") -> str:
    candidate = str(value or "").strip()
    return candidate.upper() if HEX_COLOR.fullmatch(candidate) else fallback


class PowerDomain(BaseModel):
    id: str = Field(default_factory=lambda: new_id("dom"))
    name: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=500)
    voltage: float = Field(default=0.0, ge=0, le=1000)

    @field_validator("name", "description", mode="before")
    @classmethod
    def clean_text(cls, value: Any) -> str:
        return str(value or "").strip()


class PowerCondition(BaseModel):
    id: str = Field(default_factory=lambda: new_id("cond"))
    domainId: str
    scenario: str = Field(default="TYPICAL", max_length=80)
    pvt: str = Field(default="", max_length=160)
    voltage: float = Field(default=0.0, ge=0, le=1000)
    temperature: float = Field(default=25.0, ge=-273.15, le=1000)
    current: float = Field(default=0.0, ge=0, le=1e12)
    power: float = Field(default=0.0, ge=0, le=1e12)
    basis: Literal["current", "power"] = "current"
    date: str = Field(default_factory=lambda: date.today().isoformat(), max_length=40)
    comment: str = Field(default="", max_length=2000)
    custom: dict[str, str] = Field(default_factory=dict)

    @field_validator("scenario", "pvt", "date", "comment", mode="before")
    @classmethod
    def clean_text(cls, value: Any) -> str:
        return str(value or "").strip()

    @field_validator("custom", mode="before")
    @classmethod
    def clean_custom(cls, value: Any) -> dict[str, str]:
        if not isinstance(value, dict):
            return {}
        cleaned: dict[str, str] = {}
        for raw_key, raw_value in value.items():
            key = str(raw_key or "").strip()
            if not key:
                continue
            cleaned[key[:80]] = str(raw_value if raw_value is not None else "")[:2000]
        return cleaned

    @model_validator(mode="after")
    def derive_missing_value(self) -> "PowerCondition":
        # W = V * A, therefore mW = V * mA. Keep the edited side authoritative.
        if self.voltage > 0:
            if self.basis == "current":
                self.power = round(self.voltage * self.current, 6)
            else:
                self.current = round(self.power / self.voltage, 6)
        return self


class CompositeChild(BaseModel):
    id: str = Field(default_factory=lambda: new_id("ci"))
    name: str = Field(default="U000", max_length=120)
    moduleId: str = Field(default="", max_length=120)
    x: float = Field(default=0.0, ge=-1e9, le=1e9)
    y: float = Field(default=0.0, ge=-1e9, le=1e9)
    width: float = Field(default=1.0, gt=0, le=1e9)
    height: float = Field(default=1.0, gt=0, le=1e9)
    color: str = "#4f7cff"
    rotation: int = 0
    mirrorX: bool = False
    mirrorY: bool = False
    scenario: str = Field(default="", max_length=80)
    module: dict[str, Any] | None = None

    @field_validator("name", "moduleId", "scenario", mode="before")
    @classmethod
    def clean_text(cls, value: Any) -> str:
        return str(value or "").strip()

    @field_validator("rotation", mode="before")
    @classmethod
    def clean_rotation(cls, value: Any) -> int:
        try:
            rotation = int(value)
        except (TypeError, ValueError) as exc:
            raise ValueError("rotation must be one of 0, 90, 180, 270") from exc
        if rotation not in (0, 90, 180, 270):
            raise ValueError("rotation must be one of 0, 90, 180, 270")
        return rotation

    @field_validator("color", mode="before")
    @classmethod
    def clean_color(cls, value: Any) -> str:
        return normalize_color(str(value or ""))


class Composition(BaseModel):
    sourceChipName: str = Field(default="", max_length=160)
    instances: list[CompositeChild] = Field(default_factory=list, max_length=2000)


class ModuleContent(BaseModel):
    name: str = Field(default="Untitled module", min_length=1, max_length=160)
    description: str = Field(default="", max_length=4000)
    kind: Literal["leaf", "composite"] = "leaf"
    width: float = Field(default=1000.0, gt=0, le=1e9)
    height: float = Field(default=1000.0, gt=0, le=1e9)
    color: str = "#4f7cff"
    domains: list[PowerDomain] = Field(default_factory=list, max_length=200)
    conditions: list[PowerCondition] = Field(default_factory=list, max_length=5000)
    composition: Composition | None = None

    @field_validator("name", "description", mode="before")
    @classmethod
    def clean_text(cls, value: Any) -> str:
        return str(value or "").strip()

    @field_validator("color", mode="before")
    @classmethod
    def clean_color(cls, value: Any) -> str:
        return normalize_color(str(value or ""))

    @model_validator(mode="after")
    def validate_module(self) -> "ModuleContent":
        domain_ids = {domain.id for domain in self.domains}
        if len(domain_ids) != len(self.domains):
            raise ValueError("Power domain ids must be unique")
        names = [domain.name.casefold() for domain in self.domains]
        if len(set(names)) != len(names):
            raise ValueError("Power domain names must be unique")
        domains_by_id = {domain.id: domain for domain in self.domains}
        for domain in self.domains:
            if domain.voltage <= 0:
                legacy_voltage = next(
                    (
                        condition.voltage
                        for condition in self.conditions
                        if condition.domainId == domain.id and condition.voltage > 0
                    ),
                    0.0,
                )
                domain.voltage = legacy_voltage or 0.8
        for condition in self.conditions:
            if condition.domainId not in domain_ids:
                raise ValueError("Every power condition must reference an existing power domain")
            domain = domains_by_id[condition.domainId]
            condition.voltage = domain.voltage
            if condition.basis == "power":
                condition.current = round(condition.power / domain.voltage, 6)
            else:
                condition.power = round(domain.voltage * condition.current, 6)
        if self.kind == "composite" and self.composition is None:
            self.composition = Composition()
        return self


class ChipInstance(BaseModel):
    id: str = Field(default_factory=lambda: new_id("inst"))
    name: str = Field(default="U000", max_length=120)
    moduleId: str = Field(default="", max_length=120)
    x: float = Field(default=0.0, ge=-1e9, le=1e9)
    y: float = Field(default=0.0, ge=-1e9, le=1e9)
    width: float = Field(default=1.0, gt=0, le=1e9)
    height: float = Field(default=1.0, gt=0, le=1e9)
    color: str = "#4f7cff"
    rotation: int = 0
    mirrorX: bool = False
    mirrorY: bool = False
    scenario: str = Field(default="", max_length=80)
    module: dict[str, Any] | None = None

    @field_validator("name", "moduleId", "scenario", mode="before")
    @classmethod
    def clean_text(cls, value: Any) -> str:
        return str(value or "").strip()

    @field_validator("rotation", mode="before")
    @classmethod
    def clean_rotation(cls, value: Any) -> int:
        try:
            rotation = int(value)
        except (TypeError, ValueError) as exc:
            raise ValueError("rotation must be one of 0, 90, 180, 270") from exc
        if rotation not in (0, 90, 180, 270):
            raise ValueError("rotation must be one of 0, 90, 180, 270")
        return rotation

    @field_validator("color", mode="before")
    @classmethod
    def clean_color(cls, value: Any) -> str:
        return normalize_color(str(value or ""))


class ChipScenarioProfile(BaseModel):
    id: str = Field(default_factory=lambda: new_id("scn"), max_length=120)
    name: str = Field(default="未命名方案", max_length=120)
    description: str = Field(default="", max_length=500)
    assignments: dict[str, str] = Field(default_factory=dict)
    createdAt: str = Field(default="", max_length=40)
    updatedAt: str = Field(default="", max_length=40)

    @field_validator("id", mode="before")
    @classmethod
    def clean_id(cls, value: Any) -> str:
        return str(value or "").strip() or new_id("scn")

    @field_validator("name", mode="before")
    @classmethod
    def clean_name(cls, value: Any) -> str:
        return str(value or "").strip() or "未命名方案"

    @field_validator("description", "createdAt", "updatedAt", mode="before")
    @classmethod
    def clean_text(cls, value: Any) -> str:
        return str(value or "").strip()

    @field_validator("assignments", mode="before")
    @classmethod
    def clean_assignments(cls, value: Any) -> dict[str, str]:
        if not isinstance(value, dict):
            return {}
        cleaned: dict[str, str] = {}
        for raw_id, raw_scenario in value.items():
            instance_id = str(raw_id or "").strip()
            scenario = str(raw_scenario or "").strip()
            if instance_id and scenario:
                cleaned[instance_id] = scenario[:80]
        return cleaned


class ChipContent(BaseModel):
    name: str = Field(default="Untitled chip", min_length=1, max_length=160)
    description: str = Field(default="", max_length=4000)
    width: float = Field(default=10000.0, gt=0, le=1e9)
    height: float = Field(default=8000.0, gt=0, le=1e9)
    grid: float = Field(default=100.0, gt=0, le=1e8)
    backgroundColor: str = "#f8fafc"
    instances: list[ChipInstance] = Field(default_factory=list, max_length=5000)
    scenarioProfiles: list[ChipScenarioProfile] = Field(default_factory=list, max_length=200)
    activeScenarioProfileId: str = Field(default="", max_length=120)

    @field_validator("name", "description", "activeScenarioProfileId", mode="before")
    @classmethod
    def clean_text(cls, value: Any) -> str:
        return str(value or "").strip()

    @field_validator("backgroundColor", mode="before")
    @classmethod
    def clean_color(cls, value: Any) -> str:
        return normalize_color(str(value or ""), "#F8FAFC")


class ProjectContent(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=4000)

    @field_validator("name", "description", mode="before")
    @classmethod
    def clean_text(cls, value: Any) -> str:
        return str(value or "").strip()


class ProjectCopyRequest(BaseModel):
    name: str = Field(default="", max_length=160)
    description: str = Field(default="", max_length=4000)

    @field_validator("name", "description", mode="before")
    @classmethod
    def clean_text(cls, value: Any) -> str:
        return str(value or "").strip()


class PropertyKeyContent(BaseModel):
    key: str = Field(min_length=1, max_length=80)
    label: str = Field(default="", max_length=120)
    type: Literal["text", "number", "date"] = "text"
    description: str = Field(default="", max_length=500)
    sortOrder: int = Field(default=0, ge=-100000, le=100000)

    @field_validator("key", "label", "description", mode="before")
    @classmethod
    def clean_text(cls, value: Any) -> str:
        return str(value or "").strip()

    @field_validator("key")
    @classmethod
    def validate_key(cls, value: str) -> str:
        if value.casefold() in BUILTIN_KEY_NAMES:
            raise ValueError("This name is reserved by a built-in field")
        if not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_. -]{0,79}", value):
            raise ValueError("Key must start with a letter or underscore and contain only letters, digits, _, ., space or -")
        return value

    @model_validator(mode="after")
    def fill_label(self) -> "PropertyKeyContent":
        if not self.label:
            self.label = self.key
        return self


ConfigKind = Literal["domain", "pvt", "scenario"]


class ConfigOptionContent(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)
    voltage: float = Field(default=0.0, ge=0, le=1000)
    sortOrder: int = Field(default=0, ge=-100000, le=100000)

    @field_validator("name", "description", mode="before")
    @classmethod
    def clean_text(cls, value: Any) -> str:
        return str(value or "").strip()

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        if not value:
            raise ValueError("Name cannot be empty")
        return value


class ShareRequest(BaseModel):
    shared: bool = True


class ModuleImportRequest(BaseModel):
    modules: list[dict[str, Any]] = Field(default_factory=list, max_length=500)


class ChipImportRequest(BaseModel):
    chips: list[dict[str, Any]] = Field(default_factory=list, max_length=200)
    modules: list[dict[str, Any]] = Field(default_factory=list, max_length=2000)


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=256)


class ChangePasswordRequest(BaseModel):
    currentPassword: str = Field(min_length=1, max_length=256)
    newPassword: str = Field(min_length=6, max_length=256)


class CreateAccountRequest(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    role: Literal["admin", "user"] = "user"


class AuthUser(BaseModel):
    id: str = ""
    username: str
    role: Literal["admin", "user"] = "user"
    mustChangePassword: bool = False
    createdAt: str = ""
    displayName: str = ""
    authMode: Literal["local", "proxy", "fp3d"] = "local"


class AuthStatus(BaseModel):
    authenticated: bool
    user: AuthUser | None = None
    authMode: Literal["local", "proxy", "fp3d"] = "local"
    loginUrl: str = ""


class AccountList(BaseModel):
    users: list[AuthUser] = Field(default_factory=list)


class AccountSecret(BaseModel):
    username: str
    defaultPassword: str


class PowerReportColumn(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    numeric: bool = False
    format: str | None = Field(default=None, max_length=32)


class PowerReportRequest(BaseModel):
    title: str = Field(default="FP POWER 2D Power Report", max_length=160)
    chipName: str = Field(default="", max_length=160)
    filters: list[str] = Field(default_factory=list, max_length=32)
    columns: list[PowerReportColumn] = Field(min_length=1, max_length=80)
    rows: list[list[Any]] = Field(default_factory=list, max_length=20000)
    totals: list[Any] | None = None
    filename: str = Field(default="power-report.xlsx", max_length=160)


class PowerMapInstance(BaseModel):
    name: str = Field(default="", max_length=160)
    moduleName: str = Field(default="", max_length=160)
    kind: Literal["leaf", "composite"] = "leaf"
    x: float = Field(default=0.0, ge=-1e9, le=1e9)
    y: float = Field(default=0.0, ge=-1e9, le=1e9)
    width: float = Field(default=1.0, gt=0, le=1e9)
    height: float = Field(default=1.0, gt=0, le=1e9)
    power: float = Field(default=0.0, ge=0, le=1e12)
    density: float = Field(default=0.0, ge=0, le=1e12)
    color: str = Field(default="#4F7CFF", max_length=32)
    domains: str = Field(default="", max_length=500)
    dates: str = Field(default="", max_length=200)


class PowerMapRequest(BaseModel):
    chipName: str = Field(default="", max_length=160)
    chipWidth: float = Field(default=1.0, gt=0, le=1e9)
    chipHeight: float = Field(default=1.0, gt=0, le=1e9)
    filters: list[str] = Field(default_factory=list, max_length=16)
    metric: Literal["peak", "density"] = "density"
    gridCols: int = Field(default=100, ge=10, le=400)
    gridRows: int = Field(default=100, ge=10, le=400)
    instances: list[PowerMapInstance] = Field(default_factory=list, max_length=6000)
    filename: str = Field(default="power-map.xlsx", max_length=160)
