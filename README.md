# ChatCut Cover Maker · 封面制作

从当前时间线选择画面，在独立画布上排版并导出 PNG。使用 ChatCut 的原生 Player，双击文字即可编辑，拖动选框可调整位置。封面编辑有独立的撤销和重做历史。

## 安装

在支持插件的 ChatCut 桌面版中，从插件管理页选择 GitHub 安装，粘贴 `https://github.com/whoseJam/chatcut-cover-maker`。也可以从 [Releases](https://github.com/whoseJam/chatcut-cover-maker/releases/latest) 下载 `.chatcutplugin` 文件进行本地安装。实测环境为 macOS 上的 ChatCut Dev 0.12.18，插件 SDK 0.1.0。

## 使用

1. 打开工程，在「工作区 → 插件面板」中选择「封面制作」。
2. 将播放头移到想用的位置，点击「取当前帧」。也可以点「推荐画面」，在最多五个候选中按清晰度和曝光选择。此过程在本机完成，不做人脸或语义识别。
3. 如果不想保留字幕，先勾选「净画面」再取帧。它会在临时副本中关闭字幕，在有其他画面轨的情况下隐藏纯文字和 MG 轨。混合轨道和视频自带的字幕会保留。
4. 选择 16:9、9:16 或 1:1 和版式，填写眉题、主标题、副标题。双击画布里的文字可改字和调色。点击「保存草稿」保留修改。
5. 「导出 PNG」保存到下载目录。「加入素材库」会向当前工程导入一张图片。两个操作都不会向主时间线插入片段。

每个工程保留一份草稿。插件在工程的 `workspace/whosejam.cover-maker/` 下写入草稿、模板、取帧和导出文件。关闭面板前请保存草稿。插件包含在本机执行的 Host 代码，请只安装自己信任的版本。

## 开发

使用 Node.js 22.18+。从目标 ChatCut 的 `read_plugin_authoring` 找到匹配的 authoring kit，复制到可写目录并在其中运行 `npm install`。套件提供 SDK 类型、编译器和 Remote 代码生成器。

```sh
export CHATCUT_PLUGIN_KIT=/path/to/kit
npm test
npm run check
npm run build
```

构建产物为 `dist/chatcut-cover-maker.chatcutplugin`。仅运行单元测试无需安装套件。
