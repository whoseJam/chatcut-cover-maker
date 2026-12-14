# ChatCut Cover Maker · 封面制作

从当前时间线选择画面，在独立画布上排版并导出 PNG。使用 ChatCut 的原生 Player，双击文字即可编辑，拖动选框可调整位置。封面编辑有独立的撤销和重做历史。

## 安装

在支持插件的 ChatCut 桌面版中，从插件管理页选择 GitHub 安装，粘贴 `https://github.com/whoseJam/chatcut-cover-maker`。也可以从 [Releases](https://github.com/whoseJam/chatcut-cover-maker/releases/latest) 下载 `.chatcutplugin` 文件进行本地安装。开发环境为 macOS 上的 ChatCut Dev 0.12.18，插件 SDK 0.1.0。

## 使用

1. 打开工程，在「工作区 → 插件面板」中选择「封面制作」。
2. 输入设计要求，点击「AI 选帧并设计」。也可先移动播放头，点「取当前帧」指定底图。取帧时在临时副本中隐藏字幕和独立文字轨，保留混合轨和视频自带字幕。
3. 每次设计会新建项目 AI 会话，请使用能读取本地 PNG 的 Agent。Agent 会根据项目、要求和最多五张候选画面返回排版。模型用量和数据处理遵循你当前的 Agent 设置。插件只接受校验后的图层数据。
4. 双击文字修改，拖动调整位置。让标题与人物轮廓重叠，切换「标题置于人像后」查看遮挡。首次使用可能需要下载人像模型。「AI 重新设计」沿用当前底图，旧草稿在手动保存前保留。
5. 「导出 PNG」保存到下载目录。「加入素材库」向当前工程导入一张图片，两个操作都不会向主时间线插入片段。

每个工程保留一份草稿。插件在工程的 `workspace/whosejam.cover-maker/` 下写入草稿、排版渲染代码、取帧和导出文件。关闭面板前请保存草稿。插件包含在本机执行的 Host 代码，请只安装自己信任的版本。

## 开发

使用 Node.js 22.18+。从目标 ChatCut 的 `read_plugin_authoring` 找到匹配的 authoring kit，复制到可写目录并在其中运行 `npm install`。套件提供 SDK 类型、编译器和 Remote 代码生成器。

```sh
export CHATCUT_PLUGIN_KIT=/path/to/kit
npm test
npm run check
npm run build
```

构建产物为 `dist/chatcut-cover-maker.chatcutplugin`。仅运行单元测试无需安装套件。
