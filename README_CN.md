# PowerCalc Studio

**电力电子拓扑参数、电-热耦合损耗与磁元件设计平台**

**简体中文** · [English](./README_EN.md)

---

**PowerCalc Studio** 是一个面向电力电子工程师的交互式前端计算与仿真工作台，集成了**多拓扑稳态与时域波形求解**、**电-热耦合损耗迭代**、**磁元件（电感）物理设计工作台**、**多参数效率寻优**以及**跨方案对比导出**功能。应用完全在浏览器本地运行，支持以网页形式部署，也支持打包为可直接通过 `file://` 协议离线打开的单个本地包。

## 核心特性

### 6 大内置电力电子拓扑插件

（插件化架构，位于 `src/topologies/`）

| 拓扑名称 | 类型 | 核心能力与物理模型 |
| --- | --- | --- |
| **交错并联同步半桥 (Buck-Boost)** | DC-DC | 支持 Buck / Boost 双向功率流、1~8 相交错（$360^\circ / N$ 相移）、FCCM / DCM（含同步整流选项）、多相纹波抵消与母线电容 RMS 应力、自动最优开关频率追踪及 Web Worker 2D 热力图/平行坐标多参数寻优 |
| **谐振型周波变换器 (Cycloconverter-DAB)** | DC-AC | 单级隔离双向串联谐振周波变换器；采用准稳态工频解耦 + 1/3/5 次奇次谐波解析法，支持逆变并网与整流充电、ZVS 软开关区间识别、工频+高频双周期显微镜波形与多策略控制优化 |
| **反激变换器 (Flyback)** | DC-DC | 支持 200~1500 V 高压输入、原边多管串联分压与并联分流阵列（$N_s \times N_p$）、副边多绕组自定义变比与主反馈绕组指定、自动 CCM/BCM/DCM 判别与动态原理图标注 |
| **非隔离单相逆变器 (HERIC)** | DC-AC | 双向非隔离单相逆变/整流拓扑，交流旁路开关 Q5/Q6 实现零矢量交直流解耦并保持 $V_{\text{dc}}/2$ 共模电压恒定，支持单极性 SPWM 与滤波电感损耗/热评估 |
| **串联谐振型双有源桥 (SRDAB)** | DC-DC | 副边串联谐振型隔离双向 DC-DC，采用分段正弦时域解析稳态求解与 FHA 校验，支持双向功率反解移相角 / 手动移相、原副边 ZVS 判别及谐振电容峰值电压应力计算 |
| **非隔离三电平逆变器 (NPC)** | DC-AC | 支持 **TNPC**（T 型）、**INPC**（I 型二极管钳位）与 **ANPC**（有源中点钳位）同工况对比与切换；支持三相 / 单相 PD-PWM 与 SPWM、直流母线与中点纹波电流及电-热耦合分析 |

### 关键功能模块

- **电-热耦合求解引擎**（`src/engine/thermalSolver.ts`、`src/engine/lossModel.ts`）
  - 闭环迭代计算结温 $T_j$ 与导通电阻 $R_{\text{DS(on)}}(T_j)$、铜线电阻率及磁芯损耗的耦合收敛；支持自然对流（$R_{\text{thJA}}$）与散热器（$R_{\text{thJC}} + R_{\text{thCS}} + R_{\text{thSA}}$）双热模型。
- **独立磁元件设计工作台（Magnetics Workbench）**
  - 内置 **31 个系列、566 款标准磁芯**（`src/data/coreCatalog.json`）与 **16 种功率铁氧体/磁粉芯材料**（`src/data/coreMaterials.json`）。
  - 支持扁平线（Flat）与利兹线（Litz），导体可选纯铜、纯铝及铜包铝（CCA）；内置 Dowell 高频涡流/邻近效应系数 $F_r$、圆导线 Bessel 趋肤效应计算、气隙边缘效应与窗口填充校验。
  - 提供**交互式 SVG 绕组窗口示意图**、**直流偏置电感衰减曲线**（支持自定义坐标轴范围）、**过流保护（OCP）峰值磁密 $B_{\max}$ 饱和裕度图**、**目标 $B_{\max}$ 反推感量求解器**，以及鼠标悬停展开逐步计算公式的 **Calc Reveal** 面板。
  - 与拓扑界面双向联动：可从当前拓扑提取电感工况一键进入磁元件工作台，并将设计完成的电感预设回填至拓扑参数。
