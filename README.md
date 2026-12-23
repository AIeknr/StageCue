# StageCue 2.2 桌面播控

StageCue 是面向话剧排练和现场演出的离线播控软件，支持 Windows x64、macOS Apple Silicon 和 macOS Intel。灯光或台词到位时按空格切到下一幕，音频结束后画面自动定格，等待下一次触发。

![StageCue 2.2 分析成品视频和复核切点](docs/StageCue-2.2-Analysis.png)

## 快速上手

1. 在工程目录打开《伯利恒之夜》示例，或新建工程。新工程可以批量导入图片、视频、音轨和文件夹，也可以解析一条已经剪好的长视频。
2. 选择“解析成品”自动查找换景和声音段落。试听切点，合并相邻镜头或补充分幕，再载入演出序列。
3. 编辑模式下调整场次顺序、入点、停点和台词提示。演出模式下用空格换幕，P 暂停，S 停音并保持画面，B 切换黑场。
4. 选择扩展屏并打开投影。关闭投影后，仍在下层输出的程序会重新显示。正式演出前请用现场设备试切。

[操作指南](docs/StageCue-Guide.txt) · [六幕标记模板](docs/StageCue-Markers.csv) · [2.2 桌面包校验值](docs/SHA256SUMS.txt)

工程通过路径引用素材。移动到另一台电脑时，请同时复制原始媒体。

## 开发与打包

使用 Node.js 24，在仓库根目录运行。构建依赖记录在 package-lock.json。应用代码和媒体组件已放在 app 内。Electron 桌面运行时版本固定为 45.8.2。

```sh
npm ci
npm test
npx --yes electron@45.8.2 app
```

Mac 原生桥从源码构建。在安装 Xcode 命令行工具的 Mac 上，首次使用投影或打包 Mac 版之前请执行 `bash scripts/macos.sh`。脚本将两个架构的模块写入 build 目录。源码使用 Node-API 8 和 AppKit，随附 node-api-headers 1.9.0 头文件与许可。

依次构建所需的平台。生成目录为 dist。默认从 Electron 下载对应的官方发行包，也可以把环境变量 ELECTRON_ZIP_DIR 指向已核对过官方校验值的缓存目录。

```sh
npm run build:win
npm run build:mac-arm
npm run build:mac-intel
node tests/asar.mjs
```

打包脚本只构建应用目录。Mac 本地测试包在打包完成后使用 apple-codesign 0.29.0 对内外层可执行文件做 ad hoc 签名，两个架构分别执行。实际发布需要自己的开发者身份及发布流程。

```sh
rcodesign sign dist/StageCue-darwin-arm64/StageCue.app
rcodesign sign dist/StageCue-darwin-x64/StageCue.app
python3 tests/integrity.py dist
```

归档前把操作说明、标记模板和 app/vendor/Mediabunny-LICENSE 复制到应用旁边。保留 Electron 原有许可。macOS 归档需保留执行权限和框架符号链接，例如使用 ditto，或在应用所在目录运行 zip -r -y。Windows 整个输出目录一起归档。

## 代码结构

