from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from .colors import normalize_color as normalize_color_value
from .config import PROJECT_ID, SCENE_ID


class ProjectMeta(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = PROJECT_ID
    name: str = Field(default="未命名结构研究", min_length=1, max_length=120)
    updatedAt: str | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("项目名称不能为空")
        return value


class ProjectNameRequest(BaseModel):
    name: str = Field(default="未命名结构研究", min_length=1, max_length=120)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("项目名称不能为空")
        return value


class ProjectSummary(ProjectMeta):
    baseCount: int = 0
    compositeCount: int = 0
    stackCount: int = 0


class ProjectList(BaseModel):
    activeProjectId: str
    projects: list[ProjectSummary] = Field(default_factory=list)


class WirePoint(BaseModel):
    model_config = ConfigDict(extra="ignore")

    x: float = Field(default=0, ge=-1000, le=1000)
    y: float = Field(default=0, ge=-1000, le=1000)
    z: float = Field(default=0, ge=0, le=1000)


class BaseStructure(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=120)
    length: float = Field(gt=0, le=1000)
    width: float = Field(gt=0, le=1000)
    height: float = Field(gt=0, le=1000)
    color: str = Field(max_length=50)
    shapeType: Literal["box", "sphere", "cylinder", "wirebond"] = "box"
    wireStart: WirePoint | None = None
    wireEnd: WirePoint | None = None
    notes: str = Field(default="", max_length=500)
    sortOrder: int = Field(default=0, ge=0)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("结构名称不能为空")
        return value

    @field_validator("color")
    @classmethod
    def normalize_color(cls, value: str) -> str:
        try:
            return normalize_color_value(value)
        except ValueError as exc:
            raise ValueError(str(exc)) from exc

    @model_validator(mode="after")
    def validate_wire_endpoints(self) -> "BaseStructure":
        if (self.wireStart is None) != (self.wireEnd is None):
            raise ValueError("键合线起点和终点必须同时提供")
        return self


class CompositeInstance(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=120)
    baseStructureId: str = Field(min_length=1, max_length=120)
    x: float = 0
    y: float = 0
    z: float = 0
    rotationZ: float = 0
    sortOrder: int = Field(default=0, ge=0)


class CompositeStructure(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=500)
    instances: list[CompositeInstance] = Field(default_factory=list, max_length=2000)
    sortOrder: int = Field(default=0, ge=0)

    @field_validator("instances")
    @classmethod
    def check_instance_ids(cls, value: list[CompositeInstance]) -> list[CompositeInstance]:
        ids = [item.id for item in value]
        if len(ids) != len(set(ids)):
            raise ValueError("组合结构内存在重复的实例 ID")
        return value


class ForcePoint(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=120)
    name: str = Field(default="力场", min_length=1, max_length=120)
    x: float = Field(default=0, ge=-10000, le=10000)
    y: float = Field(default=0, ge=-10000, le=10000)
    direction: Literal["up", "down"] = "up"
    strength: float = Field(default=1, ge=0, le=3)
    radius: float = Field(default=3, gt=0, le=10000)
    visible: bool = True

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("力场名称不能为空")
        return value


class StackItem(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = Field(min_length=1, max_length=120)
    name: str = Field(min_length=1, max_length=120)
    sourceType: Literal["composite", "base"]
    sourceId: str = Field(min_length=1, max_length=120)
    x: float = 0
    y: float = 0
    z: float = 0
    rotationZ: float = 0
    mirrorX: bool = False
    mirrorY: bool = False
    visible: bool = True
    showDimensions: bool = True
    freePlacement: bool = False
    stackOrder: int = Field(default=0, ge=0)

    @field_validator("rotationZ")
    @classmethod
    def check_rotation(cls, value: float) -> float:
        normalized = float(value) % 360
        if any(abs(normalized - angle) < 1e-6 for angle in (0, 90, 180, 270)):
            return 0 if abs(normalized - 360) < 1e-6 else normalized
        raise ValueError("堆叠旋转仅支持 0 / 90 / 180 / 270 度")


class StackScene(BaseModel):
    model_config = ConfigDict(extra="ignore")

    id: str = SCENE_ID
    name: str = Field(default="主堆叠场", min_length=1, max_length=120)
    autoStackZ: bool = True
    baseZ: float = 0
    stackGap: float = Field(default=0, ge=0, le=100)
    items: list[StackItem] = Field(default_factory=list, max_length=2000)
    forcePoints: list[ForcePoint] = Field(default_factory=list, max_length=100)
    forceGrayscale: bool = False
    forceOpacity: float = Field(default=1, ge=0.1, le=1)

    @field_validator("items")
    @classmethod
    def check_item_ids(cls, value: list[StackItem]) -> list[StackItem]:
        ids = [item.id for item in value]
        if len(ids) != len(set(ids)):
            raise ValueError("堆叠场景内存在重复的实例 ID")
        return value

    @field_validator("forcePoints")
    @classmethod
    def check_force_point_ids(cls, value: list[ForcePoint]) -> list[ForcePoint]:
        ids = [item.id for item in value]
        if len(ids) != len(set(ids)):
            raise ValueError("堆叠场景内存在重复的力场点 ID")
        return value


class SharedComponentInput(BaseModel):
    model_config = ConfigDict(extra="ignore")

    kind: Literal["base", "composite", "stack"] = "base"
    name: str = Field(min_length=1, max_length=120)
    length: float | None = Field(default=None, gt=0, le=1000)
    width: float | None = Field(default=None, gt=0, le=1000)
    height: float | None = Field(default=None, gt=0, le=1000)
    color: str | None = Field(default=None, max_length=50)
    shapeType: Literal["box", "sphere", "cylinder", "wirebond"] = "box"
    wireStart: WirePoint | None = None
    wireEnd: WirePoint | None = None
    notes: str = Field(default="", max_length=500)
    baseStructures: list[BaseStructure] = Field(default_factory=list, max_length=1000)
    compositeStructure: CompositeStructure | None = None
    compositeStructures: list[CompositeStructure] = Field(
        default_factory=list,
        max_length=1000,
    )
    stackScene: StackScene | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("共享构件名称不能为空")
        return value

    @field_validator("color")
    @classmethod
    def normalize_color(cls, value: str | None) -> str | None:
        if value is None:
            return value
        try:
            return normalize_color_value(value)
        except ValueError as exc:
            raise ValueError(str(exc)) from exc

    @model_validator(mode="after")
    def validate_shared_payload(self) -> "SharedComponentInput":
        if self.kind == "base":
            missing = [
                label
                for label, value in (
                    ("length", self.length),
                    ("width", self.width),
                    ("height", self.height),
                    ("color", self.color),
                )
                if value is None
            ]
            if missing:
                raise ValueError("基础构件共享缺少字段：" + ", ".join(missing))
            if (self.wireStart is None) != (self.wireEnd is None):
                raise ValueError("键合线起点和终点必须同时提供")
            self.baseStructures = []
            self.compositeStructure = None
            self.compositeStructures = []
            self.stackScene = None
            return self

        if self.kind == "composite":
            if self.compositeStructure is None:
                raise ValueError("组合结构共享缺少 compositeStructure")
            if not self.compositeStructure.instances:
                raise ValueError("组合结构至少需要一个实例才能上传共享库")

            base_ids = [base.id for base in self.baseStructures]
            if len(base_ids) != len(set(base_ids)):
                raise ValueError("共享组合的依赖基础构件存在重复 ID")
            referenced_ids = {
                instance.baseStructureId
                for instance in self.compositeStructure.instances
            }
            missing_ids = sorted(referenced_ids - set(base_ids))
            if missing_ids:
                raise ValueError("共享组合缺少依赖基础构件：" + ", ".join(missing_ids))
            self.wireStart = None
            self.wireEnd = None
            self.compositeStructures = []
            self.stackScene = None
            return self

        if self.stackScene is None:
            raise ValueError("堆叠共享缺少 stackScene")
        if not self.stackScene.items:
            raise ValueError("堆叠场至少需要一个实例才能上传共享库")
        self.wireStart = None
        self.wireEnd = None
        self.compositeStructure = None

        base_ids = [base.id for base in self.baseStructures]
        if len(base_ids) != len(set(base_ids)):
            raise ValueError("共享堆叠的依赖基础构件存在重复 ID")
        composite_ids = [item.id for item in self.compositeStructures]
        if len(composite_ids) != len(set(composite_ids)):
            raise ValueError("共享堆叠的依赖组合结构存在重复 ID")
        instance_ids = [
            instance.id
            for composite in self.compositeStructures
            for instance in composite.instances
        ]
        if len(instance_ids) != len(set(instance_ids)):
            raise ValueError("共享堆叠的依赖组合实例存在重复 ID")

        base_id_set = set(base_ids)
        for composite in self.compositeStructures:
            for instance in composite.instances:
                if instance.baseStructureId not in base_id_set:
                    raise ValueError(
                        f"共享堆叠缺少组合依赖基础构件：{instance.baseStructureId}"
                    )

        composite_id_set = set(composite_ids)
        for item in self.stackScene.items:
            if item.sourceType == "base" and item.sourceId not in base_id_set:
                raise ValueError(f"共享堆叠引用了不存在的基础构件：{item.sourceId}")
            if item.sourceType == "composite" and item.sourceId not in composite_id_set:
                raise ValueError(f"共享堆叠引用了不存在的组合结构：{item.sourceId}")
        return self


class SharedComponent(SharedComponentInput):
    id: str = Field(min_length=1, max_length=120)
    ownerName: str = Field(default="", max_length=80)
    editable: bool = False
    updatedAt: str | None = None


class SharedComponentList(BaseModel):
    components: list[SharedComponent] = Field(default_factory=list)


class ProjectSnapshot(BaseModel):
    model_config = ConfigDict(extra="ignore")

    schemaVersion: int = 1
    project: ProjectMeta
    baseStructures: list[BaseStructure] = Field(default_factory=list, max_length=1000)
    compositeStructures: list[CompositeStructure] = Field(default_factory=list, max_length=1000)
    stackScene: StackScene

    @model_validator(mode="after")
    def check_references(self) -> "ProjectSnapshot":
        base_ids = [item.id for item in self.baseStructures]
        if len(base_ids) != len(set(base_ids)):
            raise ValueError("基础结构 ID 重复")

        composite_ids = [item.id for item in self.compositeStructures]
        if len(composite_ids) != len(set(composite_ids)):
            raise ValueError("组合结构 ID 重复")

        instance_ids = [
            instance.id
            for composite in self.compositeStructures
            for instance in composite.instances
        ]
        if len(instance_ids) != len(set(instance_ids)):
            raise ValueError("组合实例 ID 必须在整个项目中唯一")

        base_id_set = set(base_ids)
        for composite in self.compositeStructures:
            for instance in composite.instances:
                if instance.baseStructureId not in base_id_set:
                    raise ValueError(
                        f"组合“{composite.name}”引用了不存在的基础结构：{instance.baseStructureId}"
                    )

        composite_id_set = set(composite_ids)
        for item in self.stackScene.items:
            if item.sourceType == "composite" and item.sourceId not in composite_id_set:
                raise ValueError(f"堆叠项“{item.name}”引用了不存在的组合结构")
            if item.sourceType == "base" and item.sourceId not in base_id_set:
                raise ValueError(f"堆叠项“{item.name}”引用了不存在的基础结构")
        return self


def empty_snapshot() -> ProjectSnapshot:
    return ProjectSnapshot(
        schemaVersion=1,
        project=ProjectMeta(id=PROJECT_ID, name="未命名结构研究"),
        baseStructures=[],
        compositeStructures=[],
        stackScene=StackScene(id=SCENE_ID, name="主堆叠场"),
    )