- **对比工作区与数据导出**（`src/components/ComparisonWorkspace/`、`src/utils/comparisonExport.ts`）
  - 底部抽屉式对比工作区支持同时保存并对比多组拓扑方案或磁元件设计快照，支持指定基准方案、分组指标对比、ECharts 图表对比，并一键导出 **CSV** 或 **Excel (`.xlsx`)** 报表。
- **预设库、文件夹管理与配置快照导入导出**（`src/utils/configIO.ts`）
  - 内置典型工况、MOSFET、电感预设库及文件夹分类管理，状态自动持久化至浏览器 `localStorage`；支持导出/导入全部或指定拓扑的 JSON 配置快照（兼容历史 v1 设计文件与预设包格式）。
- **浅色 / 深色双主题 & 离线单文件打包**
  - `npm run build` 生成兼容 `file://` 直接双击打开的 IIFE 单文件产物；`npm run build:web` 生成按需懒加载的 ESM 代码分割产物（已配置 GitHub Pages 自动部署工作流）。

## 技术栈

- **前端框架**：React 18 + TypeScript 5 + Vite 6 + Tailwind CSS 3
- **数据可视化**：Apache ECharts 5 + Lucide React 图标
- **报表导出**：SheetJS (`xlsx`)
- **异步计算**：Web Worker（用于交互式半桥多参数网格寻优）

## 快速开始

> 环境要求：Node.js 20+（GitHub Actions 部署使用 Node 24）与 npm。

```bash
# 1. 安装依赖
npm install

# 2. 启动本地开发服务器
npm run dev

# 3. 类型检查并打包离线版本 (产物位于 dist/index.html，可直接通过 file:// 打开)
npm run build

# 4. 类型检查并打包 Web 分包版本 (用于静态站点 / GitHub Pages 部署)
npm run build:web

# 5. 本地预览打包产物
npm run preview
```

## 运行测试

项目使用 Node.js 原生测试运行器配合自定义 TypeScript Loader（`scripts/ts-loader.mjs`）：

```bash
# 运行 package.json 中配置的默认测试集
npm test

# 运行 tests/ 目录下的全部单元测试
node --import ./scripts/ts-loader.mjs --test tests/*.test.ts
```

## 目录结构

```text
├── .github/workflows/deploy.yml   # GitHub Pages 自动构建与部署工作流
├── scripts/ts-loader.mjs          # Node 原生测试使用的 TS 模块加载器
├── src/
│   ├── components/
│   │   ├── ComparisonWorkspace/   # 对比抽屉、对比图表与表格
│   │   ├── Dashboard/             # KPI 卡片、波形/损耗/热分布图、多参数寻优器
│   │   ├── MagneticsWorkbench/    # 磁元件设计工作台、绕组 SVG、DC 偏置曲线
│   │   └── Sidebar/               # 动态参数表单、器件配置与预设管理弹窗
│   ├── data/                      # 磁芯目录 (coreCatalog.json) 与材料库 (coreMaterials.json)
│   ├── engine/                    # 通用仿真器、损耗模型、电热求解器、磁元件引擎与优化器
│   ├── presets/                   # 出厂 MOSFET / 电感 / 典型工况预设及文件夹管理
│   ├── topologies/                # 6 大拓扑插件（物理引擎、SVG 原理图、专属视图）
│   ├── types/                     # TypeScript 类型定义
│   └── utils/                     # 配置快照导入导出、对比导出 (CSV/XLSX)、桥接工具
├── tests/                         # 物理引擎、磁元件设计、配置导入导出与对比工作区单元测试
├── index.html
├── package.json
└── vite.config.ts
```

## 开源协议

本项目基于 [MIT License](./LICENSE) 开源。
