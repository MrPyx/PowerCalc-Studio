# PowerCalc Studio

**电力电子拓扑参数、电-热耦合损耗与磁元件设计平台**  
**Power Electronics Topology, Electro-Thermal Loss & Magnetics Design Studio**

> 请选择语言 / Select Language:  
> **[简体中文文档 (README_CN.md)](./README_CN.md)** · **[English Documentation (README_EN.md)](./README_EN.md)**

---

## 简介 / Overview

**PowerCalc Studio** 是一个基于 React + TypeScript + Vite 构建的纯前端电力电子计算与仿真工作台，集成 6 种电力电子拓扑物理引擎（交错并联同步半桥、Cycloconverter-DAB、Flyback、HERIC、SRDAB、NPC 三电平）、电-热耦合损耗求解、磁元件设计工作台与跨方案对比导出功能。

**PowerCalc Studio** is a client-side power electronics engineering workbench built with React, TypeScript, and Vite, integrating 6 topology physics engines (Interleaved Half-Bridge, Cycloconverter-DAB, Flyback, HERIC, SRDAB, Three-Level NPC), coupled electro-thermal loss solving, a Magnetics Design Workbench, and a side-by-side comparison workspace.

## 快速开始 / Quick Start

```bash
npm install
npm run dev        # 启动开发服务器 / Start dev server
npm run build      # 打包离线单文件 (dist/index.html) / Build offline file:// bundle
npm run build:web  # 打包 Web 分包版本 / Build code-split web bundle
npm test           # 运行默认测试集 / Run default test suite
```

## 文档导航 / Documentation

- [简体中文完整说明 — README_CN.md](./README_CN.md)
- [Full English Guide — README_EN.md](./README_EN.md)

## 开源协议 / License

本项目基于 [MIT License](./LICENSE) 开源。 / Released under the [MIT License](./LICENSE).