- `app/main.cjs` 管理原生控制台与独立输出窗、扩展屏切换与撤下、工程存取及分块文件读取。
- `native/StagePanel.m` 在指定 NSScreen 上配置非激活输出面板，关闭动画，检查窗口和当前桌面空间。Mac 不调用 moveTop、系统全屏或改变应用激活策略。普通撤下只隐藏并复用输出窗，断开显示器时销毁。没有控制其他应用的开关。
- `app/catalog.cjs` 负责新建目录、打开、保存和最近工程。读取 2.0 / 2.1 单时间线和空工程。2.2 新增 media.parts 多文件、音频独立、外接音频延长三种情况。
- `app/docking.mjs` 维护分栏树和停靠算法，`app/layout.mjs` 处理拖动、尺寸限制和保存。两种模式分别持久化在本地。
- `app/preload.cjs` 只向控制台暴露必要的 IPC 接口。网页端不直接访问文件系统。
- `app/desk.mjs` 管理编辑、预备、播出、暂停和尾帧保持。剪辑预览与大屏使用不同的画布。GO 只在演出模式下切幕。
- `app/ingest.cjs` 在主进程枚举目录，`app/importer.mjs` 控制两种导入流程和可取消的分析进度。素材以令牌引用，工程记录路径和大小，不内嵌原文件。
- `app/assembly.mjs` 负责配对、序列组装、追加、分幕和合并。`app/review.mjs` 提供分析复核、试播和撤销。应用复用原片时间区间，合并不会重编码。
- `app/media.mjs` 通过 Mediabunny 和 WebCodecs 解码。以 Web Audio 时间为播放基准，限制每个缓冲块的起止时间，逐帧更新画布并预载下一幕。长音轨以 10 毫秒区间累加能量，长视频逐帧或每秒 5 次采样，比较 32 × 18 的画面差异和直方图，排除短闪光。混排序列按需打开媒体并回收闲置解码器。
- `app/model.mjs` 处理换景边界、声音区间、时间码、标记导入导出与范围校验。每幕使用左闭右开的时间区间。排序只改变提示单，原片位置不变。
- `app/assets` 内含示例视频、对应测试音频、音效及图标。`app/sample.mjs` 定义示例标记。
- `third-party/mediabunny` 提供 Mediabunny 1.66.8 的源文件和许可。`app/vendor/media.mjs` 为该包未修改的浏览器压缩版。

## 回归检查

```sh
npm test
npx --yes electron@45.8.2 tests/desktop.cjs
npx --yes electron@45.8.2 tests/workspace.cjs
bash tests/fixtures.sh
npx --yes electron@45.8.2 tests/import.cjs
QUICK=1 npx --yes electron@45.8.2 tests/import.cjs
```

导入测试需 Bash、带 libx264、MP3 编码器的 FFmpeg。生成脚本会写入 fixtures 目录中的测试文件，亦可指定独立目录并设置 INTAKE_FIXTURES。测试用 5 个混合文件、20 分钟 160 × 90 的 2 fps 合成视频及 20 分 10 秒单声道 WAV。检查文件夹过滤与配对、重新打开、实际播放像素、两个硬切、静音分段、较长音轨、单音轨、连续合并、补切、撤销和追加。此样片用于验证时间和逻辑，不能作为高清长片性能基准。

桌面检查只在专用测试进程运行。它用测试数据替代系统文件选择框和额外显示器描述，实际创建输出窗并读取画布，覆盖示例定格、手动跳转、长按去重、末幕、黑场、撤下、编辑隔离、断屏、音画分析、读写工程、CSV、重排和自动衔接。测试会短暂播放示例声音，请勿在接入扩声的演出机上执行。

工作区测试独立验证启动、空工程、保存和最近工程，检查 6 组尺寸的两种模式，以及真实鼠标事件带来的分隔线调整、交换、吸附、取消和重新载入。桌面测试在 Linux 使用虚拟扩展屏。Mac 上请使用真实外接屏按操作指南复验，虚拟屏编号并非系统已连接的 NSScreen。

设置 STAGE_PACKAGED 指向 `app.asar/main.cjs` 的绝对路径可测归档内的代码。设置 STAGE_TEST 可指定测试数据目录。`tests/asar.mjs` 校对打包内容与源码，`tests/integrity.py` 核对 Windows 可执行文件头、Mac CPU 架构、各层签名数据及资源哈希。该检查不代表操作系统已信任发布者。

本次联调使用 Linux 的 Electron 桌面运行时和虚拟显示数据。没有在 Windows 或 macOS 的真实窗口管理器、实体投影机、音频接口上测试。无窗口管理器的测试环境无法确认系统层置顶效果，必须通过现场双屏和原有投影软件做组合验收。独占全屏和其他程序主动抢占置顶时不保证覆盖。
