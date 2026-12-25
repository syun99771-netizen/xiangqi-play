# 中国象棋 · 网页对弈

对弈地址：https://syun99771-netizen.github.io/xiangqi-play/

当前网页运行 `zeropvs/` 中的 ZeroPVS 0.1.22-web，原生 JavaScript，无第三方引擎、模型或远程推理。支持固定时间、固定层数、逐层分析与无限思考手动停止。重复局面暂停待判，不自动判和。此版本同步自研纯 JavaScript 研发基线的搜索与手工评估，未启用 NNUE 或离线实验版，也不将本次同步视为已验证的棋力提升。

`source/` 和 `release.json` 保留上一代 GPL-3.0-or-later 版本的公开对应源代码及历史信息，与 ZeroPVS 独立，不参与当前站点构建。此仓库不包含 ZeroPVS 的私有研发、训练或测试资料。
